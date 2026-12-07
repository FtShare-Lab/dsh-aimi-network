#!/usr/bin/env python3
"""Small local HTTP service around the Mem0 OSS library.

The supervisor can bind this service to the internal network interface for
other dsh profiles. A plugin request must carry the mailbox identity; the
service rechecks that mailbox against the Stalwart Group directory before
allowing a group scope. Mem0 remains responsible for persistence, search,
updates, history, and vector storage. The local embedding keeps this
installation independent of an external model endpoint.
"""

from __future__ import annotations

import hashlib
import base64
import hmac
import json
import math
import os
import re
import threading
import time
import urllib.request
from collections import deque
from datetime import datetime, timezone
from typing import Any

os.environ.setdefault("MEM0_TELEMETRY", "False")

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from mem0 import Memory
from mem0.embeddings.base import EmbeddingBase
from mem0.utils.factory import EmbedderFactory


DIMENSIONS = int(os.environ.get("MEM0_EMBEDDING_DIMENSIONS", "256"))
GROUP_ID_RE = re.compile(r"^group:([^\s/]+)$")


class HashEmbedding(EmbeddingBase):
    """Deterministic local embedding for an offline MVP installation."""

    def __init__(self, config=None):
        super().__init__(config)
        self.config.embedding_dims = DIMENSIONS

    def embed(self, text, memory_action=None):
        value = str(text).replace("\n", " ").strip().lower()
        features = [value]
        features.extend(value[i:i + 2] for i in range(max(0, len(value) - 1)))
        vector = [0.0] * DIMENSIONS
        for feature in features:
            digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=16).digest()
            index = int.from_bytes(digest[:8], "big") % DIMENSIONS
            sign = 1.0 if digest[8] & 1 else -1.0
            vector[index] += sign
        norm = math.sqrt(sum(item * item for item in vector))
        return [item / norm for item in vector] if norm else [0.0] * DIMENSIONS


# Mem0 keeps the list of accepted provider names in its configuration model.
# `openai` is available across the supported Mem0 releases, so use that
# provider name while replacing only the implementation with the local
# deterministic embedder.  This keeps the service offline without depending
# on a version-specific custom provider hook.
LOCAL_EMBEDDER_PROVIDER = os.environ.get("MEM0_EMBEDDER_PROVIDER", "openai")
if LOCAL_EMBEDDER_PROVIDER not in EmbedderFactory.provider_to_class:
    raise RuntimeError(f"Unsupported Mem0 embedder provider: {LOCAL_EMBEDDER_PROVIDER}")
EmbedderFactory.provider_to_class[LOCAL_EMBEDDER_PROVIDER] = "ami2_mem0_service.HashEmbedding"


DATA_DIR = os.environ.get("MEM0_DATA_DIR", os.path.join(os.path.expanduser("~"), ".ami2", "mem0"))
QDRANT_DIR = os.path.join(DATA_DIR, "qdrant")
HISTORY_DB = os.path.join(DATA_DIR, "history.db")
REQUEST_LOG_FILE = os.path.join(DATA_DIR, "requests.jsonl")
COLLECTION = os.environ.get("MEM0_COLLECTION", "ami2_shared_memory")
GROUP_DIRECTORY_URL = os.environ.get("MEM0_GROUP_DIRECTORY_URL", "").rstrip("/")
API_KEY = os.environ.get("MEM0_API_KEY", "")
ADMIN_API_KEY = os.environ.get("MEM0_ADMIN_API_KEY", "")
ADMIN_PASSWORD_FILE = os.environ.get("MEM0_ADMIN_PASSWORD_FILE", os.path.join(DATA_DIR, "admin-password"))
try:
    with open(ADMIN_PASSWORD_FILE, "r", encoding="utf-8") as password_file:
        _stored_admin_password = password_file.read().strip()
except OSError:
    _stored_admin_password = ""
ADMIN_PASSWORD = _stored_admin_password or os.environ.get("MEM0_ADMIN_PASSWORD", "")
ADMIN_EMAIL = os.environ.get("MEM0_ADMIN_EMAIL", "aimi")
JWT_SECRET = os.environ.get("MEM0_JWT_SECRET", "") or ADMIN_API_KEY
PUBLIC_DASHBOARD_URL = os.environ.get("MEM0_DASHBOARD_URL", "http://127.0.0.1:3000").rstrip("/")
ADMIN_SESSION_TTL = 12 * 60 * 60

os.makedirs(DATA_DIR, exist_ok=True)
memory = Memory.from_config({
    "vector_store": {
        "provider": "qdrant",
        "config": {
            "collection_name": COLLECTION,
            "embedding_model_dims": DIMENSIONS,
            "path": QDRANT_DIR,
            "on_disk": True,
        },
    },
    "embedder": {
        "provider": LOCAL_EMBEDDER_PROVIDER,
        "config": {"embedding_dims": DIMENSIONS},
    },
    "llm": {
        "provider": "openai",
        "config": {"model": "local-disabled", "api_key": "local-disabled"},
    },
    "history_db_path": HISTORY_DB,
})
# Qdrant's optional hybrid BM25 slot downloads a separate FastEmbed model on
# first write.  This installation is deliberately offline; dense search is
# still provided by the local embedder above and must not block writes on an
# unrelated model download.
if hasattr(memory.vector_store, "_has_bm25_slot"):
    memory.vector_store._has_bm25_slot = False

app = FastAPI(title="Aimi shared Mem0", version="0.1")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[PUBLIC_DASHBOARD_URL],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
memory_lock = threading.RLock()
request_log_lock = threading.RLock()


def load_request_log() -> deque[dict[str, Any]]:
    records: deque[dict[str, Any]] = deque()
    try:
        with open(REQUEST_LOG_FILE, "r", encoding="utf-8") as request_file:
            for line in request_file:
                try:
                    value = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if isinstance(value, dict):
                    records.appendleft(value)
    except OSError:
        pass
    return records


request_log = load_request_log()


def append_request_log(record: dict[str, Any]) -> None:
    with request_log_lock:
        request_log.appendleft(record)
        try:
            with open(REQUEST_LOG_FILE, "a", encoding="utf-8") as request_file:
                request_file.write(json.dumps(record, ensure_ascii=False) + "\n")
        except OSError:
            # Request logging must never block a memory write or an AAMP request.
            pass


@app.middleware("http")
async def record_request(request: Request, call_next):
    started = time.perf_counter()
    response = None
    try:
        response = await call_next(request)
        return response
    finally:
        status_code = response.status_code if response is not None else 500
        token = bearer_token(request.headers.get("authorization"))
        if token == ADMIN_API_KEY and token:
            auth_type = "admin_api_key"
        elif _decode_token(token) is not None:
            auth_type = "admin_session"
        elif token == API_KEY and token:
            auth_type = "api_key"
        else:
            auth_type = "anonymous"
        append_request_log({
            "id": __import__("uuid").uuid4().hex,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "method": request.method,
            "path": request.url.path,
            "status_code": status_code,
            "latency_ms": round((time.perf_counter() - started) * 1000, 2),
            "auth_type": auth_type,
        })


def json_error(status: int, detail: str):
    raise HTTPException(status_code=status, detail=detail)


def bearer_token(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        return ""
    return authorization[7:].strip()


def _encode_token(payload: dict[str, Any]) -> str:
    if not JWT_SECRET:
        json_error(503, "Mem0 administrator authentication is not configured")
    header = {"alg": "HS256", "typ": "JWT"}
    def part(value: dict[str, Any]) -> str:
        return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=").decode()
    body = part(header) + "." + part(payload)
    signature = hmac.new(JWT_SECRET.encode(), body.encode(), hashlib.sha256).digest()
    return body + "." + base64.urlsafe_b64encode(signature).rstrip(b"=").decode()


def _decode_token(token: str) -> dict[str, Any] | None:
    try:
        header, body, signature = token.split(".", 2)
        signed = header + "." + body
        expected = hmac.new(JWT_SECRET.encode(), signed.encode(), hashlib.sha256).digest()
        actual = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        if not hmac.compare_digest(expected, actual):
            return None
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if not isinstance(payload, dict) or float(payload.get("exp", 0)) <= time.time():
            return None
        return payload
    except (ValueError, TypeError, KeyError, json.JSONDecodeError, UnicodeDecodeError):
        return None


def require_dashboard_admin(authorization: str | None) -> None:
    token = bearer_token(authorization)
    if ADMIN_API_KEY and hmac.compare_digest(token, ADMIN_API_KEY):
        return
    payload = _decode_token(token) if token else None
    if payload is not None and payload.get("role") == "admin" and payload.get("type") == "access":
        return
    json_error(401, "Mem0 administrator authentication required")


def require_token(authorization: str | None, admin: bool = False) -> bool:
    token = bearer_token(authorization)
    if not token:
        json_error(401, "Mem0 authentication required")
    if admin:
        if ADMIN_API_KEY and token == ADMIN_API_KEY:
            return True
        json_error(403, "administrator access required")
    if API_KEY and token == API_KEY:
        return False
    if ADMIN_API_KEY and token == ADMIN_API_KEY:
        return True
    json_error(403, "Mem0 access denied")
    return False


def group_from_scope(user_id: str) -> str:
    match = GROUP_ID_RE.fullmatch(user_id.strip())
    if not match:
        json_error(400, "user_id must be a verified group scope")
    return match.group(1)


def load_groups() -> list[dict[str, Any]]:
    try:
        request = urllib.request.Request(
            GROUP_DIRECTORY_URL + "/register/api/groups",
            headers={"accept": "application/json", "cache-control": "no-cache"},
        )
        with urllib.request.urlopen(request, timeout=3) as response:
            import json
            payload = json.loads(response.read().decode("utf-8"))
        groups = payload.get("groups", []) if isinstance(payload, dict) else []
        return groups if isinstance(groups, list) else []
    except Exception as error:
        json_error(503, "Stalwart Group directory unavailable")
        raise error


def group_permission(mailbox: str, group_id: str, kind: str) -> bool:
    """Ask the central registration service for a cross-group memory grant."""
    try:
        payload = json.dumps({"subjectEmail": mailbox.strip().lower(), "targetGroupId": group_id, "kind": kind}).encode("utf-8")
        request = urllib.request.Request(
            GROUP_DIRECTORY_URL + "/register/api/permissions/check",
            data=payload,
            method="POST",
            headers={"content-type": "application/json", "accept": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=3) as response:
            body = json.loads(response.read().decode("utf-8"))
        return isinstance(body, dict) and body.get("allowed") is True
    except Exception:
        return False


def authorize_scope(user_id: str, mailbox: str | None, authorization: str | None) -> tuple[str, bool]:
    is_admin = require_token(authorization)
    group_id = group_from_scope(user_id)
    if is_admin:
        return group_id, True
    if not mailbox or not mailbox.strip():
        json_error(403, "mailbox identity required")
    normalized = mailbox.strip().lower()
    # The group scope in the request is not trusted. Membership is always
    # resolved from the Stalwart directory below.
    for group in load_groups():
        if str(group.get("id", "")) != group_id:
            continue
        members = {str(item).strip().lower() for item in group.get("members", []) if isinstance(item, str)}
        if normalized in members:
            return group_id, False
        if group_permission(normalized, group_id, "memory"):
            return group_id, False
    json_error(403, "mailbox is not a member of the requested group")
    return group_id, False


def normalize_results(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, dict) and isinstance(value.get("results"), list):
        return value["results"]
    if isinstance(value, list):
        return value
    return []


def scoped_records(group_id: str) -> list[dict[str, Any]]:
    with memory_lock:
        user_id = "group:" + group_id
        try:
            # Mem0 OSS accepts the user scope through filters. Passing
            # user_id as a top-level argument was removed by newer releases
            # and raises a ValueError instead of returning an empty result.
            return normalize_results(memory.get_all(filters={"user_id": user_id}))
        except (TypeError, ValueError):
            # Older releases may not expose filtered get_all; keep the
            # fallback narrow so a version mismatch cannot widen the scope.
            return normalize_results(memory.get_all(user_id=user_id))


def scoped_request_records(group_id: str) -> list[dict[str, Any]]:
    # New records use only the official Mem0 RequestLog fields. The legacy
    # ``kind`` check keeps records written by the previous adapter readable.
    with request_log_lock:
        return [
            record for record in request_log
            if (record.get("method") == "AAMP" or record.get("kind") == "aamp")
            and record.get("group_id") == group_id
        ]


def find_scoped_memory(group_id: str, memory_id: str) -> bool:
    return any(str(item.get("id", "")) == memory_id for item in scoped_records(group_id))


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "mem0",
        "collection": COLLECTION,
        "dataDir": DATA_DIR,
        "embedding": "local-hash",
        "groupDirectory": GROUP_DIRECTORY_URL,
    }


@app.get("/api/health")
def dashboard_health():
    return health()


@app.post("/auth/login")
async def dashboard_login(request: Request):
    """Small authentication adapter for the official Mem0 Dashboard.

    The Dashboard keeps its own access token in the browser.  The adapter does
    not create a second user database: the deployment supplies the administrator
    password through MEM0_ADMIN_PASSWORD, while group membership remains owned
    by Stalwart for plugin requests.
    """
    body = await request.json()
    email = str(body.get("email", "")).strip()
    password = str(body.get("password", ""))
    # The native dashboard asks for an email-shaped account identifier.  The
    # deployment has one administrator password; the identifier is retained in
    # the session for display and is not a second credential store.
    if not email or not ADMIN_PASSWORD or not hmac.compare_digest(password, ADMIN_PASSWORD):
        json_error(401, "Invalid email or password")
    now = int(time.time())
    user_id = "ami2-admin"
    return {
        "access_token": _encode_token({"sub": user_id, "email": email or ADMIN_EMAIL, "role": "admin", "type": "access", "exp": now + 30 * 60}),
        "refresh_token": _encode_token({"sub": user_id, "email": email or ADMIN_EMAIL, "role": "admin", "type": "refresh", "exp": now + 30 * 24 * 60 * 60}),
        "token_type": "bearer",
    }


@app.post("/auth/refresh")
async def dashboard_refresh(request: Request):
    body = await request.json()
    payload = _decode_token(str(body.get("refresh_token", "")))
    if payload is None or payload.get("type") != "refresh":
        json_error(401, "Invalid or expired refresh token")
    now = int(time.time())
    return {
        "access_token": _encode_token({"sub": "ami2-admin", "email": payload.get("email", ADMIN_EMAIL), "role": "admin", "type": "access", "exp": now + 30 * 60}),
        "refresh_token": _encode_token({"sub": "ami2-admin", "email": payload.get("email", ADMIN_EMAIL), "role": "admin", "type": "refresh", "exp": now + 30 * 24 * 60 * 60}),
        "token_type": "bearer",
    }


@app.get("/auth/me")
def dashboard_me(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    return {"id": "ami2-admin", "name": "Aimi administrator", "email": ADMIN_EMAIL, "role": "admin", "created_at": "1970-01-01T00:00:00+00:00"}


@app.get("/auth/setup-status")
def dashboard_setup_status():
    return {"needsSetup": False}


@app.patch("/auth/me")
async def dashboard_update_profile(request: Request, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    body = await request.json()
    name = body.get("name")
    email = body.get("email")
    return {
        "id": "ami2-admin",
        "name": str(name).strip() if isinstance(name, str) and name.strip() else "Aimi administrator",
        "email": str(email).strip() if isinstance(email, str) and email.strip() else ADMIN_EMAIL,
        "role": "admin",
        "created_at": "1970-01-01T00:00:00+00:00",
    }


@app.post("/auth/change-password")
async def dashboard_change_password(request: Request, authorization: str | None = Header(default=None)):
    global ADMIN_PASSWORD
    require_dashboard_admin(authorization)
    body = await request.json()
    current_password = str(body.get("current_password", ""))
    new_password = str(body.get("new_password", ""))
    if not ADMIN_PASSWORD or not hmac.compare_digest(current_password, ADMIN_PASSWORD):
        json_error(401, "Current password is invalid")
    if not new_password:
        json_error(400, "new_password is required")
    password_path = os.path.abspath(ADMIN_PASSWORD_FILE)
    os.makedirs(os.path.dirname(password_path), exist_ok=True)
    temporary_path = password_path + ".tmp"
    with open(temporary_path, "w", encoding="utf-8") as password_file:
        password_file.write(new_password)
    os.chmod(temporary_path, 0o600)
    os.replace(temporary_path, password_path)
    ADMIN_PASSWORD = new_password
    return {"message": "Password updated successfully"}


@app.post("/auth/register")
async def dashboard_register():
    json_error(405, "Administrator registration is disabled")


@app.post("/auth/onboarding-complete")
def dashboard_onboarding_complete(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    return {"ok": True}


@app.get("/v1/memories/")
def search_memories(
    request: Request,
    app_id: str = "",
    user_id: str = "",
    query: str = "",
    limit: int = 10,
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    if app_id != "ami2":
        json_error(400, "unsupported app_id")
    group_id, _ = authorize_scope(user_id, x_ami_mailbox, authorization)
    limit = max(1, min(50, limit))
    with memory_lock:
        if query.strip():
            result = memory.search(query.strip(), filters={"user_id": "group:" + group_id}, top_k=limit)
        else:
            result = {"results": scoped_records(group_id)[:limit]}
    return result


@app.get("/v1/requests/")
def list_requests(
    app_id: str = "",
    user_id: str = "",
    limit: int = 200,
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    if app_id != "ami2":
        json_error(400, "unsupported app_id")
    group_id, _ = authorize_scope(user_id, x_ami_mailbox, authorization)
    return {"results": scoped_request_records(group_id)[:max(1, min(1000, limit))]}


@app.post("/v1/requests/")
async def add_request(
    request: Request,
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    body = await request.json()
    if body.get("app_id") != "ami2":
        json_error(400, "unsupported app_id")
    group_id, _ = authorize_scope(str(body.get("user_id", "")), x_ami_mailbox, authorization)
    message_id = str(body.get("messageId", "")).strip()
    task_id = str(body.get("taskId", "")).strip()
    if not message_id or not task_id:
        json_error(400, "messageId and taskId are required")
    request_id = "aamp:" + hashlib.sha256((group_id + ":" + message_id).encode("utf-8")).hexdigest()
    occurred_at = str(body.get("occurredAt", "")).strip() or datetime.now(timezone.utc).isoformat()
    record = {
        "id": request_id,
        "created_at": occurred_at,
        "method": "AAMP",
        "path": "/aamp/tasks/" + task_id,
        "status_code": 200,
        "latency_ms": 0,
        "auth_type": "mailbox",
        "group_id": group_id,
        "user_id": "group:" + group_id,
        "message_id": message_id,
        "task_id": task_id,
        "intent": str(body.get("intent", "task.message")),
        "from": str(body.get("from", "")),
        "to": str(body.get("to", "")),
        "title": str(body.get("title", "")),
        "bodyText": str(body.get("bodyText", "")),
        "output": str(body.get("output", "")),
        "question": str(body.get("question", "")),
        "blockedReason": str(body.get("blockedReason", "")),
        "channel_id": str(body.get("channelId", "")),
        "session_id": str(body.get("sessionId", "")),
    }
    # Check and append under one lock so retries and concurrent duplicate
    # deliveries remain idempotent in the durable Requests log.
    with request_log_lock:
        existing = next((item for item in request_log if item.get("id") == request_id), None)
        if existing is not None:
            return existing
        request_log.appendleft(record)
        try:
            with open(REQUEST_LOG_FILE, "a", encoding="utf-8") as request_file:
                request_file.write(json.dumps(record, ensure_ascii=False) + "\n")
        except OSError:
            # Request logging must never block a memory write or an AAMP request.
            pass
        return record


@app.get("/v1/entities/")
def list_entities(
    app_id: str = "",
    user_id: str = "",
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    if app_id != "ami2":
        json_error(400, "unsupported app_id")
    group_id, _ = authorize_scope(user_id, x_ami_mailbox, authorization)
    return {"results": entities_for_records(scoped_records(group_id))}


@app.post("/v1/memories/")
async def add_memory(
    request: Request,
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    body = await request.json()
    if body.get("app_id") != "ami2":
        json_error(400, "unsupported app_id")
    group_id, _ = authorize_scope(str(body.get("user_id", "")), x_ami_mailbox, authorization)
    messages = body.get("messages")
    if not messages:
        json_error(400, "messages are required")
    metadata = body.get("metadata") if isinstance(body.get("metadata"), dict) else {}
    metadata = {**metadata, "groupId": group_id}
    with memory_lock:
        return memory.add(messages, user_id="group:" + group_id, metadata=metadata, infer=False)


@app.put("/v1/memories/{memory_id}/")
async def update_memory(
    memory_id: str,
    request: Request,
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    body = await request.json()
    group_id, _ = authorize_scope(str(body.get("user_id", "")), x_ami_mailbox, authorization)
    if not find_scoped_memory(group_id, memory_id):
        json_error(404, "memory not found in this group")
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        json_error(400, "text is required")
    with memory_lock:
        return memory.update(memory_id, text=text.strip(), metadata={"groupId": group_id})


@app.delete("/v1/memories/{memory_id}/")
async def delete_memory(
    memory_id: str,
    request: Request,
    x_ami_mailbox: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    body = await request.json()
    group_id, _ = authorize_scope(str(body.get("user_id", "")), x_ami_mailbox, authorization)
    if not find_scoped_memory(group_id, memory_id):
        json_error(404, "memory not found in this group")
    with memory_lock:
        return memory.delete(memory_id)


def all_records() -> list[dict[str, Any]]:
    # Use Mem0's public read path for every verified group.  The Qdrant
    # adapter's ``list`` return shape differs between Mem0 versions (and can
    # be a tuple of page rows), which previously made the native Dashboard
    # show blank memories even though the group-scoped API worked.  Group
    # membership is already the source of truth for this deployment, so the
    # admin view can aggregate the same normalized records without touching
    # the vector-store internals.
    records: list[dict[str, Any]] = []
    for group in load_groups():
        group_id = str(group.get("id", "")).strip()
        if group_id:
            records.extend(scoped_records(group_id))
    return records


@app.get("/memories")
def dashboard_list_memories(
    user_id: str | None = None,
    top_k: int = 1000,
    authorization: str | None = Header(default=None),
):
    require_dashboard_admin(authorization)
    top_k = max(0, min(1000, top_k))
    if user_id:
        group_id = group_from_scope(user_id)
        records = scoped_records(group_id)
    else:
        records = all_records()
    return {"results": records[:top_k] if top_k else []}


@app.get("/memories/{memory_id}")
def dashboard_get_memory(memory_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    with memory_lock:
        return memory.get(memory_id)


@app.put("/memories/{memory_id}")
async def dashboard_update_memory(memory_id: str, request: Request, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    body = await request.json()
    text = body.get("text")
    if not isinstance(text, str) or not text.strip():
        json_error(400, "text is required")
    with memory_lock:
        return memory.update(memory_id, data=text.strip(), metadata=body.get("metadata"))


@app.delete("/memories/{memory_id}")
def dashboard_delete_memory(memory_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    with memory_lock:
        return {"message": "Memory deleted successfully", "result": memory.delete(memory_id)}


@app.get("/memories/{memory_id}/history")
def dashboard_memory_history(memory_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    with memory_lock:
        return memory.history(memory_id=memory_id)


@app.post("/search")
async def dashboard_search(request: Request, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    body = await request.json()
    query = body.get("query")
    if not isinstance(query, str) or not query.strip():
        json_error(400, "query is required")
    filters = body.get("filters") if isinstance(body.get("filters"), dict) else {}
    top_k = int(body.get("top_k", 10))
    with memory_lock:
        return memory.search(query.strip(), filters=filters, top_k=max(1, min(50, top_k)))


@app.get("/configure")
def dashboard_configuration(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    return {"group_scope": "Stalwart Group", "storage": "Mem0 local bridge", "dashboard": "native adapter"}


@app.get("/configure/providers")
def dashboard_providers(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    return {"llm": ["local-disabled"], "embedder": ["local-hash"]}


@app.get("/requests")
def dashboard_requests(limit: int = 200, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    # The official dashboard expects a list.  The log is bounded to recent
    # service requests and contains no request bodies, credentials, or tokens.
    count = max(1, min(200, limit))
    with request_log_lock:
        return list(request_log)[:count]


def entities_for_records(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[tuple[str, str], dict[str, Any]] = {}
    for record in records:
        updated_at = record.get("updated_at") or record.get("created_at")
        for field, entity_type in (("user_id", "user"), ("agent_id", "agent"), ("run_id", "run")):
            value = record.get(field)
            if value is None or str(value).strip() == "":
                continue
            key = (entity_type, str(value))
            entity = grouped.get(key)
            if entity is None:
                entity = {
                    "type": entity_type,
                    "id": str(value),
                    "total_memories": 0,
                    "updated_at": updated_at,
                }
                grouped[key] = entity
            entity["total_memories"] += 1
            if updated_at and (not entity.get("updated_at") or str(updated_at) > str(entity["updated_at"])):
                entity["updated_at"] = updated_at
    return sorted(grouped.values(), key=lambda item: (str(item["type"]), str(item["id"])))


def dashboard_entities() -> list[dict[str, Any]]:
    return entities_for_records(all_records())


@app.get("/entities")
def dashboard_list_entities(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    return dashboard_entities()


@app.delete("/entities/{entity_type}/{entity_id}")
def dashboard_delete_entity(entity_type: str, entity_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    field_by_type = {"user": "user_id", "agent": "agent_id", "run": "run_id"}
    field = field_by_type.get(entity_type)
    if field is None:
        json_error(400, "unsupported entity type")
    matching = [record for record in all_records() if str(record.get(field, "")) == entity_id]
    deleted = 0
    with memory_lock:
        for record in matching:
            memory_id = record.get("id")
            if memory_id is None:
                continue
            memory.delete(str(memory_id))
            deleted += 1
    return {"message": "Entity deleted successfully", "deleted_memories": deleted}


@app.get("/api-keys")
def dashboard_list_api_keys(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    # This deployment authenticates the native dashboard with its password;
    # API keys are intentionally not exposed as a second admin login path.
    return []


@app.post("/api-keys")
def dashboard_create_api_key(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    json_error(405, "API key management is disabled; use administrator password login")


@app.delete("/api-keys/{key_id}")
def dashboard_revoke_api_key(key_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    json_error(404, "API key not found")


@app.get("/admin/groups")
def admin_list_groups(authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    result: list[dict[str, Any]] = []
    for group in load_groups():
        group_id = str(group.get("id", ""))
        if not group_id:
            continue
        result.append({
            "id": group_id,
            "name": group.get("name", group_id),
            "members": group.get("members", []),
            "memory_count": len(scoped_records(group_id)),
        })
    return result


@app.get("/admin/groups/{group_id}/memories")
def admin_list_group(group_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    return {"groupId": group_id, "memories": scoped_records(group_id)}


@app.delete("/admin/groups/{group_id}/memories/{memory_id}")
def admin_delete_group_memory(group_id: str, memory_id: str, authorization: str | None = Header(default=None)):
    require_dashboard_admin(authorization)
    if not find_scoped_memory(group_id, memory_id):
        json_error(404, "memory not found in this group")
    with memory_lock:
        return memory.delete(memory_id)

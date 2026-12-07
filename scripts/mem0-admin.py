#!/usr/bin/env python3
"""Local Mem0 administrator client; it never prints the API key."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import urllib.request
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path


def request(base: str, key: str, path: str, method: str = "GET"):
    req = urllib.request.Request(base.rstrip("/") + path, method=method, headers={"authorization": "Bearer " + key, "accept": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as response:
        return json.loads(response.read().decode("utf-8")) if response.status != 204 else {"ok": True}


parser = argparse.ArgumentParser(description="Manage the local Aimi Mem0 service")
parser.add_argument("--url", default=os.environ.get("MEM0_URL", "http://127.0.0.1:8766"))
parser.add_argument("--key", default=os.environ.get("MEM0_ADMIN_API_KEY"))
sub = parser.add_subparsers(dest="command", required=True)
sub.add_parser("status")
groups = sub.add_parser("list")
groups.add_argument("group_id")
delete = sub.add_parser("delete")
delete.add_argument("group_id")
delete.add_argument("memory_id")
backup = sub.add_parser("backup")
backup.add_argument("destination")
args = parser.parse_args()

if args.command == "backup":
    data_dir = Path(os.environ.get("MEM0_DATA_DIR", ""))
    if not data_dir.is_dir():
        raise SystemExit("MEM0_DATA_DIR is not configured or does not exist")
    destination = Path(args.destination).expanduser().resolve()
    destination.mkdir(parents=True, exist_ok=True)
    target = destination / ("mem0-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ"))
    shutil.copytree(data_dir, target)
    print(json.dumps({"backup": str(target), "status": "ok"}, ensure_ascii=False, indent=2))
    raise SystemExit(0)

if not args.key:
    raise SystemExit("MEM0_ADMIN_API_KEY is required")
if args.command == "status":
    print(json.dumps(request(args.url, args.key, "/health"), ensure_ascii=False, indent=2))
elif args.command == "list":
    print(json.dumps(request(args.url, args.key, "/admin/groups/" + urllib.parse.quote(args.group_id, safe="" ) + "/memories"), ensure_ascii=False, indent=2))
elif args.command == "delete":
    print(json.dumps(request(args.url, args.key, "/admin/groups/" + urllib.parse.quote(args.group_id, safe="") + "/memories/" + urllib.parse.quote(args.memory_id, safe=""), method="DELETE"), ensure_ascii=False, indent=2))

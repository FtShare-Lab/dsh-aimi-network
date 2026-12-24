window.__ModuleLoader__.load({
	id: "@rockyft/dsh-aamp-ui",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		require("@deepseek-ai/dsh-client-store");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/client/AampBody.module.css
		var AampBody_module_default = {
			"activityDate": "w_QmIa_activityDate",
			"activityItem": "w_QmIa_activityItem",
			"activityList": "w_QmIa_activityList",
			"activityPeer": "w_QmIa_activityPeer",
			"activityTitle": "w_QmIa_activityTitle",
			"allowlistAdd": "w_QmIa_allowlistAdd",
			"allowlistItem": "w_QmIa_allowlistItem",
			"allowlistItems": "w_QmIa_allowlistItems",
			"allowlistPanel": "w_QmIa_allowlistPanel",
			"approvalActions": "w_QmIa_approvalActions",
			"approvalBody": "w_QmIa_approvalBody",
			"approvalDetails": "w_QmIa_approvalDetails",
			"approvalDialog": "w_QmIa_approvalDialog",
			"approvalHeader": "w_QmIa_approvalHeader",
			"approvalOverlay": "w_QmIa_approvalOverlay",
			"attachment": "w_QmIa_attachment",
			"attachmentInput": "w_QmIa_attachmentInput",
			"attachmentName": "w_QmIa_attachmentName",
			"attachments": "w_QmIa_attachments",
			"attachmentsTitle": "w_QmIa_attachmentsTitle",
			"avatar": "w_QmIa_avatar",
			"avatarLarge": "w_QmIa_avatarLarge",
			"brand": "w_QmIa_brand",
			"brandAddress": "w_QmIa_brandAddress",
			"brandCopy": "w_QmIa_brandCopy",
			"brandGroup": "w_QmIa_brandGroup",
			"brandMark": "w_QmIa_brandMark",
			"brandModel": "w_QmIa_brandModel",
			"brandName": "w_QmIa_brandName",
			"brandTitleRow": "w_QmIa_brandTitleRow",
			"composeCard": "w_QmIa_composeCard",
			"composeHeader": "w_QmIa_composeHeader",
			"composePage": "w_QmIa_composePage",
			"composer": "w_QmIa_composer",
			"composerActions": "w_QmIa_composerActions",
			"composerTitle": "w_QmIa_composerTitle",
			"connection": "w_QmIa_connection",
			"connection_connected": "w_QmIa_connection_connected",
			"connection_connecting": "w_QmIa_connection_connecting",
			"connection_disconnected": "w_QmIa_connection_disconnected",
			"connection_error": "w_QmIa_connection_error",
			"connectionDot": "w_QmIa_connectionDot",
			"contactAdd": "w_QmIa_contactAdd",
			"contactList": "w_QmIa_contactList",
			"contactRow": "w_QmIa_contactRow",
			"contactsPage": "w_QmIa_contactsPage",
			"contactsSection": "w_QmIa_contactsSection",
			"content": "w_QmIa_content",
			"detail": "w_QmIa_detail",
			"detailActions": "w_QmIa_detailActions",
			"detailHeader": "w_QmIa_detailHeader",
			"detailHint": "w_QmIa_detailHint",
			"detailIdentity": "w_QmIa_detailIdentity",
			"detailMeta": "w_QmIa_detailMeta",
			"detailSummary": "w_QmIa_detailSummary",
			"detailTitle": "w_QmIa_detailTitle",
			"directoryCandidate": "w_QmIa_directoryCandidate",
			"directoryCandidates": "w_QmIa_directoryCandidates",
			"empty": "w_QmIa_empty",
			"emptyDetail": "w_QmIa_emptyDetail",
			"errorNotice": "w_QmIa_errorNotice",
			"folderItem": "w_QmIa_folderItem",
			"folderItemActive": "w_QmIa_folderItemActive",
			"formActions": "w_QmIa_formActions",
			"groupActions": "w_QmIa_groupActions",
			"groupCard": "w_QmIa_groupCard",
			"groupCardHeader": "w_QmIa_groupCardHeader",
			"groupExpanded": "w_QmIa_groupExpanded",
			"groupId": "w_QmIa_groupId",
			"groupList": "w_QmIa_groupList",
			"groupMeta": "w_QmIa_groupMeta",
			"groupToggle": "w_QmIa_groupToggle",
			"input": "w_QmIa_input",
			"inviteCard": "w_QmIa_inviteCard",
			"label": "w_QmIa_label",
			"list": "w_QmIa_list",
			"mailbox": "w_QmIa_mailbox",
			"mailboxMain": "w_QmIa_mailboxMain",
			"mailboxToolbar": "w_QmIa_mailboxToolbar",
			"memberList": "w_QmIa_memberList",
			"memberRow": "w_QmIa_memberRow",
			"message": "w_QmIa_message",
			"messageArrow": "w_QmIa_messageArrow",
			"messageBody": "w_QmIa_messageBody",
			"messageDate": "w_QmIa_messageDate",
			"messageDot": "w_QmIa_messageDot",
			"messageHeader": "w_QmIa_messageHeader",
			"messageIntent": "w_QmIa_messageIntent",
			"messageKind": "w_QmIa_messageKind",
			"messageParticipants": "w_QmIa_messageParticipants",
			"messagePreview": "w_QmIa_messagePreview",
			"messageReply": "w_QmIa_messageReply",
			"messageSource": "w_QmIa_messageSource",
			"messageSummary": "w_QmIa_messageSummary",
			"metaDisclosure": "w_QmIa_metaDisclosure",
			"metricCard": "w_QmIa_metricCard",
			"metricGrid": "w_QmIa_metricGrid",
			"metricHint": "w_QmIa_metricHint",
			"metricLabel": "w_QmIa_metricLabel",
			"navCount": "w_QmIa_navCount",
			"navigation": "w_QmIa_navigation",
			"navigationGroup": "w_QmIa_navigationGroup",
			"navigationTitle": "w_QmIa_navigationTitle",
			"notice": "w_QmIa_notice",
			"noticeWarn": "w_QmIa_noticeWarn",
			"observationGrid": "w_QmIa_observationGrid",
			"observationLabel": "w_QmIa_observationLabel",
			"pageTitle": "w_QmIa_pageTitle",
			"panelTitle": "w_QmIa_panelTitle",
			"permissionSelect": "w_QmIa_permissionSelect",
			"profileActions": "w_QmIa_profileActions",
			"profileEditor": "w_QmIa_profileEditor",
			"projectCopy": "w_QmIa_projectCopy",
			"projectLine": "w_QmIa_projectLine",
			"projectList": "w_QmIa_projectList",
			"projectStatus": "w_QmIa_projectStatus",
			"projectStatus_completed": "w_QmIa_projectStatus_completed",
			"projectStatus_delivered": "w_QmIa_projectStatus_delivered",
			"projectStatus_failed": "w_QmIa_projectStatus_failed",
			"projectStatus_help_needed": "w_QmIa_projectStatus_help_needed",
			"projectStatus_pending": "w_QmIa_projectStatus_pending",
			"projectStatus_rejected": "w_QmIa_projectStatus_rejected",
			"rangeRow": "w_QmIa_rangeRow",
			"replyState": "w_QmIa_replyState",
			"replyStateDot": "w_QmIa_replyStateDot",
			"replyTextarea": "w_QmIa_replyTextarea",
			"root": "w_QmIa_root",
			"scheduleCard": "w_QmIa_scheduleCard",
			"scheduleCardActions": "w_QmIa_scheduleCardActions",
			"scheduleCardHeader": "w_QmIa_scheduleCardHeader",
			"scheduleCardMeta": "w_QmIa_scheduleCardMeta",
			"scheduleCardTitle": "w_QmIa_scheduleCardTitle",
			"scheduleEditor": "w_QmIa_scheduleEditor",
			"scheduleEditorTitle": "w_QmIa_scheduleEditorTitle",
			"scheduleEnabled": "w_QmIa_scheduleEnabled",
			"scheduleHeaderActions": "w_QmIa_scheduleHeaderActions",
			"scheduleList": "w_QmIa_scheduleList",
			"schedulePanel": "w_QmIa_schedulePanel",
			"searchInput": "w_QmIa_searchInput",
			"sectionHeader": "w_QmIa_sectionHeader",
			"sessionCell": "w_QmIa_sessionCell",
			"settingsActions": "w_QmIa_settingsActions",
			"settingsAdvanced": "w_QmIa_settingsAdvanced",
			"settingsButton": "w_QmIa_settingsButton",
			"settingsField": "w_QmIa_settingsField",
			"settingsFieldWide": "w_QmIa_settingsFieldWide",
			"settingsForm": "w_QmIa_settingsForm",
			"settingsGrid": "w_QmIa_settingsGrid",
			"settingsHeader": "w_QmIa_settingsHeader",
			"settingsPanel": "w_QmIa_settingsPanel",
			"setupActions": "w_QmIa_setupActions",
			"setupDialog": "w_QmIa_setupDialog",
			"setupHeader": "w_QmIa_setupHeader",
			"setupOverlay": "w_QmIa_setupOverlay",
			"setupText": "w_QmIa_setupText",
			"statusItem": "w_QmIa_statusItem",
			"statusItemActive": "w_QmIa_statusItemActive",
			"subtle": "w_QmIa_subtle",
			"task": "w_QmIa_task",
			"taskActions": "w_QmIa_taskActions",
			"taskDate": "w_QmIa_taskDate",
			"taskHeader": "w_QmIa_taskHeader",
			"taskIdentity": "w_QmIa_taskIdentity",
			"taskPeer": "w_QmIa_taskPeer",
			"taskPreview": "w_QmIa_taskPreview",
			"taskSelected": "w_QmIa_taskSelected",
			"taskSubject": "w_QmIa_taskSubject",
			"textarea": "w_QmIa_textarea",
			"timeline": "w_QmIa_timeline",
			"toolbarActions": "w_QmIa_toolbarActions",
			"topbar": "w_QmIa_topbar",
			"topbarActions": "w_QmIa_topbarActions",
			"uiButton": "w_QmIa_uiButton",
			"uiButtonPrimary": "w_QmIa_uiButtonPrimary",
			"uiButtonSmall": "w_QmIa_uiButtonSmall",
			"uiTag": "w_QmIa_uiTag",
			"uiTag_danger": "w_QmIa_uiTag_danger",
			"uiTag_info": "w_QmIa_uiTag_info",
			"uiTag_neutral": "w_QmIa_uiTag_neutral",
			"uiTag_success": "w_QmIa_uiTag_success",
			"uiTag_warning": "w_QmIa_uiTag_warning",
			"workbench": "w_QmIa_workbench",
			"workbenchGrid": "w_QmIa_workbenchGrid",
			"workbenchHeader": "w_QmIa_workbenchHeader",
			"workbenchPanel": "w_QmIa_workbenchPanel",
			"workbenchTab": "w_QmIa_workbenchTab",
			"workbenchTabActive": "w_QmIa_workbenchTabActive",
			"workbenchTabs": "w_QmIa_workbenchTabs",
			"workbenchUpdated": "w_QmIa_workbenchUpdated",
			"workspaceControl": "w_QmIa_workspaceControl",
			"workspaceHeaderSelect": "w_QmIa_workspaceHeaderSelect",
			"workspaceSelect": "w_QmIa_workspaceSelect"
		};
		// src/client/ui-primitives.tsx
		function Button({ variant = "default", size = "md", icon, className, children, ...props }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				...props,
				className: [
					AampBody_module_default.uiButton,
					variant === "primary" ? AampBody_module_default.uiButtonPrimary : "",
					size === "sm" ? AampBody_module_default.uiButtonSmall : "",
					className ?? ""
				].filter(Boolean).join(" "),
				children: [icon, children]
			});
		}
		function Icon({ size = 16, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				"aria-hidden": "true",
				style: {
					display: "inline-flex",
					width: size,
					height: size,
					alignItems: "center",
					justifyContent: "center",
					lineHeight: 1
				},
				children
			});
		}
		const IconCheckCircleOutlineRegular = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
			...props,
			children: "✓"
		});
		const IconChecklistOutlineRegular = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
			...props,
			children: "☷"
		});
		const IconClockOutlineRegular = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
			...props,
			children: "◷"
		});
		const IconPlusOutlineRegular = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
			...props,
			children: "＋"
		});
		const IconRefreshOutlineRegular = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
			...props,
			children: "↻"
		});
		const IconSendOutlineRegular = (props) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, {
			...props,
			children: "➤"
		});
		function Tag({ tone = "neutral", children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: `${AampBody_module_default.uiTag} ${AampBody_module_default[`uiTag_${tone}`]}`,
				children
			});
		}
		// src/client/AampBody.tsx
		async function api(path, init) {
			const url = typeof document === "undefined" ? path : new URL(path.replace(/^\/+/, ""), document.baseURI).toString();
			const response = await fetch(url, {
				credentials: "same-origin",
				...init,
				headers: {
					"content-type": "application/json",
					...init?.headers ?? {}
				}
			});
			if (!response.ok) {
				const body = await response.text();
				let detail = body;
				try {
					detail = JSON.parse(body).error ?? body;
				} catch {}
				throw new Error(`HTTP ${response.status}: ${detail || response.statusText}`);
			}
			return response.json();
		}
		function formatTimestamp(value) {
			const date = new Date(value);
			return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
		}
		function timestampValue(value) {
			const parsed = Date.parse(value);
			return Number.isFinite(parsed) ? parsed : 0;
		}
		function compareTimestampDescending(left, right) {
			const difference = timestampValue(right) - timestampValue(left);
			return difference !== 0 ? difference : right.localeCompare(left);
		}
		function messageText(message) {
			return message.output ?? message.bodyText ?? message.question ?? message.blockedReason ?? message.error ?? "";
		}
		function messagePreview(text, limit = 50) {
			const compact = text.replace(/\s+/g, " ").trim();
			return compact.length > limit ? `${compact.slice(0, limit).trimEnd()}…` : compact;
		}
		async function copyToClipboard(value) {
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(value);
				return;
			}
			const input = document.createElement("textarea");
			input.value = value;
			input.style.position = "fixed";
			input.style.opacity = "0";
			document.body.appendChild(input);
			input.select();
			document.execCommand("copy");
			input.remove();
		}
		function hasMessageText(message) {
			return message.intent === "mail.message" || Boolean(message.attachments?.length) || messageText(message).trim() !== "";
		}
		function peerInitial(peer) {
			return peer.trim().charAt(0).toUpperCase() || "?";
		}
		function taskFolders(task) {
			return task.folders?.length ? task.folders : [task.direction === "inbound" ? "inbox" : "outbox"];
		}
		function messageFolder(message) {
			return message.mailbox ?? (message.direction === "inbound" ? "inbox" : "outbox");
		}
		function taskMessages(task, folder) {
			return task.messages.filter((message) => messageFolder(message) === folder && message.intent !== "task.ack");
		}
		function isTimelineMessage(message) {
			return message.intent !== "task.ack";
		}
		function channelStatus(tasks) {
			return [...tasks].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0]?.status ?? "pending";
		}
		function buildChannels(tasks, folder) {
			const grouped = /* @__PURE__ */ new Map();
			for (const task of tasks) {
				if (!taskFolders(task).includes(folder)) continue;
				const current = grouped.get(task.channelId);
				if (current) {
					current.tasks.push(task);
					for (const candidate of taskFolders(task)) if (!current.folders.includes(candidate)) current.folders.push(candidate);
					if (timestampValue(task.lastMessageAt) > timestampValue(current.lastMessageAt)) {
						current.lastMessageAt = task.lastMessageAt;
						if (task.sessionId !== void 0) current.sessionId = task.sessionId;
						if (task.workspacePath !== void 0) current.workspacePath = task.workspacePath;
						if (task.sessionState !== void 0) current.sessionState = task.sessionState;
					}
					current.status = channelStatus(current.tasks);
					continue;
				}
				grouped.set(task.channelId, {
					channelId: task.channelId,
					title: task.channelTitle ?? task.title,
					peer: task.peer,
					direction: task.direction,
					folders: [...taskFolders(task)],
					status: task.status,
					...task.sessionId ? { sessionId: task.sessionId } : {},
					...task.workspacePath ? { workspacePath: task.workspacePath } : {},
					...task.sessionState ? { sessionState: task.sessionState } : {},
					lastMessageAt: task.lastMessageAt,
					tasks: [task]
				});
			}
			return [...grouped.values()].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt));
		}
		function buildWorkbenchChannels(tasks) {
			const merged = /* @__PURE__ */ new Map();
			for (const channel of [...buildChannels(tasks, "inbox"), ...buildChannels(tasks, "outbox")]) {
				const existing = merged.get(channel.channelId);
				if (existing === void 0) {
					merged.set(channel.channelId, {
						...channel,
						folders: [...channel.folders],
						tasks: [...channel.tasks]
					});
					continue;
				}
				for (const folder of channel.folders) if (!existing.folders.includes(folder)) existing.folders.push(folder);
				const taskIds = new Set(existing.tasks.map((task) => task.taskId));
				for (const task of channel.tasks) if (!taskIds.has(task.taskId)) existing.tasks.push(task);
				existing.lastMessageAt = timestampValue(channel.lastMessageAt) > timestampValue(existing.lastMessageAt) ? channel.lastMessageAt : existing.lastMessageAt;
				existing.status = channelStatus(existing.tasks);
			}
			return [...merged.values()].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt));
		}
		function channelMatchesSearch(channel, folder, query) {
			const normalized = query.trim().toLocaleLowerCase();
			if (!normalized) return true;
			const messages = channel.tasks.flatMap((task) => folder === "inbox" ? task.messages : taskMessages(task, "outbox"));
			return [
				channel.channelId,
				channel.title,
				channel.peer,
				...messages.flatMap((message) => [
					message.from,
					message.to,
					messageText(message)
				])
			].join("\n").toLocaleLowerCase().includes(normalized);
		}
		function statusTone(status) {
			if (status === "connected" || status === "completed") return "success";
			if (status === "delivered") return "info";
			if (status === "pending" || status === "connecting" || status === "help_needed") return "warning";
			if (status === "failed" || status === "rejected" || status === "error" || status === "disconnected") return "danger";
			return "neutral";
		}
		function statusLabel(status, t) {
			return t(status);
		}
		function capabilityLabel(value, t) {
			return value ? t("available") : t("unavailable");
		}
		function intentLabel(intent, t) {
			if (intent === "task.dispatch") return t("taskMessage");
			if (intent === "task.result") return t("resultMessage");
			if (intent === "task.ack") return t("ackMessage");
			if (intent === "task.help_needed") return t("helpMessage");
			if (intent === "mail.message") return t("mailMessage");
			return t("collaborationMessage");
		}
		function sessionStateLabel(state, t) {
			if (state === "running") return t("running");
			if (state === "idle") return t("idle");
			if (state === "stored") return t("stored");
			return t("missing");
		}
		function WorkspaceSelect({ t, workspaces, value, onChange }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				className: AampBody_module_default.workspaceControl,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("workspace") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
					className: AampBody_module_default.workspaceSelect,
					value: value ?? "",
					onChange: (event) => {
						onChange(event.target.value);
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: "",
						children: t("workspaceDefault")
					}), workspaces.map((workspace) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: workspace.path,
						children: workspace.title
					}, workspace.id))]
				})]
			});
		}
		function parseRecipients(value) {
			return [...new Set(value.split(/[;,\n]/).map((recipient) => recipient.trim().toLowerCase()).filter(Boolean))];
		}
		function attachmentPaths(value) {
			return value.split(/\r?\n/).map((path) => path.trim()).filter(Boolean);
		}
		function NewTask({ t, initial, workspaces, onCancel, onSent, onPending }) {
			const initialWorkspacePath = initial?.workspacePath;
			const [draft, setDraft] = (0, react.useState)(() => ({
				to: initial?.to ?? "",
				title: initial?.title ?? "",
				bodyText: initial?.bodyText ?? "",
				attachmentPaths: initial?.attachmentPaths ?? "",
				...initialWorkspacePath !== void 0 ? { workspacePath: initialWorkspacePath } : {}
			}));
			const [error, setError] = (0, react.useState)();
			const [directory, setDirectory] = (0, react.useState)([]);
			const [groups, setGroups] = (0, react.useState)([]);
			(0, react.useEffect)(() => {
				api("/api/ami/aamp/directory", { cache: "no-store" }).then((value) => {
					setDirectory(value.agents);
				}).catch(() => {});
			}, []);
			(0, react.useEffect)(() => {
				api("/api/ami/aamp/groups", { cache: "no-store" }).then((value) => {
					setGroups(value.groups);
				}).catch(() => {});
			}, []);
			const typedRecipients = parseRecipients(draft.to);
			const prefix = typedRecipients.length === 1 && !/[;,\n]/.test(draft.to) ? typedRecipients[0] ?? "" : "";
			const candidates = prefix === "" ? [] : directory.filter((entry) => entry.email.toLowerCase().startsWith(prefix));
			const submit = async () => {
				if (typedRecipients.length === 0 || !draft.title.trim() || !draft.bodyText.trim()) {
					setError(t("required"));
					return;
				}
				try {
					const result = await api("/api/ami/aamp/tasks", {
						method: "POST",
						body: JSON.stringify({
							...draft,
							attachmentPaths: attachmentPaths(draft.attachmentPaths),
							to: typedRecipients[0],
							recipients: typedRecipients
						})
					});
					if (result.status === "pending-approval") onPending(result.request);
					else onSent();
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: AampBody_module_default.composePage,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: AampBody_module_default.composeHeader,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.pageTitle,
						children: t("newTask")
					}) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						onClick: onCancel,
						children: t("cancel")
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: AampBody_module_default.composeCard,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: AampBody_module_default.label,
							children: [
								t("target"),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: AampBody_module_default.input,
									autoFocus: true,
									value: draft.to,
									placeholder: t("targetPlaceholder"),
									onChange: (event) => {
										setDraft({
											...draft,
											to: event.target.value
										});
									}
								}),
								candidates.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: AampBody_module_default.directoryCandidates,
									children: candidates.slice(0, 8).map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										className: AampBody_module_default.directoryCandidate,
										type: "button",
										onClick: () => {
											const existing = parseRecipients(draft.to).filter((recipient) => recipient !== entry.email.toLowerCase());
											setDraft({
												...draft,
												to: [...existing, entry.email].join(", ")
											});
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: entry.email }), entry.summary && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: entry.summary })]
									}, entry.email))
								}),
								typedRecipients.length > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: AampBody_module_default.subtle,
									children: t("recipientCount")
								})
							]
						}),
						groups.filter((group) => group.state === "active").length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: AampBody_module_default.label,
							children: [t("groupRecipient"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								className: AampBody_module_default.input,
								value: draft.groupId ?? "",
								onChange: (event) => {
									const group = groups.find((item) => item.groupId === event.target.value);
									if (!group) {
										setDraft({
											...draft,
											groupId: void 0
										});
										return;
									}
									const members = group.members.filter((member) => member.status === "active").map((member) => member.email);
									setDraft({
										...draft,
										groupId: group.groupId,
										to: [.../* @__PURE__ */ new Set([...parseRecipients(draft.to), ...members])].join(", ")
									});
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "",
									children: t("groupRecipientPlaceholder")
								}), groups.filter((group) => group.state === "active").map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: group.groupId,
									children: group.name
								}, group.groupId))]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: AampBody_module_default.label,
							children: [t("title"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: AampBody_module_default.input,
								value: draft.title,
								onChange: (event) => {
									setDraft({
										...draft,
										title: event.target.value
									});
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: AampBody_module_default.label,
							children: [t("body"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
								className: AampBody_module_default.textarea,
								value: draft.bodyText,
								onChange: (event) => {
									setDraft({
										...draft,
										bodyText: event.target.value
									});
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: AampBody_module_default.label,
							children: [t("attachments"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
								className: AampBody_module_default.attachmentInput,
								placeholder: t("attachmentPathPlaceholder"),
								value: draft.attachmentPaths,
								onChange: (event) => {
									setDraft({
										...draft,
										attachmentPaths: event.target.value
									});
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(WorkspaceSelect, {
							t,
							workspaces,
							value: draft.workspacePath,
							onChange: (workspacePath) => {
								setDraft({
									...draft,
									workspacePath
								});
							}
						}),
						error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.notice,
							children: error
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.formActions,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								variant: "primary",
								icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconSendOutlineRegular, { size: 16 }),
								onClick: () => {
									submit();
								},
								children: t("send")
							})
						})
					]
				})]
			});
		}
		function ReplyComposer({ t, onSent }) {
			const [output, setOutput] = (0, react.useState)("");
			const [attachmentDraft, setAttachmentDraft] = (0, react.useState)("");
			const [error, setError] = (0, react.useState)();
			const [sending, setSending] = (0, react.useState)(false);
			const submit = async () => {
				if (!output.trim() || sending) return;
				setSending(true);
				setError(void 0);
				try {
					await onSent(output.trim(), attachmentPaths(attachmentDraft));
					setOutput("");
					setAttachmentDraft("");
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setSending(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: AampBody_module_default.composer,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.composerTitle,
						children: t("reply")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
						className: AampBody_module_default.replyTextarea,
						placeholder: t("replyPlaceholder"),
						value: output,
						onChange: (event) => {
							setOutput(event.target.value);
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
						className: AampBody_module_default.attachmentInput,
						placeholder: t("attachmentPathPlaceholder"),
						value: attachmentDraft,
						onChange: (event) => {
							setAttachmentDraft(event.target.value);
						}
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.errorNotice,
						children: error
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.composerActions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
							variant: "primary",
							icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconSendOutlineRegular, { size: 16 }),
							disabled: sending || !output.trim(),
							onClick: () => {
								submit();
							},
							children: sending ? t("sending") : t("submit")
						})
					})
				]
			});
		}
		function MessageCard({ message, isLatest, t }) {
			const folder = messageFolder(message);
			const isSuccessfulReply = folder === "outbox" && message.intent === "task.result" && message.replySource !== void 0 && message.status === "completed";
			const text = messageText(message) || "—";
			const [copiedPath, setCopiedPath] = (0, react.useState)();
			const copyPath = async (path) => {
				await copyToClipboard(path);
				setCopiedPath(path);
				window.setTimeout(() => {
					setCopiedPath((current) => current === path ? void 0 : current);
				}, 1200);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
				className: `${AampBody_module_default.message} ${isSuccessfulReply ? AampBody_module_default.messageReply : ""}`,
				open: isLatest,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", {
						className: AampBody_module_default.messageSummary,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.messageHeader,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.messageKind,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: AampBody_module_default.messageDot }),
										folder === "inbox" ? t("received") : t("sent"),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: AampBody_module_default.messageIntent,
											children: [intentLabel(message.intent, t), message.receiveOnly && " · " + t("contactReceive")]
										})
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("time", {
									className: AampBody_module_default.messageDate,
									dateTime: message.timestamp,
									children: formatTimestamp(message.timestamp)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.messageParticipants,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: message.from }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.messageArrow,
										children: "→"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: message.to })
								]
							}),
							!isLatest && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.messagePreview,
								children: messagePreview(text)
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.messageBody,
						children: text
					}),
					message.attachments?.length ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.attachments,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.attachmentsTitle,
							children: t("attachments")
						}), message.attachments.map((attachment, index) => attachment.localPath ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							className: AampBody_module_default.attachment,
							type: "button",
							title: attachment.localPath,
							onClick: () => {
								copyPath(attachment.localPath);
							},
							children: copiedPath === attachment.localPath ? t("attachmentCopied") : attachment.filename
						}, `${attachment.filename}-${index}`) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: AampBody_module_default.attachmentName,
							children: attachment.filename
						}, `${attachment.filename}-${index}`))]
					}) : null,
					message.replySource !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.messageSource,
						children: message.replySource === "agent" ? t("agentAutoReply") : t("userReplied")
					})
				]
			});
		}
		function ChannelDetail({ channel, folder, status, workspaces, t, onRefresh, onWorkspaceChange, onPending, openSession }) {
			const messages = channel.tasks.flatMap((task) => task.messages.map((message) => ({
				...message,
				taskId: task.taskId
			}))).filter((message) => isTimelineMessage(message) && (folder === "inbox" ? hasMessageText(message) : messageFolder(message) === "outbox" && hasMessageText(message))).sort((left, right) => compareTimestampDescending(left.timestamp, right.timestamp));
			const hasInbound = folder === "inbox";
			const allMessages = channel.tasks.flatMap((task) => task.messages).filter(isTimelineMessage);
			const latestInboundTask = [...channel.tasks].filter((task) => task.messages.some((message) => messageFolder(message) === "inbox")).sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0];
			const latestTask = [...channel.tasks].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt))[0];
			const localReply = allMessages.find((message) => message.mailbox === "outbox" && message.replySource !== void 0);
			const hasReceivedResult = allMessages.some((message) => message.mailbox === "inbox" && message.intent === "task.result");
			const canReply = hasInbound && latestInboundTask?.messages.some((message) => message.canReply) === true;
			const receiveOnly = hasInbound && latestInboundTask?.messages.find((message) => message.mailbox === "inbox")?.receiveOnly;
			const regularMail = latestTask?.messages.some((message) => message.intent === "mail.message");
			const replyState = receiveOnly ? t("contactReceive") : folder === "outbox" ? t("sent") : localReply?.replySource === "agent" ? t("agentAutoReply") : localReply?.replySource === "user" ? t("userReplied") : hasReceivedResult ? t("resultReceived") : regularMail ? t("mailMessage") : t("waitingForReply");
			const reply = async (output, attachmentPaths) => {
				if (!latestInboundTask) throw new Error(t("noInboundTask"));
				const result = await api(`/api/ami/aamp/tasks/${encodeURIComponent(latestInboundTask.taskId)}/reply`, {
					method: "POST",
					body: JSON.stringify({
						output,
						attachmentPaths
					})
				});
				if (result.status === "pending-approval") onPending(result.request);
				else await onRefresh();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
				className: AampBody_module_default.detail,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.detailHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.detailIdentity,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.avatarLarge,
								children: peerInitial(channel.peer)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.detailTitle,
								children: channel.title
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.detailMeta,
								children: hasInbound ? `${t("from")} ${channel.peer}` : `${t("to")} ${channel.peer}`
							})] })]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
							tone: statusTone(channel.status),
							children: statusLabel(channel.status, t)
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.detailSummary,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							folder === "inbox" ? t("inbox") : t("outbox"),
							" · ",
							channel.tasks.length,
							" ",
							t("tasksInChannel")
						] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: formatTimestamp(messages[0]?.timestamp ?? channel.lastMessageAt) })]
					}),
					!receiveOnly && !regularMail && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WorkspaceSelect, {
						t,
						workspaces,
						value: channel.workspacePath,
						onChange: (path) => {
							if (latestTask) onWorkspaceChange(latestTask.taskId, path);
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.replyState,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: AampBody_module_default.replyStateDot }), replyState]
					}),
					hasInbound && (canReply || !receiveOnly) && latestInboundTask && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReplyComposer, {
						t,
						onSent: reply
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.timeline,
						children: messages.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.empty,
							children: t("empty")
						}) : messages.map((message, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MessageCard, {
							message,
							isLatest: index === 0,
							t
						}, `${message.taskId}-${message.messageId}-${messageFolder(message)}`))
					}),
					!hasInbound && !regularMail && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.detailHint,
						children: t("waitingForReply")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: AampBody_module_default.metaDisclosure,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("agentObservation") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.observationGrid,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: AampBody_module_default.observationLabel,
									children: t("channelId")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: channel.channelId })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: AampBody_module_default.observationLabel,
									children: t("participants")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
									status?.email ?? "—",
									" · ",
									channel.peer
								] })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: AampBody_module_default.observationLabel,
									children: t("sessionState")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
									tone: channel.sessionState === "running" ? "info" : channel.sessionState === "missing" ? "danger" : "neutral",
									children: sessionStateLabel(channel.sessionState, t)
								})] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.sessionCell,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.observationLabel,
										children: t("session")
									}), channel.sessionId !== void 0 && openSession !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										size: "sm",
										onClick: () => {
											openSession(channel.sessionId);
										},
										children: t("openSession")
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("noSession") })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: AampBody_module_default.observationLabel,
									children: t("taskId")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: channel.tasks.map((task) => task.taskId).join(", ") })] })
							]
						})]
					})
				]
			});
		}
		function SendApprovalDialog({ t, request, onApprove, onReject }) {
			const [busy, setBusy] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)();
			const act = async (action) => {
				if (busy) return;
				setBusy(true);
				setError(void 0);
				try {
					await action();
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
					setBusy(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: AampBody_module_default.approvalOverlay,
				role: "presentation",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: AampBody_module_default.approvalDialog,
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": "aamp-send-approval-title",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.approvalHeader,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.pageTitle,
								id: "aamp-send-approval-title",
								children: t("sendApprovalTitle")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.subtle,
								children: [
									t("sendApprovalExpires"),
									" ",
									formatTimestamp(request.expiresAt)
								]
							})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								disabled: busy,
								onClick: () => {
									act(onReject);
								},
								children: t("close")
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.approvalDetails,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("sendApprovalFrom") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: request.from })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("sendApprovalTo") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: request.recipients.join(", ") })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("sendApprovalSubject") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: request.title })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("sendApprovalReason") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: request.reason })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.approvalBody,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("sendApprovalBody") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", { children: request.bodyText })]
								}),
								request.attachmentNames.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("sendApprovalAttachments") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: request.attachmentNames.join(", ") })] })
							]
						}),
						error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.errorNotice,
							children: error
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.approvalActions,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								disabled: busy,
								onClick: () => {
									act(onReject);
								},
								children: t("sendApprovalReject")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								variant: "primary",
								disabled: busy,
								onClick: () => {
									act(onApprove);
								},
								children: t("sendApprovalApprove")
							})]
						})
					]
				})
			});
		}
		function SetupDialog({ t, onClose }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: AampBody_module_default.setupOverlay,
				role: "presentation",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: AampBody_module_default.setupDialog,
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": "ami-aamp-setup-title",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.setupHeader,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.brandMark,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconChecklistOutlineRegular, { size: 20 })
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.pageTitle,
								id: "ami-aamp-setup-title",
								children: t("setupTitle")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.setupText,
								children: t("setupDescription")
							})] })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.setupText,
							children: t("setupSteps")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.setupActions,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								onClick: onClose,
								children: t("close")
							})
						})
					]
				})
			});
		}
		function SettingsPanel({ t, onClose, onSaved }) {
			const [settings, setSettings] = (0, react.useState)();
			const [email, setEmail] = (0, react.useState)("");
			const [approvalMode, setApprovalMode] = (0, react.useState)("none");
			const [initiativeLevel, setInitiativeLevel] = (0, react.useState)(2);
			const [inboundPermissionMode, setInboundPermissionMode] = (0, react.useState)("workspace");
			const [defaultReply, setDefaultReply] = (0, react.useState)("");
			const [mailProvider, setMailProvider] = (0, react.useState)("auto");
			const [mailReceiveProtocol, setMailReceiveProtocol] = (0, react.useState)("auto");
			const [password, setPassword] = (0, react.useState)("");
			const [workspacePath, setWorkspacePath] = (0, react.useState)("");
			const [baseUrl, setBaseUrl] = (0, react.useState)("");
			const [smtpHost, setSmtpHost] = (0, react.useState)("");
			const [smtpPort, setSmtpPort] = (0, react.useState)("");
			const [imapHost, setImapHost] = (0, react.useState)("");
			const [imapPort, setImapPort] = (0, react.useState)("993");
			const [imapSecure, setImapSecure] = (0, react.useState)(true);
			const [busy, setBusy] = (0, react.useState)(false);
			const [verification, setVerification] = (0, react.useState)("idle");
			const [error, setError] = (0, react.useState)();
			const approvalUpdate = (0, react.useRef)(Promise.resolve());
			const oauthAvailable = mailProvider === "gmail" || mailProvider === "auto" && /@(gmail\.com|googlemail\.com)$/i.test(email.trim());
			(0, react.useEffect)(() => {
				let active = true;
				api("/api/ami/aamp/settings", { cache: "no-store" }).then((next) => {
					if (!active) return;
					setSettings(next);
					setEmail(next.email);
					setApprovalMode(next.sendApprovalMode);
					setInitiativeLevel(next.agentInitiativeLevel);
					setInboundPermissionMode(next.inboundPermissionMode);
					setDefaultReply(next.defaultReply ?? "");
					setMailProvider(next.mailProvider);
					setMailReceiveProtocol(next.mailReceiveProtocol);
					setWorkspacePath(next.workspacePath);
					setBaseUrl(next.baseUrl);
					setSmtpHost(next.smtpHost);
					setSmtpPort(next.smtpPort === void 0 ? "" : String(next.smtpPort));
					setImapHost(next.imapHost);
					setImapPort(String(next.imapPort));
					setImapSecure(next.imapSecure);
				}).catch((caught) => {
					if (active) setError(caught instanceof Error ? caught.message : String(caught));
				});
				return () => {
					active = false;
				};
			}, []);
			const persist = async (validate, approvalModeOverride = approvalMode, inboundPermissionModeOverride = inboundPermissionMode, initiativeLevelOverride = initiativeLevel, defaultReplyOverride = defaultReply) => {
				const result = await api("/api/ami/aamp/settings", {
					method: "PUT",
					body: JSON.stringify({
						email,
						...password ? { password } : {},
						mailProvider,
						mailAuthMode: settings?.mailAuthMode ?? "auto",
						mailReceiveProtocol,
						baseUrl,
						smtpHost,
						smtpPort: smtpPort.trim() ? Number(smtpPort) : null,
						imapHost,
						imapPort: Number(imapPort),
						imapSecure,
						workspacePath,
						sendApprovalMode: approvalModeOverride,
						agentInitiativeLevel: initiativeLevelOverride,
						inboundPermissionMode: inboundPermissionModeOverride,
						defaultReply: defaultReplyOverride,
						...validate ? { validate: true } : {}
					})
				});
				setSettings(result);
				setPassword("");
				return result;
			};
			const submit = async () => {
				setBusy(true);
				setError(void 0);
				try {
					await persist(true);
					await onSaved();
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			const verifyMailbox = async () => {
				setBusy(true);
				setVerification("running");
				setError(void 0);
				try {
					await persist(true);
					await api("/api/ami/aamp/account/validate-current", { method: "POST" });
					await onSaved();
					setVerification("passed");
				} catch (caught) {
					setVerification("idle");
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			const changeApprovalMode = async (mode) => {
				const previousMode = approvalMode;
				setApprovalMode(mode);
				const update = approvalUpdate.current.catch(() => {}).then(async () => {
					await persist(false, mode);
					await onSaved();
				});
				approvalUpdate.current = update;
				try {
					await update;
				} catch (caught) {
					setApprovalMode(previousMode);
					setError(caught instanceof Error ? caught.message : String(caught));
				}
			};
			const changeInboundPermissionMode = async (mode) => {
				const previousMode = inboundPermissionMode;
				setInboundPermissionMode(mode);
				try {
					await persist(false, approvalMode, mode);
					await onSaved();
				} catch (caught) {
					setInboundPermissionMode(previousMode);
					setError(caught instanceof Error ? caught.message : String(caught));
				}
			};
			const changeInitiativeLevel = async (level) => {
				const previousLevel = initiativeLevel;
				setInitiativeLevel(level);
				try {
					await persist(false, approvalMode, inboundPermissionMode, level);
					await onSaved();
				} catch (caught) {
					setInitiativeLevel(previousLevel);
					setError(caught instanceof Error ? caught.message : String(caught));
				}
			};
			const authorizeOAuth = async () => {
				setBusy(true);
				setError(void 0);
				try {
					await persist(false);
					const redirectUri = new URL("/api/ami/aamp/oauth/callback", window.location.origin).toString();
					const response = await api("/api/ami/aamp/oauth/start", {
						method: "POST",
						body: JSON.stringify({ redirectUri })
					});
					if (window.open(response.url, "ami-aamp-oauth") === null) window.location.assign(response.url);
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: AampBody_module_default.settingsPanel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.settingsHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.pageTitle,
							children: t("settings")
						}) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
							size: "sm",
							onClick: onClose,
							children: t("close")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.settingsGrid,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("inboundPermissionMode"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									className: AampBody_module_default.input,
									value: inboundPermissionMode,
									onChange: (event) => {
										changeInboundPermissionMode(event.target.value);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "full",
											children: t("inboundPermissionFull")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "workspace",
											children: t("inboundPermissionWorkspace")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "approval",
											children: t("inboundPermissionApproval")
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("sendApprovalMode"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									className: AampBody_module_default.input,
									value: approvalMode,
									onChange: (event) => {
										changeApprovalMode(event.target.value);
									},
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "none",
										children: t("sendApprovalNone")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "all",
										children: t("sendApprovalAll")
									})]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: `${AampBody_module_default.label} ${AampBody_module_default.settingsFieldWide}`,
								children: [t("agentInitiative"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: AampBody_module_default.rangeRow,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										type: "range",
										min: "1",
										max: "3",
										step: "1",
										value: initiativeLevel,
										onChange: (event) => {
											changeInitiativeLevel(Number(event.target.value));
										}
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: initiativeLevel })]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: `${AampBody_module_default.label} ${AampBody_module_default.settingsFieldWide}`,
								children: [t("defaultReply"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: AampBody_module_default.textarea,
									value: defaultReply,
									placeholder: t("defaultReplyPlaceholder"),
									onChange: (event) => {
										setDefaultReply(event.target.value);
									}
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("email"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: AampBody_module_default.input,
									value: email,
									onChange: (event) => {
										setEmail(event.target.value);
									}
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("mailProvider"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									className: AampBody_module_default.input,
									value: mailProvider,
									onChange: (event) => {
										setMailProvider(event.target.value);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "auto",
											children: t("mailProviderAuto")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "gmail",
											children: t("mailProviderGmail")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "qq",
											children: t("mailProviderQq")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "wecom",
											children: t("mailProviderWecom")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "generic",
											children: t("mailProviderGeneric")
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("mailReceiveProtocol"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									className: AampBody_module_default.input,
									value: mailReceiveProtocol,
									onChange: (event) => {
										setMailReceiveProtocol(event.target.value);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "auto",
											children: t("mailReceiveAuto")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "jmap",
											children: t("mailReceiveJmap")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "imap",
											children: t("mailReceiveImap")
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("password"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: AampBody_module_default.input,
									type: "password",
									value: password,
									onChange: (event) => {
										setPassword(event.target.value);
									}
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("workspacePath"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: AampBody_module_default.input,
									value: workspacePath,
									placeholder: t("workspacePlaceholder"),
									onChange: (event) => {
										setWorkspacePath(event.target.value);
									}
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: AampBody_module_default.settingsAdvanced,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("advanced") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.settingsGrid,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: AampBody_module_default.label,
									children: [t("baseUrl"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										value: baseUrl,
										onChange: (event) => {
											setBaseUrl(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: AampBody_module_default.label,
									children: [t("smtpHost"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										value: smtpHost,
										onChange: (event) => {
											setSmtpHost(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: AampBody_module_default.label,
									children: [t("smtpPort"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										inputMode: "numeric",
										placeholder: t("smtpPortAuto"),
										value: smtpPort,
										onChange: (event) => {
											setSmtpPort(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: AampBody_module_default.label,
									children: [t("imapHost"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										value: imapHost,
										onChange: (event) => {
											setImapHost(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: AampBody_module_default.label,
									children: [t("imapPort"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										inputMode: "numeric",
										value: imapPort,
										onChange: (event) => {
											setImapPort(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: AampBody_module_default.label,
									children: [t("imapSecure"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
										className: AampBody_module_default.input,
										value: imapSecure ? "true" : "false",
										onChange: (event) => {
											setImapSecure(event.target.value === "true");
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "true",
											children: t("enabled")
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "false",
											children: t("disabled")
										})]
									})]
								})
							]
						})]
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.errorNotice,
						children: error
					}),
					verification === "passed" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.notice,
						children: t("mailboxVerified")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.settingsActions,
						children: [
							oauthAvailable && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								type: "button",
								disabled: busy || !email.trim(),
								onClick: () => {
									authorizeOAuth();
								},
								children: settings?.oauthAuthorized ? t("oauthReauthorize") : t("oauthAuthorize")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								variant: "primary",
								disabled: busy || !email.trim() || !password && !settings?.passwordConfigured && !settings?.oauthAuthorized,
								onClick: () => {
									submit();
								},
								children: busy ? t("saving") : t("save")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								type: "button",
								disabled: busy || !email.trim(),
								onClick: () => {
									verifyMailbox();
								},
								children: verification === "running" ? t("verifyingMailbox") : t("verifyMailbox")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								disabled: busy,
								onClick: () => {
									api("/api/ami/aamp/account/logout", { method: "POST" }).then(onSaved).then(onClose).catch((caught) => {
										setError(caught instanceof Error ? caught.message : String(caught));
									});
								},
								children: t("logout")
							})
						]
					})
				]
			});
		}
		function ScheduledTasksPanel({ t, tasks, openSession, onClose, onRefresh }) {
			const [draft, setDraft] = (0, react.useState)();
			const [busy, setBusy] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)();
			const startNew = () => {
				setError(void 0);
				setDraft({
					title: "",
					time: "18:00",
					intervalDays: "1",
					prompt: "",
					enabled: true
				});
			};
			const editTask = (task) => {
				setError(void 0);
				setDraft({
					taskId: task.taskId,
					title: task.title,
					time: task.time,
					intervalDays: String(task.intervalDays),
					prompt: task.prompt,
					enabled: task.enabled
				});
			};
			const save = async () => {
				if (draft === void 0) {
					setError(t("scheduledTaskRequired"));
					return;
				}
				const title = draft.title.trim();
				const prompt = draft.prompt.trim();
				const time = draft.time.trim();
				const intervalDays = Number(draft.intervalDays.trim());
				if (!prompt || !time || !Number.isSafeInteger(intervalDays) || intervalDays < 1) {
					setError(t("scheduledTaskRequired"));
					return;
				}
				setBusy(true);
				setError(void 0);
				try {
					await api(draft.taskId === void 0 ? "/api/ami/aamp/scheduled-tasks" : `/api/ami/aamp/scheduled-tasks/${encodeURIComponent(draft.taskId)}`, {
						method: draft.taskId === void 0 ? "POST" : "PUT",
						body: JSON.stringify({
							title,
							prompt,
							time,
							intervalDays,
							enabled: draft.enabled
						})
					});
					await onRefresh();
					setDraft(void 0);
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			const toggle = async (task) => {
				setBusy(true);
				setError(void 0);
				try {
					await api(`/api/ami/aamp/scheduled-tasks/${encodeURIComponent(task.taskId)}`, {
						method: "PUT",
						body: JSON.stringify({ enabled: !task.enabled })
					});
					await onRefresh();
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			const remove = async (task) => {
				if (!globalThis.confirm(t("scheduledTaskDeleteConfirm"))) return;
				setBusy(true);
				setError(void 0);
				try {
					await api(`/api/ami/aamp/scheduled-tasks/${encodeURIComponent(task.taskId)}`, { method: "DELETE" });
					if (draft?.taskId === task.taskId) setDraft(void 0);
					await onRefresh();
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: AampBody_module_default.schedulePanel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.settingsHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.pageTitle,
							children: t("scheduledTasks")
						}) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.scheduleHeaderActions,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: startNew,
								children: t("scheduledTaskNew")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: onClose,
								children: t("close")
							})]
						})]
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.errorNotice,
						children: error
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.scheduleList,
						children: tasks.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.empty,
							children: t("scheduledTaskEmpty")
						}) : tasks.map((task) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
							className: AampBody_module_default.scheduleCard,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.scheduleCardHeader,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: AampBody_module_default.scheduleCardTitle,
										children: task.title
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: AampBody_module_default.subtle,
										children: [
											task.time,
											" · ",
											task.intervalDays,
											" ",
											t("scheduledTaskDays")
										]
									})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
										tone: task.enabled && task.scheduleStatus === "active" ? "success" : "neutral",
										children: task.enabled ? task.scheduleStatus === "active" ? t("scheduledTaskEnabled") : t("scheduledTaskScheduleUnavailable") : t("scheduledTaskDisabled")
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.scheduleCardMeta,
									children: [
										task.lastRunAt ? `${t("scheduledTaskLastRun")} ${formatTimestamp(task.lastRunAt)}` : t("scheduledTaskNeverRun"),
										task.nextRunAt ? ` · ${t("scheduledTaskNextRun")} ${formatTimestamp(task.nextRunAt)}` : "",
										task.lastStatus === "failed" && task.lastError ? ` · ${task.lastError}` : ""
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.scheduleCardActions,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
											size: "sm",
											onClick: () => {
												editTask(task);
											},
											children: t("edit")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
											size: "sm",
											disabled: busy,
											onClick: () => {
												toggle(task);
											},
											children: task.enabled ? t("disable") : t("enable")
										}),
										task.sessionId !== void 0 && openSession !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
											size: "sm",
											onClick: () => {
												openSession(task.sessionId);
											},
											children: t("openSession")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
											size: "sm",
											disabled: busy,
											onClick: () => {
												remove(task);
											},
											children: t("delete")
										})
									]
								})
							]
						}, task.taskId))
					}),
					draft !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.scheduleEditor,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.scheduleEditorTitle,
								children: draft.taskId === void 0 ? t("scheduledTaskNew") : t("scheduledTaskEdit")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.settingsGrid,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
										className: AampBody_module_default.label,
										children: [t("scheduledTaskName"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: AampBody_module_default.input,
											value: draft.title,
											onChange: (event) => {
												setDraft((current) => current === void 0 ? current : {
													...current,
													title: event.target.value
												});
											}
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
										className: AampBody_module_default.label,
										children: [t("scheduledTaskTime"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: AampBody_module_default.input,
											type: "time",
											value: draft.time,
											onChange: (event) => {
												setDraft((current) => current === void 0 ? current : {
													...current,
													time: event.target.value
												});
											}
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
										className: AampBody_module_default.label,
										children: [t("scheduledTaskInterval"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: AampBody_module_default.input,
											type: "number",
											min: "1",
											max: "3650",
											value: draft.intervalDays,
											onChange: (event) => {
												setDraft((current) => current === void 0 ? current : {
													...current,
													intervalDays: event.target.value
												});
											}
										})]
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.label,
								children: [t("scheduledTaskPrompt"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: AampBody_module_default.textarea,
									value: draft.prompt,
									onChange: (event) => {
										setDraft((current) => current === void 0 ? current : {
											...current,
											prompt: event.target.value
										});
									}
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: AampBody_module_default.scheduleEnabled,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: draft.enabled,
									onChange: (event) => {
										setDraft((current) => current === void 0 ? current : {
											...current,
											enabled: event.target.checked
										});
									}
								}), t("scheduledTaskEnabled")]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.formActions,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									disabled: busy,
									onClick: () => {
										setDraft(void 0);
									},
									children: t("cancel")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									variant: "primary",
									disabled: busy,
									onClick: () => {
										save();
									},
									children: busy ? t("saving") : t("scheduledTaskSave")
								})]
							})
						]
					})
				]
			});
		}
		function matchesFilter(channel, filter) {
			if (filter === "open") return channel.status === "pending" || channel.status === "delivered" || channel.status === "help_needed";
			if (filter === "completed") return channel.status === "completed";
			return true;
		}
		function Workbench({ channels, tasks, t, onOpenChannel }) {
			const openChannels = channels.filter((channel) => matchesFilter(channel, "open"));
			const completedChannels = channels.filter((channel) => channel.status === "completed");
			const latest = [...channels].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt)).slice(0, 6);
			const projectLines = [...channels].sort((left, right) => compareTimestampDescending(left.lastMessageAt, right.lastMessageAt));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: AampBody_module_default.workbench,
				"aria-label": t("workbench"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.workbenchHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.pageTitle,
							children: t("workbench")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.subtle,
							children: t("workbenchDescription")
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.workbenchUpdated,
							children: [
								t("workbenchTotal"),
								" · ",
								tasks.length
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.metricGrid,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.metricCard,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.metricLabel,
										children: t("workbenchOpen")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: openChannels.length }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.metricHint,
										children: t("workbenchOpenHint")
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.metricCard,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.metricLabel,
										children: t("workbenchProjects")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: channels.length }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.metricHint,
										children: t("workbenchProjectsHint")
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.metricCard,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.metricLabel,
										children: t("workbenchCompleted")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: completedChannels.length }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: AampBody_module_default.metricHint,
										children: t("workbenchCompletedHint")
									})
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.workbenchGrid,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.workbenchPanel,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.panelTitle,
								children: t("projectLines")
							}), projectLines.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.empty,
								children: t("empty")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.projectList,
								children: projectLines.map((channel) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									className: AampBody_module_default.projectLine,
									type: "button",
									onClick: () => {
										onOpenChannel(channel);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${AampBody_module_default.projectStatus} ${AampBody_module_default[`projectStatus_${channel.status}`]}` }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: AampBody_module_default.projectCopy,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: channel.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
												channel.peer,
												" · ",
												channel.tasks.length,
												" ",
												t("tasksInChannel")
											] })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
											tone: statusTone(channel.status),
											children: statusLabel(channel.status, t)
										})
									]
								}, channel.channelId))
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.workbenchPanel,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.panelTitle,
								children: t("recentActivity")
							}), latest.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.empty,
								children: t("empty")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.activityList,
								children: latest.map((channel) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									className: AampBody_module_default.activityItem,
									type: "button",
									onClick: () => {
										onOpenChannel(channel);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: AampBody_module_default.activityDate,
											children: formatTimestamp(channel.lastMessageAt)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: AampBody_module_default.activityTitle,
											children: channel.title
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: AampBody_module_default.activityPeer,
											children: channel.peer
										})
									]
								}, channel.channelId))
							})]
						})]
					})
				]
			});
		}
		function Navigation({ folder, filter, channels, t, onFolder, onFilter }) {
			const count = (target) => channels.filter((channel) => channel.folders.includes(target)).length;
			const folderOptions = [["inbox", t("inbox")], ["outbox", t("outbox")]];
			const statusOptions = [
				[
					"all",
					t("all"),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconChecklistOutlineRegular, { size: 16 }, "all")
				],
				[
					"open",
					t("open"),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconClockOutlineRegular, { size: 16 }, "open")
				],
				[
					"completed",
					t("completedTasks"),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconCheckCircleOutlineRegular, { size: 16 }, "completed")
				]
			];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("nav", {
				className: AampBody_module_default.navigation,
				"aria-label": t("mailbox"),
				"data-ami-region": "mailbox-navigation",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: AampBody_module_default.navigationGroup,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.navigationTitle,
						children: t("mailbox")
					}), folderOptions.map(([value, label]) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						className: `${AampBody_module_default.folderItem} ${folder === value ? AampBody_module_default.folderItemActive : ""}`,
						type: "button",
						"aria-pressed": folder === value,
						onClick: () => {
							onFolder(value);
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: AampBody_module_default.navCount,
							children: count(value)
						})]
					}, value))]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: AampBody_module_default.navigationGroup,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.navigationTitle,
						children: t("statusFilter")
					}), statusOptions.map(([value, label, icon]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						className: `${AampBody_module_default.statusItem} ${filter === value ? AampBody_module_default.statusItemActive : ""}`,
						type: "button",
						"aria-pressed": filter === value,
						onClick: () => {
							onFilter(value);
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [icon, label] })
					}, value))]
				})]
			});
		}
		function ContactsPanel({ t, workspaces }) {
			const [contacts, setContacts] = (0, react.useState)([]);
			const [groups, setGroups] = (0, react.useState)([]);
			const [invites, setInvites] = (0, react.useState)([]);
			const [profiles, setProfiles] = (0, react.useState)({});
			const [profileDrafts, setProfileDrafts] = (0, react.useState)({});
			const [profileLoading, setProfileLoading] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [profileSaving, setProfileSaving] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [workspaceDrafts, setWorkspaceDrafts] = (0, react.useState)({});
			const [contactEmail, setContactEmail] = (0, react.useState)("");
			const [contactPermission, setContactPermission] = (0, react.useState)("receive");
			const [groupName, setGroupName] = (0, react.useState)("");
			const [inviteEmails, setInviteEmails] = (0, react.useState)({});
			const [expanded, setExpanded] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [busy, setBusy] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)();
			const [accepting, setAccepting] = (0, react.useState)();
			const inFlight = (0, react.useRef)(void 0);
			const load = async (background = false) => {
				if (background && (inFlight.current || document.hidden)) return;
				const request = Symbol();
				inFlight.current = request;
				try {
					const [contactResult, groupResult] = await Promise.all([api("/api/ami/aamp/contacts", { cache: "no-store" }).catch(async () => {
						return { contacts: (await api("/api/ami/aamp/allowlist", { cache: "no-store" })).senders.map((email) => ({
							email,
							permission: "execute",
							createdAt: "",
							updatedAt: ""
						})) };
					}), api("/api/ami/aamp/groups", { cache: "no-store" })]);
					if (inFlight.current !== request) return;
					setContacts(contactResult.contacts);
					setGroups(groupResult.groups);
					setInvites(groupResult.invites);
					if (!background) setError(void 0);
				} catch (caught) {
					if (!background) setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					if (inFlight.current === request) inFlight.current = void 0;
				}
			};
			(0, react.useEffect)(() => {
				load();
			}, []);
			(0, react.useEffect)(() => {
				if (busy) return;
				const refresh = () => {
					load(true);
				};
				const timer = window.setInterval(refresh, 1e3);
				document.addEventListener("visibilitychange", refresh);
				return () => {
					window.clearInterval(timer);
					document.removeEventListener("visibilitychange", refresh);
				};
			}, [busy]);
			const mutate = async (action) => {
				setBusy(true);
				setError(void 0);
				try {
					await action();
					await load();
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setBusy(false);
				}
			};
			const loadProfile = async (groupId) => {
				setProfileLoading((current) => new Set(current).add(groupId));
				try {
					const result = await api(`/api/ami/aamp/groups/${encodeURIComponent(groupId)}/profile`, { cache: "no-store" });
					setProfiles((current) => ({
						...current,
						[groupId]: result.profile
					}));
					setProfileDrafts((current) => ({
						...current,
						[groupId]: result.profile.content
					}));
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setProfileLoading((current) => {
						const next = new Set(current);
						next.delete(groupId);
						return next;
					});
				}
			};
			const saveProfile = async (groupId) => {
				setProfileSaving((current) => new Set(current).add(groupId));
				setError(void 0);
				try {
					const result = await api(`/api/ami/aamp/groups/${encodeURIComponent(groupId)}/profile`, {
						method: "PUT",
						body: JSON.stringify({ content: profileDrafts[groupId] ?? "" })
					});
					setProfiles((current) => ({
						...current,
						[groupId]: result.profile
					}));
					setProfileDrafts((current) => ({
						...current,
						[groupId]: result.profile.content
					}));
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				} finally {
					setProfileSaving((current) => {
						const next = new Set(current);
						next.delete(groupId);
						return next;
					});
				}
			};
			const saveGroupWorkspace = async (groupId, path) => {
				await mutate(() => api(`/api/ami/aamp/groups/${encodeURIComponent(groupId)}/workspace`, {
					method: "PUT",
					body: JSON.stringify({ path })
				}));
			};
			const addContact = async () => {
				if (!contactEmail.trim()) return;
				await mutate(() => api("/api/ami/aamp/contacts", {
					method: "POST",
					body: JSON.stringify({
						email: contactEmail.trim(),
						permission: contactPermission
					})
				}));
				setContactEmail("");
			};
			const createGroup = async () => {
				if (!groupName.trim()) return;
				await mutate(() => api("/api/ami/aamp/groups", {
					method: "POST",
					body: JSON.stringify({ name: groupName.trim() })
				}));
				setGroupName("");
			};
			const runGroupAction = async (path, init) => {
				await mutate(() => api(path, {
					method: "POST",
					...init
				}));
			};
			const pending = invites.filter((invite) => invite.status === "pending");
			const accepted = groups.filter((group) => group.state === "pending");
			const visibleGroups = groups.filter((group) => group.state === "active");
			const toggleGroup = (groupId) => {
				setExpanded((current) => {
					const next = new Set(current);
					if (next.has(groupId)) next.delete(groupId);
					else {
						next.add(groupId);
						loadProfile(groupId);
					}
					return next;
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: AampBody_module_default.contactsPage,
				"aria-label": t("contacts"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.composeHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.pageTitle,
							children: t("contacts")
						}) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
							size: "sm",
							onClick: () => {
								load();
							},
							children: t("refresh")
						})]
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.errorNotice,
						children: error
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: AampBody_module_default.contactsSection,
						"aria-label": t("groupInvites"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.panelTitle,
								children: t("groupInvites")
							}),
							!pending.length && !accepted.length && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.groupMeta,
								children: t("groupInvitesEmpty")
							}),
							pending.map((invite) => {
								const path = `/api/ami/aamp/group-invites/${encodeURIComponent(invite.invitationId)}`;
								const sending = accepting === invite.invitationId;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
									className: AampBody_module_default.inviteCard,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: AampBody_module_default.groupCardHeader,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: invite.name }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
												tone: "warning",
												children: sending ? t("groupAccepting") : t("groupInvitePending")
											})]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: AampBody_module_default.groupMeta,
											children: [
												t("groupOwner"),
												": ",
												invite.groupOwnerEmail
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: AampBody_module_default.groupActions,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
												size: "sm",
												variant: "primary",
												disabled: busy,
												onClick: () => {
													setAccepting(invite.invitationId);
													runGroupAction(`${path}/accept`).finally(() => setAccepting(void 0));
												},
												children: t("groupAccept")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
												size: "sm",
												disabled: busy,
												onClick: () => {
													runGroupAction(`${path}/decline`);
												},
												children: t("groupDecline")
											})]
										})
									]
								}, invite.invitationId);
							}),
							accepted.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
								className: AampBody_module_default.inviteCard,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.groupCardHeader,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: group.name }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
										tone: "neutral",
										children: t("groupAccepted")
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.groupMeta,
									children: [
										t("groupOwner"),
										": ",
										group.groupOwnerEmail
									]
								})]
							}, group.groupId))
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: AampBody_module_default.contactsSection,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.panelTitle,
								children: t("contactsList")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.contactAdd,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.input,
										value: contactEmail,
										placeholder: t("contactPlaceholder"),
										onChange: (event) => {
											setContactEmail(event.target.value);
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
										className: AampBody_module_default.input,
										value: contactPermission,
										onChange: (event) => {
											setContactPermission(event.target.value);
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "receive",
											children: t("contactReceive")
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "execute",
											children: t("contactExecute")
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										size: "sm",
										disabled: busy || !contactEmail.trim(),
										onClick: () => {
											addContact();
										},
										children: t("add")
									})
								]
							}),
							contacts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.empty,
								children: t("contactsEmpty")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.contactList,
								children: contacts.map((contact) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.contactRow,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: contact.email }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											className: AampBody_module_default.permissionSelect,
											value: contact.permission,
											disabled: busy,
											onChange: (event) => {
												mutate(() => api(`/api/ami/aamp/contacts/${encodeURIComponent(contact.email)}`, {
													method: "PUT",
													body: JSON.stringify({ permission: event.target.value })
												}));
											},
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "receive",
												children: t("contactReceive")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "execute",
												children: t("contactExecute")
											})]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
											size: "sm",
											disabled: busy,
											onClick: () => {
												mutate(() => api(`/api/ami/aamp/contacts/${encodeURIComponent(contact.email)}`, { method: "DELETE" }));
											},
											children: t("remove")
										})
									]
								}, contact.email))
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: AampBody_module_default.contactsSection,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.sectionHeader,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.panelTitle,
								children: t("groups")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.contactAdd,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: AampBody_module_default.input,
									value: groupName,
									placeholder: t("groupNamePlaceholder"),
									onChange: (event) => {
										setGroupName(event.target.value);
									}
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									disabled: busy || !groupName.trim(),
									onClick: () => {
										createGroup();
									},
									children: t("createGroup")
								})]
							})]
						}), visibleGroups.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.empty,
							children: t("groupsEmpty")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: AampBody_module_default.groupList,
							children: visibleGroups.map((group) => {
								const open = expanded.has(group.groupId);
								const loadingProfile = profileLoading.has(group.groupId);
								const savingProfile = profileSaving.has(group.groupId);
								const workspaceValue = workspaceDrafts[group.groupId] ?? group.workspacePath ?? "";
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
									className: AampBody_module_default.groupCard,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										className: AampBody_module_default.groupToggle,
										type: "button",
										onClick: () => {
											toggleGroup(group.groupId);
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: group.name }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: AampBody_module_default.groupMeta,
											children: [
												t("groupOwner"),
												": ",
												group.groupOwnerEmail
											]
										})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
											tone: group.state === "active" ? "success" : "neutral",
											children: group.localRole === "owner" ? t("groupOwnerRole") : t("groupMemberRole")
										})]
									}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: AampBody_module_default.groupExpanded,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: AampBody_module_default.groupId,
												children: [
													t("groupId"),
													": ",
													group.groupId
												]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
												className: AampBody_module_default.label,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("groupWorkspace") }),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
														className: AampBody_module_default.input,
														value: workspaceValue,
														disabled: busy,
														onChange: (event) => {
															setWorkspaceDrafts((current) => ({
																...current,
																[group.groupId]: event.target.value
															}));
														},
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: "",
															children: t("groupWorkspaceDefault")
														}), workspaces.map((workspace) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
															value: workspace.path,
															children: [
																workspace.title,
																" · ",
																workspace.path
															]
														}, workspace.id))]
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														className: AampBody_module_default.input,
														value: workspaceValue,
														placeholder: t("groupWorkspacePlaceholder"),
														disabled: busy,
														onChange: (event) => {
															setWorkspaceDrafts((current) => ({
																...current,
																[group.groupId]: event.target.value
															}));
														}
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
														className: AampBody_module_default.groupActions,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
															size: "sm",
															variant: "primary",
															disabled: busy,
															onClick: () => {
																saveGroupWorkspace(group.groupId, workspaceValue);
															},
															children: t("save")
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
															size: "sm",
															disabled: busy || !group.workspacePath,
															onClick: () => {
																setWorkspaceDrafts((current) => ({
																	...current,
																	[group.groupId]: ""
																}));
																saveGroupWorkspace(group.groupId, "");
															},
															children: t("groupWorkspaceClear")
														})]
													})
												]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: AampBody_module_default.memberList,
												children: group.members.filter((member) => member.status === "active").map((member) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: AampBody_module_default.memberRow,
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: member.email }),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: member.role === "owner" ? t("groupOwnerRole") : t("groupMemberRole") }),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
															tone: member.contactPermission === "execute" ? "success" : "neutral",
															children: member.contactPermission === "execute" ? t("contactExecute") : t("contactReceive")
														}),
														group.localRole === "owner" && member.email !== group.groupOwnerEmail && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
															size: "sm",
															disabled: busy,
															onClick: () => {
																mutate(() => api(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/members/${encodeURIComponent(member.email)}`, { method: "DELETE" }));
															},
															children: t("remove")
														})
													]
												}, member.email))
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: AampBody_module_default.profileEditor,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
													className: AampBody_module_default.label,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("groupProfile") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
														className: AampBody_module_default.textarea,
														value: profileDrafts[group.groupId] ?? "",
														placeholder: loadingProfile ? t("groupProfileLoading") : t("groupProfilePlaceholder"),
														disabled: loadingProfile || savingProfile,
														onChange: (event) => {
															setProfileDrafts((current) => ({
																...current,
																[group.groupId]: event.target.value
															}));
														}
													})]
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: AampBody_module_default.profileActions,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														className: AampBody_module_default.groupMeta,
														children: profiles[group.groupId]?.updatedAt ? `${t("groupProfileUpdated")}: ${formatTimestamp(profiles[group.groupId].updatedAt)}` : ""
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
														size: "sm",
														variant: "primary",
														disabled: loadingProfile || savingProfile,
														onClick: () => {
															saveProfile(group.groupId);
														},
														children: savingProfile ? t("saving") : t("save")
													})]
												})]
											}),
											group.localRole === "owner" && group.state === "active" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: AampBody_module_default.contactAdd,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														className: AampBody_module_default.input,
														value: inviteEmails[group.groupId] ?? "",
														placeholder: t("invitePlaceholder"),
														onChange: (event) => {
															setInviteEmails((current) => ({
																...current,
																[group.groupId]: event.target.value
															}));
														}
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
														size: "sm",
														disabled: busy || !(inviteEmails[group.groupId] ?? "").trim(),
														onClick: () => {
															mutate(() => api(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/invites`, {
																method: "POST",
																body: JSON.stringify({ email: inviteEmails[group.groupId] })
															})).then(() => {
																setInviteEmails((current) => ({
																	...current,
																	[group.groupId]: ""
																}));
															});
														},
														children: t("invite")
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
														size: "sm",
														disabled: busy,
														onClick: () => {
															runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/sync`);
														},
														children: t("groupSync")
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
														size: "sm",
														disabled: busy,
														onClick: () => {
															runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/dissolve`);
														},
														children: t("groupDissolve")
													})
												]
											}),
											group.localRole === "member" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: AampBody_module_default.groupActions,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
													size: "sm",
													disabled: busy,
													onClick: () => {
														runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/sync`);
													},
													children: t("groupSync")
												}), group.state === "active" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
													size: "sm",
													disabled: busy,
													onClick: () => {
														runGroupAction(`/api/ami/aamp/groups/${encodeURIComponent(group.groupId)}/leave`);
													},
													children: t("groupLeave")
												})]
											})
										]
									})]
								}, group.groupId);
							})
						})]
					})
				]
			});
		}
		function AampBody({ t, openSession }) {
			const [status, setStatus] = (0, react.useState)();
			const [tasks, setTasks] = (0, react.useState)([]);
			const [workspaces, setWorkspaces] = (0, react.useState)([]);
			const [selectedId, setSelectedId] = (0, react.useState)();
			const [folder, setFolder] = (0, react.useState)("inbox");
			const [filter, setFilter] = (0, react.useState)("all");
			const [activePage, setActivePage] = (0, react.useState)("workbench");
			const [search, setSearch] = (0, react.useState)({
				inbox: "",
				outbox: ""
			});
			const [newTask, setNewTask] = (0, react.useState)();
			const [showSettings, setShowSettings] = (0, react.useState)(false);
			const [showSetupPrompt, setShowSetupPrompt] = (0, react.useState)(false);
			const setupPromptShown = (0, react.useRef)(false);
			const [error, setError] = (0, react.useState)();
			const [workspaceSwitching, setWorkspaceSwitching] = (0, react.useState)(false);
			const [scheduledTasks, setScheduledTasks] = (0, react.useState)([]);
			const [showScheduledTasks, setShowScheduledTasks] = (0, react.useState)(false);
			const [pendingApproval, setPendingApproval] = (0, react.useState)();
			const loadPendingApprovals = async () => {
				try {
					const response = await api("/api/ami/aamp/pending-sends", { cache: "no-store" });
					setPendingApproval((current) => current !== void 0 && response.requests.some((request) => request.requestId === current.requestId) ? current : response.requests[0]);
				} catch {}
			};
			const load = async () => {
				try {
					const failure = (await Promise.allSettled([
						api("/api/ami/aamp/status").then(setStatus),
						api("/api/ami/aamp/tasks").then((result) => setTasks(result.tasks)),
						api("/api/ami/aamp/workspaces").then((result) => setWorkspaces(result.workspaces)),
						api("/api/ami/aamp/scheduled-tasks").then((result) => setScheduledTasks(result.tasks))
					])).find((result) => result.status === "rejected");
					if (failure) throw failure.reason;
					setError(void 0);
				} catch (caught) {
					setError(caught instanceof Error ? caught.message : String(caught));
				}
			};
			(0, react.useEffect)(() => {
				load();
				loadPendingApprovals();
				const timer = window.setInterval(() => {
					loadPendingApprovals();
				}, 4e3);
				return () => {
					window.clearInterval(timer);
				};
			}, []);
			(0, react.useEffect)(() => {
				if (setupPromptShown.current || status === void 0 || status.email?.trim()) return;
				setupPromptShown.current = true;
				setShowSetupPrompt(true);
			}, [status]);
			const channels = (0, react.useMemo)(() => buildChannels(tasks, folder), [folder, tasks]);
			const visibleChannels = (0, react.useMemo)(() => channels.filter((channel) => matchesFilter(channel, filter) && channelMatchesSearch(channel, folder, search[folder])), [
				channels,
				filter,
				folder,
				search
			]);
			(0, react.useEffect)(() => {
				if (selectedId !== void 0 && visibleChannels.some((channel) => channel.channelId === selectedId)) return;
				setSelectedId(visibleChannels[0]?.channelId);
			}, [selectedId, visibleChannels]);
			const selected = (0, react.useMemo)(() => visibleChannels.find((channel) => channel.channelId === selectedId), [selectedId, visibleChannels]);
			const setDefaultWorkspace = async (path) => {
				const previousPath = status?.workspacePath;
				const optimisticPath = path || void 0;
				setWorkspaceSwitching(true);
				setStatus((current) => {
					if (current === void 0) return current;
					if (optimisticPath === void 0) {
						const next = { ...current };
						delete next.workspacePath;
						return next;
					}
					return {
						...current,
						workspacePath: optimisticPath
					};
				});
				setWorkspaces((current) => current.map((workspace) => ({
					...workspace,
					current: workspace.path === optimisticPath
				})));
				try {
					const response = await api("/api/ami/aamp/workspaces/default", {
						method: "POST",
						body: JSON.stringify({ path })
					});
					setWorkspaces(response.workspaces);
					const currentWorkspace = response.workspaces.find((workspace) => workspace.current);
					setStatus((current) => {
						if (current === void 0) return current;
						const nextPath = currentWorkspace?.path ?? optimisticPath;
						if (nextPath === void 0) {
							const next = { ...current };
							delete next.workspacePath;
							return next;
						}
						return {
							...current,
							workspacePath: nextPath
						};
					});
					setError(void 0);
				} catch (caught) {
					setStatus((current) => {
						if (current === void 0) return current;
						if (previousPath === void 0) {
							const next = { ...current };
							delete next.workspacePath;
							return next;
						}
						return {
							...current,
							workspacePath: previousPath
						};
					});
					setWorkspaces((current) => current.map((workspace) => ({
						...workspace,
						current: workspace.path === previousPath
					})));
					throw caught;
				} finally {
					setWorkspaceSwitching(false);
				}
			};
			const setTaskWorkspace = async (taskId, path) => {
				const response = await api(`/api/ami/aamp/tasks/${encodeURIComponent(taskId)}/workspace`, {
					method: "POST",
					body: JSON.stringify({ path })
				});
				setWorkspaces(response.workspaces);
				await load();
			};
			const startNewTask = (initial) => {
				setNewTask(initial ?? {});
			};
			const approvePending = async () => {
				if (pendingApproval === void 0) return;
				await api(`/api/ami/aamp/pending-sends/${encodeURIComponent(pendingApproval.requestId)}/approve`, { method: "POST" });
				setPendingApproval(void 0);
				await load();
			};
			const rejectPending = async () => {
				if (pendingApproval === void 0) return;
				await api(`/api/ami/aamp/pending-sends/${encodeURIComponent(pendingApproval.requestId)}/reject`, { method: "POST" });
				setPendingApproval(void 0);
				await loadPendingApprovals();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: AampBody_module_default.root,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: AampBody_module_default.topbar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.brand,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: AampBody_module_default.brandMark,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconChecklistOutlineRegular, { size: 20 })
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.brandCopy,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: AampBody_module_default.brandTitleRow,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: AampBody_module_default.brandName,
											children: t("type.label")
										}), status !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											className: AampBody_module_default.workspaceHeaderSelect,
											"aria-label": t("workspace"),
											disabled: workspaceSwitching,
											value: status.workspacePath ?? "",
											onChange: (event) => {
												setDefaultWorkspace(event.target.value).catch((caught) => {
													setError(caught instanceof Error ? caught.message : String(caught));
												});
											},
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "",
												children: t("workspaceDefault")
											}), workspaces.map((workspace) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: workspace.path,
												children: workspace.title
											}, workspace.id))]
										})]
									}),
									status !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: AampBody_module_default.brandAddress,
										children: status.email
									}),
									status?.mailCapabilities ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: AampBody_module_default.brandGroup,
										children: [
											t("mailCapabilities"),
											"：",
											t("mailAuthentication"),
											" ",
											capabilityLabel(status.mailCapabilities.authentication, t),
											" · ",
											t("mailSending"),
											" ",
											capabilityLabel(status.mailCapabilities.sending, t),
											" · ",
											t("mailReceiving"),
											" ",
											capabilityLabel(status.mailCapabilities.receiving, t),
											" · ",
											t("mailAamp"),
											" ",
											capabilityLabel(status.mailCapabilities.aamp, t)
										]
									}) : null
								]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.topbarActions,
							children: [
								status !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: `${AampBody_module_default.connection} ${AampBody_module_default[`connection_${status.connectionState}`]}`,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: AampBody_module_default.connectionDot }), statusLabel(status.connectionState, t)]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									className: AampBody_module_default.settingsButton,
									type: "button",
									"aria-label": t("settings"),
									title: t("settings"),
									onClick: () => {
										setShowSettings(true);
										setShowSetupPrompt(false);
										setShowScheduledTasks(false);
									},
									children: "⚙"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.taskActions,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										variant: "primary",
										onClick: () => {
											setShowScheduledTasks(true);
											setShowSettings(false);
											setNewTask(void 0);
										},
										children: t("scheduledTasks")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										variant: "primary",
										icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconPlusOutlineRegular, { size: 16 }),
										onClick: () => {
											startNewTask();
											setShowScheduledTasks(false);
										},
										children: t("newTask")
									})]
								})
							]
						})]
					}),
					error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						role: "alert",
						className: AampBody_module_default.notice,
						children: [
							t("loadFailed"),
							": ",
							error
						]
					}),
					status?.lastError !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: AampBody_module_default.notice,
						children: status.lastError
					}),
					showSettings ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsPanel, {
						t,
						onClose: () => {
							setShowSettings(false);
						},
						onSaved: load
					}) : showScheduledTasks ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ScheduledTasksPanel, {
						t,
						tasks: scheduledTasks,
						openSession,
						onClose: () => {
							setShowScheduledTasks(false);
						},
						onRefresh: load
					}) : newTask !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NewTask, {
						t,
						initial: newTask,
						workspaces,
						onCancel: () => {
							setNewTask(void 0);
						},
						onSent: () => {
							setNewTask(void 0);
							load();
						},
						onPending: (request) => {
							setNewTask(void 0);
							setPendingApproval(request);
						}
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: AampBody_module_default.mailbox,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: AampBody_module_default.workbenchTabs,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									className: `${AampBody_module_default.workbenchTab} ${activePage === "workbench" ? AampBody_module_default.workbenchTabActive : ""}`,
									type: "button",
									onClick: () => {
										setActivePage("workbench");
									},
									children: t("workbench")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									className: `${AampBody_module_default.workbenchTab} ${activePage === "mailbox" ? AampBody_module_default.workbenchTabActive : ""}`,
									type: "button",
									onClick: () => {
										setActivePage("mailbox");
									},
									children: t("mailbox")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									className: `${AampBody_module_default.workbenchTab} ${activePage === "contacts" ? AampBody_module_default.workbenchTabActive : ""}`,
									type: "button",
									onClick: () => {
										setActivePage("contacts");
									},
									children: t("contacts")
								})
							]
						}), activePage === "workbench" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Workbench, {
							channels: buildWorkbenchChannels(tasks),
							tasks,
							t,
							onOpenChannel: (channel) => {
								setActivePage("mailbox");
								setFolder(channel.folders.includes("inbox") ? "inbox" : "outbox");
								setSelectedId(channel.channelId);
							}
						}) : activePage === "contacts" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ContactsPanel, {
							t,
							workspaces
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Navigation, {
							folder,
							filter,
							channels,
							t,
							onFolder: (next) => {
								setActivePage("mailbox");
								setFolder(next);
							},
							onFilter: setFilter
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("main", {
							className: AampBody_module_default.mailboxMain,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.mailboxToolbar,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: AampBody_module_default.pageTitle,
									children: folder === "inbox" ? t("inbox") : t("outbox")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.subtle,
									children: [
										visibleChannels.length,
										" · ",
										filter === "open" ? t("open") : filter === "completed" ? t("completedTasks") : t("all")
									]
								})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: AampBody_module_default.toolbarActions,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: AampBody_module_default.searchInput,
										value: search[folder],
										placeholder: t("searchPlaceholder"),
										"aria-label": t("searchPlaceholder"),
										onChange: (event) => {
											setSearch((current) => ({
												...current,
												[folder]: event.target.value
											}));
										}
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										size: "sm",
										icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconRefreshOutlineRegular, { size: 16 }),
										"aria-label": t("refresh"),
										onClick: () => {
											load();
										},
										children: t("refresh")
									})]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: AampBody_module_default.content,
								"data-ami-region": "mailbox-content",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: AampBody_module_default.list,
									"data-ami-region": "task-list",
									children: visibleChannels.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: AampBody_module_default.empty,
										children: t("empty")
									}) : visibleChannels.map((channel) => {
										const latest = [...channel.tasks.flatMap((task) => folder === "inbox" ? task.messages : taskMessages(task, "outbox")).filter(hasMessageText)].sort((left, right) => compareTimestampDescending(left.timestamp, right.timestamp))[0];
										return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											className: `${AampBody_module_default.task} ${channel.channelId === selectedId ? AampBody_module_default.taskSelected : ""}`,
											type: "button",
											onClick: () => {
												setSelectedId(channel.channelId);
											},
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: AampBody_module_default.taskHeader,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
														className: AampBody_module_default.taskIdentity,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: AampBody_module_default.avatar,
															children: peerInitial(channel.peer)
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: AampBody_module_default.taskPeer,
															children: channel.peer
														})]
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														className: AampBody_module_default.taskDate,
														children: formatTimestamp(latest?.timestamp ?? channel.lastMessageAt)
													})]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: AampBody_module_default.taskSubject,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: channel.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tag, {
														tone: statusTone(channel.status),
														children: statusLabel(channel.status, t)
													})]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: AampBody_module_default.taskPreview,
													children: [
														folder === "inbox" ? t("from") : t("to"),
														" · ",
														messagePreview(latest ? messageText(latest) : "")
													]
												})
											]
										}, channel.channelId);
									})
								}), selected === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: AampBody_module_default.emptyDetail,
									"data-ami-region": "task-detail",
									children: t("selectTask")
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									"data-ami-region": "task-detail",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChannelDetail, {
										channel: selected,
										folder,
										status,
										workspaces,
										t,
										onRefresh: load,
										onWorkspaceChange: setTaskWorkspace,
										onPending: (request) => {
											setPendingApproval(request);
										},
										openSession
									})
								})]
							})]
						})] })]
					}),
					pendingApproval !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SendApprovalDialog, {
						t,
						request: pendingApproval,
						onApprove: approvePending,
						onReject: rejectPending
					}),
					showSetupPrompt && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SetupDialog, {
						t,
						onClose: () => {
							setShowSetupPrompt(false);
						}
					})
				]
			});
		}
		// src/client/AampTitle.ts
		function AampTitle({ useTabInfo }) {
			return useTabInfo().tab.title;
		}
		// src/client/locales.ts
		const NS = "amiAamp";
		const zh = {
			"type.label": "艾米网络",
			"guide.title": "艾米网络",
			"guide.description": "查看任务、发送协作请求和跟进结果",
			"refresh": "刷新",
			"mailbox": "邮箱",
			"workbench": "工作台",
			"workbenchDescription": "快速了解项目线、待推进事项和最近协作活动",
			"workbenchTotal": "协作任务总数",
			"workbenchOpen": "进行中",
			"workbenchOpenHint": "需要关注的项目线",
			"workbenchProjects": "项目线",
			"workbenchProjectsHint": "按 channel 聚合后的协作线",
			"workbenchCompleted": "已完成",
			"workbenchCompletedHint": "已经收口的项目线",
			"projectLines": "项目线现状",
			"recentActivity": "最近活动",
			"inbox": "收件箱",
			"outbox": "发件箱",
			"statusFilter": "任务状态",
			"unconfigured": "未配置邮箱",
			"connected": "已连接",
			"connecting": "连接中",
			"disconnected": "未连接",
			"error": "连接异常",
			"mailCapabilities": "邮箱能力",
			"mailAuthentication": "认证",
			"mailSending": "发信",
			"mailReceiving": "收信",
			"mailAamp": "AAMP",
			"available": "可用",
			"unavailable": "不可用",
			"directoryUnavailable": "邮箱目录不可用：候选地址来自本地缓存或投递记录。这不是「邮箱未连接」，连接状态看右上角。",
			"workspace": "工作区",
			"workspaceDefault": "默认工作区",
			"group": "分组",
			"preset": "助手配置",
			"newTask": "发起任务",
			"taskList": "任务",
			"empty": "还没有协作任务",
			"selectTask": "选择一个任务查看详情",
			"all": "全部",
			"open": "进行中",
			"inboundTasks": "收到的",
			"outboundTasks": "我发起的",
			"completedTasks": "已完成",
			"tasksInChannel": "项任务",
			"channelId": "Channel ID",
			"noInboundTask": "当前 channel 没有可回复的收件任务",
			"target": "目标邮箱（可多个）",
			"targetPlaceholder": "输入多个邮箱，用逗号、分号或换行分隔",
			"recipientCount": "已选择多个目标",
			"title": "标题",
			"body": "任务内容",
			"attachments": "附件",
			"attachmentPathPlaceholder": "可选，每行一个本地附件绝对路径",
			"attachmentCopied": "已复制路径",
			"send": "发送",
			"cancel": "取消",
			"reply": "回复结果",
			"replyPlaceholder": "输入要返回给对方的内容",
			"submit": "提交回复",
			"sending": "发送中…",
			"inboundPermissionMode": "收到邮件时的权限",
			"inboundPermissionFull": "全部同意",
			"inboundPermissionWorkspace": "工作区内同意",
			"inboundPermissionApproval": "需审批",
			"sendApprovalMode": "邮件发送审批",
			"sendApprovalNone": "全部同意",
			"sendApprovalAll": "需审批",
			"agentInitiative": "Agent 主动性（1-3）",
			"defaultReply": "仅收件默认回复",
			"defaultReplyPlaceholder": "留空表示不自动回复。仅收件邮件会保存到收件箱，不会触发 Agent。",
			"sendApprovalTitle": "邮件发送审批",
			"sendApprovalExpires": "有效期至",
			"sendApprovalFrom": "发件人",
			"sendApprovalTo": "收件人",
			"sendApprovalSubject": "主题",
			"sendApprovalBody": "正文",
			"sendApprovalAttachments": "附件",
			"sendApprovalReason": "审批原因",
			"sendApprovalApprove": "同意发送",
			"sendApprovalReject": "拒绝发送",
			"from": "来自",
			"to": "发送给",
			"waitingForReply": "任务已发出，等待对方回复。需要继续协作时，请从“发起任务”创建新的协作请求。",
			"agentAutoReply": "Agent 已自动回复",
			"userReplied": "已手动回复",
			"resultReceived": "已收到对方结果",
			"completedHint": "这项任务已经完成。",
			"taskMessage": "任务",
			"resultMessage": "结果",
			"ackMessage": "已接收",
			"helpMessage": "需要帮助",
			"mailMessage": "普通邮件",
			"collaborationMessage": "协作消息",
			"session": "dsh 会话",
			"openSession": "打开会话",
			"taskId": "任务 ID",
			"participants": "参与者",
			"agentObservation": "Agent 状态",
			"sessionState": "会话状态",
			"running": "运行中",
			"idle": "空闲",
			"stored": "已保存",
			"missing": "不可用",
			"noSession": "尚未关联会话",
			"lastActivity": "最近活动",
			"pending": "待处理",
			"delivered": "已送达",
			"completed": "已完成",
			"rejected": "已拒绝",
			"help_needed": "等待帮助",
			"failed": "失败",
			"inbound": "收到",
			"outbound": "发出",
			"received": "收到邮件",
			"sent": "已发邮件",
			"loadFailed": "暂时无法加载 A2A 数据",
			"required": "请填写完整信息",
			"settings": "设置",
			"setupTitle": "先配置艾米网络",
			"setupDescription": "插件已经安装。请直接向 dsh Agent 发出配置指令。",
			"setupSteps": "发送“安装并配置艾米网络”，Agent 会引导你完成模型检查、邮箱授权、工作区设置和联系人配置。",
			"close": "关闭",
			"email": "邮箱账号",
			"emailPlaceholder": "<your-email>@example.test",
			"password": "邮箱密码或应用密码",
			"mailProvider": "邮箱服务",
			"mailProviderAuto": "自动识别",
			"mailProviderGmail": "Gmail",
			"mailProviderQq": "QQ 邮箱",
			"mailProviderWecom": "企微邮箱",
			"mailProviderGeneric": "其他邮箱",
			"mailReceiveProtocol": "收件协议",
			"mailReceiveAuto": "自动选择",
			"mailReceiveJmap": "JMAP",
			"mailReceiveImap": "IMAP",
			"imapHost": "IMAP 主机",
			"imapPort": "IMAP 端口",
			"imapSecure": "IMAP TLS",
			"imapMailbox": "IMAP 文件夹",
			"enabled": "开启",
			"disabled": "关闭",
			"oauthAuthorize": "授权邮箱",
			"oauthReauthorize": "重新授权邮箱",
			"allowlistTitle": "联系人列表",
			"allowlistPlaceholder": "name@example.com",
			"allowlistAdd": "添加",
			"allowlistRemove": "移除",
			"allowlistEmpty": "尚未添加邮箱",
			"contacts": "联系人",
			"groupInvites": "群组邀请",
			"contactsList": "联系人",
			"contactPlaceholder": "输入邮箱地址",
			"contactReceive": "仅收件",
			"contactExecute": "可执行",
			"contactsEmpty": "尚未添加联系人",
			"groups": "群组",
			"groupsEmpty": "尚未创建或加入群组",
			"groupNamePlaceholder": "输入群组名称",
			"createGroup": "新建群组",
			"groupId": "群组 ID",
			"groupOwner": "群主",
			"groupInvitesEmpty": "暂无待处理邀请",
			"groupAccepting": "正在接受…",
			"groupAccepted": "已接受",
			"groupOwnerRole": "群主",
			"groupMemberRole": "成员",
			"groupInvitePending": "待处理邀请",
			"groupAccept": "接受",
			"groupDecline": "拒绝",
			"groupSync": "同步名单",
			"groupLeave": "退出群组",
			"groupDissolve": "解散群组",
			"groupProfile": "群组 profile",
			"groupProfilePlaceholder": "输入这组协作的说明，支持自由文本或 Markdown",
			"groupProfileLoading": "正在读取…",
			"groupProfileUpdated": "更新于",
			"invitePlaceholder": "输入成员邮箱",
			"invite": "邀请",
			"add": "添加",
			"remove": "移除",
			"groupRecipient": "选择群组",
			"groupRecipientPlaceholder": "选择后展开为成员邮箱",
			"groupWorkspace": "群组工作目录",
			"groupWorkspaceDefault": "未绑定，使用默认工作区",
			"groupWorkspacePlaceholder": "输入本机绝对路径",
			"groupWorkspaceClear": "解除绑定",
			"passwordSet": "已配置密码",
			"passwordUnset": "未配置密码",
			"workspacePath": "授权工作区",
			"workspacePlaceholder": "/path/to/authorized/workspace",
			"advanced": "高级连接设置",
			"baseUrl": "HTTP/JMAP 地址",
			"smtpHost": "SMTP 主机",
			"smtpPort": "SMTP 端口",
			"smtpPortAuto": "自动",
			"groupManifestPath": "签名分组清单路径",
			"groupManifestPublicKey": "签名分组清单公钥",
			"overridden": "已覆盖",
			"reset": "恢复默认",
			"invalid": "请填写有效内容。",
			"invalidNumber": "请输入数字，或留空使用默认值。",
			"settingsReadOnly": "当前设置为只读。",
			"settingsUnavailable": "插件当前未加载，暂时无法配置。",
			"settingsSaveFailed": "设置未被接受，请检查后重试。",
			"save": "保存",
			"saving": "保存中…",
			"verifyMailbox": "验证邮箱连接",
			"verifyingMailbox": "验证中…",
			"mailboxVerified": "邮箱认证、发信和收信均可用。",
			"logout": "退出邮箱登录",
			"searchPlaceholder": "搜索当前邮箱",
			"scheduledTasks": "定时任务",
			"scheduledTaskNew": "新建任务",
			"scheduledTaskEdit": "编辑定时任务",
			"scheduledTaskName": "任务名称（可选）",
			"scheduledTaskTime": "触发时间",
			"scheduledTaskInterval": "间隔天数",
			"scheduledTaskPrompt": "任务提示词",
			"scheduledTaskSave": "保存",
			"scheduledTaskDays": "天一次",
			"scheduledTaskEnabled": "已启用",
			"scheduledTaskDisabled": "已停用",
			"scheduledTaskLastRun": "最近运行：",
			"scheduledTaskNextRun": "下次运行：",
			"scheduledTaskNeverRun": "尚未运行",
			"scheduledTaskScheduleUnavailable": "调度未挂载",
			"scheduledTaskRequired": "请填写触发时间、间隔天数和任务提示词。",
			"scheduledTaskDeleteConfirm": "确定删除这个定时任务吗？",
			"scheduledTaskEmpty": "还没有定时任务",
			"edit": "编辑",
			"disable": "停用",
			"enable": "启用",
			"delete": "删除"
		};
		const en = {
			"type.label": "Aimi Network",
			"guide.title": "Aimi Network",
			"guide.description": "View tasks, send requests, and follow results",
			"refresh": "Refresh",
			"mailbox": "Mailbox",
			"workbench": "Workbench",
			"workbenchDescription": "See project lines, open work, and recent collaboration at a glance",
			"workbenchTotal": "Total tasks",
			"workbenchOpen": "Open",
			"workbenchOpenHint": "Project lines needing attention",
			"workbenchProjects": "Project lines",
			"workbenchProjectsHint": "Channels grouped into collaboration lines",
			"workbenchCompleted": "Completed",
			"workbenchCompletedHint": "Project lines that are closed",
			"projectLines": "Project line status",
			"recentActivity": "Recent activity",
			"inbox": "Inbox",
			"outbox": "Sent",
			"statusFilter": "Task status",
			"unconfigured": "Mailbox not configured",
			"connected": "Connected",
			"connecting": "Connecting",
			"disconnected": "Disconnected",
			"error": "Connection error",
			"mailCapabilities": "Mailbox capabilities",
			"mailAuthentication": "Auth",
			"mailSending": "Send",
			"mailReceiving": "Receive",
			"mailAamp": "AAMP",
			"available": "Available",
			"unavailable": "Unavailable",
			"directoryUnavailable": "Mailbox directory is unavailable: suggestions come from the local cache. This is not a disconnected mailbox; the connection status is shown above.",
			"workspace": "Workspace",
			"workspaceDefault": "Default workspace",
			"group": "Group",
			"preset": "Assistant preset",
			"newTask": "New task",
			"taskList": "Tasks",
			"empty": "No collaboration tasks yet",
			"selectTask": "Select a task to view details",
			"all": "All",
			"open": "Open",
			"inboundTasks": "Received",
			"outboundTasks": "Sent",
			"completedTasks": "Completed",
			"tasksInChannel": "tasks",
			"channelId": "Channel ID",
			"noInboundTask": "This channel has no inbound task to reply to",
			"target": "Recipient mailboxes",
			"targetPlaceholder": "Enter multiple addresses separated by commas, semicolons, or new lines",
			"recipientCount": "Multiple recipients selected",
			"title": "Title",
			"body": "Task",
			"attachments": "Attachments",
			"attachmentPathPlaceholder": "Optional, one absolute local attachment path per line",
			"attachmentCopied": "Path copied",
			"send": "Send",
			"cancel": "Cancel",
			"reply": "Reply with result",
			"replyPlaceholder": "Write a result for the other assistant",
			"submit": "Send reply",
			"sending": "Sending…",
			"inboundPermissionMode": "权限（收到邮件）",
			"inboundPermissionFull": "全部同意",
			"inboundPermissionWorkspace": "工作区内同意",
			"inboundPermissionApproval": "需审批",
			"sendApprovalMode": "邮件发送审批",
			"sendApprovalNone": "全部同意",
			"sendApprovalAll": "需审批",
			"agentInitiative": "Agent initiative (1-3)",
			"defaultReply": "Default reply for receive-only mail",
			"defaultReplyPlaceholder": "Leave empty to disable automatic replies.",
			"sendApprovalTitle": "邮件发送审批",
			"sendApprovalExpires": "有效期至",
			"sendApprovalFrom": "发件人",
			"sendApprovalTo": "收件人",
			"sendApprovalSubject": "主题",
			"sendApprovalBody": "正文",
			"sendApprovalAttachments": "附件",
			"sendApprovalReason": "审批原因",
			"sendApprovalApprove": "同意发送",
			"sendApprovalReject": "拒绝发送",
			"from": "From",
			"to": "To",
			"waitingForReply": "Task sent. Waiting for a reply. Start a new task when more collaboration is needed.",
			"agentAutoReply": "Agent replied automatically",
			"userReplied": "Replied manually",
			"resultReceived": "Result received from the other assistant",
			"completedHint": "This task is complete.",
			"taskMessage": "Task",
			"resultMessage": "Result",
			"ackMessage": "Acknowledgement",
			"helpMessage": "Help requested",
			"mailMessage": "Regular email",
			"collaborationMessage": "Collaboration message",
			"session": "dsh session",
			"openSession": "Open session",
			"taskId": "Task ID",
			"participants": "Participants",
			"agentObservation": "Agent status",
			"sessionState": "Session status",
			"running": "Running",
			"idle": "Idle",
			"stored": "Stored",
			"missing": "Unavailable",
			"noSession": "No session linked",
			"lastActivity": "Last activity",
			"pending": "Pending",
			"delivered": "Delivered",
			"completed": "Completed",
			"rejected": "Rejected",
			"help_needed": "Needs help",
			"failed": "Failed",
			"inbound": "Received",
			"outbound": "Sent",
			"received": "Received mail",
			"sent": "Sent mail",
			"loadFailed": "A2A data is temporarily unavailable",
			"required": "Complete the required fields",
			"settings": "Settings",
			"setupTitle": "Set up Aimi Network",
			"setupDescription": "The plugin is installed. Ask the dsh Agent to configure it for you.",
			"setupSteps": "Send “Install and configure Aimi Network”. The Agent will guide you through model checks, mailbox authorization, workspace setup, and contact permissions.",
			"close": "Close",
			"email": "Mailbox account",
			"emailPlaceholder": "<your-email>@example.test",
			"password": "Mailbox password or authorization code",
			"mailProvider": "Mail service",
			"mailProviderAuto": "Auto detect",
			"mailProviderGmail": "Gmail",
			"mailProviderQq": "QQ Mail",
			"mailProviderWecom": "WeCom Mail",
			"mailProviderGeneric": "Other mail",
			"mailReceiveProtocol": "Receive protocol",
			"mailReceiveAuto": "Auto select",
			"mailReceiveJmap": "JMAP",
			"mailReceiveImap": "IMAP",
			"imapHost": "IMAP host",
			"imapPort": "IMAP port",
			"imapSecure": "IMAP TLS",
			"imapMailbox": "IMAP mailbox",
			"enabled": "Enabled",
			"disabled": "Disabled",
			"oauthAuthorize": "Authorize mailbox",
			"oauthReauthorize": "Reauthorize mailbox",
			"allowlistTitle": "Contacts",
			"allowlistPlaceholder": "name@example.com",
			"allowlistAdd": "Add",
			"allowlistRemove": "Remove",
			"allowlistEmpty": "No allowed senders",
			"contacts": "Contacts",
			"groupInvites": "Group invitations",
			"contactsList": "Contacts",
			"contactPlaceholder": "Enter an email address",
			"contactReceive": "Receive only",
			"contactExecute": "Can execute",
			"contactsEmpty": "No contacts yet",
			"groups": "Groups",
			"groupsEmpty": "No groups yet",
			"groupNamePlaceholder": "Enter a group name",
			"createGroup": "Create group",
			"groupId": "Group ID",
			"groupOwner": "Owner",
			"groupInvitesEmpty": "No pending invitations",
			"groupAccepting": "Accepting…",
			"groupAccepted": "Accepted",
			"groupOwnerRole": "Owner",
			"groupMemberRole": "Member",
			"groupInvitePending": "Pending invitation",
			"groupAccept": "Accept",
			"groupDecline": "Decline",
			"groupSync": "Sync roster",
			"groupLeave": "Leave group",
			"groupDissolve": "Dissolve group",
			"groupProfile": "Group profile",
			"groupProfilePlaceholder": "Describe this collaboration in plain text or Markdown",
			"groupProfileLoading": "Loading…",
			"groupProfileUpdated": "Updated",
			"invitePlaceholder": "Enter member email",
			"invite": "Invite",
			"add": "Add",
			"remove": "Remove",
			"groupRecipient": "Choose group",
			"groupRecipientPlaceholder": "Expand to member addresses",
			"groupWorkspace": "Group workspace directory",
			"groupWorkspaceDefault": "Unbound, use the default workspace",
			"groupWorkspacePlaceholder": "Enter an absolute local path",
			"groupWorkspaceClear": "Unbind",
			"passwordSet": "Password configured",
			"passwordUnset": "Password not configured",
			"workspacePath": "Authorized workspace",
			"workspacePlaceholder": "/path/to/authorized/workspace",
			"advanced": "Advanced connection settings",
			"baseUrl": "HTTP/JMAP URL",
			"smtpHost": "SMTP host",
			"smtpPort": "SMTP port",
			"smtpPortAuto": "Auto",
			"groupManifestPath": "Signed group manifest path",
			"groupManifestPublicKey": "Signed group manifest public key",
			"overridden": "Overridden",
			"reset": "Reset to default",
			"invalid": "Enter a valid value.",
			"invalidNumber": "Enter a number, or leave blank to use the default.",
			"settingsReadOnly": "This deployment stores settings read-only.",
			"settingsUnavailable": "This plugin is not loaded, so it cannot be configured right now.",
			"settingsSaveFailed": "The settings were not accepted; check the values and try again.",
			"save": "Save",
			"saving": "Saving…",
			"verifyMailbox": "Verify mailbox connection",
			"verifyingMailbox": "Verifying…",
			"mailboxVerified": "Mailbox authentication, sending, and receiving are working.",
			"logout": "Sign out of mailbox",
			"searchPlaceholder": "Search this mailbox",
			"scheduledTasks": zh.scheduledTasks,
			"scheduledTaskNew": zh.scheduledTaskNew,
			"scheduledTaskEdit": zh.scheduledTaskEdit,
			"scheduledTaskName": zh.scheduledTaskName,
			"scheduledTaskTime": zh.scheduledTaskTime,
			"scheduledTaskInterval": zh.scheduledTaskInterval,
			"scheduledTaskPrompt": zh.scheduledTaskPrompt,
			"scheduledTaskSave": zh.scheduledTaskSave,
			"scheduledTaskDays": zh.scheduledTaskDays,
			"scheduledTaskEnabled": zh.scheduledTaskEnabled,
			"scheduledTaskDisabled": zh.scheduledTaskDisabled,
			"scheduledTaskLastRun": zh.scheduledTaskLastRun,
			"scheduledTaskNextRun": zh.scheduledTaskNextRun,
			"scheduledTaskNeverRun": zh.scheduledTaskNeverRun,
			"scheduledTaskScheduleUnavailable": zh.scheduledTaskScheduleUnavailable,
			"scheduledTaskRequired": zh.scheduledTaskRequired,
			"scheduledTaskDeleteConfirm": zh.scheduledTaskDeleteConfirm,
			"scheduledTaskEmpty": zh.scheduledTaskEmpty,
			"edit": zh.edit,
			"disable": zh.disable,
			"enable": zh.enable,
			"delete": zh.delete
		};
		// src/client/index.ts
		const ID = "@rockyft/dsh-aamp-ui";
		const KIND = "ami-aamp";
		function definition(t) {
			return {
				id: ID,
				kind: KIND,
				title: () => t("type.label"),
				guide: [{
					id: "aamp",
					order: 20,
					title: () => t("guide.title"),
					description: () => t("guide.description")
				}],
				keepMounted: true
			};
		}
		const inject = [
			"slots",
			"locale",
			"sidebarRightTabs",
			"uiWorkspace"
		];
		function apply(ctx) {
			const t = ctx.locale.bind(NS);
			const uiWorkspace = ctx.get("uiWorkspace");
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "ami-aamp-ui: dictionaries");
			ctx.effect(() => ctx.sidebarRightTabs.register(definition(t)), "ami-aamp-ui: tab type");
			ctx.effect(() => ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({
				name: "sidebar.right.pane.tab",
				key: ID,
				locale: NS
			}, (props) => (0, react.createElement)(AampBody, {
				...props,
				openSession: (sessionId) => {
					uiWorkspace.openSession(sessionId);
				}
			}))), "ami-aamp-ui: body");
			ctx.effect(() => ctx.slots.inject("sidebar.right.pane.tab.title", () => ctx.slots.register({
				name: "sidebar.right.pane.tab.title",
				key: ID,
				locale: NS
			}, AampTitle)), "ami-aamp-ui: title");
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

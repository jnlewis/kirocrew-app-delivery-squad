import { useAppApi, useLanguageGeneration } from "@kirocrew/app-sdk";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, AtSign, Bug, ChartColumn, Check, ChevronLeft, ChevronRight, CircleDot, Clock, Copy, Download, Ellipsis, FastForward, FlaskConical, FolderGit2, GitMerge, Hammer, Info, ListChecks, Lock, MessageSquare, NotebookPen, Pencil, Play, Plus, RefreshCw, Rocket, RotateCw, ScrollText, Search, SearchCheck, ShieldCheck, Square, Trash2, UserCheck, Users, X } from "lucide-react";
import { Badge, Btn, Card, ContentSkeleton, EmptyState, ErrorNotice, Input } from "@kirocrew/app-sdk/ui";
import { Fragment as Fragment$1, jsx, jsxs } from "react/jsx-runtime";
// src/api.ts
var BASE = "/api/apps/delivery-squad";
var ROLES = [
	"analyst",
	"developer",
	"reviewer",
	"release",
	"tpm"
];
var ApiError = class extends Error {};
var api = null;
function bindApi(value) {
	api = value;
}
async function post(path, body = {}) {
	if (!api) throw new ApiError("host API is not ready");
	try {
		return await api.post(`${BASE}/${path}`, body);
	} catch (error) {
		const e = error;
		if (typeof e?.body === "string") {
			let message = `Request failed (HTTP ${e.status})`;
			try {
				const parsed = JSON.parse(e.body);
				if (parsed.error) message = parsed.error;
			} catch {}
			throw new ApiError(message);
		}
		throw new ApiError(e?.message ?? String(error));
	}
}
var squadApi = {
	state: () => post("state"),
	repos: () => post("repos"),
	models: () => post("models"),
	create: (line) => post("create", { line }),
	update: (id, line) => post("edit", {
		id,
		line
	}),
	rename: (id, name) => post("rename", {
		id,
		name
	}),
	tasks: (refresh = false) => post("tasks", { refresh }),
	errors: (id) => post("errors", { id }),
	logs: (query) => post("logs", query),
	about: () => post("about"),
	versionCheck: (refresh = false) => post("version_check", { refresh }),
	updateNotify: (on) => post("update_notify", { on }),
	selfUpdate: () => post("self_update"),
	updateStatus: () => post("update_status"),
	debug: (on) => post("debug", { on }),
	debugLog: (squad, start, end) => post("debug_log", {
		squad,
		start,
		end
	}),
	remove: (id) => post("delete", { id }),
	start: (id) => post("start", { id }),
	stop: (id) => post("stop", { id }),
	runNow: (id) => post("run_now", { id })
};
// src/SquadIcon.tsx
/** The Delivery Squad logo (same drawing as assets/icon.svg). */
var SPARK = "M0-24Q3-3 21 0Q3 3 0 24Q-3 3-21 0Q-3-3 0-24";
function SquadIcon({ size = 18 }) {
	return /* @__PURE__ */ jsxs("svg", {
		width: size,
		height: size,
		viewBox: "0 0 100 100",
		"aria-hidden": true,
		focusable: "false",
		children: [
			/* @__PURE__ */ jsx("rect", {
				width: "100",
				height: "100",
				rx: "23",
				fill: "#C3FA64"
			}),
			/* @__PURE__ */ jsx("path", {
				d: "M19 49 37 67 68 36",
				stroke: "#152517",
				strokeWidth: 11,
				fill: "none",
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}),
			/* @__PURE__ */ jsx("path", {
				transform: "translate(73 65) scale(0.62)",
				fill: "#152517",
				d: SPARK
			}),
			/* @__PURE__ */ jsx("path", {
				transform: "translate(33 29) scale(0.41)",
				fill: "#152517",
				d: SPARK
			})
		]
	});
}
// src/RepoPicker.tsx
var REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
function RepoPicker({ mode, repos, loading, error, onReload, value, onChange, taken, label }) {
	const [query, setQuery] = useState("");
	const selected = new Set(value.map((v) => v.toLowerCase()));
	const q = query.trim().toLowerCase();
	const rows = useMemo(() => {
		return (q ? repos.filter((r) => r.repo.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)) : repos).slice(0, 60);
	}, [repos, q]);
	const typed = query.trim();
	const canAddTyped = REPO_RE.test(typed) && !repos.some((r) => r.repo.toLowerCase() === typed.toLowerCase());
	function toggle(repo) {
		const key = repo.toLowerCase();
		if (taken[key]) return;
		if (mode === "single") {
			onChange([repo]);
			return;
		}
		onChange(selected.has(key) ? value.filter((v) => v.toLowerCase() !== key) : [...value, repo]);
	}
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-picker",
		children: [
			mode === "multi" && value.length > 0 && /* @__PURE__ */ jsx("div", {
				className: "dsq-chips",
				"aria-label": "Selected repositories",
				children: value.map((repo, i) => /* @__PURE__ */ jsxs("span", {
					className: "dsq-chip",
					children: [
						i === 0 && /* @__PURE__ */ jsx("span", {
							className: "dsq-chip-tag",
							children: "primary"
						}),
						repo,
						/* @__PURE__ */ jsx("button", {
							type: "button",
							"aria-label": `Remove ${repo}`,
							onClick: () => toggle(repo),
							children: /* @__PURE__ */ jsx(X, { size: 12 })
						})
					]
				}, repo))
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-picker-search",
				children: [/* @__PURE__ */ jsx(Input, {
					placeholder: "Search your repositories, or type owner/name",
					value: query,
					onChange: (e) => setQuery(e.target.value),
					"aria-label": label,
					spellCheck: false,
					onKeyDown: (e) => {
						if (e.key === "Enter" && canAddTyped) {
							e.preventDefault();
							toggle(typed);
							setQuery("");
						}
					}
				}), /* @__PURE__ */ jsx(Btn, {
					type: "button",
					onClick: onReload,
					busy: loading,
					title: "Reload repositories from gh",
					children: /* @__PURE__ */ jsx(RefreshCw, { size: 14 })
				})]
			}),
			error && /* @__PURE__ */ jsxs("p", {
				className: "dsq-hint dsq-warn",
				children: [
					"Couldn't list your repositories (",
					error,
					"). You can type owner/name instead."
				]
			}),
			/* @__PURE__ */ jsxs("ul", {
				className: "dsq-repo-list",
				role: "listbox",
				"aria-multiselectable": mode === "multi",
				children: [
					canAddTyped && /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("button", {
						type: "button",
						className: "dsq-repo-row",
						onClick: () => {
							toggle(typed);
							setQuery("");
						},
						children: [
							/* @__PURE__ */ jsx(Plus, { size: 14 }),
							" ",
							/* @__PURE__ */ jsxs("span", {
								className: "dsq-mono",
								children: ["Use ", typed]
							})
						]
					}) }),
					rows.map((r) => {
						const key = r.repo.toLowerCase();
						const on = selected.has(key);
						const usedBy = taken[key];
						return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("button", {
							type: "button",
							role: "option",
							"aria-selected": on,
							disabled: !!usedBy,
							className: `dsq-repo-row${on ? " is-on" : ""}`,
							onClick: () => toggle(r.repo),
							children: [
								/* @__PURE__ */ jsx("span", {
									className: `dsq-box${mode === "single" ? " is-radio" : ""}`,
									children: on && /* @__PURE__ */ jsx(Check, { size: 12 })
								}),
								/* @__PURE__ */ jsxs("span", {
									className: "dsq-repo-main",
									children: [/* @__PURE__ */ jsx("span", {
										className: "dsq-mono",
										children: r.repo
									}), r.description && /* @__PURE__ */ jsx("span", {
										className: "dsq-repo-desc",
										children: r.description
									})]
								}),
								usedBy && /* @__PURE__ */ jsxs("span", {
									className: "dsq-repo-note",
									children: ["used by ", usedBy]
								}),
								r.private && /* @__PURE__ */ jsx(Lock, {
									size: 12,
									"aria-label": "private"
								})
							]
						}) }, r.repo);
					}),
					!loading && rows.length === 0 && !canAddTyped && /* @__PURE__ */ jsx("li", {
						className: "dsq-hint dsq-pad",
						children: "No repositories match."
					})
				]
			})
		]
	});
}
// src/personas.tsx
/** A squad's members, top to bottom. Personas without a role are future state. */
var FLOW = [
	{
		key: "analyst",
		role: "analyst",
		title: "Analyst",
		icon: /* @__PURE__ */ jsx(NotebookPen, { size: 16 }),
		description: "Picks up a new issue, finds missing requirements and gaps, and refines it into user stories with acceptance criteria as a comment on the issue.",
		handoff: "agent: ready-for-dev",
		mention: {
			handle: "@analyst",
			where: "an issue comment"
		}
	},
	{
		key: "developer",
		role: "developer",
		title: "Developer",
		icon: /* @__PURE__ */ jsx(Hammer, { size: 16 }),
		description: "Picks up the user stories, plans the technical implementation, then builds it and raises a pull request in each code repository it changes.",
		handoff: "agent: needs-review",
		mention: {
			handle: "@developer",
			where: "an issue or PR comment"
		},
		limit: {
			key: "max_builds",
			label: "Max concurrent builds",
			fallback: 1
		}
	},
	{
		key: "reviewer",
		role: "reviewer",
		title: "Reviewer",
		icon: /* @__PURE__ */ jsx(SearchCheck, { size: 16 }),
		description: "Independently reviews each pull request the developer raises, runs its checks, and approves it or asks for changes.",
		handoff: "agent: approved",
		mention: {
			handle: "@reviewer",
			where: "a PR comment"
		},
		limit: {
			key: "max_rounds",
			label: "Max review rounds",
			fallback: 3
		}
	},
	{
		key: "release",
		role: "release",
		title: "Release Manager",
		icon: /* @__PURE__ */ jsx(Rocket, { size: 16 }),
		description: "Owns pipelines and delivery. It learns how each repository deploys, follows every merge to staging and posts the link, sends a failed deploy back to the developer, and releases to production on /release.",
		handoff: "agent: in-staging",
		mention: {
			handle: "@release",
			where: "an issue comment"
		}
	},
	{
		key: "tester",
		title: "Tester",
		icon: /* @__PURE__ */ jsx(FlaskConical, { size: 16 }),
		description: "Runs end-to-end regression tests against the deployed application."
	},
	{
		key: "tpm",
		role: "tpm",
		title: "Technical Product Manager",
		icon: /* @__PURE__ */ jsx(ChartColumn, { size: 16 }),
		description: "Oversees the whole product, from what it does to how it is built, and regularly suggests improvements. The only worker that raises tickets.",
		oversees: true,
		mention: {
			handle: "@tpm",
			where: "an issue or PR comment"
		},
		limited: "For now it raises the tickets the squad asks for, avoids duplicates, and answers questions about what changed and why."
	}
];
var persona = (key) => FLOW.find((p) => p.key === key);
/** The wizard's Squad step: the personas in order, with the human gates between them. */
var WIZARD_FLOW = [
	{
		kind: "persona",
		meta: persona("analyst"),
		step: 1,
		next: {
			text: "passes on with",
			label: "agent: ready-for-dev"
		}
	},
	{
		kind: "persona",
		meta: persona("developer"),
		step: 2,
		next: {
			text: "posts its plan and waits with",
			label: "agent: awaiting-approval"
		}
	},
	{
		kind: "gate",
		meta: {
			key: "auto_build",
			title: "Human approval",
			icon: /* @__PURE__ */ jsx(UserCheck, { size: 16 }),
			description: "Someone the Security setting allows replies /approve to the plan before building starts.",
			bypassLabel: "Bypass: build without waiting for approval",
			bypassedDescription: "Skipped. The developer starts building on its next check after it posts the plan."
		},
		next: {
			text: "on /approve, the developer builds and opens its PRs with",
			label: "agent: needs-review"
		}
	},
	{
		kind: "persona",
		meta: persona("reviewer"),
		step: 3,
		next: {
			text: "passes on with",
			label: "agent: approved"
		}
	},
	{
		kind: "gate",
		meta: {
			key: "auto_merge",
			title: "Human merges the PR",
			icon: /* @__PURE__ */ jsx(GitMerge, { size: 16 }),
			description: "A person checks the approved pull request and merges it.",
			bypassLabel: "Bypass: merge approved PRs automatically if permitted by branch protection rules",
			bypassedDescription: "Skipped. The reviewer merges each PR it approves when the branch protection rules allow it. If they don't, it comments to say why and the PR goes to agent: needs-human."
		},
		next: { text: "then" }
	},
	{
		kind: "persona",
		meta: persona("release"),
		step: 4,
		next: {
			text: "deploys the merge to staging and posts the link with",
			label: "agent: in-staging"
		}
	},
	{
		kind: "persona",
		meta: persona("tester"),
		step: 5,
		next: { text: "then" }
	},
	{
		kind: "gate",
		meta: {
			key: "auto_release",
			title: "Human releases",
			icon: /* @__PURE__ */ jsx(UserCheck, { size: 16 }),
			description: "Someone the Security setting allows checks it in staging and replies /release on the issue. The release manager then releases it to production and closes the issue.",
			bypassLabel: "Bypass: release from staging automatically when CI on the default branch is green and no high-priority ticket is open",
			bypassedDescription: "Skipped. The release manager releases each issue from staging on its own, unless someone has commented on it there. Until the Tester joins, nobody checks staging first."
		}
	},
	{
		kind: "persona",
		meta: persona("tpm")
	}
];
var ACTIVE = FLOW.filter((p) => !!p.role);
var META = Object.fromEntries(ACTIVE.map((p) => [p.role, p]));
// src/Wizard.tsx
var SQUAD_LABEL = "Delivery Squad";
var STEPS = [
	"Code repository",
	"Issue tracker",
	"Workers",
	"Steering & security",
	"Save"
];
var LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
var STEERING_HINT = {
	analyst: "e.g. Our users are café staff on tablets. Write stories from the customer and barista point of view.",
	developer: "e.g. This is a Next.js app using pnpm. Put API handlers in app/api. Run pnpm test before opening a PR.",
	reviewer: "e.g. Focus on security and accessibility. Our style guide is docs/STYLE.md.",
	tpm: "e.g. Our roadmap is in docs/ROADMAP.md. Keep tickets short and link the PRs they affect.",
	release: "e.g. Staging is https://staging.example.com. Production deploys run from the deploy-prod workflow."
};
var SHARED_STEERING_HINT = "e.g. A Next.js monorepo for a café ordering app. Product docs are in docs/. Write in plain English for non-technical staff.";
var SHARED_GUARDRAIL_HINT = "e.g. Never touch the infra/ folder\nKeep each change small and focused";
var GUARDRAIL_HINT = {
	analyst: "e.g. Every story needs at least one acceptance criterion\nFlag anything touching payments as a gap",
	developer: "e.g. Do not add new dependencies without saying why\nNever edit the database migrations folder",
	reviewer: "e.g. Reject PRs without tests for new logic",
	tpm: "e.g. Never mark a ticket high priority unless it blocks other work",
	release: "e.g. Never release on a Friday afternoon"
};
function toDraft(role, e) {
	return {
		model: e.model,
		agent: e.agent,
		steering: e.steering,
		guardrails: e.guardrails.join("\n"),
		limit: String(META[role].limit ? e[META[role].limit.key] ?? META[role].limit.fallback : "")
	};
}
function fromDraft(role, d) {
	return {
		name: META[role].title,
		model: d.model,
		agent: d.agent.trim(),
		steering: d.steering.trim(),
		guardrails: d.guardrails.split("\n").map((g) => g.trim()).filter(Boolean),
		...META[role].limit ? { [META[role].limit.key]: Number.parseInt(d.limit, 10) } : {}
	};
}
function workspaceErrors(value) {
	const v = value.trim();
	return !v || v.startsWith("/") || v.startsWith("~/") ? [] : ["Workspace folder must be an absolute path, such as ~/delivery-squad/my-squad."];
}
function intervalErrors(value) {
	const n = Number(value);
	return Number.isInteger(n) && n >= 60 && n <= 86400 ? [] : ["Check interval must be 60–86400 seconds."];
}
function engineerErrors(role, d) {
	const meta = META[role];
	const out = [];
	const limit = Number(d.limit);
	if (meta.limit && (!Number.isInteger(limit) || limit < 1 || limit > 10)) out.push(`${meta.limit.label} must be 1–10.`);
	return out;
}
function Wizard({ editing, allLines, defaults, repos, reposLoading, reposError, github, onReloadRepos, models, onCancel, onSave }) {
	const [step, setStep] = useState(0);
	const [maxStep, setMaxStep] = useState(editing ? STEPS.length - 1 : 0);
	const [codeRepos, setCodeRepos] = useState(editing?.code_repos ?? []);
	const [issueOverride, setIssueOverride] = useState(editing && editing.issue_repo !== editing.code_repos[0] ? editing.issue_repo : null);
	const [showOtherIssue, setShowOtherIssue] = useState(issueOverride !== null && !codeRepos.includes(issueOverride ?? ""));
	const [engineers, setEngineers] = useState(() => Object.fromEntries(ROLES.map((r) => [r, toDraft(r, editing?.[r] ?? defaults[r])])));
	const [interval, setIntervalSecs] = useState(String(editing?.interval_secs ?? defaults.interval_secs));
	const [workspace, setWorkspace] = useState(editing?.workspace ?? "");
	const [requireLabel, setRequireLabel] = useState(editing?.require_label ?? false);
	const [access, setAccess] = useState(editing?.access ?? "owners");
	const [allowlist, setAllowlist] = useState((editing?.allowlist ?? []).join(", "));
	const [shared, setShared] = useState({
		steering: editing?.steering ?? "",
		guardrails: (editing?.guardrails ?? []).join("\n")
	});
	const [bypass, setBypass] = useState({
		auto_build: editing?.auto_build ?? false,
		auto_merge: editing?.auto_merge ?? false,
		auto_release: editing?.auto_release ?? false
	});
	const [name, setName] = useState(editing?.name ?? "");
	const [nameTouched, setNameTouched] = useState(!!editing);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);
	const issueRepo = showOtherIssue ? issueOverride ?? "" : issueOverride && codeRepos.includes(issueOverride) ? issueOverride : codeRepos[0] ?? "";
	const lineName = nameTouched ? name : issueRepo.split("/")[1] ?? "";
	const allowed = allowlist.split(/[\s,]+/).map((l) => l.replace(/^@/, "")).filter(Boolean);
	const badLogin = access === "list" ? allowed.find((l) => !LOGIN.test(l)) : void 0;
	const { takenCode, takenIssue } = useMemo(() => {
		const code = {};
		const issue = {};
		for (const l of allLines) {
			if (l.id === editing?.id) continue;
			l.code_repos.forEach((r) => {
				code[r.toLowerCase()] = l.name;
			});
			issue[l.issue_repo.toLowerCase()] = l.name;
		}
		return {
			takenCode: code,
			takenIssue: issue
		};
	}, [allLines, editing]);
	const ghBlocked = github !== null && github.state !== "ok";
	const ghError = github?.state === "missing" ? "GitHub CLI is not installed." : "GitHub CLI is not signed in.";
	const stepErrors = [
		ghBlocked ? [ghError] : codeRepos.length ? [] : ["Select at least one repository."],
		issueRepo ? takenIssue[issueRepo.toLowerCase()] ? [`${issueRepo} is already the issue tracker for “${takenIssue[issueRepo.toLowerCase()]}”.`] : [] : ["Select the repository to read issues from."],
		[
			...ROLES.flatMap((r) => engineerErrors(r, engineers[r])),
			...intervalErrors(interval),
			...workspaceErrors(workspace)
		],
		badLogin ? [`“${badLogin}” is not a GitHub user name.`] : [],
		ghBlocked ? [ghError] : !lineName.trim() ? ["Give the squad a name."] : allLines.some((l) => l.id !== editing?.id && l.name.toLowerCase() === lineName.trim().replace(/\s+/g, " ").toLowerCase()) ? [`Another squad is already called “${lineName.trim()}”.`] : []
	];
	const blocking = stepErrors[step];
	function go(next) {
		setError(null);
		setStep(next);
		setMaxStep((m) => Math.max(m, next));
	}
	function setEng(role, patch) {
		setEngineers((cur) => ({
			...cur,
			[role]: {
				...cur[role],
				...patch
			}
		}));
	}
	async function save() {
		const firstBad = stepErrors.findIndex((e) => e.length);
		if (firstBad >= 0) {
			setStep(firstBad);
			return;
		}
		setSaving(true);
		setError(null);
		try {
			await onSave({
				name: lineName.trim(),
				code_repos: codeRepos,
				issue_repo: issueRepo,
				interval_secs: Number.parseInt(interval, 10),
				workspace: workspace.trim(),
				require_label: requireLabel,
				access,
				allowlist: access === "list" ? allowed : [],
				steering: shared.steering.trim(),
				guardrails: shared.guardrails.split("\n").map((g) => g.trim()).filter(Boolean),
				auto_build: bypass.auto_build,
				auto_merge: bypass.auto_merge,
				auto_release: bypass.auto_release,
				analyst: fromDraft("analyst", engineers.analyst),
				developer: fromDraft("developer", engineers.developer),
				reviewer: fromDraft("reviewer", engineers.reviewer),
				release: fromDraft("release", engineers.release),
				tpm: fromDraft("tpm", engineers.tpm)
			});
		} catch (e) {
			setError(e.message);
		} finally {
			setSaving(false);
		}
	}
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-wizard",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-wizard-head",
				children: [/* @__PURE__ */ jsx("h2", { children: editing ? `Edit “${editing.name}”` : "New squad" }), /* @__PURE__ */ jsxs(Btn, {
					type: "button",
					onClick: onCancel,
					"aria-label": "Cancel",
					children: [/* @__PURE__ */ jsx(X, { size: 14 }), " Cancel"]
				})]
			}),
			/* @__PURE__ */ jsx("ol", {
				className: "dsq-steps",
				children: STEPS.map((label, i) => /* @__PURE__ */ jsx("li", {
					"aria-current": i === step ? "step" : void 0,
					children: /* @__PURE__ */ jsxs("button", {
						type: "button",
						disabled: i > maxStep || saving,
						className: `dsq-step${i === step ? " is-current" : ""}${i < step || i <= maxStep && !stepErrors[i].length && i !== step ? " is-done" : ""}`,
						onClick: () => go(i),
						children: [/* @__PURE__ */ jsx("span", {
							className: "dsq-step-n",
							children: i < step && !stepErrors[i].length ? /* @__PURE__ */ jsx(Check, { size: 12 }) : i + 1
						}), /* @__PURE__ */ jsx("span", {
							className: "dsq-step-label",
							children: label
						})]
					})
				}, label))
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-step-body",
				children: [
					step === 0 && /* @__PURE__ */ jsxs("section", { children: [
						/* @__PURE__ */ jsx("h3", { children: "Where is your code?" }),
						/* @__PURE__ */ jsx(ProviderPick, {
							label: "GitHub",
							hint: "Repositories your gh login can read"
						}),
						ghBlocked ? /* @__PURE__ */ jsx(GitHubSetup, {
							github,
							loading: reposLoading,
							onRetry: onReloadRepos
						}) : /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsxs("p", {
							className: "dsq-hint",
							children: ["Select one or more repositories. Your squad branches, builds and opens pull requests here.", github?.login && /* @__PURE__ */ jsxs(Fragment$1, { children: [
								" It works as ",
								/* @__PURE__ */ jsxs("strong", { children: ["@", github.login] }),
								", the account ",
								/* @__PURE__ */ jsx("code", { children: "gh" }),
								" is signed in to."
							] })]
						}), /* @__PURE__ */ jsx(RepoPicker, {
							mode: "multi",
							label: "Code repositories",
							repos,
							loading: reposLoading,
							error: reposError,
							onReload: onReloadRepos,
							value: codeRepos,
							onChange: setCodeRepos,
							taken: takenCode
						})] })
					] }),
					step === 1 && /* @__PURE__ */ jsxs("section", { children: [
						/* @__PURE__ */ jsx("h3", { children: "Where should the squad pick up new tasks?" }),
						/* @__PURE__ */ jsx(ProviderPick, {
							label: "GitHub Issues",
							hint: "Open issues from one repository"
						}),
						/* @__PURE__ */ jsx("p", {
							className: "dsq-hint",
							children: "Pick the one repository whose issues become tasks."
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "dsq-radio-list",
							role: "radiogroup",
							"aria-label": "Issue repository",
							children: [codeRepos.map((repo) => /* @__PURE__ */ jsxs("button", {
								type: "button",
								role: "radio",
								"aria-checked": issueRepo === repo && !showOtherIssue,
								className: `dsq-repo-row${issueRepo === repo && !showOtherIssue ? " is-on" : ""}`,
								onClick: () => {
									setShowOtherIssue(false);
									setIssueOverride(repo === codeRepos[0] ? null : repo);
								},
								children: [
									/* @__PURE__ */ jsx("span", {
										className: "dsq-box is-radio",
										children: issueRepo === repo && !showOtherIssue && /* @__PURE__ */ jsx(Check, { size: 12 })
									}),
									/* @__PURE__ */ jsx("span", {
										className: "dsq-mono",
										children: repo
									}),
									repo === codeRepos[0] && /* @__PURE__ */ jsx("span", {
										className: "dsq-repo-note",
										children: "primary code repository"
									})
								]
							}, repo)), /* @__PURE__ */ jsxs("button", {
								type: "button",
								role: "radio",
								"aria-checked": showOtherIssue,
								className: `dsq-repo-row${showOtherIssue ? " is-on" : ""}`,
								onClick: () => {
									if (!showOtherIssue) setIssueOverride(null);
									setShowOtherIssue(true);
								},
								children: [
									/* @__PURE__ */ jsx("span", {
										className: "dsq-box is-radio",
										children: showOtherIssue && /* @__PURE__ */ jsx(Check, { size: 12 })
									}),
									"A different repository",
									showOtherIssue && issueOverride ? `: ${issueOverride}` : ""
								]
							})]
						}),
						showOtherIssue && /* @__PURE__ */ jsx(RepoPicker, {
							mode: "single",
							label: "Issue repository",
							repos: repos.filter((r) => r.issues && !codeRepos.some((c) => c.toLowerCase() === r.repo.toLowerCase())),
							loading: reposLoading,
							error: reposError,
							onReload: onReloadRepos,
							value: issueOverride ? [issueOverride] : [],
							onChange: (v) => setIssueOverride(v[0] ?? null),
							taken: takenIssue
						})
					] }),
					step === 2 && /* @__PURE__ */ jsxs("section", { children: [
						/* @__PURE__ */ jsx("h3", { children: "Workers" }),
						/* @__PURE__ */ jsx("p", {
							className: "dsq-hint",
							children: "Each issue moves through the squad from top to bottom. Each worker passes work on by setting the next label on the issue, as shown between the steps. All of them share one schedule and each works in its own conversation."
						}),
						/* @__PURE__ */ jsx("ol", {
							className: "dsq-flow",
							"aria-label": "Squad flow",
							children: WIZARD_FLOW.map((item, i) => {
								const p = item.meta;
								const card = item.kind === "gate" ? /* @__PURE__ */ jsx(HumanGate, {
									meta: item.meta,
									bypassed: bypass[item.meta.key],
									onBypass: (v) => setBypass((b) => ({
										...b,
										[item.meta.key]: v
									}))
								}) : item.meta.role ? /* @__PURE__ */ jsx(PersonaForm, {
									step: item.step,
									meta: item.meta,
									draft: engineers[item.meta.role],
									models,
									onChange: (patch) => setEng(item.meta.role, patch)
								}) : /* @__PURE__ */ jsx(FuturePersona, {
									step: item.step,
									meta: item.meta
								});
								return /* @__PURE__ */ jsxs(Fragment, { children: [i > 0 && (item.kind === "persona" && item.meta.oversees ? /* @__PURE__ */ jsx("li", {
									className: "dsq-flow-sep",
									role: "separator",
									children: /* @__PURE__ */ jsx("span", { children: "Oversees the whole squad" })
								}) : /* @__PURE__ */ jsx(FlowConnector, { connector: WIZARD_FLOW[i - 1].next })), /* @__PURE__ */ jsx("li", { children: card })] }, p.key);
							})
						}),
						/* @__PURE__ */ jsxs("details", {
							className: "dsq-advanced dsq-line-advanced",
							children: [
								/* @__PURE__ */ jsx("summary", { children: "Squad settings (advanced)" }),
								/* @__PURE__ */ jsxs("label", {
									className: "dsq-field dsq-interval",
									children: ["Check GitHub for work every (seconds)", /* @__PURE__ */ jsx(Input, {
										type: "number",
										min: 60,
										max: 86400,
										step: 30,
										value: interval,
										onChange: (e) => setIntervalSecs(e.target.value)
									})]
								}),
								/* @__PURE__ */ jsx("p", {
									className: "dsq-hint",
									children: "One schedule runs the whole squad: each tick, the analyst, developer and reviewer check for work in that order, so a hand-off is picked up in the same tick. Agent work continues in the background between ticks."
								}),
								/* @__PURE__ */ jsxs("label", {
									className: "dsq-field dsq-workspace",
									children: ["Workspace folder", /* @__PURE__ */ jsx(Input, {
										value: workspace,
										spellCheck: false,
										placeholder: `e.g. ${defaults.workspace_root}/my-squad`,
										onChange: (e) => setWorkspace(e.target.value)
									})]
								}),
								/* @__PURE__ */ jsxs("p", {
									className: "dsq-hint",
									children: [
										"Every worker in this squad shares this folder: each code repository is cloned once, as owner__repo, and every worker works in its own worktree.",
										editing ? "" : ` Leave it blank to use ${defaults.workspace_root}/<squad id>.`,
										editing && workspace.trim() && workspace.trim() !== editing.workspace && " Changing it starts fresh clones in the new folder; work in progress stays in the old one."
									]
								})
							]
						})
					] }),
					step === 3 && /* @__PURE__ */ jsxs("section", { children: [
						/* @__PURE__ */ jsx(SecurityPanel, {
							issueRepo,
							access,
							onAccess: setAccess,
							allowlist,
							onAllowlist: setAllowlist,
							requireLabel,
							onRequireLabel: setRequireLabel
						}),
						/* @__PURE__ */ jsx("h3", { children: "What should your workers know? (Optional)" }),
						/* @__PURE__ */ jsx("p", {
							className: "dsq-hint",
							children: "Steering is background on your project that the code doesn't tell them. Guardrails are rules they must follow."
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "dsq-steer-list",
							children: [/* @__PURE__ */ jsx(SteeringSection, {
								icon: /* @__PURE__ */ jsx(Users, { size: 15 }),
								title: "All workers",
								hint: "Added to every worker's instructions",
								steering: shared.steering,
								guardrails: shared.guardrails,
								steeringHint: SHARED_STEERING_HINT,
								guardrailHint: SHARED_GUARDRAIL_HINT,
								onChange: (patch) => setShared((cur) => ({
									...cur,
									...patch
								}))
							}), ACTIVE.map((p) => /* @__PURE__ */ jsx(SteeringSection, {
								icon: p.icon,
								title: p.title,
								hint: `Only for the ${p.title.toLowerCase()}, after the steering for all workers`,
								steering: engineers[p.role].steering,
								guardrails: engineers[p.role].guardrails,
								steeringHint: STEERING_HINT[p.role],
								guardrailHint: GUARDRAIL_HINT[p.role],
								onChange: (patch) => setEng(p.role, patch)
							}, p.role))]
						})
					] }),
					step === 4 && /* @__PURE__ */ jsxs("section", { children: [
						/* @__PURE__ */ jsx("h3", { children: "Review and save" }),
						/* @__PURE__ */ jsxs("label", {
							className: "dsq-field",
							children: ["Squad name (you can rename it later from the list)", /* @__PURE__ */ jsx(Input, {
								value: lineName,
								maxLength: 60,
								onChange: (e) => {
									setNameTouched(true);
									setName(e.target.value);
								}
							})]
						}),
						/* @__PURE__ */ jsxs("dl", {
							className: "dsq-summary",
							children: [
								/* @__PURE__ */ jsx("dt", { children: "Code" }),
								/* @__PURE__ */ jsx("dd", { children: codeRepos.map((r) => /* @__PURE__ */ jsx("code", { children: r }, r)) }),
								/* @__PURE__ */ jsx("dt", { children: "Tasks from" }),
								/* @__PURE__ */ jsxs("dd", { children: [
									/* @__PURE__ */ jsx("code", { children: issueRepo }),
									" issues",
									requireLabel && /* @__PURE__ */ jsxs(Fragment$1, { children: [" labelled ", /* @__PURE__ */ jsx("code", { children: SQUAD_LABEL })] })
								] }),
								/* @__PURE__ */ jsx("dt", { children: "Schedule" }),
								/* @__PURE__ */ jsxs("dd", { children: [
									"One schedule, every ",
									interval,
									"s"
								] }),
								/* @__PURE__ */ jsx("dt", { children: "Workspace" }),
								/* @__PURE__ */ jsx("dd", { children: /* @__PURE__ */ jsx("code", { children: workspace.trim() || `${defaults.workspace_root}/<squad id>` }) }),
								/* @__PURE__ */ jsx("dt", { children: "Approval" }),
								/* @__PURE__ */ jsx("dd", { children: bypass.auto_build ? "Bypassed: the developer builds without waiting" : "A person replies /approve to each plan" }),
								/* @__PURE__ */ jsx("dt", { children: "Merge" }),
								/* @__PURE__ */ jsx("dd", { children: bypass.auto_merge ? "Bypassed: the reviewer merges what it approves" : "A person merges each approved PR" }),
								/* @__PURE__ */ jsx("dt", { children: "Release" }),
								/* @__PURE__ */ jsx("dd", { children: bypass.auto_release ? "Bypassed: the release manager releases from staging on its own" : "A person replies /release once it is in staging" }),
								/* @__PURE__ */ jsx("dt", { children: "Who can direct it" }),
								/* @__PURE__ */ jsxs("dd", { children: [ACCESS_SUMMARY[access], access === "list" && allowed.map((l) => /* @__PURE__ */ jsx("code", { children: l }, l))] }),
								/* @__PURE__ */ jsx("dt", { children: "All workers" }),
								/* @__PURE__ */ jsx("dd", { children: steeringSummary(shared.steering, shared.guardrails) }),
								ROLES.map((role) => {
									const d = engineers[role];
									const model = d.model ? models.find((m) => m.id === d.model)?.name ?? d.model : "Default model";
									return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("dt", { children: META[role].title }), /* @__PURE__ */ jsxs("dd", { children: [model, (d.steering.trim() || d.guardrails.trim()) && ` · ${steeringSummary(d.steering, d.guardrails).toLowerCase()}`] })] }, role);
								})
							]
						}),
						/* @__PURE__ */ jsx("p", {
							className: "dsq-hint",
							children: editing ? "Saving updates the schedule in place. A running squad keeps running." : "Saving creates the squad stopped. Press Start on it when you are ready."
						})
					] })
				]
			}),
			error && /* @__PURE__ */ jsx(ErrorNotice, {
				message: error,
				variant: "inline"
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-wizard-foot",
				children: [
					/* @__PURE__ */ jsxs(Btn, {
						type: "button",
						disabled: step === 0 || saving,
						onClick: () => go(step - 1),
						children: [/* @__PURE__ */ jsx(ChevronLeft, { size: 14 }), " Back"]
					}),
					blocking.length > 0 && /* @__PURE__ */ jsx("span", {
						className: "dsq-hint dsq-warn",
						children: blocking[0]
					}),
					step < STEPS.length - 1 ? /* @__PURE__ */ jsxs(Btn, {
						type: "button",
						primary: true,
						disabled: blocking.length > 0,
						onClick: () => go(step + 1),
						children: ["Next ", /* @__PURE__ */ jsx(ChevronRight, { size: 14 })]
					}) : /* @__PURE__ */ jsxs(Btn, {
						type: "button",
						primary: true,
						busy: saving,
						disabled: blocking.length > 0,
						onClick: () => void save(),
						children: [
							/* @__PURE__ */ jsx(ListChecks, { size: 14 }),
							" ",
							editing ? "Save changes" : "Save squad"
						]
					})
				]
			})
		]
	});
}
function GitHubSetup({ github, loading, onRetry }) {
	const missing = github.state === "missing";
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-gh-setup",
		role: "alert",
		children: [
			/* @__PURE__ */ jsx("strong", { children: missing ? "Install the GitHub CLI to continue" : "Sign in to the GitHub CLI to continue" }),
			/* @__PURE__ */ jsxs("p", { children: [
				"Delivery Squad does all of its GitHub work through the GitHub CLI (",
				/* @__PURE__ */ jsx("code", { children: "gh" }),
				") on the machine running Kiro Crew, as the account it is signed in to. ",
				missing ? /* @__PURE__ */ jsxs(Fragment$1, { children: [
					"Install it from ",
					/* @__PURE__ */ jsx("a", {
						href: "https://cli.github.com/",
						target: "_blank",
						rel: "noopener noreferrer",
						children: "cli.github.com"
					}),
					", then run ",
					/* @__PURE__ */ jsx("code", { children: "gh auth login" }),
					"."
				] }) : /* @__PURE__ */ jsxs(Fragment$1, { children: [
					"Run ",
					/* @__PURE__ */ jsx("code", { children: "gh auth login" }),
					" as the user that runs Kiro Crew."
				] })
			] }),
			/* @__PURE__ */ jsxs(Btn, {
				type: "button",
				busy: loading,
				onClick: onRetry,
				children: [/* @__PURE__ */ jsx(RefreshCw, { size: 14 }), " Check again"]
			})
		]
	});
}
function ProviderPick({ label, hint }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-providers",
		role: "radiogroup",
		"aria-label": "Provider",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "dsq-provider is-on",
			role: "radio",
			"aria-checked": true,
			children: [/* @__PURE__ */ jsx("span", {
				className: "dsq-box is-radio",
				children: /* @__PURE__ */ jsx(Check, { size: 12 })
			}), /* @__PURE__ */ jsxs("span", { children: [/* @__PURE__ */ jsx("strong", { children: label }), /* @__PURE__ */ jsx("span", {
				className: "dsq-repo-desc",
				children: hint
			})] })]
		}), /* @__PURE__ */ jsxs("div", {
			className: "dsq-provider is-off",
			role: "radio",
			"aria-checked": false,
			"aria-disabled": true,
			children: [/* @__PURE__ */ jsx("span", { className: "dsq-box is-radio" }), /* @__PURE__ */ jsxs("span", { children: [/* @__PURE__ */ jsx("strong", { children: "More providers" }), /* @__PURE__ */ jsx("span", {
				className: "dsq-repo-desc",
				children: "Coming later"
			})] })]
		})]
	});
}
function FlowConnector({ connector }) {
	return /* @__PURE__ */ jsxs("li", {
		className: "dsq-flow-link",
		children: [/* @__PURE__ */ jsx(ArrowDown, { size: 14 }), /* @__PURE__ */ jsxs("span", { children: [connector?.text ?? "then", connector?.label && /* @__PURE__ */ jsxs(Fragment$1, { children: [" ", /* @__PURE__ */ jsx("code", { children: connector.label })] })] })]
	});
}
function HumanGate({ meta, bypassed, onBypass }) {
	return /* @__PURE__ */ jsxs("div", {
		className: `dsq-eng dsq-persona dsq-gate${bypassed ? " is-bypassed" : ""}`,
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-persona-head",
				children: [
					/* @__PURE__ */ jsx("span", {
						className: "dsq-gate-mark",
						"aria-hidden": true,
						children: meta.icon
					}),
					/* @__PURE__ */ jsx("span", {
						className: "dsq-eng-title",
						children: meta.title
					}),
					/* @__PURE__ */ jsx(Badge, {
						variant: bypassed ? "muted" : "warn",
						children: bypassed ? "Bypassed" : "You"
					})
				]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "dsq-hint",
				children: bypassed ? meta.bypassedDescription : meta.description
			}),
			/* @__PURE__ */ jsxs("label", {
				className: "dsq-check dsq-gate-check",
				children: [/* @__PURE__ */ jsx("input", {
					type: "checkbox",
					checked: bypassed,
					onChange: (e) => onBypass(e.target.checked)
				}), meta.bypassLabel]
			})
		]
	});
}
function FuturePersona({ step, meta }) {
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-eng dsq-persona is-future",
		"aria-disabled": true,
		children: [/* @__PURE__ */ jsxs("div", {
			className: "dsq-persona-head",
			children: [
				step !== void 0 && /* @__PURE__ */ jsx("span", {
					className: "dsq-flow-n",
					children: step
				}),
				/* @__PURE__ */ jsxs("span", {
					className: "dsq-eng-title",
					children: [
						meta.icon,
						" ",
						meta.title
					]
				}),
				/* @__PURE__ */ jsx(Badge, {
					variant: "muted",
					children: "Coming later"
				})
			]
		}), /* @__PURE__ */ jsx("p", {
			className: "dsq-hint",
			children: meta.description
		})]
	});
}
function PersonaForm({ step, meta, draft, models, onChange }) {
	const known = models.some((m) => m.id === draft.model);
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-eng dsq-persona",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-persona-head",
				children: [step !== void 0 && /* @__PURE__ */ jsx("span", {
					className: "dsq-flow-n",
					children: step
				}), /* @__PURE__ */ jsxs("span", {
					className: "dsq-eng-title",
					children: [
						meta.icon,
						" ",
						meta.title
					]
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "dsq-hint",
				children: meta.description
			}),
			meta.limited && /* @__PURE__ */ jsxs("p", {
				className: "dsq-hint dsq-limited",
				children: [
					/* @__PURE__ */ jsx(Badge, {
						variant: "aim",
						children: "Limited"
					}),
					" ",
					meta.limited
				]
			}),
			meta.mention && /* @__PURE__ */ jsx("div", {
				className: "dsq-persona-notes",
				children: meta.mention && /* @__PURE__ */ jsxs("span", {
					className: "dsq-note",
					children: [
						/* @__PURE__ */ jsx(AtSign, { size: 13 }),
						" Mention ",
						/* @__PURE__ */ jsx("code", { children: meta.mention.handle }),
						" in ",
						meta.mention.where,
						" to ask it something; it replies in a comment."
					]
				})
			}),
			/* @__PURE__ */ jsx("div", {
				className: "dsq-form",
				children: /* @__PURE__ */ jsxs("label", { children: ["Model", /* @__PURE__ */ jsxs("select", {
					className: "dsq-select",
					value: draft.model,
					onChange: (e) => onChange({ model: e.target.value }),
					children: [
						/* @__PURE__ */ jsx("option", {
							value: "",
							children: "Default model"
						}),
						!known && draft.model && /* @__PURE__ */ jsx("option", {
							value: draft.model,
							children: draft.model
						}),
						models.map((m) => /* @__PURE__ */ jsxs("option", {
							value: m.id,
							title: m.description,
							children: [m.name, m.rate !== null ? ` · ${m.rate}x credits` : ""]
						}, m.id))
					]
				})] })
			}),
			/* @__PURE__ */ jsxs("details", {
				className: "dsq-advanced",
				children: [/* @__PURE__ */ jsx("summary", { children: "Advanced" }), /* @__PURE__ */ jsxs("div", {
					className: "dsq-form",
					children: [meta.limit && /* @__PURE__ */ jsxs("label", { children: [meta.limit.label, /* @__PURE__ */ jsx(Input, {
						type: "number",
						min: 1,
						max: 10,
						value: draft.limit,
						onChange: (e) => onChange({ limit: e.target.value })
					})] }), /* @__PURE__ */ jsxs("label", {
						className: meta.limit ? "" : "dsq-wide",
						children: ["Agent (blank = default)", /* @__PURE__ */ jsx(Input, {
							value: draft.agent,
							placeholder: "default",
							onChange: (e) => onChange({ agent: e.target.value })
						})]
					})]
				})]
			})
		]
	});
}
function steeringSummary(steering, guardrails) {
	const rules = guardrails.split("\n").filter((g) => g.trim()).length;
	const parts = [steering.trim() ? "Steering" : "", rules ? `${rules} ${rules === 1 ? "guardrail" : "guardrails"}` : ""].filter(Boolean);
	return parts.length ? parts.join(" · ") : "Nothing added";
}
function SteeringSection({ icon, title, hint, steering, guardrails, steeringHint, guardrailHint, onChange }) {
	const summary = steeringSummary(steering, guardrails);
	return /* @__PURE__ */ jsxs("details", {
		className: "dsq-steer",
		children: [/* @__PURE__ */ jsxs("summary", { children: [
			/* @__PURE__ */ jsx(ChevronRight, {
				size: 14,
				className: "dsq-steer-caret",
				"aria-hidden": true
			}),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-steer-icon",
				"aria-hidden": true,
				children: icon
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "dsq-steer-title",
				children: [/* @__PURE__ */ jsx("strong", { children: title }), /* @__PURE__ */ jsx("span", {
					className: "dsq-hint",
					children: hint
				})]
			}),
			/* @__PURE__ */ jsx("span", {
				className: `dsq-steer-state${summary !== "Nothing added" ? " is-set" : ""}`,
				children: summary
			})
		] }), /* @__PURE__ */ jsxs("div", {
			className: "dsq-form dsq-steer-body",
			children: [/* @__PURE__ */ jsxs("label", { children: ["Steering", /* @__PURE__ */ jsx("textarea", {
				rows: 5,
				maxLength: 4e3,
				value: steering,
				placeholder: steeringHint,
				onChange: (e) => onChange({ steering: e.target.value })
			})] }), /* @__PURE__ */ jsxs("label", { children: ["Guardrails (one per line)", /* @__PURE__ */ jsx("textarea", {
				rows: 5,
				value: guardrails,
				placeholder: guardrailHint,
				onChange: (e) => onChange({ guardrails: e.target.value })
			})] })]
		})]
	});
}
var ACCESS_SUMMARY = {
	owners: "Owners only",
	anyone: "Anyone who can raise issues",
	list: "Owners and "
};
function SecurityPanel({ issueRepo, access, onAccess, allowlist, onAllowlist, requireLabel, onRequireLabel }) {
	const options = [
		{
			key: "owners",
			title: "Owners only",
			hint: `The owner of ${issueRepo || "the issue repository"}. For an organization's repository, its admins.`
		},
		{
			key: "anyone",
			title: "Anyone who has access to raise issues",
			hint: `Anyone who can open an issue on ${issueRepo || "the issue repository"}.`
		},
		{
			key: "list",
			title: "Whitelisted user names",
			hint: "The GitHub users you list here.",
			tag: "Includes owners automatically"
		}
	];
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-security",
		children: [
			/* @__PURE__ */ jsxs("h3", { children: [/* @__PURE__ */ jsx(ShieldCheck, { size: 16 }), " Security"] }),
			/* @__PURE__ */ jsxs("p", {
				className: "dsq-hint",
				children: [
					"Who can get the squad to work: open an issue it picks up, reply ",
					/* @__PURE__ */ jsx("code", { children: "/approve" }),
					" to a plan, ",
					/* @__PURE__ */ jsx("code", { children: "/stop" }),
					" work, give feedback, and ask a worker something with an @mention. Everyone else is ignored."
				]
			}),
			/* @__PURE__ */ jsx("div", {
				className: "dsq-radio-list",
				role: "radiogroup",
				"aria-label": "Who can get the squad to work",
				children: options.map((o) => /* @__PURE__ */ jsxs("button", {
					type: "button",
					role: "radio",
					"aria-checked": access === o.key,
					className: `dsq-repo-row${access === o.key ? " is-on" : ""}`,
					onClick: () => onAccess(o.key),
					children: [/* @__PURE__ */ jsx("span", {
						className: "dsq-box is-radio",
						children: access === o.key && /* @__PURE__ */ jsx(Check, { size: 12 })
					}), /* @__PURE__ */ jsxs("span", {
						className: "dsq-repo-main",
						children: [/* @__PURE__ */ jsxs("span", {
							className: "dsq-security-title",
							children: [o.title, o.tag && /* @__PURE__ */ jsx(Badge, {
								variant: "aim",
								children: o.tag
							})]
						}), /* @__PURE__ */ jsx("span", {
							className: "dsq-repo-desc dsq-wrap",
							children: o.hint
						})]
					})]
				}, o.key))
			}),
			access === "anyone" && /* @__PURE__ */ jsxs("p", {
				className: "dsq-hint dsq-warn",
				children: [
					"On a public repository that is anyone with a GitHub account. They can start work, approve plans and steer the AI workers through what they write, and the workers act with your ",
					/* @__PURE__ */ jsx("code", { children: "gh" }),
					" sign-in."
				]
			}),
			access === "list" && /* @__PURE__ */ jsxs("label", {
				className: "dsq-field",
				children: ["Whitelist users (GitHub user names, separated by commas)", /* @__PURE__ */ jsx(Input, {
					value: allowlist,
					placeholder: "e.g. alex-rivera, sam-okafor",
					spellCheck: false,
					onChange: (e) => onAllowlist(e.target.value)
				})]
			}),
			/* @__PURE__ */ jsxs("label", {
				className: "dsq-check dsq-label-filter",
				children: [/* @__PURE__ */ jsx("input", {
					type: "checkbox",
					checked: requireLabel,
					onChange: (e) => onRequireLabel(e.target.checked)
				}), /* @__PURE__ */ jsxs("span", { children: [/* @__PURE__ */ jsxs("span", { children: ["Squad workers only act on issues or PRs with the label ", /* @__PURE__ */ jsx("code", { children: SQUAD_LABEL })] }), /* @__PURE__ */ jsx("span", {
					className: "dsq-hint",
					children: "Lets you choose which issues to automate with Delivery Squad."
				})] })]
			})
		]
	});
}
// src/AboutPage.tsx
var POLL_MS$1 = 2e3;
var RECENT_SECS = 900;
function formatWhen$2(secs) {
	return (/* @__PURE__ */ new Date(secs * 1e3)).toLocaleString(void 0, {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
function sourceLine(s) {
	if (s.kind === "git") {
		const where = s.remote || s.source;
		return s.branch ? `Installed from ${where}, branch ${s.branch}` : `Installed from ${where}${s.tag ? `, tag ${s.tag}` : ""}`;
	}
	if (s.kind === "folder") return `Installed from the folder ${s.source}`;
	return "Installed from the App Store or a registry";
}
function AboutPage() {
	const [about, setAbout] = useState(null);
	const [error, setError] = useState(null);
	const [check, setCheck] = useState(null);
	const [checking, setChecking] = useState(false);
	const [checkError, setCheckError] = useState(null);
	const [update, setUpdate] = useState(null);
	const [starting, setStarting] = useState(false);
	const [updateError, setUpdateError] = useState(null);
	const [info, setInfo] = useState(null);
	const [savingNotify, setSavingNotify] = useState(false);
	const poll = useRef(null);
	const loadedVersion = useRef(null);
	const loadAbout = useCallback(() => {
		squadApi.about().then((a) => {
			if (loadedVersion.current === null) loadedVersion.current = a.version;
			setAbout(a);
		}, (e) => setError(e.message));
	}, []);
	const stopPolling = () => {
		if (poll.current !== null) window.clearInterval(poll.current);
		poll.current = null;
	};
	const follow = useCallback(() => {
		stopPolling();
		poll.current = window.setInterval(() => {
			squadApi.updateStatus().then((s) => {
				setUpdate(s);
				if (s.state !== "running") {
					stopPolling();
					loadAbout();
				}
			}, () => void 0);
		}, POLL_MS$1);
	}, [loadAbout]);
	useEffect(() => {
		loadAbout();
		squadApi.versionCheck(false).then((v) => {
			setInfo(v);
			if (v.check) setCheck(v.check);
		}, () => void 0);
		squadApi.updateStatus().then((s) => {
			const recent = s.started_at !== void 0 && Date.now() / 1e3 - s.started_at < RECENT_SECS;
			if (s.state === "running") {
				setUpdate(s);
				follow();
			} else if (recent) setUpdate(s);
		}, () => void 0);
		return stopPolling;
	}, [loadAbout, follow]);
	async function runCheck() {
		setChecking(true);
		try {
			const v = await squadApi.versionCheck(true);
			setInfo(v);
			setCheck(v.check);
			setCheckError(null);
		} catch (e) {
			setCheckError(e.message);
		} finally {
			setChecking(false);
		}
	}
	async function toggleNotify(on) {
		setSavingNotify(true);
		try {
			setInfo(await squadApi.updateNotify(on));
			setCheckError(null);
		} catch (e) {
			setCheckError(e.message);
		} finally {
			setSavingNotify(false);
		}
	}
	async function runUpdate() {
		setStarting(true);
		try {
			const s = await squadApi.selfUpdate();
			setUpdate(s);
			setUpdateError(null);
			if (s.state === "running") follow();
		} catch (e) {
			setUpdateError(e.message);
		} finally {
			setStarting(false);
		}
	}
	if (error) return /* @__PURE__ */ jsx(ErrorNotice, {
		title: "Could not read the app details",
		message: error
	});
	if (!about) return /* @__PURE__ */ jsx(ContentSkeleton, { rows: 3 });
	const running = update?.state === "running";
	const pageIsOld = update?.state === "updated" && loadedVersion.current !== null && update.installed !== loadedVersion.current;
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-about-stack",
		children: [/* @__PURE__ */ jsxs("section", {
			className: "dsq-about",
			children: [
				/* @__PURE__ */ jsx(SquadIcon, { size: 72 }),
				/* @__PURE__ */ jsx("h2", { children: about.display_name }),
				about.version && /* @__PURE__ */ jsxs("p", {
					className: "dsq-about-version",
					children: ["Version ", about.version]
				}),
				about.description && /* @__PURE__ */ jsx("p", {
					className: "dsq-about-desc",
					children: about.description
				}),
				about.author && /* @__PURE__ */ jsxs("p", {
					className: "dsq-hint",
					children: ["By ", about.author]
				})
			]
		}), /* @__PURE__ */ jsxs("section", {
			className: "dsq-update",
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "dsq-update-head",
					children: [/* @__PURE__ */ jsxs("div", { children: [
						/* @__PURE__ */ jsx("h3", { children: "Updates" }),
						check && /* @__PURE__ */ jsx("p", {
							className: "dsq-hint",
							children: sourceLine(check.source)
						}),
						/* @__PURE__ */ jsxs("p", {
							className: "dsq-hint",
							children: [
								check ? `Last checked ${formatWhen$2(check.checked_at)}. ` : "",
								"Checks on its own every ",
								info?.every_hours ?? 6,
								" hours."
							]
						})
					] }), /* @__PURE__ */ jsxs(Btn, {
						onClick: () => void runCheck(),
						busy: checking,
						disabled: running,
						children: [/* @__PURE__ */ jsx(RefreshCw, { size: 13 }), " Check for new version"]
					})]
				}),
				checkError && /* @__PURE__ */ jsx("p", {
					className: "dsq-err",
					children: checkError
				}),
				check && !running && !pageIsOld && (check.error ? /* @__PURE__ */ jsxs("p", {
					className: "dsq-hint dsq-warn",
					children: ["Couldn't check for a new version: ", check.error]
				}) : check.update_available ? /* @__PURE__ */ jsxs("div", {
					className: "dsq-update-ready",
					children: [/* @__PURE__ */ jsxs("span", { children: [
						/* @__PURE__ */ jsxs("strong", { children: [
							"Version ",
							check.latest,
							" is available."
						] }),
						" You have ",
						check.installed,
						"."
					] }), /* @__PURE__ */ jsxs(Btn, {
						primary: true,
						busy: starting,
						onClick: () => void runUpdate(),
						children: [
							/* @__PURE__ */ jsx(Download, { size: 13 }),
							" Update to ",
							check.latest
						]
					})]
				}) : /* @__PURE__ */ jsxs("p", {
					className: "dsq-hint dsq-ok",
					children: [
						"You have the latest version (",
						check.installed,
						")."
					]
				})),
				check?.update_available && !running && !pageIsOld && /* @__PURE__ */ jsxs("p", {
					className: "dsq-hint",
					children: [
						"Update runs ",
						/* @__PURE__ */ jsx("code", { children: "kirocrew app update delivery-squad" }),
						". Delivery Squad restarts, keeps its data and settings, and running squads start again on their own."
					]
				}),
				updateError && /* @__PURE__ */ jsx("p", {
					className: "dsq-err",
					children: updateError
				}),
				running && /* @__PURE__ */ jsxs("p", {
					className: "dsq-hint dsq-update-running",
					children: [
						/* @__PURE__ */ jsx(RotateCw, {
							size: 12,
							className: "dsq-spin"
						}),
						" Updating from ",
						update?.from,
						" to ",
						update?.to,
						"… This page may stop responding for a few seconds while the app restarts."
					]
				}),
				pageIsOld && update && /* @__PURE__ */ jsxs("div", {
					className: "dsq-update-ready",
					children: [/* @__PURE__ */ jsxs("span", {
						className: "dsq-ok",
						children: [/* @__PURE__ */ jsxs("strong", { children: [
							"Updated to ",
							update.installed,
							"."
						] }), " Reload to load the new version's page."]
					}), /* @__PURE__ */ jsxs(Btn, {
						primary: true,
						onClick: () => window.location.reload(),
						children: [/* @__PURE__ */ jsx(RotateCw, { size: 13 }), " Reload"]
					})]
				}),
				update?.state === "failed" && /* @__PURE__ */ jsxs("p", {
					className: "dsq-err",
					children: [
						"The update to ",
						update.to,
						" did not finish. Delivery Squad is still on ",
						update.installed,
						". The output is below."
					]
				}),
				info && /* @__PURE__ */ jsxs("label", {
					className: "dsq-notify-toggle",
					children: [/* @__PURE__ */ jsx("input", {
						type: "checkbox",
						checked: info.notify,
						disabled: savingNotify,
						onChange: (e) => void toggleNotify(e.target.checked)
					}), /* @__PURE__ */ jsx("span", { children: "Notify me about new versions" })]
				}),
				update && (update.state === "failed" || running || pageIsOld) && update.log && /* @__PURE__ */ jsxs("details", {
					className: "dsq-update-log",
					open: update.state === "failed",
					children: [/* @__PURE__ */ jsx("summary", { children: "Update output" }), /* @__PURE__ */ jsx("pre", { children: update.log })]
				})
			]
		})]
	});
}
// src/DebugView.tsx
function formatWhen$1(iso) {
	if (!iso) return "";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(void 0, {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
function formatClock$1(iso) {
	if (!iso) return "";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(void 0, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	});
}
function formatSize(chars) {
	return chars < 1024 ? `${chars} B` : `${(chars / 1024).toFixed(chars < 10240 ? 1 : 0)} KB`;
}
/** Pretty-print a gh response when it is JSON; otherwise show it as it came. */
function pretty(text) {
	const trimmed = text.trim();
	if (!trimmed) return "";
	try {
		return JSON.stringify(JSON.parse(trimmed), null, 2);
	} catch {
		return text;
	}
}
/** The switch at the top of the Logs page. */
function DebugPanel({ state, onChange }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	async function toggle() {
		setBusy(true);
		try {
			onChange(await squadApi.debug(!state.on));
			setError(null);
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}
	return /* @__PURE__ */ jsxs("div", {
		className: `dsq-debug-panel${state.on ? " is-on" : ""}`,
		children: [
			/* @__PURE__ */ jsx(Bug, {
				size: 16,
				"aria-hidden": true
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-debug-text",
				children: [
					/* @__PURE__ */ jsx("strong", { children: state.on ? `Debug mode is on until ${formatWhen$1(state.until)}` : "Debug mode is off" }),
					/* @__PURE__ */ jsx("span", {
						className: "dsq-hint",
						children: state.on ? `From the next check, each check records every gh command with its full response, each issue and pull request a member looked at and why it acted, waited or skipped it, and every prompt it sent. Open a check below to see them. Records are kept for ${state.keep_days} days.` : `Turn it on to troubleshoot: each check records every gh command with its full response, and why each member acted on or skipped each issue and pull request. It turns itself off after ${state.hours} hours.`
					}),
					error && /* @__PURE__ */ jsx("span", {
						className: "dsq-err",
						children: error
					})
				]
			}),
			/* @__PURE__ */ jsx(Btn, {
				primary: !state.on,
				busy,
				onClick: () => void toggle(),
				children: state.on ? "Turn off" : "Turn on debug mode"
			})
		]
	});
}
var ACTION = {
	act: {
		label: "Acting",
		variant: "ok"
	},
	wait: {
		label: "Waiting",
		variant: "warn"
	},
	skip: {
		label: "Skipped",
		variant: "muted"
	}
};
/** One member's debug records for a check, in the order they were written. */
function DebugRecords({ records }) {
	return /* @__PURE__ */ jsx("ul", {
		className: "dsq-dbg-list",
		children: records.map((r, i) => /* @__PURE__ */ jsx(DebugLine, { record: r }, i))
	});
}
function DebugLine({ record: r }) {
	if (r.kind === "decision") {
		const a = ACTION[r.action ?? ""] ?? ACTION.skip;
		return /* @__PURE__ */ jsxs("li", {
			className: "dsq-dbg dsq-dbg-decision",
			children: [
				/* @__PURE__ */ jsx("span", {
					className: "dsq-ev-time",
					children: formatClock$1(r.at)
				}),
				/* @__PURE__ */ jsx(Badge, {
					variant: a.variant,
					children: a.label
				}),
				/* @__PURE__ */ jsxs("span", {
					className: "dsq-dbg-main",
					children: [
						/* @__PURE__ */ jsxs("span", { children: [/* @__PURE__ */ jsx("strong", { children: r.item }), r.title && /* @__PURE__ */ jsxs("span", {
							className: "dsq-hint",
							children: [" ", r.title]
						})] }),
						/* @__PURE__ */ jsx("span", { children: r.reason }),
						(r.author || r.labels && r.labels.length > 0) && /* @__PURE__ */ jsxs("span", {
							className: "dsq-dbg-facts",
							children: [r.author && /* @__PURE__ */ jsxs("span", {
								className: "dsq-hint",
								children: ["by @", r.author]
							}), r.labels?.map((l) => /* @__PURE__ */ jsx("code", { children: l }, l))]
						})
					]
				})
			]
		});
	}
	if (r.kind === "gh") {
		const out = r.stdout ?? "";
		const failed = r.exit !== 0;
		return /* @__PURE__ */ jsx("li", {
			className: `dsq-dbg${failed ? " is-failed" : ""}`,
			children: /* @__PURE__ */ jsxs("details", { children: [/* @__PURE__ */ jsxs("summary", { children: [
				/* @__PURE__ */ jsx("span", {
					className: "dsq-ev-time",
					children: formatClock$1(r.at)
				}),
				/* @__PURE__ */ jsx("code", {
					className: "dsq-dbg-cmd",
					children: r.command
				}),
				/* @__PURE__ */ jsxs("span", {
					className: failed ? "dsq-err" : "dsq-hint",
					children: [
						r.exit === null || r.exit === void 0 ? "timed out" : `exit ${r.exit}`,
						" · ",
						r.ms,
						" ms · ",
						formatSize(out.length)
					]
				})
			] }), /* @__PURE__ */ jsxs("div", {
				className: "dsq-dbg-body",
				children: [
					r.input !== void 0 && r.input !== null && /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("div", {
						className: "dsq-dbg-label",
						children: "Input (sent on stdin)"
					}), /* @__PURE__ */ jsx("pre", { children: JSON.stringify(r.input, null, 2) })] }),
					/* @__PURE__ */ jsx("div", {
						className: "dsq-dbg-label",
						children: "Response"
					}),
					/* @__PURE__ */ jsx("pre", { children: pretty(out) || "(empty)" }),
					r.stderr && /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("div", {
						className: "dsq-dbg-label",
						children: "stderr"
					}), /* @__PURE__ */ jsx("pre", { children: r.stderr })] })
				]
			})] })
		});
	}
	if (r.kind === "session") return /* @__PURE__ */ jsx("li", {
		className: "dsq-dbg",
		children: /* @__PURE__ */ jsxs("details", { children: [/* @__PURE__ */ jsxs("summary", { children: [
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-time",
				children: formatClock$1(r.at)
			}),
			/* @__PURE__ */ jsxs("span", { children: ["Prompt to agent session ", /* @__PURE__ */ jsx("code", { children: r.session })] }),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-hint",
				children: formatSize((r.prompt ?? "").length)
			})
		] }), /* @__PURE__ */ jsx("div", {
			className: "dsq-dbg-body",
			children: /* @__PURE__ */ jsx("pre", { children: r.prompt })
		})] })
	});
	if (r.kind === "config") {
		const { t: _t, at: _at, kind: _k, member: _m, ...settings } = r;
		return /* @__PURE__ */ jsx("li", {
			className: "dsq-dbg",
			children: /* @__PURE__ */ jsxs("details", { children: [/* @__PURE__ */ jsxs("summary", { children: [/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-time",
				children: formatClock$1(r.at)
			}), /* @__PURE__ */ jsx("span", { children: "Settings this check used" })] }), /* @__PURE__ */ jsx("div", {
				className: "dsq-dbg-body",
				children: /* @__PURE__ */ jsx("pre", { children: JSON.stringify(settings, null, 2) })
			})] })
		});
	}
	return /* @__PURE__ */ jsxs("li", {
		className: "dsq-dbg dsq-dbg-decision",
		children: [/* @__PURE__ */ jsx("span", {
			className: "dsq-ev-time",
			children: formatClock$1(r.at)
		}), /* @__PURE__ */ jsx("span", {
			className: "dsq-warn",
			children: String(r.reason ?? r.kind)
		})]
	});
}
// src/LogsPage.tsx
var OUTCOME = {
	acted: {
		label: "Acted",
		variant: "ok"
	},
	failed: {
		label: "Failed",
		variant: "err"
	},
	idle: {
		label: "No work",
		variant: "muted"
	}
};
var SHOW = [
	{
		key: "all",
		label: "All",
		title: "Every check"
	},
	{
		key: "activity",
		label: "Activity",
		title: "Checks that acted on an issue or PR, or failed"
	},
	{
		key: "failed",
		label: "Failed",
		title: "Failed checks only"
	}
];
var MEMBER_TITLE$1 = {
	analyst: "Analyst",
	developer: "Developer",
	reviewer: "Reviewer",
	release: "Release Manager",
	tpm: "Technical Product Manager"
};
function formatWhen(iso) {
	if (!iso) return "unknown time";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleString(void 0, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	});
}
function formatClock(iso) {
	if (!iso) return "";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(void 0, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	});
}
function formatMs(ms) {
	if (ms === null || ms === void 0) return "";
	return ms < 1e3 ? `${ms} ms` : `${(ms / 1e3).toFixed(ms < 1e4 ? 1 : 0)} s`;
}
function headline(check) {
	if (check.outcome === "failed") return check.error_summary?.replace(/^The last check failed\. /, "") ?? "The check failed.";
	if (check.summary) return check.summary.split("\n").filter(Boolean).join(" · ");
	const calls = check.events.filter((e) => e.kind === "gh").length;
	return calls ? `Nothing to do · ${calls} GitHub ${calls === 1 ? "call" : "calls"}` : "Nothing to do";
}
function LogsPage() {
	const [squad, setSquad] = useState("");
	const [show, setShow] = useState("all");
	const [search, setSearch] = useState("");
	const [q, setQ] = useState("");
	const [data, setData] = useState(null);
	const [checks, setChecks] = useState([]);
	const [next, setNext] = useState(null);
	const [loading, setLoading] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [error, setError] = useState(null);
	const seq = useRef(0);
	useEffect(() => {
		const id = window.setTimeout(() => setQ(search.trim()), 300);
		return () => window.clearTimeout(id);
	}, [search]);
	const load = useCallback(async () => {
		const mine = ++seq.current;
		setLoading(true);
		try {
			const res = await squadApi.logs({
				squad,
				show,
				q
			});
			if (mine !== seq.current) return;
			setData(res);
			setChecks(res.checks);
			setNext(res.next_before);
			setError(null);
		} catch (e) {
			if (mine === seq.current) setError(e.message);
		} finally {
			if (mine === seq.current) setLoading(false);
		}
	}, [
		squad,
		show,
		q
	]);
	useEffect(() => {
		load();
	}, [load]);
	async function loadOlder() {
		if (next === null) return;
		const mine = seq.current;
		setLoadingMore(true);
		try {
			const res = await squadApi.logs({
				squad,
				show,
				q,
				before: next
			});
			if (mine !== seq.current) return;
			setChecks((prev) => [...prev, ...res.checks]);
			setNext(res.next_before);
		} catch (e) {
			setError(e.message);
		} finally {
			setLoadingMore(false);
		}
	}
	const squads = data?.squads ?? [];
	const filtered = !!(squad || show !== "all" || q);
	return /* @__PURE__ */ jsxs("section", {
		className: "dsq-logs",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-logs-head",
				children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("h2", { children: "Logs" }), /* @__PURE__ */ jsx("p", {
					className: "dsq-hint",
					children: "Each check is one run of a squad's schedule, with the GitHub calls its members made and how each part ended."
				})] }), /* @__PURE__ */ jsxs(Btn, {
					onClick: () => void load(),
					disabled: loading,
					"aria-label": "Refresh logs",
					children: [/* @__PURE__ */ jsx(RefreshCw, {
						size: 13,
						className: loading ? "dsq-spin" : ""
					}), " Refresh"]
				})]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-logs-bar",
				children: [
					/* @__PURE__ */ jsxs("select", {
						className: "dsq-select",
						value: squad,
						onChange: (e) => setSquad(e.target.value),
						"aria-label": "Squad",
						children: [/* @__PURE__ */ jsx("option", {
							value: "",
							children: "All squads"
						}), squads.map((s) => /* @__PURE__ */ jsx("option", {
							value: s.id,
							children: s.name
						}, s.id))]
					}),
					/* @__PURE__ */ jsx("div", {
						className: "dsq-seg",
						role: "group",
						"aria-label": "Show",
						children: SHOW.map((s) => /* @__PURE__ */ jsx("button", {
							type: "button",
							title: s.title,
							className: s.key === show ? "is-on" : "",
							"aria-pressed": s.key === show,
							onClick: () => setShow(s.key),
							children: s.label
						}, s.key))
					}),
					/* @__PURE__ */ jsxs("label", {
						className: "dsq-logs-search",
						children: [/* @__PURE__ */ jsx(Search, {
							size: 13,
							"aria-hidden": true
						}), /* @__PURE__ */ jsx(Input, {
							value: search,
							placeholder: "Search paths, results, errors",
							"aria-label": "Search logs",
							maxLength: 200,
							onChange: (e) => setSearch(e.target.value)
						})]
					})
				]
			}),
			data?.debug && /* @__PURE__ */ jsx(DebugPanel, {
				state: data.debug,
				onChange: (debug) => setData((d) => d ? {
					...d,
					debug
				} : d)
			}),
			error && /* @__PURE__ */ jsx(ErrorNotice, {
				message: error,
				variant: "inline"
			}),
			!data && !error && /* @__PURE__ */ jsx(ContentSkeleton, { rows: 6 }),
			data && /* @__PURE__ */ jsxs(Fragment$1, { children: [
				/* @__PURE__ */ jsxs("p", {
					className: "dsq-hint",
					children: [
						"Keeps the last ",
						data.keep_days,
						" days (",
						data.total,
						" ",
						data.total === 1 ? "check" : "checks",
						" so far)",
						data.ingested_at ? ` · collected ${formatWhen(data.ingested_at)}` : ""
					]
				}),
				checks.length === 0 ? /* @__PURE__ */ jsx(EmptyState, {
					icon: /* @__PURE__ */ jsx(ScrollText, { size: 28 }),
					title: filtered ? "No checks match" : "No checks logged yet",
					subtitle: filtered ? "Try another squad, show all checks, or clear the search." : "Each time a squad's schedule fires, the check shows up here with its GitHub calls and results."
				}) : /* @__PURE__ */ jsx("ol", {
					className: "dsq-log-list",
					children: checks.map((c) => /* @__PURE__ */ jsx(CheckRow, {
						check: c,
						showSquad: !squad && squads.length !== 1
					}, c.run_id || `${c.squad_id}-${c.ts}`))
				}),
				next !== null && /* @__PURE__ */ jsx("div", {
					className: "dsq-logs-more",
					children: /* @__PURE__ */ jsx(Btn, {
						onClick: () => void loadOlder(),
						busy: loadingMore,
						children: "Load older"
					})
				})
			] })
		]
	});
}
function CheckRow({ check, showSquad }) {
	const [open, setOpen] = useState(false);
	const o = OUTCOME[check.outcome] ?? OUTCOME.idle;
	const debugged = check.events.some((e) => e.kind === "debug");
	return /* @__PURE__ */ jsx("li", {
		className: `dsq-log is-${check.outcome}`,
		children: /* @__PURE__ */ jsxs("details", {
			onToggle: (e) => setOpen(e.currentTarget.open),
			children: [/* @__PURE__ */ jsxs("summary", { children: [
				/* @__PURE__ */ jsx(ChevronRight, {
					size: 14,
					className: "dsq-log-caret",
					"aria-hidden": true
				}),
				/* @__PURE__ */ jsx("span", {
					className: "dsq-log-time",
					children: formatWhen(check.at)
				}),
				/* @__PURE__ */ jsx(Badge, {
					variant: o.variant,
					children: o.label
				}),
				showSquad && /* @__PURE__ */ jsx("span", {
					className: "dsq-log-squad",
					children: check.squad_name
				}),
				/* @__PURE__ */ jsx("span", {
					className: "dsq-log-sum",
					children: headline(check)
				}),
				debugged && /* @__PURE__ */ jsx("span", {
					className: "dsq-log-debug",
					title: "This check ran in debug mode",
					children: "debug"
				}),
				/* @__PURE__ */ jsxs("span", {
					className: "dsq-log-dur",
					children: [check.trigger && check.trigger !== "scheduled" ? `${check.trigger} · ` : "", formatMs(check.duration_ms)]
				})
			] }), open && /* @__PURE__ */ jsx(CheckDetail, { check })]
		})
	});
}
function groupByMember(events) {
	const groups = [];
	for (const e of events) {
		if (e.kind === "debug") continue;
		let g = groups.find((x) => x.member === e.member);
		if (!g) {
			g = {
				member: e.member,
				events: [],
				end: null
			};
			groups.push(g);
		}
		if (e.kind === "member") g.end = e;
		else g.events.push(e);
	}
	return groups;
}
function CheckDetail({ check }) {
	const [copied, setCopied] = useState(false);
	const [debug, setDebug] = useState(null);
	const [debugError, setDebugError] = useState(null);
	const debugEvents = check.events.filter((e) => e.kind === "debug");
	const debugWritten = debugEvents.some((e) => e.ok);
	const debugFailed = debugEvents.find((e) => e.ok === false);
	useEffect(() => {
		if (!debugWritten) return;
		const end = check.ts + (check.duration_ms ?? 6e4) / 1e3;
		squadApi.debugLog(check.squad_id, check.ts, end).then(setDebug, (e) => setDebugError(e.message));
	}, [
		check.squad_id,
		check.ts,
		check.duration_ms,
		debugWritten
	]);
	const groups = groupByMember(check.events);
	for (const r of debug?.records ?? []) if (!groups.some((g) => g.member === r.member)) groups.push({
		member: r.member,
		events: [],
		end: null
	});
	async function copy() {
		try {
			const full = debug ? {
				...check,
				debug: debug.records
			} : check;
			await navigator.clipboard.writeText(JSON.stringify(full, null, 2));
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	}
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-log-body",
		children: [
			check.error && /* @__PURE__ */ jsx("div", {
				className: "dsq-log-error",
				children: check.error_parts.length > 0 ? check.error_parts.map((p, i) => /* @__PURE__ */ jsxs("div", { children: [p.member && /* @__PURE__ */ jsx("div", {
					className: "dsq-err-member",
					children: MEMBER_TITLE$1[p.member] ?? p.member
				}), /* @__PURE__ */ jsx("pre", { children: p.message })] }, i)) : /* @__PURE__ */ jsx("pre", { children: check.error })
			}),
			!check.has_events && /* @__PURE__ */ jsx("p", {
				className: "dsq-hint",
				children: "No event details for this check. Checks from before Delivery Squad 1.4 did not log their GitHub calls."
			}),
			debugFailed && /* @__PURE__ */ jsxs("p", {
				className: "dsq-hint dsq-warn",
				children: ["Debug mode was on, but this check could not write its debug file: ", debugFailed.result]
			}),
			debugError && /* @__PURE__ */ jsxs("p", {
				className: "dsq-err",
				children: ["Could not load the debug records: ", debugError]
			}),
			debugWritten && !debug && !debugError && /* @__PURE__ */ jsx("p", {
				className: "dsq-hint",
				children: "Loading debug records…"
			}),
			debug && debug.records.length === 0 && /* @__PURE__ */ jsx("p", {
				className: "dsq-hint",
				children: "No debug records were found for this check. They are kept for 3 days."
			}),
			debug?.cut && /* @__PURE__ */ jsx("p", {
				className: "dsq-hint dsq-warn",
				children: "This check wrote more debug records than the page shows at once; the rest are in the debug file."
			}),
			check.truncated && /* @__PURE__ */ jsx("p", {
				className: "dsq-hint dsq-warn",
				children: "This check printed more than Kiro Crew keeps for one run, so its earliest events are missing."
			}),
			groups.map((g) => /* @__PURE__ */ jsxs("div", {
				className: "dsq-log-member",
				children: [/* @__PURE__ */ jsxs("div", {
					className: "dsq-log-member-head",
					children: [
						/* @__PURE__ */ jsx("strong", { children: MEMBER_TITLE$1[g.member] ?? (g.member || "Squad") }),
						g.end?.outcome && /* @__PURE__ */ jsx(Badge, {
							variant: OUTCOME[g.end.outcome]?.variant ?? "muted",
							children: OUTCOME[g.end.outcome]?.label ?? g.end.outcome
						}),
						g.end?.ms !== void 0 && /* @__PURE__ */ jsx("span", {
							className: "dsq-hint",
							children: formatMs(g.end.ms)
						}),
						g.end?.detail && /* @__PURE__ */ jsx("span", {
							className: "dsq-log-detail",
							children: g.end.detail
						})
					]
				}), debug && debug.records.some((r) => r.member === g.member) ? /* @__PURE__ */ jsx(DebugRecords, { records: debug.records.filter((r) => r.member === g.member) }) : g.events.length > 0 && /* @__PURE__ */ jsx("ul", {
					className: "dsq-ev-list",
					children: g.events.map((e, i) => /* @__PURE__ */ jsx(EventLine, { event: e }, i))
				})]
			}, g.member || "squad")),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-log-foot",
				children: [/* @__PURE__ */ jsxs("span", {
					className: "dsq-hint dsq-mono",
					children: ["run ", check.run_id || "unknown"]
				}), /* @__PURE__ */ jsxs(Btn, {
					onClick: () => void copy(),
					children: [
						/* @__PURE__ */ jsx(Copy, { size: 13 }),
						" ",
						copied ? "Copied" : debug ? "Copy check with debug records" : "Copy check"
					]
				})]
			})
		]
	});
}
function EventLine({ event: e }) {
	if (e.kind === "gh") return /* @__PURE__ */ jsxs("li", {
		className: `dsq-ev${e.ok === false ? " is-failed" : ""}`,
		children: [
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-time",
				children: formatClock(e.at)
			}),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-method",
				children: e.method ?? "GET"
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "dsq-ev-main",
				children: [
					/* @__PURE__ */ jsx("code", {
						className: "dsq-ev-path",
						children: e.path
					}),
					e.sent && /* @__PURE__ */ jsxs("span", {
						className: "dsq-hint",
						children: ["sent ", e.sent]
					}),
					/* @__PURE__ */ jsxs("span", {
						className: e.ok === false ? "dsq-err" : "dsq-hint",
						children: [e.ok === false ? "failed: " : "→ ", e.result]
					})
				]
			}),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-ms",
				children: formatMs(e.ms)
			})
		]
	});
	if (e.kind === "session") return /* @__PURE__ */ jsxs("li", {
		className: "dsq-ev",
		children: [
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-time",
				children: formatClock(e.at)
			}),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-method",
				title: "Message to the member's agent session",
				children: /* @__PURE__ */ jsx(MessageSquare, { size: 12 })
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "dsq-ev-main",
				children: [/* @__PURE__ */ jsxs("span", { children: ["Asked agent session ", /* @__PURE__ */ jsx("code", { children: e.session })] }), e.text && /* @__PURE__ */ jsxs("span", {
					className: "dsq-hint",
					children: [
						"“",
						e.text,
						"”",
						e.chars ? ` (${e.chars} chars)` : ""
					]
				})]
			}),
			/* @__PURE__ */ jsx("span", { className: "dsq-ev-ms" })
		]
	});
	return /* @__PURE__ */ jsxs("li", {
		className: "dsq-ev",
		children: [
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-time",
				children: formatClock(e.at)
			}),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-method",
				children: e.kind
			}),
			/* @__PURE__ */ jsx("span", {
				className: "dsq-ev-main dsq-hint",
				children: JSON.stringify(e)
			}),
			/* @__PURE__ */ jsx("span", { className: "dsq-ev-ms" })
		]
	});
}
// src/MorePage.tsx
var SECTIONS = [{
	key: "logs",
	label: "Logs",
	hint: "Checks, GitHub calls and results",
	icon: /* @__PURE__ */ jsx(ScrollText, { size: 15 })
}, {
	key: "about",
	label: "About",
	hint: "App name and version",
	icon: /* @__PURE__ */ jsx(Info, { size: 15 })
}];
function MorePage({ onBack, initial, updateAvailable = false }) {
	const [section, setSection] = useState(initial ?? "logs");
	const current = SECTIONS.find((s) => s.key === section) ?? SECTIONS[0];
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-more",
		children: [/* @__PURE__ */ jsxs("header", {
			className: "dsq-head",
			children: [/* @__PURE__ */ jsxs(Btn, {
				onClick: onBack,
				"aria-label": "Back to squads",
				children: [/* @__PURE__ */ jsx(ArrowLeft, { size: 14 }), " Squads"]
			}), /* @__PURE__ */ jsx("div", {
				className: "dsq-head-text",
				children: /* @__PURE__ */ jsx("h1", { children: "More" })
			})]
		}), /* @__PURE__ */ jsxs("div", {
			className: "dsq-more-body",
			children: [/* @__PURE__ */ jsx("nav", {
				className: "dsq-more-nav",
				"aria-label": "More pages",
				children: SECTIONS.map((s) => /* @__PURE__ */ jsxs("button", {
					type: "button",
					className: `dsq-more-item${s.key === section ? " is-current" : ""}`,
					"aria-current": s.key === section ? "page" : void 0,
					title: s.hint,
					onClick: () => setSection(s.key),
					children: [
						s.icon,
						/* @__PURE__ */ jsx("span", { children: s.label }),
						s.key === "about" && updateAvailable && /* @__PURE__ */ jsx("span", {
							className: "dsq-more-dot",
							"aria-label": "Update available"
						})
					]
				}, s.key))
			}), /* @__PURE__ */ jsxs("main", {
				className: "dsq-more-main",
				"aria-label": current.label,
				children: [section === "logs" && /* @__PURE__ */ jsx(LogsPage, {}), section === "about" && /* @__PURE__ */ jsx(AboutPage, {})]
			})]
		})]
	});
}
// src/styles.ts
var mono = "ui-monospace,SFMono-Regular,Menlo,monospace";
var css = `
.dsq-page{display:flex;flex-direction:column;gap:14px;padding:4px 2px 24px;color:var(--text,#1f2328)}
.dsq-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.dsq-head-text{flex:1;min-width:220px}
.dsq-head h1{margin:0;font-size:18px;line-height:1.2}
.dsq-head p{margin:2px 0 0;font-size:12px;color:var(--muted,#656d76)}
.dsq-mark{width:34px;height:34px;display:grid;place-items:center;flex:none}
.dsq-mark svg{display:block}
.dsq-hint{margin:0;font-size:12px;color:var(--muted,#656d76)}
.dsq-warn{color:var(--warn,#9a6700)}
.dsq-err{font-size:12px;color:var(--danger,#cf222e);overflow-wrap:anywhere}
.dsq-mono,.dsq-page code{font-family:${mono};font-size:12px}
.dsq-page code{padding:1px 6px;border-radius:6px;background:var(--bg-accent,#f6f8fa);border:1px solid var(--border,#d0d7de);color:var(--text,#1f2328)}
.dsq-pad{padding:10px}
.dsq-card{display:flex;flex-direction:column;gap:12px}
.dsq-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dsq-actions button,.dsq-wizard button{display:inline-flex;align-items:center;gap:6px}

.dsq-lines{display:flex;flex-direction:column;gap:14px}
.dsq-line-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dsq-line-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dsq-line-title h2{margin:0;font-size:16px}
.dsq-line-meta{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:12px;align-items:center}
.dsq-line-meta dt{display:flex;align-items:center;gap:5px;color:var(--muted,#656d76)}
.dsq-line-meta dd{margin:0}
.dsq-next strong{font-variant-numeric:tabular-nums;font-weight:600}
.dsq-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dsq-eng-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.dsq-eng{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--card,transparent);color:var(--text,#1f2328)}
.dsq-eng.is-running{border-color:color-mix(in srgb,var(--ok,#1a7f37) 45%,var(--border,#d0d7de))}
.dsq-eng-title{display:flex;align-items:center;gap:7px;font-weight:600;font-size:13px;flex-wrap:wrap}
.dsq-eng-title .dsq-hint{font-weight:400}
.dsq-eng label,.dsq-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted,#656d76)}
.dsq-eng label input,.dsq-field input{color:var(--text,#1f2328)}
.dsq-eng textarea{font:inherit;font-size:13px;padding:8px;border-radius:8px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);resize:vertical}
.dsq-select{font:inherit;font-size:13px;padding:7px 8px;border-radius:8px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-line-sched{display:flex;flex-direction:column;gap:6px}
.dsq-interval{max-width:320px;padding-top:8px}
.dsq-workspace{max-width:640px;padding-top:8px}
.dsq-err-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}
.dsq-err-link{color:var(--accent,#6e56cf);padding:0;text-decoration:underline}
.dsq-ok{color:var(--ok,#1a7f37)}
.dsq-modal-backdrop{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:20px;background:color-mix(in srgb,var(--bg,#000) 55%,transparent)}
.dsq-modal{width:min(760px,100%);max-height:min(80vh,900px);overflow:auto;display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,#fff);color:var(--card-fg,var(--text,#1f2328));box-shadow:var(--shadow-lg,0 12px 40px rgba(0,0,0,.25))}
.dsq-modal-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-modal-head h2{margin:0;font-size:16px}
.dsq-modal-foot{display:flex;justify-content:flex-end}
.dsq-err-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.dsq-err-list details{border:1px solid var(--border,#d0d7de);border-radius:8px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-err-list summary{display:flex;gap:10px;align-items:baseline;padding:8px 10px;cursor:pointer;font-size:13px}
.dsq-err-time{flex:none;font-variant-numeric:tabular-nums;color:var(--muted,#656d76);font-size:12px}
.dsq-err-sum{min-width:0}
.dsq-err-part{padding:0 10px 10px}
.dsq-err-member{font-size:12px;font-weight:600;margin-bottom:4px}
.dsq-err-list pre{margin:0;padding:8px 10px;border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);border:1px solid var(--border,#d0d7de);font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dsq-gh-setup{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:14px;border:1px solid color-mix(in srgb,var(--warn,#9a6700) 45%,var(--border,#d0d7de));border-radius:10px;background:var(--warn-subtle,#fff8c5);color:var(--text,#1f2328);font-size:13px}
.dsq-gh-setup p{margin:0;line-height:1.5}
.dsq-gh-setup a{color:var(--accent,#6e56cf)}
.dsq-label-filter{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);font-size:13px;cursor:pointer}
.dsq-label-filter input{margin-top:3px}
.dsq-label-filter>span{display:flex;flex-direction:column;gap:3px}
.dsq-timer{display:flex;align-items:baseline;justify-content:space-between;padding:8px 12px;border-radius:8px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-timer-label{font-size:12px;color:var(--muted,#656d76)}
.dsq-timer-value{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;font-family:${mono}}

.dsq-advanced{border-top:1px solid var(--border,#d0d7de);padding-top:8px}
.dsq-advanced summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--muted,#656d76);padding:4px 0}
.dsq-form{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding-top:8px}
.dsq-wide,.dsq-check{grid-column:1 / -1}
.dsq-eng label.dsq-check{flex-direction:row;align-items:center;gap:8px}

.dsq-wizard{display:flex;flex-direction:column;gap:14px;max-width:980px;width:100%;margin:0 auto}
.dsq-wizard-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-wizard-head h2{margin:0;font-size:18px}
.dsq-steps{display:flex;gap:6px;list-style:none;margin:0;padding:0;flex-wrap:wrap}
.dsq-steps li{flex:1;min-width:140px}
.dsq-step{width:100%;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:9px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--muted,#656d76);font:inherit;font-size:12px;cursor:pointer;text-align:left}
.dsq-step:disabled{cursor:default;opacity:.6}
.dsq-step.is-current{border-color:var(--accent,#6e56cf);color:var(--text,#1f2328);background:color-mix(in srgb,var(--accent,#6e56cf) 10%,var(--bg-accent,#f6f8fa))}
.dsq-step-n{flex:none;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;border:1px solid currentColor}
.dsq-step.is-done .dsq-step-n{background:var(--accent,#6e56cf);border-color:var(--accent,#6e56cf);color:var(--accent-fg,#fff)}
.dsq-step-label em{font-style:normal;color:var(--muted,#656d76)}
.dsq-step-body{padding:16px;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,transparent);color:var(--text,#1f2328)}
.dsq-step-body section{display:flex;flex-direction:column;gap:12px}
.dsq-step-body h3{margin:0;font-size:15px}
.dsq-wizard-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-wizard-foot .dsq-hint{flex:1;text-align:center}

.dsq-providers{display:flex;gap:10px;flex-wrap:wrap}
.dsq-provider{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;border:1px solid var(--border,#d0d7de);min-width:220px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-provider strong{display:block;font-size:13px}
.dsq-provider.is-on{border-color:var(--accent,#6e56cf)}
.dsq-provider.is-off{opacity:.5}

.dsq-picker{display:flex;flex-direction:column;gap:8px}
.dsq-picker-search{display:flex;gap:8px}
.dsq-picker-search>input{flex:1;min-width:0}
.dsq-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 9px;border-radius:999px;font-family:${mono};font-size:12px;background:color-mix(in srgb,var(--accent,#6e56cf) 12%,transparent);color:var(--text,#1f2328)}
.dsq-chip button{display:grid;place-items:center;width:18px;height:18px;border-radius:50%;border:0;background:transparent;color:inherit;cursor:pointer}
.dsq-chip-tag{font-family:inherit;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--accent,#6e56cf)}
.dsq-repo-list{list-style:none;margin:0;padding:0;max-height:300px;overflow:auto;border:1px solid var(--border,#d0d7de);border-radius:10px}
.dsq-repo-list li+li{border-top:1px solid var(--border,#d0d7de)}
.dsq-radio-list{display:flex;flex-direction:column;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden}
.dsq-radio-list>.dsq-repo-row+.dsq-repo-row{border-top:1px solid var(--border,#d0d7de)}
.dsq-repo-row{width:100%;display:flex;align-items:center;gap:10px;padding:8px 12px;border:0;background:transparent;color:var(--text,#1f2328);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dsq-repo-row:hover:not(:disabled){background:var(--bg-accent,#f6f8fa)}
.dsq-repo-row.is-on{background:color-mix(in srgb,var(--accent,#6e56cf) 9%,transparent)}
.dsq-repo-row:disabled{cursor:not-allowed;opacity:.55}
.dsq-repo-main{flex:1;min-width:0;display:flex;flex-direction:column}
.dsq-repo-desc{display:block;font-size:11px;color:var(--muted,#656d76);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-repo-note{margin-left:auto;font-size:11px;color:var(--muted,#656d76)}
.dsq-box{flex:none;width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border,#8c959f);display:grid;place-items:center;color:var(--accent-fg,#fff)}
.dsq-box.is-radio{border-radius:50%}
.is-on>.dsq-box,.dsq-repo-row.is-on .dsq-box{background:var(--accent,#6e56cf);border-color:var(--accent,#6e56cf)}

.dsq-summary{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0;font-size:13px}
.dsq-summary dt{color:var(--muted,#656d76)}
.dsq-summary dd{margin:0;display:flex;gap:6px;flex-wrap:wrap;align-items:center}

.dsq-flow{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0}
.dsq-flow>li{list-style:none}
.dsq-flow-link{display:flex;align-items:center;gap:6px;padding:6px 0 6px 22px;font-size:12px;color:var(--muted,#656d76)}
.dsq-flow-link code{font-size:11px}
.dsq-flow-n{flex:none;width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;font-size:11px;font-weight:700;background:var(--accent,#6e56cf);color:var(--accent-fg,#fff)}
.dsq-persona-head{display:flex;align-items:center;gap:10px}
.dsq-persona-head .dsq-badge,.dsq-persona-head>span:last-child:not(.dsq-eng-title){margin-left:auto}
.dsq-persona.is-future{opacity:.62;border-style:dashed;background:var(--bg-accent,#f6f8fa)}
.dsq-persona.is-future .dsq-flow-n{background:var(--muted,#8c959f)}
.dsq-gate{border-style:dashed;border-color:color-mix(in srgb,var(--warn,#9a6700) 55%,var(--border,#d0d7de));background:color-mix(in srgb,var(--warn,#9a6700) 7%,var(--card,transparent));color:var(--text,#1f2328)}
.dsq-gate-mark{flex:none;width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;background:color-mix(in srgb,var(--warn,#9a6700) 18%,transparent);color:var(--warn,#9a6700)}
.dsq-gate .dsq-persona-head>span:last-child{margin-left:auto}
.dsq-gate.is-bypassed{border-color:var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa)}
.dsq-gate.is-bypassed .dsq-gate-mark{background:var(--bg-accent,#f6f8fa);color:var(--muted,#656d76)}
.dsq-gate-check{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text,#1f2328);cursor:pointer}
.dsq-persona-notes{display:flex;flex-direction:column;gap:4px}
.dsq-note{display:flex;align-items:flex-start;gap:6px;font-size:12px;color:var(--text,#1f2328)}
.dsq-note svg{flex:none;margin-top:2px;color:var(--accent,#6e56cf)}
.dsq-stack{display:flex;flex-direction:column;gap:12px}
.dsq-stack .dsq-eng-title .dsq-flow-n{margin-right:2px}
.dsq-flow-row{list-style:none;margin:0;padding:0;display:flex;align-items:stretch;gap:6px;flex-wrap:wrap}
.dsq-flow-chip{flex:1;min-width:150px;gap:4px;padding:10px}
.dsq-flow-chip.is-future{opacity:.6;border-style:dashed;background:var(--bg-accent,#f6f8fa);justify-content:flex-start}
.dsq-flow-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:-4px}
.dsq-task-count{display:flex;align-items:baseline;gap:6px;margin-top:auto;padding-top:4px}
.dsq-flow-chip .dsq-hint,.dsq-flow-chip .dsq-eng-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-flow-chip>*{min-width:0}
.dsq-task-count strong{font-size:20px;font-variant-numeric:tabular-nums;color:var(--text,#1f2328)}
.dsq-task-count span{font-size:12px;color:var(--muted,#656d76)}
.dsq-line-name{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsq-line-name h2{margin:0;font-size:16px}
.dsq-line-name.is-editing{flex-wrap:nowrap}
.dsq-line-name.is-editing input{flex:0 1 320px;width:320px;min-width:160px;font-size:14px}
.dsq-line-name.is-editing .dsq-err{flex-basis:100%}
.dsq-icon-btn,.dsq-link-btn{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:var(--muted,#656d76);cursor:pointer;padding:4px;border-radius:6px;font:inherit;font-size:12px}
.dsq-icon-btn:hover:not(:disabled),.dsq-link-btn:hover:not(:disabled){background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-icon-btn:disabled,.dsq-link-btn:disabled{opacity:.5;cursor:default}
.dsq-spin{animation:dsq-spin 1s linear infinite}
@keyframes dsq-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.dsq-spin{animation:none}}
.dsq-flow-arrow{display:flex;align-items:center;color:var(--muted,#656d76)}
.dsq-more{display:flex;flex-direction:column;gap:14px}
.dsq-more .dsq-head button{display:inline-flex;align-items:center;gap:6px}
.dsq-more-body{display:grid;grid-template-columns:190px minmax(0,1fr);gap:16px;align-items:start}
.dsq-more-nav{display:flex;flex-direction:column;gap:2px;position:sticky;top:8px;padding:6px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--card,transparent)}
.dsq-more-item{display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:0;border-radius:7px;background:transparent;color:var(--muted,#656d76);font:inherit;font-size:13px;text-align:left;cursor:pointer}
.dsq-more-item:hover{background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-more-item.is-current{background:color-mix(in srgb,var(--accent,#6e56cf) 12%,transparent);color:var(--text,#1f2328);font-weight:600}
.dsq-more-item.is-current svg{color:var(--accent,#6e56cf)}
.dsq-more-main{min-width:0}
.dsq-logs{display:flex;flex-direction:column;gap:10px}
.dsq-logs-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.dsq-logs-head h2{margin:0 0 2px;font-size:16px}
.dsq-logs-head button,.dsq-logs-more button,.dsq-log-foot button{display:inline-flex;align-items:center;gap:6px}
.dsq-logs-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dsq-logs-bar .dsq-select{min-width:160px}
.dsq-seg{display:inline-flex;border:1px solid var(--border,#d0d7de);border-radius:8px;overflow:hidden}
.dsq-seg button{padding:6px 12px;border:0;background:var(--bg-accent,#f6f8fa);color:var(--muted,#656d76);font:inherit;font-size:12px;cursor:pointer}
.dsq-seg button+button{border-left:1px solid var(--border,#d0d7de)}
.dsq-seg button.is-on{background:color-mix(in srgb,var(--accent,#6e56cf) 14%,var(--bg-accent,#f6f8fa));color:var(--text,#1f2328);font-weight:600}
.dsq-logs-search{flex:1;min-width:200px;display:flex;align-items:center;gap:6px;color:var(--muted,#656d76)}
.dsq-logs-search input{flex:1;min-width:0}
.dsq-logs-more{display:flex;justify-content:center;padding-top:4px}
.dsq-log-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden;background:var(--card,transparent)}
.dsq-log+.dsq-log{border-top:1px solid var(--border,#d0d7de)}
.dsq-log>details>summary{display:flex;align-items:center;gap:10px;padding:8px 12px;cursor:pointer;font-size:13px;list-style:none;color:var(--text,#1f2328)}
.dsq-log>details>summary::-webkit-details-marker{display:none}
.dsq-log>details>summary:hover{background:var(--bg-accent,#f6f8fa)}
.dsq-log.is-failed{box-shadow:inset 3px 0 0 var(--danger,#cf222e)}
.dsq-log.is-acted{box-shadow:inset 3px 0 0 var(--ok,#1a7f37)}
.dsq-log-caret{flex:none;color:var(--muted,#656d76);transition:transform .12s}
.dsq-log>details[open] .dsq-log-caret{transform:rotate(90deg)}
.dsq-log-time{flex:none;width:150px;font-variant-numeric:tabular-nums;font-size:12px;color:var(--muted,#656d76)}
.dsq-log-squad{flex:none;max-width:180px;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-log-sum{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsq-log-dur{flex:none;font-size:12px;color:var(--muted,#656d76);font-variant-numeric:tabular-nums}
.dsq-log-body{display:flex;flex-direction:column;gap:10px;padding:4px 12px 12px 36px;color:var(--text,#1f2328)}
.dsq-log-error{display:flex;flex-direction:column;gap:6px}
.dsq-log-error pre{margin:0;padding:8px 10px;border-radius:6px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);border:1px solid color-mix(in srgb,var(--danger,#cf222e) 40%,var(--border,#d0d7de));font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${mono}}
.dsq-log-member{display:flex;flex-direction:column;gap:4px}
.dsq-log-member-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}
.dsq-log-detail{font-size:12px;color:var(--muted,#656d76);overflow-wrap:anywhere}
.dsq-ev-list{list-style:none;margin:0;padding:0;border-left:2px solid var(--border,#d0d7de);margin-left:4px}
.dsq-ev{display:grid;grid-template-columns:92px 44px minmax(0,1fr) auto;gap:8px;align-items:baseline;padding:3px 0 3px 10px;font-size:12px}
.dsq-ev.is-failed{background:color-mix(in srgb,var(--danger,#cf222e) 7%,transparent)}
.dsq-ev-time,.dsq-ev-ms{white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--muted,#656d76)}
.dsq-ev-ms{text-align:right}
.dsq-ev-method{font-family:${mono};font-size:11px;font-weight:600;color:var(--muted,#656d76);display:inline-flex;align-items:center}
.dsq-ev-main{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline;min-width:0}
.dsq-page code.dsq-ev-path{overflow-wrap:anywhere;font-size:11px}
.dsq-log-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.dsq-about{display:flex;flex-direction:column;align-items:center;gap:6px;padding:40px 20px;text-align:center;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,transparent);color:var(--text,#1f2328)}
.dsq-about svg{margin-bottom:8px}
.dsq-about h2{margin:0;font-size:20px}
.dsq-about-version{margin:0;font-size:13px;font-variant-numeric:tabular-nums;color:var(--muted,#656d76)}
.dsq-about-desc{margin:8px 0 0;max-width:560px;font-size:13px;line-height:1.55}
.dsq-debug-panel{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);font-size:13px}
.dsq-debug-panel>svg{flex:none;margin-top:2px;color:var(--muted,#656d76)}
.dsq-debug-panel.is-on{border-color:color-mix(in srgb,var(--warn,#9a6700) 55%,var(--border,#d0d7de));background:color-mix(in srgb,var(--warn,#9a6700) 8%,var(--bg-accent,#f6f8fa))}
.dsq-debug-panel.is-on>svg{color:var(--warn,#9a6700)}
.dsq-debug-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;line-height:1.45}
.dsq-debug-panel button{flex:none;display:inline-flex;align-items:center;gap:6px}
.dsq-log-debug{flex:none;font-size:10px;text-transform:uppercase;letter-spacing:.05em;padding:1px 6px;border-radius:999px;color:var(--warn,#9a6700);border:1px solid color-mix(in srgb,var(--warn,#9a6700) 50%,transparent)}
.dsq-debug-flag{background:transparent;cursor:pointer;font:inherit;font-size:10px;padding:3px 8px}
.dsq-dbg-list{list-style:none;margin:0;padding:0;border-left:2px solid color-mix(in srgb,var(--warn,#9a6700) 45%,var(--border,#d0d7de));margin-left:4px}
.dsq-dbg{font-size:12px;padding:3px 0 3px 10px}
.dsq-dbg.is-failed{background:color-mix(in srgb,var(--danger,#cf222e) 7%,transparent)}
.dsq-dbg-decision{display:grid;grid-template-columns:92px auto minmax(0,1fr);gap:8px;align-items:baseline}
.dsq-dbg-main{display:flex;flex-direction:column;gap:2px;min-width:0;overflow-wrap:anywhere}
.dsq-dbg-facts{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.dsq-page .dsq-dbg-facts code{font-size:10px;padding:0 5px}
.dsq-dbg summary{display:grid;grid-template-columns:92px minmax(0,1fr) auto;gap:8px;align-items:baseline;cursor:pointer;list-style:none}
.dsq-dbg summary::-webkit-details-marker{display:none}
.dsq-page code.dsq-dbg-cmd{font-size:11px;overflow-wrap:anywhere;white-space:normal}
.dsq-dbg-body{display:flex;flex-direction:column;gap:4px;padding:6px 0 6px 100px}
.dsq-dbg-label{font-size:11px;font-weight:600;color:var(--muted,#656d76)}
.dsq-dbg-body pre{margin:0;max-height:360px;overflow:auto;padding:8px 10px;border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);border:1px solid var(--border,#d0d7de);font-size:11px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${mono}}
.dsq-about-stack{display:flex;flex-direction:column;gap:12px}
.dsq-update{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border:1px solid var(--border,#d0d7de);border-radius:12px;background:var(--card,transparent);color:var(--text,#1f2328);font-size:13px}
.dsq-update-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.dsq-update h3{margin:0 0 2px;font-size:14px}
.dsq-update button{display:inline-flex;align-items:center;gap:6px;flex:none}
.dsq-update-running{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsq-update-ready{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;border-radius:8px;background:color-mix(in srgb,var(--accent,#6e56cf) 9%,var(--bg-accent,#f6f8fa));color:var(--text,#1f2328)}
.dsq-update-log summary{cursor:pointer;font-size:12px;color:var(--muted,#656d76)}
.dsq-update-log pre{margin:6px 0 0;max-height:260px;overflow:auto;padding:8px 10px;border-radius:6px;background:var(--bg,#fff);color:var(--text,#1f2328);border:1px solid var(--border,#d0d7de);font-size:11px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${mono}}
.dsq-steer-list{display:flex;flex-direction:column;border:1px solid var(--border,#d0d7de);border-radius:10px;overflow:hidden;background:var(--card,transparent)}
.dsq-steer+.dsq-steer{border-top:1px solid var(--border,#d0d7de)}
.dsq-steer>summary{display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer;list-style:none;color:var(--text,#1f2328)}
.dsq-steer>summary::-webkit-details-marker{display:none}
.dsq-steer>summary:hover{background:var(--bg-accent,#f6f8fa)}
.dsq-steer-caret{flex:none;color:var(--muted,#656d76);transition:transform .12s}
.dsq-steer[open] .dsq-steer-caret{transform:rotate(90deg)}
.dsq-steer-icon{flex:none;display:inline-flex;color:var(--muted,#656d76)}
.dsq-steer-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:13px}
.dsq-steer-state{flex:none;font-size:12px;color:var(--muted,#656d76)}
.dsq-steer-state.is-set{color:var(--accent,#6e56cf);font-weight:600}
.dsq-steer-body{padding:0 12px 12px 36px}
.dsq-steer-body label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted,#656d76)}
.dsq-steer-body textarea{font:inherit;font-size:13px;padding:8px;border-radius:8px;border:1px solid var(--border,#d0d7de);background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328);resize:vertical}
.dsq-update-flag{flex:none;border:1px solid color-mix(in srgb,var(--accent,#6e56cf) 55%,transparent);background:color-mix(in srgb,var(--accent,#6e56cf) 12%,transparent);color:var(--text,#1f2328);border-radius:999px;padding:3px 10px;font:inherit;font-size:11px;font-weight:600;cursor:pointer}
.dsq-update-flag:hover{background:color-mix(in srgb,var(--accent,#6e56cf) 20%,transparent)}
.dsq-more-dot{width:7px;height:7px;border-radius:50%;margin-left:auto;background:var(--accent,#6e56cf)}
.dsq-notify-toggle{display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;padding-top:6px;border-top:1px solid var(--border,#d0d7de)}
.dsq-notify-toggle input{margin-top:3px}
.dsq-notify-toggle>span{display:flex;flex-direction:column;gap:2px}
.dsq-security{display:flex;flex-direction:column;gap:10px;padding:14px;margin-bottom:8px;border:1px solid var(--border,#d0d7de);border-radius:10px;background:var(--bg-accent,#f6f8fa);color:var(--text,#1f2328)}
.dsq-security h3{display:flex;align-items:center;gap:6px}
.dsq-security .dsq-radio-list{background:var(--card,transparent)}
.dsq-security-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:600}
.dsq-repo-desc.dsq-wrap{white-space:normal}
.dsq-flow-chip .dsq-eng-title:has(.dsq-chip-name){flex-wrap:nowrap;align-items:flex-start;white-space:normal}
.dsq-chip-name{min-width:0}
.dsq-limited{display:flex;align-items:baseline;gap:6px}
.dsq-flow-divider{flex:none;align-self:stretch;width:1px;margin:0 6px;background:var(--border,#d0d7de)}
.dsq-flow-sep{display:flex;align-items:center;gap:10px;padding:14px 0;font-size:12px;color:var(--muted,#656d76)}
.dsq-flow-sep::before,.dsq-flow-sep::after{content:"";flex:1;height:1px;background:var(--border,#d0d7de)}
@media (max-width:720px){.dsq-more-body{grid-template-columns:1fr}.dsq-more-nav{flex-direction:row;position:static;overflow-x:auto}.dsq-more-item{width:auto}.dsq-log-time{width:auto}.dsq-log summary{flex-wrap:wrap}.dsq-ev{grid-template-columns:auto 1fr}.dsq-ev-time,.dsq-ev-ms{display:none}.dsq-dbg-decision,.dsq-dbg summary{grid-template-columns:auto 1fr}.dsq-dbg-body{padding-left:0}}
@media (max-width:560px){.dsq-steer-body{padding-left:12px}.dsq-form{grid-template-columns:1fr}.dsq-steps li{min-width:100%}}
`;
// src/LinesPage.tsx
var POLL_MS = 15e3;
var DUE_POLL_MS = 4e3;
var TASKS_POLL_MS = 6e4;
var RUN_NOTE_MS = 2e4;
var LINE_STATUS = {
	running: {
		label: "Running",
		variant: "ok"
	},
	auto_paused: {
		label: "Auto-paused",
		variant: "warn"
	},
	stopped: {
		label: "Stopped",
		variant: "muted"
	}
};
function formatCountdown(ms) {
	const total = Math.max(0, Math.ceil(ms / 1e3));
	const h = Math.floor(total / 3600);
	const m = Math.floor(total % 3600 / 60);
	const s = total % 60;
	return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function formatTime(iso) {
	if (!iso) return "never";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(void 0, {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
function LinesPage() {
	const [state, setState] = useState(null);
	const [error, setError] = useState(null);
	const [skew, setSkew] = useState(0);
	const [now, setNow] = useState(() => Date.now());
	const [view, setView] = useState({ kind: "list" });
	const [busy, setBusy] = useState(null);
	const [confirmDelete, setConfirmDelete] = useState(null);
	const [repos, setRepos] = useState([]);
	const [reposError, setReposError] = useState(null);
	const [github, setGithub] = useState(null);
	const [reposLoading, setReposLoading] = useState(false);
	const [models, setModels] = useState([]);
	const [tasks, setTasks] = useState({});
	const [tasksLoading, setTasksLoading] = useState(false);
	const [ranAt, setRanAt] = useState({});
	const apply = useCallback((next) => {
		setState(next);
		setSkew(new Date(next.server_time).getTime() - Date.now());
	}, []);
	const refresh = useCallback(async () => {
		try {
			apply(await squadApi.state());
			setError(null);
		} catch (e) {
			setError(e.message);
		}
	}, [apply]);
	const loadRepos = useCallback(async () => {
		setReposLoading(true);
		try {
			const res = await squadApi.repos();
			setRepos(res.repos);
			setGithub(res.github);
			setReposError(res.list_error);
		} catch (e) {
			setReposError(e.message);
		} finally {
			setReposLoading(false);
		}
	}, []);
	const loadTasks = useCallback(async (force = false) => {
		setTasksLoading(true);
		try {
			setTasks((await squadApi.tasks(force)).tasks);
		} catch {} finally {
			setTasksLoading(false);
		}
	}, []);
	useEffect(() => {
		if (view.kind !== "list") return void 0;
		loadTasks();
		const id = window.setInterval(() => void loadTasks(), TASKS_POLL_MS);
		return () => window.clearInterval(id);
	}, [loadTasks, view.kind]);
	useEffect(() => {
		refresh();
		loadRepos();
		squadApi.models().then((r) => setModels(r.models), () => setModels([]));
	}, [refresh, loadRepos]);
	useEffect(() => {
		const tick = window.setInterval(() => setNow(Date.now()), 1e3);
		return () => window.clearInterval(tick);
	}, []);
	const due = useMemo(() => !!state?.lines.some((l) => {
		const s = l.schedule;
		return s.status === "running" && s.next_run_at !== null && new Date(s.next_run_at).getTime() - (now + skew) <= 0;
	}), [
		state,
		now,
		skew
	]);
	useEffect(() => {
		if (view.kind !== "list") return void 0;
		const id = window.setInterval(() => void refresh(), due ? DUE_POLL_MS : POLL_MS);
		return () => window.clearInterval(id);
	}, [
		refresh,
		due,
		view.kind
	]);
	async function act(label, fn) {
		setBusy(label);
		try {
			apply(await fn());
			setError(null);
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(null);
			setConfirmDelete(null);
		}
	}
	if (!state) return /* @__PURE__ */ jsxs("div", {
		className: "dsq-page",
		children: [/* @__PURE__ */ jsx("style", { children: css }), error ? /* @__PURE__ */ jsx(ErrorNotice, {
			title: "Delivery Squad could not load",
			message: error
		}) : /* @__PURE__ */ jsx(ContentSkeleton, { rows: 6 })]
	});
	const editing = view.kind === "edit" ? state.lines.find((l) => l.id === view.id) ?? null : null;
	if (view.kind === "more") return /* @__PURE__ */ jsxs("div", {
		className: "dsq-page",
		children: [/* @__PURE__ */ jsx("style", { children: css }), /* @__PURE__ */ jsx(MorePage, {
			initial: view.section,
			updateAvailable: !!state.update,
			onBack: () => {
				setView({ kind: "list" });
				refresh();
			}
		})]
	});
	if (view.kind !== "list") return /* @__PURE__ */ jsxs("div", {
		className: "dsq-page",
		children: [/* @__PURE__ */ jsx("style", { children: css }), /* @__PURE__ */ jsx(Wizard, {
			editing,
			allLines: state.lines,
			defaults: state.defaults,
			repos,
			reposLoading,
			reposError,
			github,
			onReloadRepos: () => void loadRepos(),
			models,
			onCancel: () => setView({ kind: "list" }),
			onSave: async (fields) => {
				const next = editing ? await squadApi.update(editing.id, fields) : await squadApi.create(fields);
				apply(next);
				setView({ kind: "list" });
			}
		}, view.kind === "edit" ? view.id : "new")]
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "dsq-page",
		children: [
			/* @__PURE__ */ jsx("style", { children: css }),
			/* @__PURE__ */ jsxs("header", {
				className: "dsq-head",
				children: [
					/* @__PURE__ */ jsx("div", {
						className: "dsq-mark",
						children: /* @__PURE__ */ jsx(SquadIcon, { size: 34 })
					}),
					/* @__PURE__ */ jsx("div", {
						className: "dsq-head-text",
						children: /* @__PURE__ */ jsx("h1", { children: "Delivery Squad" })
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "dsq-actions",
						children: [
							state.update && /* @__PURE__ */ jsx("button", {
								type: "button",
								className: "dsq-update-flag",
								onClick: () => setView({
									kind: "more",
									section: "about"
								}),
								title: `Delivery Squad ${state.update.latest} is available (you have ${state.update.installed}). Open About to update.`,
								children: "Update available"
							}),
							state.debug?.on && /* @__PURE__ */ jsx("button", {
								type: "button",
								className: "dsq-log-debug dsq-debug-flag",
								onClick: () => setView({ kind: "more" }),
								title: `Debug mode is on${state.debug.until ? ` until ${formatTime(state.debug.until)}` : ""}. Turn it off in More > Logs.`,
								children: "Debug on"
							}),
							/* @__PURE__ */ jsxs(Btn, {
								onClick: () => setView({ kind: "more" }),
								title: "Logs and other advanced pages",
								children: [/* @__PURE__ */ jsx(Ellipsis, { size: 14 }), " More"]
							}),
							state.lines.length > 0 && /* @__PURE__ */ jsxs(Btn, {
								primary: true,
								onClick: () => setView({ kind: "create" }),
								children: [/* @__PURE__ */ jsx(Plus, { size: 14 }), " New squad"]
							})
						]
					})
				]
			}),
			error && /* @__PURE__ */ jsx(ErrorNotice, {
				message: error,
				variant: "inline"
			}),
			state.schedule_error === "cron_permission_required" && /* @__PURE__ */ jsx(ErrorNotice, {
				title: "Cron access not approved",
				message: "Approve Delivery Squad's pending permissions on its app details page, then reload this page."
			}),
			state.lines.length === 0 ? /* @__PURE__ */ jsx(EmptyState, {
				icon: /* @__PURE__ */ jsx(SquadIcon, { size: 32 }),
				title: "No squads yet",
				subtitle: "Create one to connect your code repositories and an issue tracker to an analyst, a developer and a reviewer.",
				action: /* @__PURE__ */ jsxs(Btn, {
					primary: true,
					onClick: () => setView({ kind: "create" }),
					children: [/* @__PURE__ */ jsx(Plus, { size: 14 }), " Create squad"]
				})
			}) : /* @__PURE__ */ jsx("div", {
				className: "dsq-lines",
				children: state.lines.map((line) => /* @__PURE__ */ jsx(LineCard, {
					line,
					now: now + skew,
					busy,
					models,
					tasks: tasks[line.id],
					tasksLoading,
					onRefreshTasks: () => void loadTasks(true),
					onRename: async (name) => {
						apply(await squadApi.rename(line.id, name));
						setError(null);
					},
					confirmingDelete: confirmDelete === line.id,
					onStart: () => void act(`start-${line.id}`, () => squadApi.start(line.id)),
					onStop: () => void act(`stop-${line.id}`, () => squadApi.stop(line.id)),
					ranAt: ranAt[line.id],
					onRunNow: () => void act(`run-${line.id}`, async () => {
						const next = await squadApi.runNow(line.id);
						setRanAt((cur) => ({
							...cur,
							[line.id]: Date.now()
						}));
						window.setTimeout(() => {
							refresh();
							loadTasks(true);
						}, RUN_NOTE_MS);
						return next;
					}),
					onEdit: () => setView({
						kind: "edit",
						id: line.id
					}),
					onDelete: () => confirmDelete === line.id ? void act(`delete-${line.id}`, () => squadApi.remove(line.id)) : setConfirmDelete(line.id),
					onCancelDelete: () => setConfirmDelete(null)
				}, line.id))
			})
		]
	});
}
function LineCard({ line, now, busy, models, tasks, tasksLoading, onRefreshTasks, onRename, confirmingDelete, onStart, onStop, ranAt, onRunNow, onEdit, onDelete, onCancelDelete }) {
	const status = LINE_STATUS[line.status];
	const anyRunning = line.status === "running";
	const sched = line.schedule;
	const [showErrors, setShowErrors] = useState(false);
	const nextMs = sched.next_run_at ? new Date(sched.next_run_at).getTime() - now : null;
	return /* @__PURE__ */ jsxs(Card, {
		className: "dsq-card dsq-line",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-line-head",
				children: [/* @__PURE__ */ jsxs("div", {
					className: "dsq-line-title",
					children: [/* @__PURE__ */ jsx(LineName, {
						name: line.name,
						onRename,
						disabled: !!busy
					}), /* @__PURE__ */ jsx(Badge, {
						variant: status.variant,
						children: status.label
					})]
				}), /* @__PURE__ */ jsxs("div", {
					className: "dsq-actions",
					children: [
						anyRunning && /* @__PURE__ */ jsxs(Btn, {
							disabled: !!busy,
							busy: busy === `run-${line.id}`,
							onClick: onRunNow,
							title: `Check GitHub for work now. The next scheduled check is then ${line.interval_secs}s after this one.`,
							children: [/* @__PURE__ */ jsx(FastForward, { size: 13 }), " Run now"]
						}),
						anyRunning ? /* @__PURE__ */ jsxs(Btn, {
							disabled: !!busy,
							busy: busy === `stop-${line.id}`,
							onClick: onStop,
							children: [/* @__PURE__ */ jsx(Square, { size: 13 }), " Stop"]
						}) : /* @__PURE__ */ jsxs(Btn, {
							primary: true,
							disabled: !!busy,
							busy: busy === `start-${line.id}`,
							onClick: onStart,
							children: [/* @__PURE__ */ jsx(Play, { size: 13 }), " Start"]
						}),
						/* @__PURE__ */ jsxs(Btn, {
							disabled: !!busy,
							onClick: onEdit,
							"aria-label": `Edit ${line.name}`,
							children: [/* @__PURE__ */ jsx(Pencil, { size: 13 }), " Edit"]
						}),
						confirmingDelete ? /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsxs(Btn, {
							danger: true,
							busy: busy === `delete-${line.id}`,
							onClick: onDelete,
							children: [/* @__PURE__ */ jsx(Trash2, { size: 13 }), " Confirm delete"]
						}), /* @__PURE__ */ jsx(Btn, {
							onClick: onCancelDelete,
							children: "Keep"
						})] }) : /* @__PURE__ */ jsx(Btn, {
							disabled: !!busy || anyRunning,
							title: anyRunning ? "Stop the squad before deleting it" : "Delete this squad and its schedule",
							onClick: onDelete,
							"aria-label": `Delete ${line.name}`,
							children: /* @__PURE__ */ jsx(Trash2, { size: 13 })
						})
					]
				})]
			}),
			/* @__PURE__ */ jsxs("dl", {
				className: "dsq-line-meta",
				children: [
					/* @__PURE__ */ jsxs("dt", { children: [/* @__PURE__ */ jsx(CircleDot, { size: 13 }), " Tasks from"] }),
					/* @__PURE__ */ jsxs("dd", { children: [
						/* @__PURE__ */ jsx("code", { children: line.issue_repo }),
						" issues",
						line.require_label && /* @__PURE__ */ jsxs(Fragment$1, { children: [" labelled ", /* @__PURE__ */ jsx("code", { children: "Delivery Squad" })] })
					] }),
					/* @__PURE__ */ jsxs("dt", { children: [/* @__PURE__ */ jsx(FolderGit2, { size: 13 }), " Code"] }),
					/* @__PURE__ */ jsx("dd", {
						className: "dsq-chips",
						children: line.code_repos.map((r) => /* @__PURE__ */ jsx("code", { children: r }, r))
					}),
					/* @__PURE__ */ jsxs("dt", { children: [/* @__PURE__ */ jsx(Clock, { size: 13 }), " Next check"] }),
					/* @__PURE__ */ jsxs("dd", {
						className: "dsq-next",
						children: [
							sched.status === "auto_paused" ? /* @__PURE__ */ jsx("span", {
								className: "dsq-warn",
								children: "auto-paused after repeated failures"
							}) : anyRunning && nextMs !== null ? /* @__PURE__ */ jsx("strong", { children: nextMs > 0 ? `in ${formatCountdown(nextMs)}` : "running now…" }) : /* @__PURE__ */ jsx("span", { children: "not scheduled" }),
							anyRunning && ranAt !== void 0 && Date.now() - ranAt < RUN_NOTE_MS && /* @__PURE__ */ jsx("span", {
								className: "dsq-ok",
								children: " · check started just now"
							}),
							/* @__PURE__ */ jsxs("span", {
								className: "dsq-hint",
								children: [
									" · every ",
									line.interval_secs,
									"s · last check ",
									formatTime(sched.last_run_at),
									sched.last_status ? ` (${sched.last_status})` : ""
								]
							})
						]
					}),
					sched.last_error && /* @__PURE__ */ jsxs(Fragment$1, { children: [/* @__PURE__ */ jsx("dt", {}), /* @__PURE__ */ jsxs("dd", {
						className: "dsq-err-line",
						children: [/* @__PURE__ */ jsx("span", {
							className: "dsq-err",
							children: sched.error_summary ?? "The last check failed."
						}), /* @__PURE__ */ jsx("button", {
							type: "button",
							className: "dsq-link-btn dsq-err-link",
							onClick: () => setShowErrors(true),
							children: "View error"
						})]
					})] })
				]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "dsq-flow-head",
				children: [/* @__PURE__ */ jsxs("span", {
					className: "dsq-hint",
					children: ["Members", tasks?.checked_at ? ` · tasks as of ${formatTime(tasks.checked_at)}` : ""]
				}), /* @__PURE__ */ jsxs("button", {
					type: "button",
					className: "dsq-link-btn",
					onClick: onRefreshTasks,
					disabled: tasksLoading,
					"aria-label": "Refresh task counts",
					children: [/* @__PURE__ */ jsx(RefreshCw, {
						size: 12,
						className: tasksLoading ? "dsq-spin" : ""
					}), " Refresh"]
				})]
			}),
			/* @__PURE__ */ jsx("ol", {
				className: "dsq-flow-row",
				"aria-label": "Members",
				children: FLOW.map((p, i) => {
					const arrow = i > 0 && (p.oversees ? /* @__PURE__ */ jsx("li", {
						className: "dsq-flow-divider",
						role: "separator",
						"aria-hidden": true
					}) : /* @__PURE__ */ jsx("li", {
						className: "dsq-flow-arrow",
						"aria-hidden": true,
						children: /* @__PURE__ */ jsx(ChevronRight, { size: 16 })
					}));
					if (!p.role) return /* @__PURE__ */ jsxs(Fragment, { children: [arrow, /* @__PURE__ */ jsxs("li", {
						className: "dsq-eng dsq-flow-chip is-future",
						"aria-disabled": true,
						children: [/* @__PURE__ */ jsxs("div", {
							className: "dsq-eng-title",
							children: [p.icon, /* @__PURE__ */ jsx("span", {
								className: "dsq-chip-name",
								children: p.title
							})]
						}), /* @__PURE__ */ jsx("div", {
							className: "dsq-hint",
							children: "Coming later"
						})]
					})] }, p.key);
					const eng = line[p.role];
					const model = eng.model ? models.find((m) => m.id === eng.model)?.name ?? eng.model : "Default model";
					const count = tasks?.counts?.[p.role];
					const waitingLabel = p.role === "developer" ? "awaiting approval" : p.role === "release" ? "in staging, awaiting /release" : "needs a human";
					return /* @__PURE__ */ jsxs(Fragment, { children: [arrow, /* @__PURE__ */ jsxs("li", {
						className: `dsq-eng dsq-flow-chip${anyRunning ? " is-running" : ""}`,
						children: [
							/* @__PURE__ */ jsxs("div", {
								className: "dsq-eng-title",
								children: [p.icon, /* @__PURE__ */ jsx("span", {
									className: "dsq-chip-name",
									children: p.title
								})]
							}),
							/* @__PURE__ */ jsx("div", {
								className: "dsq-hint",
								title: model,
								children: model
							}),
							/* @__PURE__ */ jsxs("div", {
								className: "dsq-task-count",
								title: tasks?.error ?? void 0,
								children: [/* @__PURE__ */ jsx("strong", { children: count ? count.active : "—" }), /* @__PURE__ */ jsx("span", { children: p.role === "tpm" ? `open ${count && count.active === 1 ? "ticket" : "tickets"}` : p.role === "release" ? "releasing" : `active ${count && count.active === 1 ? "task" : "tasks"}` })]
							}),
							count && count.waiting > 0 && /* @__PURE__ */ jsxs("div", {
								className: "dsq-hint dsq-warn",
								children: [
									count.waiting,
									" ",
									waitingLabel
								]
							}),
							tasks?.error && /* @__PURE__ */ jsx("div", {
								className: "dsq-hint dsq-warn",
								children: "Could not read GitHub"
							})
						]
					})] }, p.key);
				})
			}),
			showErrors && /* @__PURE__ */ jsx(ErrorDialog, {
				line,
				onClose: () => setShowErrors(false)
			})
		]
	});
}
var MEMBER_TITLE = {
	analyst: "Analyst",
	developer: "Developer",
	reviewer: "Reviewer",
	release: "Release Manager",
	tpm: "Technical Product Manager"
};
function ErrorDialog({ line, onClose }) {
	const [log, setLog] = useState(null);
	const [error, setError] = useState(null);
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		squadApi.errors(line.id).then(setLog, (e) => setError(e.message));
	}, [line.id]);
	useEffect(() => {
		const onKey = (e) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	const failures = log?.failures.length ? log.failures : log?.last_error ? [{
		at: log.last_run_at,
		error: log.last_error,
		parts: [],
		summary: log.error_summary
	}] : [];
	const fullText = failures.map((f) => `${formatTime(f.at)}\n${f.error}`).join("\n\n");
	async function copy() {
		try {
			await navigator.clipboard.writeText(fullText);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	}
	return /* @__PURE__ */ jsx("div", {
		className: "dsq-modal-backdrop",
		onClick: onClose,
		children: /* @__PURE__ */ jsxs("div", {
			className: "dsq-modal",
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "dsq-err-title",
			onClick: (e) => e.stopPropagation(),
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "dsq-modal-head",
					children: [/* @__PURE__ */ jsxs("h2", {
						id: "dsq-err-title",
						children: ["Errors · ", line.name]
					}), /* @__PURE__ */ jsx(Btn, {
						onClick: onClose,
						"aria-label": "Close",
						children: /* @__PURE__ */ jsx(X, { size: 14 })
					})]
				}),
				error && /* @__PURE__ */ jsx(ErrorNotice, {
					message: error,
					variant: "inline"
				}),
				!log && !error && /* @__PURE__ */ jsx(ContentSkeleton, { rows: 4 }),
				log && /* @__PURE__ */ jsxs(Fragment$1, { children: [
					log.recovered_at && /* @__PURE__ */ jsxs("p", {
						className: "dsq-hint dsq-ok",
						children: [
							"A check has succeeded since, at ",
							formatTime(log.recovered_at),
							"."
						]
					}),
					failures.length === 0 && /* @__PURE__ */ jsx("p", {
						className: "dsq-hint",
						children: "No failed checks recorded."
					}),
					failures.length > 0 && /* @__PURE__ */ jsxs("p", {
						className: "dsq-hint",
						children: [
							"The ",
							failures.length === 1 ? "most recent failed check" : `${failures.length} most recent failed checks`,
							", newest first.",
							!log.available && " Kiro Crew's run history was unavailable, so only the last error is shown."
						]
					}),
					/* @__PURE__ */ jsx("ol", {
						className: "dsq-err-list",
						children: failures.map((f, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("details", {
							open: i === 0,
							children: [/* @__PURE__ */ jsxs("summary", { children: [/* @__PURE__ */ jsx("span", {
								className: "dsq-err-time",
								children: formatTime(f.at)
							}), /* @__PURE__ */ jsx("span", {
								className: "dsq-err-sum",
								children: f.summary?.replace(/^The last check failed\. /, "") ?? "Check failed"
							})] }), f.parts.length > 0 ? f.parts.map((p, j) => /* @__PURE__ */ jsxs("div", {
								className: "dsq-err-part",
								children: [p.member && /* @__PURE__ */ jsx("div", {
									className: "dsq-err-member",
									children: MEMBER_TITLE[p.member] ?? p.member
								}), /* @__PURE__ */ jsx("pre", { children: p.message })]
							}, j)) : /* @__PURE__ */ jsx("pre", { children: f.error })]
						}) }, `${f.at}-${i}`))
					}),
					failures.length > 0 && /* @__PURE__ */ jsx("div", {
						className: "dsq-modal-foot",
						children: /* @__PURE__ */ jsxs(Btn, {
							onClick: () => void copy(),
							children: [
								/* @__PURE__ */ jsx(Copy, { size: 13 }),
								" ",
								copied ? "Copied" : "Copy full log"
							]
						})
					})
				] })
			]
		})
	});
}
function LineName({ name, onRename, disabled }) {
	const [editing, setEditing] = useState(false);
	const [value, setValue] = useState(name);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);
	function begin() {
		setValue(name);
		setError(null);
		setEditing(true);
	}
	async function save() {
		const next = value.trim();
		if (!next || next === name) {
			setEditing(false);
			return;
		}
		setSaving(true);
		try {
			await onRename(next);
			setEditing(false);
			setError(null);
		} catch (e) {
			setError(e.message);
		} finally {
			setSaving(false);
		}
	}
	if (!editing) return /* @__PURE__ */ jsxs("span", {
		className: "dsq-line-name",
		children: [/* @__PURE__ */ jsx("h2", { children: name }), /* @__PURE__ */ jsx("button", {
			type: "button",
			className: "dsq-icon-btn",
			onClick: begin,
			disabled,
			"aria-label": `Rename ${name}`,
			title: "Rename",
			children: /* @__PURE__ */ jsx(Pencil, { size: 13 })
		})]
	});
	return /* @__PURE__ */ jsxs("span", {
		className: "dsq-line-name is-editing",
		children: [
			/* @__PURE__ */ jsx(Input, {
				autoFocus: true,
				value,
				maxLength: 60,
				"aria-label": "Squad name",
				onChange: (e) => setValue(e.target.value),
				onKeyDown: (e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						save();
					}
					if (e.key === "Escape") {
						e.preventDefault();
						setEditing(false);
					}
				}
			}),
			/* @__PURE__ */ jsx(Btn, {
				primary: true,
				busy: saving,
				disabled: !value.trim(),
				onClick: () => void save(),
				"aria-label": "Save name",
				children: /* @__PURE__ */ jsx(Check, { size: 13 })
			}),
			/* @__PURE__ */ jsx(Btn, {
				disabled: saving,
				onClick: () => setEditing(false),
				"aria-label": "Cancel rename",
				children: /* @__PURE__ */ jsx(X, { size: 13 })
			}),
			error && /* @__PURE__ */ jsx("span", {
				className: "dsq-err",
				children: error
			})
		]
	});
}
// src/index.tsx
function DeliverySquadApp() {
	bindApi(useAppApi());
	useLanguageGeneration();
	return /* @__PURE__ */ jsx(LinesPage, {});
}
export { DeliverySquadApp as default };

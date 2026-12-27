// Run: node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/questions.check.ts
// Drives questions.ts through a fake extension API: the tool as main calls it, /questions as the user
// runs it, and the session events omp sends. Each instance() is a fresh omp process on one store.
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { setTimeout as tick } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import "./stub-pi-tui.ts";
import { setNative } from "./stubs/pi-tui.ts";

// Dynamic: questions.ts imports pi-tui, which resolves only once stub-pi-tui.ts has run.
const { default: questions, ANSWER_TYPE, CLOSE, escapeKey, load } = await import("../extensions/questions.ts");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "questions-check-"));
const file = path.join(dir, "questions.json");
const sessionDir = path.join(dir, "sessions");
fs.mkdirSync(sessionDir);
process.env.OMP_QUESTIONS_FILE = file;

let failures = 0;
let total = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
	total++;
	if (ok) return;
	failures++;
	console.log(`FAIL ${name}`, detail ?? "");
}

// Stands in for pi.zod: the schema is omp's concern, not this check's.
const anything: unknown = new Proxy(function () {}, { get: () => anything, apply: () => anything });

interface Sent {
	content: string;
	details: { number: number; seq: number };
	attribution?: string;
	deliverAs?: string;
	/** Whether the store held the answer when the message went out. */
	saved: boolean;
}
interface ToolResult {
	content: { text: string }[];
	isError?: boolean;
}
interface ToolDef {
	name: string;
	execute(id: string, params: unknown, signal: unknown, onUpdate: unknown, ctx: unknown): Promise<ToolResult>;
}
interface CommandDef {
	handler(args: string, ctx: unknown): Promise<void>;
}
type Handler = (event: unknown, ctx: unknown) => unknown;

function instance() {
	const tools = new Map<string, ToolDef>();
	const commands = new Map<string, CommandDef>();
	const handlers = new Map<string, Handler[]>();
	const sent: Sent[] = [];
	let active = ["read", "bash", "question"];
	const fake = {
		zod: anything,
		setLabel() {},
		registerTool: (def: ToolDef) => tools.set(def.name, def),
		registerCommand: (name: string, def: CommandDef) => commands.set(name, def),
		registerShortcut() {},
		on: (event: string, handler: Handler) => handlers.set(event, [...(handlers.get(event) ?? []), handler]),
		sendMessage: (message: Omit<Sent, "deliverAs" | "saved">, options?: { deliverAs?: string }) => {
			const saved = load(file).questions.some(q => q.number === message.details.number && q.answers.some(a => a.seq === message.details.seq));
			sent.push({ ...message, deliverAs: options?.deliverAs, saved });
		},
		getActiveTools: () => active,
		setActiveTools: async (names: string[]) => {
			active = names;
		},
	};
	// The fake covers only the API members questions.ts calls.
	questions(fake as unknown as ExtensionAPI);
	return {
		sent,
		active: () => active,
		tool: (params: Record<string, unknown>, ctx: unknown) => tools.get("question")!.execute("call", params, undefined, undefined, ctx),
		command: (args: string, ctx: unknown) => commands.get("questions")!.handler(args, ctx),
		emit: async (event: string, ctx: unknown) => {
			for (const handler of handlers.get(event) ?? []) await handler({ type: event }, ctx);
		},
	};
}

/** A select step picks a row, or presses Esc while the list is open. */
const ESC = Symbol("Esc");
type Step = ((options: string[]) => string | undefined) | typeof ESC;
const pick =
	(prefix: string): Step =>
	options =>
		options.find(option => option.startsWith(prefix));
/** A form step that changes the form's values, then presses Esc. */
class EscAfter {
	typed: Record<string, unknown>;
	constructor(typed: Record<string, unknown>) {
		this.typed = typed;
	}
}
/** Form data submits; "cancel" presses Cancel, as does an empty step. */
type FormStep = Record<string, unknown> | "cancel" | EscAfter | undefined;
type InputListener = (data: string) => { consume?: boolean } | undefined;
interface DialogOptions {
	signal?: AbortSignal;
	onAbandon?: (draft: { data: Record<string, unknown> }) => void;
}

const unescape = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
/** The values a form opens with: its checked radio and its textarea text. */
function opening(html: string): Record<string, unknown> {
	const checked = /name="choice" value="([^"]+)" checked/.exec(html);
	const words = /<textarea name="words">([\s\S]*?)<\/textarea>/.exec(html);
	return { ...(checked ? { choice: checked[1] } : {}), ...(words ? { words: unescape(words[1]) } : {}) };
}
/** A form returns only the controls it has, as omp's does. */
function controls(html: string, data: Record<string, unknown>): Record<string, unknown> {
	const names = new Set([...html.matchAll(/name="([^"]+)"/g)].map(m => m[1]));
	return Object.fromEntries(Object.entries(data).filter(([name]) => names.has(name)));
}

/** `parent` is the header's parentSession: a session id, or a session file path. */
function session(opts: { kind?: "main" | "sub"; id?: string; parent?: string; cwd?: string } = {}) {
	const selects: Step[] = [];
	const forms: FormStep[] = [];
	const listeners: InputListener[] = [];
	const shown = {
		titles: [] as string[],
		lists: [] as string[][],
		forms: [] as string[],
		notes: [] as string[],
		status: undefined as string | undefined,
		/** The spans of the questions widget Tern's native interface shows. */
		widget: undefined as { t: string; s?: string }[] | undefined,
		/** A click on that widget. */
		clickWidget: undefined as (() => void) | undefined,
		/** Esc presses a terminal input listener took. */
		swallowed: 0,
		/** Esc presses no listener took; omp hands those to the composer, which stops main's turn. */
		leaked: 0,
		/** Dialogs still open after an Esc press; a swallowed Esc must also close the dialog. */
		stuck: 0,
	};
	// omp offers raw input to the newest listener first.
	const pressEsc = () => {
		if ([...listeners].reverse().some(listener => listener("\x1b")?.consume)) shown.swallowed++;
		else shown.leaked++;
	};
	const branch: unknown[] = [];
	const ctx = {
		agent: { kind: opts.kind ?? "main", id: "agent", name: "agent", depth: 0 },
		cwd: opts.cwd ?? "C:/work/project",
		hasUI: true,
		sessionManager: {
			getSessionId: () => opts.id ?? "s1",
			getHeader: () => ({ type: "session", id: opts.id ?? "s1", parentSession: opts.parent }),
			getSessionDir: () => sessionDir,
			getBranch: () => branch,
		},
		isIdle: () => true,
		hasPendingMessages: () => false,
		ui: {
			// An aborted dialog closes with no answer, as omp's do.
			select: async (title: string, options: string[], dialog?: DialogOptions) => {
				shown.titles.push(title);
				shown.lists.push(options);
				const step = selects.shift();
				if (step !== ESC) return step?.(options);
				pressEsc();
				if (!dialog?.signal?.aborted) shown.stuck++;
				return undefined;
			},
			// Submit returns the form's values, the opening ones included. On Esc, omp passes onAbandon only
			// the values that differ from the opening ones, and does not call it when none does.
			formDialog: async (html: string, dialog?: DialogOptions) => {
				shown.forms.push(html);
				const step = forms.shift();
				const start = opening(html);
				if (step instanceof EscAfter) {
					pressEsc();
					if (!dialog?.signal?.aborted) shown.stuck++;
					const changed = Object.entries(controls(html, step.typed)).filter(([name, value]) => value !== start[name]);
					if (dialog?.signal?.aborted && changed.length) dialog.onAbandon?.({ data: Object.fromEntries(changed) });
					return undefined;
				}
				return step === "cancel" || step === undefined ? undefined : { data: { ...start, ...controls(html, step) } };
			},
			confirm: async () => true,
			notify: (message: string) => shown.notes.push(message),
			setStatus: (_key: string, value: string | undefined) => {
				shown.status = value;
			},
			setWidget: (
				_key: string,
				content: (() => { props: { children: { props: { spans: { t: string; s?: string }[] } }[]; onAction?: () => void } }) | undefined,
			) => {
				const node = content?.();
				shown.widget = node?.props.children[0]?.props.spans;
				shown.clickWidget = node?.props.onAction;
			},
			onTerminalInput: (listener: InputListener) => {
				listeners.push(listener);
				return () => listeners.splice(listeners.indexOf(listener), 1);
			},
			theme: { fg: (_color: string, text: string) => text },
		},
	};
	return { ctx, selects, forms, shown, branch, listeners };
}

const delivered = (s: Sent) => ({ type: "custom_message", customType: ANSWER_TYPE, content: s.content, details: s.details });
const question = (n: number) => load(file).questions.find(q => q.number === n)!;
const text = (result: ToolResult): string => result.content[0].text;

try {
	// ── numbering across reloads ───────────────────────────────────────────
	process.env.OMP_QUESTIONS_FILE = path.join(dir, "fresh.json");
	const fresh = text(await instance().tool({ action: "open", question: "First?", context: "c" }, session({ id: "s0" }).ctx));
	check("a new store starts at Q1", fresh.startsWith("Opened Q1."), fresh);
	// The rest starts at Q41, so no number is a prefix of another: pick() matches rows by prefix.
	process.env.OMP_QUESTIONS_FILE = file;
	fs.writeFileSync(file, JSON.stringify({ next: 41, questions: [] }));
	const main = session();
	const a = instance();
	const context = "## Why I ask\n\nThe job **costs** money.\n\n- runs every 6 h\n- reads `gh`\n\n```\nsleep 21600\n```\n\n| Run | Cost |\n|---|---|\n| 1 | $2 |";
	const options = [{ label: "Keep it", recommended: true }, { label: "Stop now" }];
	let result = await a.tool({ action: "open", ticket: "ABC-1", question: "Keep the archive job?", context, options }, main.ctx);
	check("open takes the store's next number", text(result).startsWith("Opened Q41 (ABC-1)"), text(result));
	const b = instance();
	result = await b.tool({ action: "open", question: "Second?", context: "c2", options: [{ label: "A" }, { label: "B" }] }, main.ctx);
	check("numbering continues after a reload", text(result).startsWith("Opened Q42"), text(result));
	result = await b.tool({ action: "open", number: 42, question: "dup", context: "c" }, main.ctx);
	check("a used number is refused", result.isError === true && load(file).next === 43, text(result));

	// ── update and the changed-since-read flag ───────────────────────────
	const read = session();
	read.selects.push(pick("Q41"));
	read.forms.push(undefined);
	await b.command("", read.ctx);
	check("an unread question shows as new", read.shown.lists[0].some(o => o.startsWith("Q41 (ABC-1) [new]")), read.shown.lists[0]);
	const form = read.shown.forms[0] ?? "";
	check(
		"the context markdown renders as form HTML",
		["<h2>Why I ask</h2>", "<strong>costs</strong>", "<li>runs every 6 h</li>", "<code>gh</code>", "<pre>sleep 21600</pre>", "<th>Run</th>", "<td>$2</td>"].every(s =>
			form.includes(s),
		),
		form,
	);
	check("the recommended option is marked", form.includes('value="opt-1"> Keep it (recommended)'), form);
	const moreOptions = [...options, { label: "Pause a week" }];
	result = await b.tool({ action: "update", number: 41, options: moreOptions, change: "Added a pause option" }, main.ctx);
	check("update keeps the number", text(result).startsWith("Updated Q41 (ABC-1) to revision 2") && load(file).next === 43, text(result));
	check("the status entry counts the changed question", main.shown.status === "Questions: 2 open, 1 changed", main.shown.status);
	const reread = session();
	reread.selects.push(pick("Q41"));
	reread.forms.push(undefined);
	await b.command("", reread.ctx);
	check("an updated question shows as changed", reread.shown.lists[0].some(o => o.startsWith("Q41 (ABC-1) [changed]")), reread.shown.lists[0]);
	check(
		"the form lists the change since the last read",
		(reread.shown.forms[0] ?? "").includes("Changed since you last read it") && (reread.shown.forms[0] ?? "").includes("changed options. Added a pause option"),
		reread.shown.forms[0],
	);
	check("reading clears the changed flag", reread.shown.status === "Questions: 2 open", reread.shown.status);

	// ── Tern's native interface ──────────────────────────────────────────
	// Starts before the native interface does, as a session can, so the first count goes to the hook status.
	const inTern = session();
	await b.emit("session_start", inTern.ctx);
	setNative(true);
	await b.emit("agent_end", inTern.ctx);
	setNative(false);
	check(
		"in Tern the count shows as a warning-colored widget, and the hook status clears",
		inTern.shown.status === undefined && inTern.shown.widget?.[0]?.t === "Questions: 2 open" && inTern.shown.widget?.[0]?.s === "warning",
		inTern.shown,
	);
	inTern.selects.push(pick(CLOSE));
	inTern.shown.clickWidget?.();
	await tick(0);
	check("a click on the widget opens the /questions list", inTern.shown.lists.length === 1, inTern.shown.lists);

	// ── leaving /questions ───────────────────────────────────────────────
	// Runs /questions and returns the error it threw, or "", so a throw fails the check that runs it.
	const leave = (s: { ctx: unknown }) => b.command("", s.ctx).then(() => "", (error: unknown) => String(error));
	const closing = session();
	closing.selects.push(pick(CLOSE));
	const closingError = await leave(closing);
	check(
		"the list ends with a Close entry and its title names Close and Esc",
		closing.shown.lists[0]?.at(-1) === CLOSE && (closing.shown.titles[0] ?? "").includes("Close or Esc leaves"),
		closing.shown,
	);
	check(
		"Close leaves without opening a form or sending anything",
		!closingError && closing.shown.lists.length === 1 && closing.shown.forms.length === 0 && b.sent.length === 0,
		closingError || closing.shown,
	);
	const escList = session();
	escList.selects.push(ESC);
	await leave(escList);
	check(
		"Esc on the list closes /questions and never reaches the composer",
		escList.shown.lists.length === 1 && escList.shown.swallowed === 1 && escList.shown.leaked === 0 && escList.shown.stuck === 0,
		escList.shown,
	);
	const escForm = session();
	escForm.selects.push(pick("Q42"), pick(CLOSE));
	escForm.forms.push({ choice: "opt-2" }, new EscAfter({ words: "half typed" }), new EscAfter({}));
	await leave(escForm);
	const [firstForm = "", wordsBox = "", backForm = ""] = escForm.shown.forms;
	check("the first form shows no words box", !firstForm.includes("<textarea") && firstForm.includes("a box for your own words comes next"), firstForm);
	check("picking a listed option opens the words box with the pick named", wordsBox.includes("You picked: <strong>B</strong>") && wordsBox.includes('<textarea name="words"></textarea>'), wordsBox);
	check(
		"Esc on the words box goes back to the options with the pick checked, sends nothing, and never reaches the composer",
		backForm.includes('value="opt-2" checked') && escForm.shown.forms.length === 3 && escForm.shown.swallowed === 2 && escForm.shown.leaked === 0 && escForm.shown.stuck === 0 && b.sent.length === 0,
		escForm.shown,
	);
	check("Esc on the options then goes back to the list", escForm.shown.lists.length === 2, escForm.shown.lists);
	check(
		"both forms name Esc and Cancel as their ways out, and neither offers Decline",
		/Esc or Cancel closes this form/.test(firstForm) && /Esc or Cancel goes back to the options/.test(wordsBox) && !/Decline/.test(firstForm + wordsBox),
		escForm.shown.forms,
	);
	check("no Esc listener stays after /questions closes", [closing, escList, escForm].every(s => s.listeners.length === 0));
	const reopen = session();
	reopen.selects.push(pick("Q42"), pick(CLOSE));
	reopen.forms.push(new EscAfter({}));
	await leave(reopen);
	check(
		"the form opens again with the pick and the words typed before Esc, the words box shown",
		(reopen.shown.forms[0] ?? "").includes('value="opt-2" checked') && (reopen.shown.forms[0] ?? "").includes('<textarea name="words">half typed</textarea>'),
		reopen.shown.forms[0],
	);
	const reopenAgain = session();
	reopenAgain.selects.push(pick("Q42"));
	reopenAgain.forms.push("cancel");
	await leave(reopenAgain);
	check(
		"the draft survives a Cancel, as it does an Esc",
		(reopenAgain.shown.forms[0] ?? "").includes('value="opt-2" checked') && (reopenAgain.shown.forms[0] ?? "").includes('<textarea name="words">half typed</textarea>'),
		reopenAgain.shown.forms[0],
	);
	const declined = session();
	declined.selects.push(pick("Q42"));
	declined.forms.push("cancel");
	const declinedError = await leave(declined);
	check(
		"Cancel sends nothing, keeps the question open, and keeps the draft",
		!declinedError && b.sent.length === 0 && question(42).status === "open" && (declined.shown.forms[0] ?? "").includes('value="opt-2" checked'),
		declinedError || b.sent,
	);
	const presses = ["\x1b", "\x1b[27u", "\x1b[27;1u", "\x1b[27;1:1u", "\x1b[27;1:2u", "\x1b[27;65u", "\x1b[27::27;129u"];
	check("a plain Esc press is recognized in each terminal encoding", presses.every(raw => escapeKey(raw) === "press"), presses.map(escapeKey));
	check("an Esc release is told apart from a press", escapeKey("\x1b[27;1:3u") === "release" && escapeKey("\x1b[27;65:3u") === "release");
	const others = ["\x1b[27;2u", "\x1b[27;3u", "\x1b[27;5u", "\x1b\x1b", "\x1b[A", "\x1b[127u", "\x1b[270u", "q"];
	check("Esc with Shift, Alt, or Ctrl, and other keys, are not Esc", others.every(raw => escapeKey(raw) === undefined), others.map(escapeKey));

	// ── answer delivery ──────────────────────────────────────────────────
	const empty = session();
	empty.selects.push(pick("Q41"));
	empty.forms.push({});
	await b.command("", empty.ctx);
	check("an empty answer sends nothing and keeps the question open", b.sent.length === 0 && question(41).status === "open", empty.shown.notes);

	const wordsCancel = session();
	wordsCancel.selects.push(pick("Q41"));
	wordsCancel.forms.push({ choice: "opt-1" }, "cancel");
	await b.command("", wordsCancel.ctx);
	const sentAfterCancel = b.sent.length;

	const answering = session();
	answering.selects.push(pick("Q41"));
	answering.forms.push({ choice: "opt-3" }, { words: "yes, but only\nuntil Friday" });
	await b.command("", answering.ctx);
	check(
		"Cancel on the words box goes back to the options with the pick checked, and sends nothing",
		wordsCancel.shown.forms.length === 3 && (wordsCancel.shown.forms[2] ?? "").includes('value="opt-1" checked') && sentAfterCancel === 0,
		{ forms: wordsCancel.shown.forms, sentAfterCancel },
	);
	const sent = b.sent[0];
	check("one answer sends one message", b.sent.length === 1, b.sent);
	check(
		"the message holds Q<n>, says it is closed, and holds the short question, the option, and the exact words",
		!!sent?.content.startsWith("Answer to Q41 (ABC-1) from /questions.\nQ41 (ABC-1) is closed as answered and the answer is recorded; do not call close on it.\n") &&
			sent.content.includes("\nQuestion: Keep the archive job?\n") &&
			sent.content.includes('Picked option: "Pause a week"') &&
			sent.content.endsWith("verbatim to the end of this message:\nyes, but only\nuntil Friday"),
		sent?.content,
	);
	check(
		"the message goes as an aside in the user's name with its key",
		sent?.deliverAs === "aside" && sent.attribution === "user" && sent.details.number === 41 && sent.details.seq === 1,
		sent,
	);
	check("an answered question leaves the open list", !(answering.shown.lists[1] ?? []).some(o => o.startsWith("Q41")), answering.shown.lists[1]);

	const live = session();
	if (sent) live.branch.push(delivered(sent));
	await b.emit("agent_end", live.ctx);
	check("the session history marks the answer delivered", question(41).answers[0]?.delivered === true, question(41).answers);

	const c = instance();
	const other = session();
	other.selects.push(pick("Q42"));
	other.forms.push({ choice: "Something else entirely" }, {});
	await c.command("", other.ctx);
	check(
		"an Other answer reaches main as the user's words",
		c.sent.length === 1 && c.sent[0].content.includes("Picked option: none") && c.sent[0].content.endsWith("\nSomething else entirely"),
		c.sent,
	);
	check(
		"an Other answer opens the words box with its text to confirm",
		other.shown.forms.length === 2 && (other.shown.forms[1] ?? "").includes("under <strong>Other</strong>") && (other.shown.forms[1] ?? "").includes(">Something else entirely</textarea>"),
		other.shown.forms,
	);

	// ── list as the recovery route ───────────────────────────────────────
	const before = text(await c.tool({ action: "list" }, other.ctx));
	check("list shows an answer that has not reached main, with the user's words", before.includes('- Q42 answered: wrote "Something else entirely" (not delivered yet)'), before);
	if (c.sent[0]) other.branch.push(delivered(c.sent[0]));
	const after = text(await c.tool({ action: "list" }, other.ctx));
	check("list drops the mark once the session history holds the answer", after.includes('- Q42 answered: wrote "Something else entirely"\n') || after.endsWith('- Q42 answered: wrote "Something else entirely"'), after);

	await c.tool({ action: "open", question: "Third?", context: "c3" }, main.ctx);
	const f = instance();
	const g = instance();
	const slow = session();
	slow.selects.push(pick("Q43"));
	// A fork of s1 sees s1's questions, and so can answer Q43 while the first session reads it.
	const elsewhere = session({ id: "s1-fork", parent: "s1" });
	elsewhere.selects.push(pick("Q43"));
	elsewhere.forms.push({ words: "from the other session" });
	slow.ctx.ui.formDialog = async () => {
		await g.command("", elsewhere.ctx);
		return { data: { words: "late" } };
	};
	await f.command("", slow.ctx);
	check(
		"an answer to a question answered elsewhere meanwhile is not sent",
		f.sent.length === 0 && g.sent.length === 1 && question(43).answers.length === 1,
		{ f: f.sent, g: g.sent },
	);
	check("a question without options shows the words box at once", elsewhere.shown.forms.length === 1 && (elsewhere.shown.forms[0] ?? "").includes('<textarea name="words">'), elsewhere.shown.forms);

	// ── batched answers ──────────────────────────────────────────────────
	for (const n of [44, 45, 46]) {
		await c.tool({ action: "open", question: `Batch ${n}?`, context: "c", options: [{ label: `Yes ${n}` }, { label: "No" }] }, main.ctx);
	}
	const h = instance();
	const busy = session();
	busy.ctx.isIdle = () => false;
	for (const n of [44, 45, 46]) {
		busy.selects.push(pick(`Q${n}`));
		busy.forms.push({ choice: "opt-1" }, {});
	}
	await h.command("", busy.ctx);
	check(
		"answers given while main runs each send one message, in order",
		h.sent.map(s => `${s.details.number}.${s.details.seq}`).join() === "44.1,45.1,46.1" && h.sent.every((s, i) => s.content.includes(`"Yes ${44 + i}"`)),
		h.sent,
	);
	check("each answer is in the store before its message goes out", h.sent.length === 3 && h.sent.every(s => s.saved), h.sent);
	const batchLive = session();
	batchLive.branch.push(...h.sent.map(delivered));
	await h.emit("agent_end", batchLive.ctx);
	check("the session history marks every batched answer delivered", [44, 45, 46].every(n => question(n).answers[0]?.delivered === true));

	// ── a draft with words ───────────────────────────────────────────────
	await c.tool({ action: "open", question: "Draft?", context: "c", options: [{ label: "X" }, { label: "Y" }] }, main.ctx);
	const k = instance();
	const drafting = session();
	drafting.selects.push(pick("Q47"), pick("Q47"));
	drafting.forms.push({ choice: "opt-2" }, new EscAfter({ words: "my words" }), {}, {});
	await k.command("", drafting.ctx);
	check(
		"after going back from the words box, Submit on the options opens the words again with them kept, and sends both",
		drafting.shown.forms.length === 4 &&
			(drafting.shown.forms[3] ?? "").includes(">my words</textarea>") &&
			k.sent.length === 1 &&
			k.sent[0].content.includes('Picked option: "Y"') &&
			k.sent[0].content.endsWith("\nmy words"),
		{ forms: drafting.shown.forms.length, sent: k.sent },
	);

	// ── refusal in a subagent ────────────────────────────────────────────
	const sub = session({ kind: "sub" });
	const i = instance();
	const stored = fs.readFileSync(file, "utf8");
	result = await i.tool({ action: "open", question: "From a subagent?", context: "c" }, sub.ctx);
	check("a subagent call is refused and changes nothing", result.isError === true && fs.readFileSync(file, "utf8") === stored, text(result));
	await i.emit("session_start", sub.ctx);
	check("a subagent does not see the tool", !i.active().includes("question") && i.active().includes("read"), i.active());
	const j = instance();
	await j.emit("session_start", main.ctx);
	check("the main session keeps the tool", j.active().includes("question"), j.active());

	// ── session scope ────────────────────────────────────────────────────
	const m = instance();
	const s9 = session({ id: "s9", cwd: "C:/work/other" });
	const opened = text(await m.tool({ action: "open", ticket: "ABC-9", question: "Other\nsession's question?", context: "c9" }, s9.ctx));
	check(
		"the open result ends with the ready line and says nothing about /questions",
		opened.endsWith("\nQ48 (ABC-9): Other session's question?") && !opened.includes("/questions"),
		opened,
	);
	await m.tool({ action: "open", question: "Withdrawn elsewhere?", context: "c" }, s9.ctx);
	await m.tool({ action: "close", number: 49, status: "withdrawn", change: "not needed" }, s9.ctx);
	await m.tool({ action: "open", ticket: "ABC-1", question: "Still mine?", context: "c", options: [{ label: "Yes" }, { label: "No" }] }, main.ctx);
	const updated = text(await m.tool({ action: "update", number: 50, change: "Reworded the context" }, main.ctx));
	check("the update result ends with the ready line", updated.endsWith("\nQ50 (ABC-1): Still mine?") && !updated.includes("/questions"), updated);
	check(
		"another session's questions stay out of this session's count",
		main.shown.status === "Questions: 1 open",
		main.shown,
	);
	await m.emit("agent_end", s9.ctx);
	check(
		"each session counts its own open questions",
		s9.shown.status === "Questions: 1 open",
		s9.shown,
	);
	const listed = text(await m.tool({ action: "list" }, main.ctx));
	check(
		"the tool's list prints this session's open questions as ready lines and leaves out another session's",
		listed.includes("\nOpen in this session:\nQ50 (ABC-1): Still mine?\n") && !listed.includes("Q48") && !listed.includes("Q49"),
		listed,
	);
	const scoped = session();
	await m.command("", scoped.ctx);
	const rows = scoped.shown.lists[0] ?? [];
	check(
		"/questions lists this session's open and closed questions only",
		rows.some(o => o.startsWith("Q50 (ABC-1) [new]")) && !rows.some(o => o.startsWith("Q48")) && rows.includes("Answered and withdrawn (7)"),
		rows,
	);
	const refused = session();
	await m.command("48", refused.ctx);
	check(
		"/questions <n> for another session's question names its session and folder and opens no form",
		refused.shown.forms.length === 0 && refused.shown.notes.some(n => n.includes("session s9") && n.includes("C:/work/other")),
		refused.shown.notes,
	);
	check(
		"both words boxes say Ctrl+J starts a new line, and the form without one does not",
		wordsBox.includes("Ctrl+J starts a new line") && (reopen.shown.forms[0] ?? "").includes("Ctrl+J starts a new line") && !firstForm.includes("Ctrl+J"),
		{ wordsBox, reopened: reopen.shown.forms[0] },
	);

	// ── a new session id with parentSession: fork, /branch, lease conflict ─
	const child = session({ id: "s1-child", parent: "s1" });
	await m.emit("session_start", child.ctx);
	const childList = text(await m.tool({ action: "list" }, child.ctx));
	check(
		"a child session counts and lists its parent's open question",
		child.shown.status === "Questions: 1 open" && childList.includes("\nQ50 (ABC-1): Still mine?"),
		{ shown: child.shown, childList },
	);
	const header = (id: string, parent: string) => `${JSON.stringify({ type: "session", version: 3, id, parentSession: parent })}\n{"type":"message"}\n`;
	const childFile = path.join(sessionDir, "2026-12-07T00-00-00-000Z_s1-child.jsonl");
	fs.writeFileSync(childFile, header("s1-child", "s1"));
	fs.writeFileSync(path.join(sessionDir, "2026-12-07T00-01-00-000Z_s1-branch.jsonl"), header("s1-branch", childFile));
	const viaPath = text(await m.tool({ action: "list" }, session({ id: "s1-branch", parent: childFile }).ctx));
	const viaId = text(await m.tool({ action: "list" }, session({ id: "s1-fork2", parent: "s1-branch" }).ctx));
	check(
		"ancestors are followed through session file paths and through ids found in the session folder",
		viaPath.includes("\nQ50 (ABC-1): Still mine?") && viaId.includes("\nQ50 (ABC-1): Still mine?"),
		{ viaPath, viaId },
	);
	child.selects.push(pick("Q50"));
	child.forms.push({ choice: "opt-1" }, {});
	await m.command("", child.ctx);
	check(
		"a child session answers its parent's question",
		m.sent.length === 1 && !!m.sent[0]?.content.startsWith("Answer to Q50 (ABC-1) from /questions.") && question(50).status === "answered" && child.shown.status === undefined,
		{ sent: m.sent, status: child.shown.status },
	);
	// The session moves to a new id (a lease conflict) after the answer went out under the old one.
	const moved = session({ id: "s1-moved", parent: "s1-child" });
	if (m.sent[0]) moved.branch.push(delivered(m.sent[0]));
	await m.emit("agent_end", moved.ctx);
	check("an answer sent before the session id moved is marked delivered from the new id's history", question(50).answers[0]?.delivered === true, question(50).answers);

	// ── multiple choice ──────────────────────────────────────────────────
	const mc = instance();
	const days = [{ label: "Mon" }, { label: "Tue", recommended: true }, { label: "Wed", recommended: true }];
	const openedDays = text(await mc.tool({ action: "open", question: "Which days?", context: "c", options: days, multiple: true }, main.ctx));
	const daysQ = /^Opened (Q\d+)/.exec(openedDays)?.[1] ?? "none";
	const picking = session();
	picking.selects.push(pick(daysQ));
	picking.forms.push({ choice: ["opt-1", "opt-3"] }, {});
	await mc.command("", picking.ctx);
	check("a multiple-choice question offers its options as checkboxes", (picking.shown.forms[0] ?? "").includes('type="checkbox" name="choice" value="opt-3"'), picking.shown.forms[0]);
	check("a multiple-choice answer names every picked option", mc.sent[0]?.content.includes('Picked options: "Mon", "Wed"') === true, mc.sent);

	// ── pictures and links ───────────────────────────────────────────────
	const pics = path.join(dir, "pics");
	fs.mkdirSync(pics);
	const plain = path.join(pics, "plain.png");
	const spaced = path.join(pics, "my shot (2).png");
	const gone = path.join(pics, "gone.png");
	for (const image of [plain, spaced]) fs.writeFileSync(image, "png");
	const art = session({ id: "s-art", cwd: pics });
	const p = instance();
	/** Opens a question in `pics` and returns its number. */
	const openArt = async (params: Record<string, unknown>) => {
		const result = text(await p.tool({ action: "open", question: "Which?", context: "c", ...params }, art.ctx));
		return Number(/^Opened Q(\d+)/.exec(result)?.[1]);
	};
	/** The form /questions shows for Q<n>, left with Cancel. */
	const formOf = async (n: number) => {
		art.forms.push(undefined);
		await p.command(String(n), art.ctx);
		return art.shown.forms.at(-1) ?? "";
	};

	const inContext = await formOf(
		await openArt({
			context: '![Own line](plain.png)\n\nText ![mid](https://example.com/m.png) after.\n\n1. one\n2. item ![listed](plain.png)\n\n<img src="plain.png" alt="tag">',
		}),
	);
	check(
		"a context picture becomes a picture on its own line, inside a paragraph, inside a list item, and as an <img> tag",
		[
			`<p><img src="${plain}" alt="Own line"></p>`,
			'<p>Text <img src="https://example.com/m.png" alt="mid"> after.</p>',
			`<p>2. item <img src="${plain}" alt="listed"></p>`,
			`<p><img src="${plain}" alt="tag"></p>`,
		].every(s => inContext.includes(s)) && !inContext.includes("<li>"),
		inContext,
	);
	const inTable = await formOf(await openArt({ context: "| Before |\n|---|\n| ![cell](plain.png) |" }));
	check("a picture in a table cell also shows after the table", inTable.includes(`</table>\n<img src="${plain}" alt="cell">`), inTable);

	const sides = await openArt({ options: [{ label: "Left", image: "plain.png" }, { label: "Right" }] });
	art.forms.push({ choice: "opt-1" }, {});
	await p.command(String(sides), art.ctx);
	const [first, second] = art.shown.forms.slice(-2);
	const captioned = `<p>Picture for <strong>Left</strong>:</p>\n<img src="${plain}" alt="Left">`;
	check(
		"an option's picture shows under a line naming the option, outside every label",
		first.includes(captioned) && !first.includes("Picture for <strong>Right") && !/<label>(?:(?!<\/label>).)*<img/s.test(first),
		first,
	);
	const sidesView = await formOf(sides);
	check("the words form and the answered view show the option's picture", second.includes(captioned) && sidesView.includes(captioned), { second, sidesView });
	const sidesAnswer = p.sent.at(-1)?.content ?? "";
	check("an answer names an option with a picture by its label only", sidesAnswer.includes('Picked option: "Left"\n') && !sidesAnswer.includes("plain.png"), sidesAnswer);

	const relative = await openArt({ context: "![rel](plain.png)", options: [{ label: "A", image: "./plain.png" }] });
	check(
		"a relative picture path is stored as absolute",
		question(relative).options[0].image === plain && question(relative).context === `![rel](<${plain}>)`,
		question(relative),
	);
	const tricky = await openArt({ context: "![spaced](my shot (2).png)", options: [{ label: "A", image: "my shot (2).png" }] });
	const trickyForm = await formOf(tricky);
	check(
		"a picture path with spaces and parentheses works",
		question(tricky).options[0].image === spaced && trickyForm.includes(`<img src="${spaced}" alt="spaced">`),
		trickyForm,
	);
	const fileUrl = pathToFileURL(spaced).href;
	const fromUrl = await openArt({ context: `![url](${fileUrl})` });
	check("a file: URL is stored as the path it names", question(fromUrl)?.context === `![url](<${spaced}>)`, question(fromUrl));
	const quoted = "`![x](gone.png)`\n\n```\n![y](gone.png)\n```";
	const inCode = await p.tool({ action: "open", question: "Code?", context: quoted }, art.ctx);
	check("a picture written in code stays text and needs no file", !inCode.isError && !(await formOf(Number(/Q(\d+)/.exec(text(inCode))?.[1]))).includes("<img"), text(inCode));

	const unused = load(file).next;
	const refusedOpen = await p.tool({ action: "open", question: "Which?", context: "![x](gone.png)" }, art.ctx);
	check("open refuses a missing picture and names its path", refusedOpen.isError === true && text(refusedOpen).includes(gone) && load(file).next === unused, text(refusedOpen));
	const target = await openArt({});
	const refusedUpdate = await p.tool({ action: "update", number: target, context: '<img src="gone.png">' }, art.ctx);
	check(
		"update refuses a missing picture and keeps the question",
		refusedUpdate.isError === true && text(refusedUpdate).includes(gone) && question(target).revision === 1 && question(target).context === "c",
		text(refusedUpdate),
	);

	const linked = await formOf(
		await openArt({
			question: "Read [the page](https://example.com/q)?",
			context: "[wiki](https://en.wikipedia.org/wiki/A_(b)) [notes](file:///C:/My Docs/a.txt) [me](mailto:a@b.c) [code](vscode://file/C:/x.ts) https://x.y [`bare`](docs/a.md)",
			options: [{ label: "Follow [guide](https://example.com/g)" }],
		}),
	);
	const anchor = (url: string) => `<a href="${url}">${url}</a>`;
	check(
		"a link shows its text and URL, the URL as a link",
		[
			`the page (${anchor("https://example.com/q")})`,
			`wiki (${anchor("https://en.wikipedia.org/wiki/A_(b)")})`,
			`notes (${anchor("file:///C:/My Docs/a.txt")})`,
			`me (${anchor("mailto:a@b.c")})`,
			`code (${anchor("vscode://file/C:/x.ts")})`,
			"<code>bare</code> (docs/a.md)",
			`Follow guide (${anchor("https://example.com/g")})`,
		].every(s => linked.includes(s)),
		linked,
	);
	const unsafe = await formOf(await openArt({ context: "[x](javascript:alert(1)) [y](data:text/html,hi)", options: [{ label: "[z](JavaScript:void(0))" }] }));
	check(
		"a javascript: or data: URL is shown as text, never as a link",
		!/<a href="(?:javascript|data):/i.test(unsafe) && ["x (javascript:alert(1))", "y (data:text/html,hi)", "z (JavaScript:void(0))"].every(s => unsafe.includes(s)),
		unsafe,
	);
	const hostile = await formOf(await openArt({ context: '![<b>"q"](https://e.com/"><script>.png) [<i>](https://e.com/"onclick="x)' }));
	check(
		"HTML in a picture's text or in a URL is escaped",
		hostile.includes('<img src="https://e.com/&quot;&gt;&lt;script&gt;.png" alt="&lt;b&gt;&quot;q&quot;">') &&
			hostile.includes('&lt;i&gt; (<a href="https://e.com/&quot;onclick=&quot;x">') &&
			!/<script|<b>|<i>/.test(hostile),
		hostile,
	);

	const store = load(file);
	const old = store.next;
	store.next = old + 1;
	store.questions.push({ ...store.questions[0], number: old, sessionId: "s-art", cwd: pics, status: "open", readRevision: 0, answers: [], changes: [], question: "Old?", context: "Plain **text**", options: [{ label: "Old A" }] });
	fs.writeFileSync(file, JSON.stringify(store));
	const oldForm = await formOf(old);
	check(
		"a stored question without pictures shows as before",
		oldForm.includes('<p>Plain <strong>text</strong></p>\n<fieldset>') && oldForm.includes('value="opt-1"> Old A</label>') && !oldForm.includes("<img"),
		oldForm,
	);
} finally {
	fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failures ? `${failures} of ${total} checks fail` : `all ${total} checks pass`);
process.exit(failures ? 1 : 0);

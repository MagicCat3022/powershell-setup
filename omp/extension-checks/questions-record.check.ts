// Run: node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/questions-record.check.ts
// Checks that questions.ts appends each answer under "User's words" in the ticket's task.md when
// OMP_DOCS_DIR is set, and writes no task.md when it is not. It runs on temp folders: an answer from
// /questions, the same answer again, a revised answer, an answer main records from chat, and
// tickets with no folder or no heading.
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "questions-record-"));
// A temp home, so a default docs folder under ~ would land here. The import is dynamic because a
// static one runs before these lines, while questions.ts computes its paths at load.
const home = path.join(dir, "home");
process.env.USERPROFILE = home;
process.env.HOME = home;
// The checks drive the plain-terminal status, also when they run in a Tern pane.
process.env.PI_TUI_NATIVE = "0";
const { default: questions, load, recordAnswer } = await import("../extensions/questions.ts");

const TASK = [
	"# ABC-123: shared search",
	"",
	"## Goal",
	"",
	"One search box on every list page.",
	"",
	"## User's words",
	"",
	'- 2026-12-01, "Search feels clunky."',
	"",
	"## Plan",
	"",
	"Not written yet.",
	"",
].join("\r\n");
const writeTask = (docs: string, folder: string, text: string) => {
	fs.mkdirSync(path.join(docs, folder), { recursive: true });
	fs.writeFileSync(path.join(docs, folder, "task.md"), text);
	return path.join(docs, folder, "task.md");
};
const docs = path.join(dir, "docs");
const task = writeTask(docs, "ABC-123_shared_search", TASK);
const noHeading = writeTask(docs, "ABC-555_no_heading", "# ABC-555: no heading\n\n## Goal\n\nNothing.\n");
const homeTask = writeTask(path.join(home, "Work", "docs"), "ABC-123_shared_search", TASK);
const file = path.join(dir, "questions.json");
fs.mkdirSync(path.join(dir, "sessions"));
process.env.OMP_QUESTIONS_FILE = file;

let failures = 0;
let total = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
	total++;
	console.log(`${ok ? "pass" : "FAIL"} ${name}`);
	if (!ok) {
		failures++;
		if (detail !== undefined) console.log(detail);
	}
}

const anything: unknown = new Proxy(function () {}, { get: () => anything, apply: () => anything });
type Tool = { execute(id: string, params: unknown, signal: unknown, onUpdate: unknown, ctx: unknown): Promise<{ content: { text: string }[] }> };
type Command = { handler(args: string, ctx: unknown): Promise<void> };
/** A fresh omp process: questions.ts reads OMP_DOCS_DIR when it loads. */
function instance() {
	let tool: Tool | undefined;
	let command: Command | undefined;
	questions({
		zod: anything,
		setLabel() {},
		registerTool: (def: Tool) => (tool = def),
		registerCommand: (_name: string, def: Command) => (command = def),
		registerShortcut() {},
		on() {},
		sendMessage() {},
		getActiveTools: () => [],
		setActiveTools: async () => {},
	} as unknown as ExtensionAPI);
	return {
		run: (params: Record<string, unknown>) => tool!.execute("call", params, undefined, undefined, ctx),
		answer: (n: number) => command!.handler(String(n), ctx),
	};
}

/** Form replies in order; each submits the given values. */
const forms: Record<string, unknown>[] = [];
const ctx = {
	agent: { kind: "main" },
	cwd: dir,
	hasUI: true,
	sessionManager: {
		getSessionId: () => "s1",
		getHeader: () => ({ type: "session", id: "s1" }),
		getSessionDir: () => path.join(dir, "sessions"),
		getBranch: () => [],
	},
	ui: {
		select: async () => undefined,
		declinableFormDialog: async () => ({ data: forms.shift() ?? {} }),
		confirm: async () => true,
		notify() {},
		setStatus() {},
		onTerminalInput: () => () => {},
		theme: { fg: (_color: string, text: string) => text },
	},
};
const read = () => fs.readFileSync(task, "utf8");
const added = (before: string, after: string) => {
	const old = new Set(before.split(/\r?\n/));
	return after.split(/\r?\n/).filter(line => !old.has(line));
};
const today = (() => {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();
const section = (text: string) => {
	const lines = text.split(/\r?\n/);
	const start = lines.indexOf("## User's words");
	return lines.slice(start, lines.findIndex((l, i) => i > start && l.startsWith("## ")));
};
const options = [{ label: "Approve", recommended: true }, { label: "Hold the build" }];

try {
	// 0. Without OMP_DOCS_DIR, answers to a ticket's question write no task.md, not even under ~.
	delete process.env.OMP_DOCS_DIR;
	const off = instance();
	await off.run({ action: "open", ticket: "ABC-123", question: "Record nothing?", context: "c", options });
	forms.push({ choice: "opt-1" }, { words: "Fine." });
	await off.answer(load(file).questions[0].number);
	await off.run({ action: "open", ticket: "ABC-123", question: "Chat answer?", context: "c" });
	await off.run({ action: "close", number: load(file).questions[1].number, status: "answered", answer: "yes" });
	check("without OMP_DOCS_DIR no answer reaches a task.md", fs.readFileSync(homeTask, "utf8") === TASK && read() === TASK);

	process.env.OMP_DOCS_DIR = docs;
	const on = instance();
	const original = read();
	await on.run({ action: "open", ticket: "ABC-123", question: "Approve the plan?", context: "c", options });
	const n = load(file).questions.at(-1)!.number;

	// 1. The user picks an option and writes two lines in /questions.
	forms.push({ choice: "opt-1" }, { words: "Go ahead.\nKeep PR 2 small." });
	await on.answer(n);
	const first = read();
	const lines1 = added(original, first);
	console.log("Appended after the first answer:");
	for (const line of lines1) console.log(`  | ${line}`);
	check("the answer appends one entry with the pick and the words", lines1.join("\n") === `- ${today}, Q${n}: "Approve"; words: "Go ahead.\n  Keep PR 2 small."`, lines1);
	const words = section(first);
	check("the entry is the last item of the User's words section", words.slice(-3, -1).join("\n") === `- ${today}, Q${n}: "Approve"; words: "Go ahead.\n  Keep PR 2 small."`, words.slice(-4));
	check("the rest of task.md is unchanged", first.replace(`${lines1.join("\r\n")}\r\n`, "") === original);
	check("the file keeps its CRLF line endings", !/[^\r]\n/.test(first));

	// 2. The same answer recorded again adds nothing.
	const q = load(file).questions.find(x => x.number === n)!;
	recordAnswer(docs, q, q.answers[0]);
	check("recording the same answer again leaves task.md byte for byte equal", read() === first);

	// 3. The user answers again with another pick: a revised entry.
	forms.push({ again: "yes" }, { choice: "opt-2" }, { words: "" });
	await on.answer(n);
	const second = read();
	const lines2 = added(first, second);
	console.log("Appended after the revised answer:");
	for (const line of lines2) console.log(`  | ${line}`);
	check("a revised answer appends a new entry that ends (revised)", lines2.join("\n") === `- ${today}, Q${n}: "Hold the build" (revised)`, lines2);
	const revised = load(file).questions.find(x => x.number === n)!;
	recordAnswer(docs, revised, revised.answers[1]);
	check("recording the revised answer again adds nothing", read() === second);

	// 4. Main records an answer the user gave in chat.
	await on.run({ action: "open", ticket: "ABC-123", question: "Default load?", context: "c" });
	const m = load(file).questions.at(-1)!.number;
	await on.run({ action: "close", number: m, status: "answered", answer: 'yes, but only on "Test Results"' });
	const third = read();
	const lines3 = added(second, third);
	console.log("Appended after main closed a question with the user's chat words:");
	for (const line of lines3) console.log(`  | ${line}`);
	check("a chat answer appends an entry with no pick and the words", lines3.join("\n") === `- ${today}, Q${m}: no pick; words: "yes, but only on "Test Results""`, lines3);

	// 5. No folder, no heading, no ticket: nothing changes and nothing throws.
	const docsBefore = fs.readdirSync(docs).join();
	const headingBefore = fs.readFileSync(noHeading, "utf8");
	for (const ticket of ["ABC-999", "ABC-555", undefined]) {
		await on.run({ action: "open", ticket, question: `No record for ${ticket}?`, context: "c" });
		const k = load(file).questions.at(-1)!.number;
		await on.run({ action: "close", number: k, status: "answered", answer: "yes" });
	}
	check("a ticket with no folder, no heading, or no ticket changes no file", fs.readdirSync(docs).join() === docsBefore && fs.readFileSync(noHeading, "utf8") === headingBefore && read() === third);
} finally {
	fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failures ? `${failures} of ${total} checks fail` : `all ${total} checks pass`);
process.exit(failures ? 1 : 0);

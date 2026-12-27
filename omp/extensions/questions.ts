/**
 * Numbered decision questions (Q<n>) from the main agent to the user, kept in a file outside the
 * transcript. Main opens, updates, and closes them with the `question` tool. The user reads the
 * full context and answers with /questions or Alt+Q. Each session sees only the questions opened in
 * it or in a session it was forked, branched, or moved from; numbers stay one global sequence. Each
 * answer is written to the store before it is sent as one message, and counts as delivered once the
 * session history holds it.
 *
 * The context takes Markdown pictures and links, and an option can carry a picture. A local picture
 * is stored by its absolute path.
 *
 * When OMP_DOCS_DIR names a folder of ticket documents, an answer to a question with a ticket is
 * also appended under the `User's words` heading of `<OMP_DOCS_DIR>/<ticket>_<slug>/task.md`.
 * Without OMP_DOCS_DIR the extension writes no file but its own store.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { nativeRendering } from "@oh-my-pi/pi-tui";
import { setSpanWidget } from "./lib/tern-widget.ts";

export const TOOL = "question";
export const ANSWER_TYPE = "questions.answer";
const DEFAULT_FILE = path.join(os.homedir(), ".omp", "agent", "questions.json");
const FIRST_NUMBER = 1;
export const CLOSE = "Close";
const BACK = "Back to the open questions";

export type Status = "open" | "answered" | "withdrawn";
export interface Option {
	label: string;
	recommended?: boolean;
	/** A picture shown with the option: an absolute path, or an http(s) URL. */
	image?: string;
}
export interface Change {
	revision: number;
	at: string;
	fields: string[];
	note?: string;
}
export interface Answer {
	seq: number;
	at: string;
	/** The revision the user read when they answered. */
	revision: number;
	/** The picked option of a single-choice question. */
	choice?: string;
	/** The picked options of a multiple-choice question, in the order the question lists them. */
	choices?: string[];
	/** The user's typed text, verbatim. */
	words?: string;
	/** The session the user answered in, which the message goes to. */
	sessionId: string;
	delivered: boolean;
}
export interface Question {
	number: number;
	ticket?: string;
	question: string;
	options: Option[];
	/** The user may pick any number of the options. */
	multiple?: boolean;
	context: string;
	status: Status;
	revision: number;
	readRevision: number;
	sessionId: string;
	cwd: string;
	openedAt: string;
	changes: Change[];
	answers: Answer[];
	closedAt?: string;
	closeNote?: string;
}
export interface Store {
	next: number;
	questions: Question[];
}

interface Params {
	action: "open" | "update" | "close" | "list";
	number?: number;
	ticket?: string;
	question?: string;
	options?: Option[];
	multiple?: boolean;
	context?: string;
	change?: string;
	status?: "answered" | "withdrawn";
	answer?: string;
}

export function load(file: string): Store {
	if (!fs.existsSync(file)) return { next: FIRST_NUMBER, questions: [] };
	return JSON.parse(fs.readFileSync(file, "utf8")) as Store;
}

function save(file: string, store: Store): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const temp = `${file}.${process.pid}.tmp`;
	fs.writeFileSync(temp, `${JSON.stringify(store, null, "\t")}\n`);
	// On Windows a scanner can hold the target for a moment after the last write; the rename then
	// fails with EPERM. The check file hit this once. Retry for up to half a second.
	for (let attempt = 1; ; attempt++) {
		try {
			fs.renameSync(temp, file);
			return;
		} catch (error) {
			if (attempt === 25 || !["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
		}
	}
}

function mutate<T>(file: string, change: (store: Store) => T): T {
	const store = load(file);
	const result = change(store);
	save(file, store);
	return result;
}

const find = (store: Store, number: number) => store.questions.find(q => q.number === number);
const label = (q: Question) => `Q${q.number}${q.ticket ? ` (${q.ticket})` : ""}`;
const stamp = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface SessionHeader {
	type?: string;
	id?: string;
	parentSession?: string;
}
/** The parts of `ctx.sessionManager` the scope reads. */
interface SessionView {
	getSessionId(): string;
	getHeader?(): SessionHeader | null | undefined;
	getSessionDir?(): string;
}

/** The header line of a session file, or undefined when the file is gone or does not start with one. */
function readHeader(file: string): SessionHeader | undefined {
	if (!fs.existsSync(file)) return undefined;
	const fd = fs.openSync(file, "r");
	try {
		const buffer = Buffer.alloc(64 * 1024);
		const size = fs.readSync(fd, buffer, 0, buffer.length, 0);
		const header = JSON.parse(buffer.toString("utf8", 0, size).split("\n", 1)[0]) as SessionHeader;
		return header.type === "session" ? header : undefined;
	} catch {
		return undefined;
	} finally {
		fs.closeSync(fd);
	}
}

/**
 * The current session id and every `parentSession` ancestor of it. Fork, /branch, and a lease
 * conflict each give the conversation a new session id whose header points at the old one, as a
 * session id or as a session file path, so questions opened under an older id stay this session's.
 * An id parent is looked up as `<timestamp>_<id>.jsonl` in the session directory; a parent that
 * cannot be read still counts when its id is known, and ends the walk.
 */
export function lineage(sessions: SessionView): Set<string> {
	const ids = new Set([sessions.getSessionId()]);
	const dir = sessions.getSessionDir?.();
	let parent = sessions.getHeader?.()?.parentSession;
	while (parent) {
		const ref: string = parent;
		const isPath = /[\\/]/.test(ref) || ref.endsWith(".jsonl");
		const name = !isPath && dir && fs.existsSync(dir) ? fs.readdirSync(dir).find(n => n.endsWith(`_${ref}.jsonl`)) : undefined;
		const header = isPath ? readHeader(ref) : name ? readHeader(path.join(dir!, name)) : undefined;
		const id = header?.id ?? (isPath ? undefined : ref);
		if (!id || ids.has(id)) break;
		ids.add(id);
		parent = header?.parentSession;
	}
	return ids;
}

/** The line main ends its reply with. */
export const readyLine = (q: Question) => `${label(q)}: ${q.question.replace(/\s+/g, " ")}`;

/** The picked options, quoted and joined: `"A", "B"`; empty when none. */
function quotedPicks(a: Answer): string {
	return (a.choices ?? (a.choice ? [a.choice] : [])).map(label => `"${label}"`).join(", ");
}

function summary(a: Answer): string {
	const picked = quotedPicks(a);
	const parts = [picked ? `picked ${picked}` : "", a.words ? `wrote "${a.words.replace(/\s+/g, " ")}"` : ""];
	return `${parts.filter(Boolean).join("; ")}${a.delivered ? "" : " (not delivered yet)"}`;
}

const localDate = (iso: string) => {
	const d = new Date(iso);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Appends an answer under the `User's words` heading of its ticket's task.md, in the folder
 * `<docsDir>/<ticket>_*` (or `<docsDir>/<ticket>` when the ticket is a folder name). Does nothing
 * when the question has no ticket, the folder or task.md is missing, the heading is missing, or the
 * section already holds a line for this Q<n> with the same text.
 */
export function recordAnswer(docsDir: string, q: Question, a: Answer): void {
	if (!q.ticket || !fs.existsSync(docsDir)) return;
	const folder = fs
		.readdirSync(docsDir)
		.find(name => (name === q.ticket || name.startsWith(`${q.ticket}_`)) && fs.existsSync(path.join(docsDir, name, "task.md")));
	if (!folder) return;
	const file = path.join(docsDir, folder, "task.md");
	const text = fs.readFileSync(file, "utf8");
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	const start = lines.findIndex(l => /^##\s+User's words\s*$/.test(l));
	if (start < 0) return;
	let end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
	if (end < 0) end = lines.length;
	// Words keep their line breaks; continuation lines are indented to stay in the list item.
	const words = a.words ? `; words: "${a.words.replace(/\r?\n/g, `${eol}  `)}"` : "";
	const entry = `Q${q.number}: ${quotedPicks(a) || "no pick"}${words}${a.seq > 1 ? " (revised)" : ""}`;
	const existing: string[] = [];
	for (const l of lines.slice(start + 1, end)) {
		if (l.startsWith("  ") && existing.length) existing[existing.length - 1] += `${eol}${l}`;
		else existing.push(l);
	}
	if (existing.some(l => l.replace(/^- [^,]*, /, "") === entry)) return;
	let at = end;
	while (at > start + 1 && !lines[at - 1].trim()) at--;
	const insert = [`- ${localDate(a.at)}, ${entry}`];
	if (at === start + 1) insert.unshift("");
	if (at === end && end < lines.length) insert.push("");
	lines.splice(at, 0, ...insert);
	fs.writeFileSync(file, lines.join(eol));
}

// ── markdown to the HTML the form renders ───────────────────────────────────

// In one match: a code span, an <img> tag, or `[label](destination)`, with `!` for a picture. A
// destination is `<...>`, or text with spaces and up to two levels of balanced parentheses, so
// Windows paths need no quoting.
const MARKUP =
	/(`[^`]+`)|(<img\b(?:[^<>"']|"[^"]*"|'[^']*')*>)|(!?)\[((?:[^\[\]]|\[[^\[\]]*\])*)\]\(\s*(<[^<>\n]*>|(?:[^()\n]|\((?:[^()\n]|\([^()\n]*\))*\))*)\s*\)/g;
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };

type Markup = { kind: "code" } | { kind: "picture"; src: string; alt: string } | { kind: "link"; label: string; url: string };

const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i");
const SRC = attribute("src");
const ALT = attribute("alt");
function attributeValue(tag: string, pattern: RegExp): string {
	const found = pattern.exec(tag);
	return (found?.[1] ?? found?.[2] ?? found?.[3] ?? "").replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, name: string) => ENTITIES[name]);
}

/** Replaces each code span, picture, and link in `text` with what `change` returns for it. */
function mapMarkup(text: string, change: (markup: Markup, whole: string) => string): string {
	return text.replace(MARKUP, (whole: string, code?: string, tag?: string, bang?: string, label?: string, destination?: string) => {
		if (code) return change({ kind: "code" }, whole);
		if (tag) {
			const src = attributeValue(tag, SRC).trim();
			return src ? change({ kind: "picture", src, alt: attributeValue(tag, ALT) }, whole) : whole;
		}
		const trimmed = destination!.trim();
		const target = /^<.*>$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed.replace(/\s+"[^"]*"$/, "");
		if (!target) return whole;
		return change(bang ? { kind: "picture", src: target, alt: label! } : { kind: "link", label: label!, url: target }, whole);
	});
}

/**
 * Escapes `text`, apart from the markup `html` turns into elements; markup it returns undefined for
 * stays text. `format` runs on the escaped text around those elements.
 */
function render(text: string, html: (markup: Markup, whole: string) => string | undefined, format = (escaped: string) => escaped): string {
	const held: string[] = [];
	const marked = mapMarkup(text, (markup, whole) => {
		const element = html(markup, whole);
		return element === undefined ? whole : `\0${held.push(element) - 1}\0`;
	});
	return format(esc(marked)).replace(/\0(\d+)\0/g, (_, i: string) => held[Number(i)]);
}

const picture = (src: string, alt: string) => `<img src="${esc(src)}" alt="${esc(alt)}">`;

/**
 * A link as the label followed by its URL, which the user can copy: omp's form keeps only the text
 * of an `<a>`. The URL is an `<a>` for the schemes that are safe to open.
 */
function link(label: string, url: string): string {
	const shown = /^(?:https?|file|mailto|vscode):/i.test(url) ? `<a href="${esc(url)}">${esc(url)}</a>` : esc(url);
	return !label || label === esc(url) ? shown : `${label} (${shown})`;
}

/** Inline code, pictures, links, and bold. */
function inline(text: string): string {
	return render(
		text,
		(markup, whole) =>
			markup.kind === "code"
				? `<code>${esc(whole.slice(1, -1))}</code>`
				: markup.kind === "picture"
					? picture(markup.src, markup.alt)
					: link(inline(markup.label), markup.url),
		escaped => escaped.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"),
	);
}

/** An option label: its links show their URL, and the rest stays as written. */
const labelHtml = (text: string) => render(text, markup => (markup.kind === "link" ? link(esc(markup.label), markup.url) : undefined));

/** Headings, paragraphs, flat lists, block quotes, fenced code, and tables. */
export function markdownToHtml(markdown: string): string {
	const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
	const out: string[] = [];
	let paragraph: string[] = [];
	let quote: string[] = [];
	let list: { tag: "ul" | "ol"; items: string[] } | undefined;
	const flush = () => {
		if (paragraph.length) out.push(`<p>${inline(paragraph.join(" "))}</p>`);
		if (quote.length) out.push(`<blockquote><p>${inline(quote.join(" "))}</p></blockquote>`);
		if (list) {
			const items = list.items.map(inline);
			// omp's form draws a picture inside a list item as its alt text, so such a list is written as paragraphs.
			out.push(
				items.some(item => item.includes("<img "))
					? items.map((item, i) => `<p>${list!.tag === "ol" ? `${i + 1}.` : "•"} ${item}</p>`).join("\n")
					: `<${list.tag}>${items.map(item => `<li>${item}</li>`).join("")}</${list.tag}>`,
			);
		}
		paragraph = [];
		quote = [];
		list = undefined;
	};
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const fence = /^\s*(```|~~~)/.exec(line);
		if (fence) {
			flush();
			const code: string[] = [];
			while (++i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i]);
			out.push(`<pre>${esc(code.join("\n"))}</pre>`);
			continue;
		}
		const heading = /^(#{1,6})\s+(.*)$/.exec(line);
		if (heading) {
			flush();
			out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
			continue;
		}
		if (/^\s*\|/.test(line)) {
			flush();
			const rows: string[][] = [];
			for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) {
				if (/^[\s|:-]+$/.test(lines[i]) && lines[i].includes("-")) continue;
				rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map(cell => inline(cell.trim())));
			}
			i--;
			const [head, ...body] = rows;
			const row = (cells: string[], tag: string) => `<tr>${cells.map(cell => `<${tag}>${cell}</${tag}>`).join("")}</tr>`;
			const table = `<table>${row(head, "th")}${body.map(cells => row(cells, "td")).join("")}</table>`;
			// A table cell draws only a picture's alt text, so the pictures follow the table.
			out.push(table, ...(table.match(/<img [^>]*>/g) ?? []));
			continue;
		}
		const item = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
		if (item) {
			const tag = /\d/.test(item[1]) ? "ol" : "ul";
			if (paragraph.length || quote.length || (list && list.tag !== tag)) flush();
			list ??= { tag, items: [] };
			list.items.push(item[2]);
			continue;
		}
		if (!line.trim()) {
			flush();
			continue;
		}
		if (list && /^\s+\S/.test(line)) {
			list.items[list.items.length - 1] += ` ${line.trim()}`;
			continue;
		}
		const quoted = /^\s*>\s?(.*)$/.exec(line);
		if (quoted) {
			if (paragraph.length || list) flush();
			quote.push(quoted[1]);
			continue;
		}
		if (quote.length || list) flush();
		paragraph.push(line.trim());
	}
	flush();
	return out.join("\n");
}

// ── forms and messages ──────────────────────────────────────────────────────

/** The pictures of the options that have one, each under a line naming its option. */
function optionPictures(options: readonly Option[]): string {
	return options
		.flatMap(o => (o.image ? [`<p>Picture for <strong>${labelHtml(o.label)}</strong>:</p>`, picture(o.image, o.label)] : []))
		.join("\n");
}

function header(q: Question): string[] {
	return [`<h2>${esc(label(q))}</h2>`, `<p><strong>${inline(q.question)}</strong></p>`];
}

function changesSince(q: Question, lastRead: number): string {
	const changes = lastRead > 0 ? q.changes.filter(c => c.revision > lastRead) : [];
	if (!changes.length) return "";
	const rows = changes.map(c => {
		const what = c.fields.length ? `changed ${c.fields.join(", ")}` : "no field changed";
		return `<li>${stamp(c.at)}: ${what}${c.note ? `. ${inline(c.note)}` : ""}</li>`;
	});
	return `<blockquote><p><strong>Changed since you last read it</strong></p><ul>${rows.join("")}</ul></blockquote>`;
}

function answersHtml(q: Question): string {
	if (!q.answers.length) return "";
	const rows = q.answers.map(a => `<li>${stamp(a.at)}: ${esc(summary(a))}</li>`);
	return `<h3>Your answers</h3><ul>${rows.join("")}</ul>`;
}

/** What the user picked and typed before leaving a form with Esc. */
export interface Draft {
	/** Labels of the picked options: at most one unless the question takes several. */
	picks?: string[];
	words?: string;
}

/**
 * The first form: question, context, and options. The box for the user's own words comes in the
 * second form, after a listed pick, unless `withWords`: a draft already holds words, or the
 * question lists no options to pick.
 */
export function answerForm(q: Question, lastRead: number, draft: Draft | undefined, withWords: boolean): string {
	const type = q.multiple ? "checkbox" : "radio";
	const radios = q.options.map(
		(o, i) =>
			`<label><input type="${type}" name="choice" value="opt-${i + 1}"${draft?.picks?.includes(o.label) ? " checked" : ""}> ${labelHtml(o.label)}${o.recommended ? " (recommended)" : ""}</label>`,
	);
	return [
		"<form>",
		...header(q),
		changesSince(q, lastRead),
		markdownToHtml(q.context),
		answersHtml(q),
		// Before the fieldset: omp's form draws what sits between two radios after the whole group, and
		// Tern folds a fieldset's content away when its fields lose focus.
		optionPictures(q.options),
		`<fieldset><legend>${esc(label(q))}: your answer${q.multiple ? " (pick any)" : ""}</legend>`,
		...radios,
		withWords ? `<label>Your words (optional) <textarea name="words">${esc(draft?.words ?? "")}</textarea></label>` : "",
		"</fieldset>",
		withWords
			? NEW_LINE_HINT
			: `<p>${q.multiple ? "Pick one or more options" : "Pick an option"} and Submit; a box for your own words comes next.</p>`,
		"<p>Esc or Cancel closes this form and keeps your answer for next time; Cancel keeps it as the form opened. Neither stops the main agent.</p>",
		"</form>",
	]
		.filter(Boolean)
		.join("\n");
}

/** Enter submits the form; Ctrl+J types a new line in its text box. */
const NEW_LINE_HINT = "<p>Ctrl+J starts a new line in your words.</p>";

/** The second form: the user's own words for the options they picked, or their Other answer to confirm. */
export function wordsForm(q: Question, picks: readonly string[], words: string | undefined): string {
	return [
		"<form>",
		...header(q),
		picks.length
			? `<p>You picked: ${picks.map(p => `<strong>${labelHtml(p)}</strong>`).join(", ")}</p>`
			: "<p>You answered under <strong>Other</strong>. Check your words before sending.</p>",
		optionPictures(q.options.filter(o => picks.includes(o.label))),
		`<label>Your words${picks.length ? " (optional)" : ""} <textarea name="words">${esc(words ?? "")}</textarea></label>`,
		NEW_LINE_HINT,
		"<p>Submit sends your answer. Esc or Cancel goes back to the options; Esc keeps the words you typed here, Cancel the words this box opened with. Neither stops the main agent.</p>",
		"</form>",
	]
		.filter(Boolean)
		.join("\n");
}

export function viewForm(q: Question): string {
	const options = q.options.map(o => `<li>${labelHtml(o.label)}${o.recommended ? " (recommended)" : ""}</li>`);
	const closed = `${q.status}${q.closedAt ? ` ${stamp(q.closedAt)}` : ""}${q.closeNote ? `: ${q.closeNote}` : ""}`;
	return [
		"<form>",
		...header(q),
		`<p>Status: ${inline(closed)}</p>`,
		options.length ? `<h3>Options${q.multiple ? " (pick any)" : ""}</h3><ul>${options.join("")}</ul>` : "",
		optionPictures(q.options),
		markdownToHtml(q.context),
		answersHtml(q),
		`<label><input type="checkbox" name="again" value="yes"> Answer ${esc(label(q))} again</label>`,
		"<p>Esc or Cancel goes back to the list.</p>",
		"</form>",
	]
		.filter(Boolean)
		.join("\n");
}

function answerText(q: Question, a: Answer, wasWithdrawn: boolean): string {
	const lines = [
		a.seq > 1
			? `Revised answer to ${label(q)} from /questions (answer ${a.seq}; it replaces the earlier one).`
			: `Answer to ${label(q)} from /questions.`,
		`${label(q)} is closed as answered and the answer is recorded; do not call close on it.`,
		`Question: ${q.question}`,
	];
	if (a.revision !== q.revision) lines.push(`The user answered revision ${a.revision}; the question is now at revision ${q.revision}.`);
	if (wasWithdrawn) lines.push("This question was withdrawn; the user answered it anyway.");
	const picked = quotedPicks(a);
	lines.push(`${q.multiple ? "Picked options" : "Picked option"}: ${picked || "none"}`);
	lines.push(a.words ? `User's words, verbatim to the end of this message:\n${a.words}` : "User's words: none");
	return lines.join("\n");
}

type FormData = Record<string, string | number | string[] | boolean | undefined>;
interface FormNote {
	option?: string;
	text: string;
}
/** What the host hands `onAbandon` when a form closes through its abort signal. */
interface FormDraft {
	data: FormData;
	notes?: FormNote[];
}

/**
 * The picks and words of a submitted form. `choice` holds the checked values: `opt-<n>` for a
 * listed option, any other text for the form's Other answer, which joins the words.
 */
function readReply(q: Question, data: FormData, notes: FormNote[] | undefined): Draft {
	const raw = (Array.isArray(data.choice) ? data.choice : [data.choice]).filter((v): v is string => typeof v === "string").map(v => v.trim());
	const indices = new Set(raw.map(v => /^opt-(\d+)$/.exec(v)).filter(m => m !== null).map(m => Number(m[1]) - 1));
	const picks = q.options.filter((_, i) => indices.has(i)).map(o => o.label);
	const other = raw.filter(v => v && !/^opt-\d+$/.test(v));
	const typed = typeof data.words === "string" ? data.words.trim() : "";
	const noted = (notes ?? []).map(n => `Note on "${n.option ?? "option"}": ${n.text.trim()}`);
	const words = [...other, typed, ...noted].filter(Boolean).join("\n\n");
	return { picks: picks.length ? picks : undefined, words: words || undefined };
}

/**
 * Says whether raw terminal input is a plain Esc: "press", "release", or undefined for anything else.
 * Terminals send a bare ESC byte, or CSI 27 u under the kitty keyboard protocol, which is also the form
 * omp turns a Windows win32-input-mode Esc into. A CSI u modifier carries Shift, Alt, Ctrl, Super,
 * Hyper, and Meta in its low six bits and Caps Lock and Num Lock above them; only the lock bits keep
 * it a plain Esc. Event type 3 is a key release.
 */
export function escapeKey(data: string): "press" | "release" | undefined {
	if (data === "\x1b") return "press";
	const csi = /^\x1b\[27(?::\d*)*(?:;(\d+)(?::(\d))?)?u$/.exec(data);
	if (!csi || ((Number(csi[1] ?? 1) - 1) & 0b111111) !== 0) return undefined;
	return csi[2] === "3" ? "release" : "press";
}

// ── tool ────────────────────────────────────────────────────────────────────

function listText(store: Store, scope: Set<string>): string {
	const mine = store.questions.filter(q => scope.has(q.sessionId));
	const open = mine.filter(q => q.status === "open");
	const closed = mine.filter(q => q.status !== "open").slice(-10);
	const lines = [`Next number: Q${store.next}.`, open.length ? "Open in this session:" : "Open in this session: none.", ...open.map(readyLine)];
	if (closed.length) lines.push("Recently closed:");
	for (const q of closed) {
		const last = q.answers[q.answers.length - 1];
		lines.push(`- ${label(q)} ${q.status}${last ? `: ${summary(last)}` : q.closeNote ? `: ${q.closeNote}` : ""}`);
	}
	return lines.join("\n");
}

/** Applies `change` to each line of `markdown` outside fenced code. */
function outsideFences(markdown: string, change: (line: string) => string): string {
	let fence: string | undefined;
	return markdown
		.split("\n")
		.map(line => {
			if (fence) {
				if (line.trim().startsWith(fence)) fence = undefined;
				return line;
			}
			fence = /^\s*(```|~~~)/.exec(line)?.[1];
			return fence ? line : change(line);
		})
		.join("\n");
}

/**
 * `p` as the store holds it: every local picture in its question, context, and options as an
 * absolute path, resolved against `cwd`. `missing` lists the paths that name no file.
 */
function resolvePictures(p: Params, cwd: string): { params: Params; missing: string[] } {
	const missing: string[] = [];
	const stored = (src: string) => {
		if (/^(?:https?:|data:image\/)/i.test(src)) return src;
		const local = path.resolve(cwd, /^file:/i.test(src) ? fileURLToPath(src) : src);
		if (!fs.statSync(local, { throwIfNoEntry: false })?.isFile()) missing.push(local);
		return local;
	};
	const rewrite = (text: string): string =>
		mapMarkup(text, (markup, whole) => {
			// A link's label can hold a picture.
			if (markup.kind === "link") return whole.replace(markup.label, () => rewrite(markup.label));
			if (markup.kind !== "picture") return whole;
			const to = stored(markup.src);
			if (to === markup.src) return whole;
			return whole.startsWith("!") ? `![${markup.alt}](<${to}>)` : whole.replace(SRC, () => ` src="${esc(to)}"`);
		});
	const params = { ...p };
	if (p.question !== undefined) params.question = outsideFences(p.question, rewrite);
	if (p.context !== undefined) params.context = outsideFences(p.context, rewrite);
	if (p.options) params.options = p.options.map(o => (o.image ? { ...o, image: stored(o.image) } : o));
	return { params, missing };
}

function runTool(file: string, docsDir: string | undefined, given: Params, sessionId: string, cwd: string, scope: Set<string>): { text: string; error?: true } {
	if (given.action === "list") return { text: listText(load(file), scope) };
	const fail = (text: string) => ({ text, error: true as const });
	let p = given;
	if (p.action !== "close") {
		const { params, missing } = resolvePictures(given, cwd);
		if (missing.length) return fail(`No picture file at ${missing.join(", ")}. Pass an existing file, a file: URL, or an http(s) URL.`);
		p = params;
	}
	if (p.action === "open") {
		if (!p.question?.trim() || !p.context?.trim()) return fail("open needs question and context.");
		if (!p.multiple && (p.options ?? []).filter(o => o.recommended).length > 1) {
			return fail("Mark at most one option recommended, or set multiple.");
		}
		return mutate(file, store => {
			const number = p.number ?? store.next;
			if (number < store.next) return fail(`Q${number} is below the next free number Q${store.next}. Numbers never repeat.`);
			store.next = number + 1;
			const q: Question = {
				number,
				ticket: p.ticket,
				question: p.question!.trim(),
				options: p.options ?? [],
				...(p.multiple ? { multiple: true } : {}),
				context: p.context!,
				status: "open",
				revision: 1,
				readRevision: 0,
				sessionId,
				cwd,
				openedAt: new Date().toISOString(),
				changes: [],
				answers: [],
			};
			store.questions.push(q);
			return {
				text: `Opened ${label(q)}. The answer arrives as a message that starts "Answer to Q${number}". End your reply with this line:\n${readyLine(q)}`,
			};
		});
	}
	if (p.number === undefined) return fail(`${p.action} needs number.`);
	const result = mutate(file, store => {
		const q = find(store, p.number!);
		if (!q) return fail(`Q${p.number} does not exist.`);
		if (q.status !== "open") return fail(`${label(q)} is already ${q.status}. Open a new question instead.`);
		if (p.action === "update") {
			const fields: string[] = [];
			for (const field of ["ticket", "question", "options", "multiple", "context"] as const) {
				if (p[field] === undefined || JSON.stringify(p[field]) === JSON.stringify(q[field])) continue;
				(q as unknown as Record<string, unknown>)[field] = p[field];
				fields.push(field);
			}
			if (!fields.length && !p.change) return fail("update changed nothing. Pass the changed fields or a change note.");
			q.revision++;
			q.changes.push({ revision: q.revision, at: new Date().toISOString(), fields, note: p.change });
			return { text: `Updated ${label(q)} to revision ${q.revision}. The user sees it as changed. End your reply with this line:\n${readyLine(q)}` };
		}
		if (p.status === "withdrawn") {
			q.status = "withdrawn";
			q.closedAt = new Date().toISOString();
			q.closeNote = p.change;
			return { text: `Withdrew ${label(q)}.` };
		}
		if (p.status === "answered") {
			if (!p.answer?.trim()) return fail("close answered needs answer: the user's exact words.");
			const at = new Date().toISOString();
			const a: Answer = { seq: q.answers.length + 1, at, revision: q.revision, words: p.answer, sessionId, delivered: true };
			q.answers.push(a);
			q.status = "answered";
			q.closedAt = at;
			return { text: `Recorded the answer to ${label(q)}.`, recorded: { q, a } };
		}
		return fail("close needs status: answered or withdrawn.");
	});
	if (docsDir && "recorded" in result) recordAnswer(docsDir, result.recorded.q, result.recorded.a);
	return result;
}

const TOAST_BODY = "Answer with Alt+Q, or click the questions count under the composer.";

// Windows PowerShell 5.1, as PowerShell 7 has no WinRT types. The toast uses PowerShell's app id,
// which Windows registers; the text comes through the environment, never into the script. A
// detached PowerShell has no console, and its toast fails silently with exit code 0.
const TOAST_SCRIPT = [
	"[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
	"$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
	"$n = $t.GetElementsByTagName('text')",
	"$n.Item(0).AppendChild($t.CreateTextNode($env:OMP_TOAST_TITLE)) > $null",
	"$n.Item(1).AppendChild($t.CreateTextNode($env:OMP_TOAST_BODY)) > $null",
	"[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($t))",
].join("; ");

function showToast(title: string, body: string): void {
	const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", TOAST_SCRIPT], {
		env: { ...process.env, OMP_TOAST_TITLE: title, OMP_TOAST_BODY: body },
		stdio: "ignore",
		windowsHide: true,
	});
	child.unref();
}

// ── wiring ──────────────────────────────────────────────────────────────────

export default function questions(pi: ExtensionAPI): void {
	const file = process.env.OMP_QUESTIONS_FILE || DEFAULT_FILE;
	const docsDir = process.env.OMP_DOCS_DIR || undefined;
	const z = pi.zod;
	pi.setLabel("Decision questions (Q<n>)");

	// Lineage by session id: a session's header, and so its ancestors, never change.
	const lineages = new Map<string, Set<string>>();
	const scope = (ctx: ExtensionContext) => {
		const id = ctx.sessionManager.getSessionId();
		let ids = lineages.get(id);
		if (!ids) lineages.set(id, (ids = lineage(ctx.sessionManager)));
		return ids;
	};
	const mine = (ctx: ExtensionContext, store: Store) => {
		const ids = scope(ctx);
		return store.questions.filter(q => ids.has(q.sessionId));
	};
	const isChanged = (q: Question) => q.readRevision > 0 && q.revision > q.readRevision;

	/** The status count of this session's open questions. */
	const publish = (ctx: ExtensionContext) => {
		const open = mine(ctx, load(file)).filter(q => q.status === "open");
		const changed = open.filter(isChanged).length;
		const parts = [open.length ? `${open.length} open` : "", changed ? `${changed} changed` : ""].filter(Boolean);
		const text = parts.length ? `Questions: ${parts.join(", ")}` : undefined;
		// Tern's native interface draws hook statuses without color. Each branch clears the other's
		// output, since whether omp renders natively can change while it runs.
		const native = nativeRendering();
		const lines = native && text ? [[{ t: text, c: "warning" as const }, { t: "  click to answer", c: "muted" as const }]] : undefined;
		setSpanWidget(ctx, "questions", lines, () => void openQuestions("", ctx));
		ctx.ui.setStatus("questions", native ? undefined : text && ctx.ui.theme.fg("warning", text));
	};

	/** Marks this session's answers delivered once its history holds them. */
	const reconcile = (ctx: ExtensionContext) => {
		const ids = scope(ctx);
		const mine = (store: Store) =>
			store.questions.flatMap(q => q.answers.filter(a => !a.delivered && ids.has(a.sessionId)).map(a => ({ q, a })));
		const pending = mine(load(file));
		if (!pending.length) return;
		const seen = new Set<string>();
		for (const entry of ctx.sessionManager.getBranch() as { type: string; customType?: string; details?: { number: number; seq: number } }[]) {
			if (entry.type === "custom_message" && entry.customType === ANSWER_TYPE && entry.details) {
				seen.add(`${entry.details.number}.${entry.details.seq}`);
			}
		}
		if (!pending.some(({ q, a }) => seen.has(`${q.number}.${a.seq}`))) return;
		mutate(file, store => {
			for (const { q, a } of mine(store)) if (seen.has(`${q.number}.${a.seq}`)) a.delivered = true;
		});
	};

	pi.registerTool({
		name: TOOL,
		label: "Question",
		loadMode: "essential",
		approval: "write",
		description: [
			"Numbered decision questions to the user (Q<n>), kept outside the chat. The user reads and answers them with /questions or Alt+Q, which show only this session's questions; each answer arrives as a message that starts \"Answer to Q<n>\" and already closes that question.",
			"- open: question (the 1-2 lines you would write in chat), context (markdown: what the question is, why you ask, what it blocks, the reasoning behind the recommendation), options (short labels, at most one recommended), optional ticket. Set multiple when the user may pick several options; then mark any number recommended. Returns the number and the line to end your reply with. Pass number only to record a number used outside this tool.",
			"The context takes Markdown pictures (![alt](local path or URL)) and links, and an option can carry `image` (a local path, file: URL, or http(s) URL). Use pictures for any question about something visual.",
			"- update: number, the fields that changed, and change (what changed and why). Keeps the number; the user sees it as changed.",
			"- close: number and status withdrawn (change = the reason), or status answered with answer = the user's exact words when they answered outside /questions.",
			"- list: the next number, this session's open questions (one line each, as you would end a reply with), and its recent answers, each marked when it has not reached you yet. Run it at session start to pick up an answer that never arrived.",
		].join("\n"),
		parameters: z.object({
			action: z.enum(["open", "update", "close", "list"]),
			number: z.number().int().optional().describe("Q number: required for update and close"),
			ticket: z.string().optional().describe("Ticket key, such as ABC-123"),
			question: z.string().optional().describe("Short question, 1-2 lines"),
			options: z
				.array(
					z.object({
						label: z.string(),
						recommended: z.boolean().optional(),
						image: z.string().optional().describe("Picture shown with the option: local path, file: URL, or http(s) URL"),
					}),
				)
				.optional()
				.describe("Answer options; mark the recommended one"),
			multiple: z.boolean().optional().describe("The user may pick several options, as checkboxes"),
			context: z.string().optional().describe("Markdown: what, why, what it blocks, reasoning for the recommendation; takes pictures and links"),
			change: z.string().optional().describe("update: what changed and why; close withdrawn: the reason"),
			status: z.enum(["answered", "withdrawn"]).optional().describe("close only"),
			answer: z.string().optional().describe("close answered: the user's exact words"),
		}),
		async execute(_toolCallId: string, params: Params, _signal: unknown, _onUpdate: unknown, ctx: ExtensionContext) {
			if (ctx.agent.kind !== "main") {
				return {
					content: [{ type: "text", text: "The question tool works only in the main session. Put the question to your parent agent instead." }],
					isError: true,
				};
			}
			reconcile(ctx);
			const result = runTool(file, docsDir, params, ctx.sessionManager.getSessionId(), ctx.cwd, scope(ctx));
			publish(ctx);
			if (params.action === "open" && !result.error && ctx.hasUI && !/^(off|0|false)$/i.test(process.env.PI_NOTIFICATIONS ?? "")) {
				// Tern hides the bell of a program that reports its status, as omp does, and alerts only
				// once a turn ends; a Windows toast reaches the user while the turn still runs.
				if (nativeRendering() && process.platform === "win32") showToast(result.text.split("\n").at(-1) ?? "", TOAST_BODY);
				// omp's own turn-end notification on Windows Terminal is this BEL: a tab badge and taskbar flash.
				else process.stdout.write("\x07");
			}
			return { content: [{ type: "text", text: result.text }], isError: result.error };
		},
	});

	// Drafts the user left with Esc, by question number, so the form opens with them next time.
	const drafts = new Map<number, Draft>();

	/**
	 * Shows one /questions dialog and closes it on Esc; `escaped` says Esc closed it. The form's own
	 * Esc only hands the keys back to the composer and leaves the form open, so the next Esc reached
	 * the composer and stopped main's turn. A terminal input listener sees each key before any dialog
	 * or the composer does; this one swallows Esc and closes the dialog through its abort signal.
	 */
	const closeOnEsc = async <T>(ctx: ExtensionContext, show: (signal: AbortSignal) => Promise<T>): Promise<{ value: T; escaped: boolean }> => {
		const closer = new AbortController();
		const stop = ctx.ui.onTerminalInput(data => {
			const esc = escapeKey(data);
			if (esc === "press") closer.abort();
			return esc ? { consume: true } : undefined;
		});
		try {
			const value = await show(closer.signal);
			return { value, escaped: closer.signal.aborted };
		} finally {
			stop();
		}
	};

	/**
	 * Shows one answer form. Submit gives its data; Esc and Cancel both leave it (`escaped`). Esc gives
	 * the data at that moment: omp's `onAbandon` reports only the fields that differ from the form's
	 * opening values, and is not called when none does, so `opened` supplies the rest. Cancel reports
	 * no values, so it gives the opening ones.
	 */
	const askForm = async (ctx: ExtensionContext, html: string, opened: FormData): Promise<{ escaped: boolean; data: FormData; notes?: FormNote[] }> => {
		let left: FormDraft | undefined;
		const { value: reply } = await closeOnEsc(ctx, signal =>
			ctx.ui.formDialog!(html, {
				signal,
				onAbandon: (draft: FormDraft) => {
					left = draft;
				},
			}),
		);
		if (reply) return { escaped: false, data: reply.data as FormData, notes: reply.notes as FormNote[] | undefined };
		return { escaped: true, data: { ...opened, ...left?.data }, notes: left?.notes };
	};

	const keep = (number: number, draft: Draft) => {
		if (draft.picks || draft.words) drafts.set(number, draft);
	};

	const answer = async (ctx: ExtensionContext, number: number, again: boolean) => {
		const shown = mutate(file, store => {
			const q = find(store, number)!;
			const lastRead = q.readRevision;
			q.readRevision = q.revision;
			return { q: structuredClone(q), lastRead };
		});
		publish(ctx);
		let draft = drafts.get(number);
		drafts.delete(number);
		const withWords = !!draft?.words || shown.q.options.length === 0;
		let picks: string[] | undefined;
		let words: string | undefined;
		// Esc in the words form comes back here with the picks checked and the words kept.
		let carried: string | undefined;
		for (;;) {
			const opened = shown.q.options.flatMap((o, i) => (draft?.picks?.includes(o.label) ? [`opt-${i + 1}`] : []));
			const first = await askForm(ctx, answerForm(shown.q, shown.lastRead, draft, withWords), {
				...(opened.length ? { choice: shown.q.multiple ? opened : opened[0] } : {}),
				...(withWords ? { words: draft?.words ?? "" } : {}),
			});
			({ picks, words } = readReply(shown.q, first.data, first.notes));
			if (first.escaped) return keep(number, { picks, words: words ?? carried });
			if (withWords || (!picks && !words)) break;
			// An Other answer and notes from the first form start the words, so the user sees them before sending.
			const second = await askForm(ctx, wordsForm(shown.q, picks ?? [], words ?? carried), { words: words ?? carried ?? "" });
			words = typeof second.data.words === "string" && second.data.words.trim() ? second.data.words.trim() : undefined;
			if (!second.escaped) break;
			draft = { picks };
			carried = words;
		}
		if (!picks && !words) {
			ctx.ui.notify(`No answer given. ${label(shown.q)} stays ${shown.q.status}.`, "info");
			return;
		}
		if (!again && find(load(file), number)!.status === "withdrawn") {
			const title = `${label(shown.q)} was withdrawn`;
			const { value: send } = await closeOnEsc(ctx, signal =>
				ctx.ui.confirm(title, "Main withdrew this question while you read it. Send your answer anyway?", { signal }),
			);
			if (!send) return keep(number, { picks, words });
		}
		const sent = mutate(file, store => {
			const q = find(store, number)!;
			if (!again && q.status === "answered") return undefined;
			const at = new Date().toISOString();
			const sessionId = ctx.sessionManager.getSessionId();
			const a: Answer = {
				seq: q.answers.length + 1,
				at,
				revision: shown.q.revision,
				...(shown.q.multiple ? { choices: picks } : { choice: picks?.[0] }),
				words,
				sessionId,
				delivered: false,
			};
			const message = answerText(q, a, q.status === "withdrawn");
			q.answers.push(a);
			q.status = "answered";
			q.closedAt = at;
			return { message, seq: a.seq, q, a };
		});
		if (!sent) {
			ctx.ui.notify(`${label(shown.q)} was answered in another session while you read it. Nothing was sent.`, "warning");
			return;
		}
		pi.sendMessage(
			{ customType: ANSWER_TYPE, content: sent.message, display: true, details: { number, seq: sent.seq }, attribution: "user" },
			{ deliverAs: "aside" },
		);
		publish(ctx);
		if (docsDir) recordAnswer(docsDir, sent.q, sent.a);
		ctx.ui.notify(`Sent your answer to ${label(shown.q)} to main.`, "info");
	};

	const view = async (ctx: ExtensionContext, number: number) => {
		const q = find(load(file), number)!;
		const { value: reply } = await closeOnEsc(ctx, signal => ctx.ui.formDialog!(viewForm(q), { signal }));
		if (reply?.data.again === "yes") await answer(ctx, number, true);
	};

	const browseClosed = async (ctx: ExtensionContext) => {
		const closed = mine(ctx, load(file)).filter(q => q.status !== "open").reverse();
		const rows = new Map(closed.map(q => [`${label(q)} ${q.status}${q.closedAt ? ` ${stamp(q.closedAt)}` : ""}: ${q.question}`, q.number]));
		const title = "Answered and withdrawn questions. Back or Esc returns to the open questions.";
		const { value: pick } = await closeOnEsc(ctx, signal => ctx.ui.select(title, [...rows.keys(), BACK], { signal }));
		if (pick !== undefined && pick !== BACK) await view(ctx, rows.get(pick)!);
	};

	const openQuestions = async (args: string, ctx: ExtensionContext) => {
		if (!ctx.ui.formDialog) {
			ctx.ui.notify("/questions needs the interactive UI.", "warning");
			return;
		}
		reconcile(ctx);
		const wanted = Number(args.trim().replace(/^q/i, ""));
		if (args.trim()) {
			const q = find(load(file), wanted);
			if (!q) ctx.ui.notify(`Q${args.trim()} does not exist.`, "warning");
			else if (!scope(ctx).has(q.sessionId)) ctx.ui.notify(`${label(q)} belongs to session ${q.sessionId} in ${q.cwd}. Answer it there.`, "warning");
			else if (q.status === "open") await answer(ctx, wanted, false);
			else await view(ctx, wanted);
			return;
		}
		for (;;) {
			reconcile(ctx);
			const questions = mine(ctx, load(file));
			const rows = new Map<string, () => Promise<void>>();
			const open = questions.filter(q => q.status === "open");
			for (const q of open) {
				const mark = q.readRevision === 0 ? "new" : isChanged(q) ? "changed" : "";
				const from = q.cwd !== ctx.cwd ? `from ${path.basename(q.cwd)}` : "";
				const tags = [mark, from].filter(Boolean).join(", ");
				rows.set(`${label(q)}${tags ? ` [${tags}]` : ""}: ${q.question}`, () => answer(ctx, q.number, false));
			}
			const closed = questions.length - open.length;
			if (closed) rows.set(`Answered and withdrawn (${closed})`, () => browseClosed(ctx));
			if (!rows.size) {
				ctx.ui.notify("No questions in this session yet.", "info");
				return;
			}
			const title = `Questions: ${open.length} open. Pick one to read and answer. Close or Esc leaves; neither stops the main agent.`;
			const { value: pick } = await closeOnEsc(ctx, signal => ctx.ui.select(title, [...rows.keys(), CLOSE], { signal }));
			if (pick === undefined || pick === CLOSE) return;
			await rows.get(pick)!();
		}
	};
	pi.registerCommand("questions", {
		description: "Read and answer this session's numbered questions from the main agent (/questions 40 opens Q40; Alt+Q opens the list)",
		handler: openQuestions,
	});
	pi.registerShortcut("alt+q", { description: "Open /questions", handler: ctx => openQuestions("", ctx) });

	const start = async (_event: unknown, ctx: ExtensionContext) => {
		if (ctx.agent.kind !== "main") {
			await pi.setActiveTools(pi.getActiveTools().filter(name => name !== TOOL));
			return;
		}
		reconcile(ctx);
		publish(ctx);
	};
	pi.on("session_start", start);
	pi.on("session_switch", start);
	pi.on("session_branch", start);
	pi.on("agent_end", (_event, ctx) => {
		if (ctx.agent.kind !== "main") return;
		reconcile(ctx);
		publish(ctx);
	});
}

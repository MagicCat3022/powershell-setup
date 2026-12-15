#!/usr/bin/env node
// Writes one self-contained HTML page of a PR as GitHub shows it: the title, the diff summary with
// the test and product line split, and the body with every image inlined. It needs no network.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { marked } from "./vendor/marked.esm.js";
import { fail, git, isLocal, localPath, parseArgs, readTitle } from "./pr-lib.mjs";

const USAGE =
	"usage: node pr-preview.mjs --body <md> --worktree <path> --base <branch> [--title-file <txt>] [--out <html>] [--no-open]";
const args = parseArgs(process.argv.slice(2), {
	values: ["body", "worktree", "base", "title-file", "out"],
	flags: ["no-open"],
	required: ["body", "worktree", "base"],
	usage: USAGE,
});
const bodyPath = resolve(args.body);
const worktree = resolve(args.worktree);
if (!existsSync(bodyPath)) fail(`no body file at ${bodyPath}`);
const range = `origin/${args.base}...HEAD`;
const branch = git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"]);
const title = readTitle(args["title-file"], bodyPath) ?? branch;
const out = resolve(args.out ?? resolve(dirname(bodyPath), "pr-preview.html"));

// A path is a test file when a test runner or a test folder owns it.
const TEST_PATH = /\.(?:test|spec)\.|(?:^|\/)(?:__tests__|__mocks__|tests?|e2e|cypress)\/|(?:^|\/)test_[^/]*\.py$|_test\.(?:py|go)$/;
const statLine = git(worktree, ["diff", "--stat", range]).split("\n").pop() ?? "";
const split = { test: { files: 0, lines: 0 }, product: { files: 0, lines: 0 } };
for (const row of git(worktree, ["diff", "--numstat", "--no-renames", range]).split("\n").filter(Boolean)) {
	const [added, deleted, path] = row.split("\t");
	const side = TEST_PATH.test(path) ? split.test : split.product;
	side.files++;
	side.lines += (Number(added) || 0) + (Number(deleted) || 0);
}
const commits = git(worktree, ["rev-list", "--count", `origin/${args.base}..HEAD`]);

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml" };
// A GitHub blob or raw link to a commit: the pr-assets commits live in the local object store too.
const GITHUB_FILE = /^https:\/\/(?:github\.com\/[^/]+\/[^/]+\/(?:blob|raw)|raw\.githubusercontent\.com\/[^/]+\/[^/]+)\/([0-9a-f]{7,40})\/([^?#]+)/;

/** Returns the image bytes for a source, from disk or from a commit in the worktree's repo. */
function imageBytes(src) {
	if (isLocal(src)) {
		const path = localPath(src, bodyPath);
		return existsSync(path) ? readFileSync(path) : undefined;
	}
	const match = GITHUB_FILE.exec(src);
	if (!match) return undefined;
	const r = spawnSync("git", ["-C", worktree, "cat-file", "blob", `${match[1]}:${decodeURIComponent(match[2])}`], {
		maxBuffer: 64 * 1024 * 1024,
	});
	return r.status === 0 ? r.stdout : undefined;
}

const missing = [];
let referenced = 0;
const source = readFileSync(bodyPath, "utf8");
const rendered = marked.parse(source, { gfm: true, breaks: true });
const body = rendered.replace(/(<img\b[^>]*?\ssrc=)"([^"]+)"/g, (whole, head, attr) => {
		referenced++;
		const src = attr.replace(/&amp;/g, "&");
		const bytes = imageBytes(src);
		if (!bytes) {
			missing.push(src);
			return whole;
		}
		const mime = MIME[extname(src.split(/[?#]/)[0]).toLowerCase()] ?? "image/png";
		return `${head}"data:${mime};base64,${bytes.toString("base64")}"`;
	});
const embedded = referenced - missing.length;

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const warnings = [];
if (split.test.lines > split.product.lines) {
	warnings.push(`Test lines (${split.test.lines}) exceed product lines (${split.product.lines}).`);
}
for (const src of missing) warnings.push(`Image not embedded: ${src}`);

// Phrases the "Never in a description" rules of SKILL.md forbid. Headings and checkboxes come from
// the repo template, and code, comments and image lines are not prose, so they are skipped.
const WORDING = [
	["history or contrast", /\b(?:previously|used to|no longer|anymore|rather than|instead of|now|today|before this)\b/i],
	["reason clause", /, so\b/i],
	["says what the diff lacks", /\bno (?:\w+ ){0,3}changes?\b/i],
	["addresses the reader", /\b(?:you|your|the reviewer|note that|watch for)\b/i],
	["reports checks", /\b\d+ (?:\w+ )?(?:passed|passing|passes)\b|\b(?:tsc|eslint|prettier|lint|tests?)\b[^.]*\b(?:clean|green|pass(?:es|ed)?)\b/i],
	["repeats the conversation", /\b(?:as requested|matches the spec|verified at|as agreed)\b/i],
	["how the work was done", /\b(?:Claude|subagents?|Co-Authored-By)\b/i],
];
let fenced = false;
let comment = false;
source.split(/\r?\n/).forEach((line, i) => {
	if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
	const skip = fenced || comment || /^\s*(?:```|~~~|#|[-*] \[[ xX]\]|!\[|<img\b)/.test(line);
	if (line.includes("<!--")) comment = !line.includes("-->", line.indexOf("<!--"));
	else if (comment && line.includes("-->")) comment = false;
	if (skip || line.includes("<!--")) return;
	const prose = line.replace(/`[^`]*`/g, "");
	for (const [rule, pattern] of WORDING) {
		const hit = pattern.exec(prose);
		if (hit) warnings.push(`Wording, line ${i + 1}, ${rule}: "${hit[0]}" in "${line.trim().slice(0, 100)}"`);
	}
});

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>PR preview: ${esc(title)}</title>
<style>
body { margin: 0; background: #fff; color: #1f2328; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
.wrap { max-width: 1012px; margin: 0 auto; padding: 24px 16px 64px; }
.pr-title { font-size: 32px; font-weight: 400; margin: 0 0 8px; }
.pr-meta { color: #59636e; margin-bottom: 16px; padding-bottom: 16px; border-bottom: 1px solid #d1d9e0; }
.branch { font: 12px ui-monospace, SFMono-Regular, Consolas, monospace; background: #ddf4ff; color: #0969da; border-radius: 6px; padding: 2px 6px; }
.diff { border: 1px solid #d1d9e0; border-radius: 6px; padding: 8px 16px; margin-bottom: 16px; background: #f6f8fa; }
.diff code { font: 13px ui-monospace, SFMono-Regular, Consolas, monospace; }
.diff table { border-collapse: collapse; margin-top: 6px; }
.diff td { padding: 2px 16px 2px 0; }
.warn { color: #9a6700; background: #fff8c5; border: 1px solid #d4a72c66; border-radius: 6px; padding: 4px 8px; margin-top: 6px; }
.comment { border: 1px solid #d1d9e0; border-radius: 6px; }
.comment-head { background: #f6f8fa; border-bottom: 1px solid #d1d9e0; border-radius: 6px 6px 0 0; padding: 8px 16px; color: #59636e; }
.markdown-body { padding: 16px 24px 24px; word-wrap: break-word; }
.markdown-body > :first-child { margin-top: 0; }
.markdown-body h1, .markdown-body h2 { font-weight: 600; padding-bottom: .3em; border-bottom: 1px solid #d1d9e0; margin: 24px 0 16px; }
.markdown-body h1 { font-size: 2em; } .markdown-body h2 { font-size: 1.5em; }
.markdown-body h3 { font-size: 1.25em; font-weight: 600; margin: 24px 0 16px; }
.markdown-body p, .markdown-body ul, .markdown-body ol, .markdown-body table, .markdown-body pre, .markdown-body blockquote { margin: 0 0 16px; }
.markdown-body ul, .markdown-body ol { padding-left: 2em; }
.markdown-body li + li { margin-top: .25em; }
.markdown-body code { font: 85% ui-monospace, SFMono-Regular, Consolas, monospace; background: rgba(129,139,152,.12); border-radius: 6px; padding: .2em .4em; }
.markdown-body pre { background: #f6f8fa; border-radius: 6px; padding: 16px; overflow: auto; }
.markdown-body pre code { background: none; padding: 0; font-size: 85%; }
.markdown-body blockquote { color: #59636e; border-left: .25em solid #d1d9e0; padding: 0 1em; }
.markdown-body table { border-collapse: collapse; display: block; overflow: auto; }
.markdown-body th, .markdown-body td { border: 1px solid #d1d9e0; padding: 6px 13px; }
.markdown-body th { font-weight: 600; } .markdown-body tr:nth-child(2n) { background: #f6f8fa; }
.markdown-body a { color: #0969da; text-decoration: none; }
.markdown-body img { max-width: 100%; box-sizing: content-box; }
.markdown-body hr { height: .25em; background: #d1d9e0; border: 0; margin: 24px 0; }
.markdown-body li:has(> input[type=checkbox]) { list-style: none; margin-left: -1.4em; }
.markdown-body input[type=checkbox] { margin: 0 .3em 0 0; vertical-align: middle; }
</style></head>
<body><div class="wrap">
<h1 class="pr-title">${esc(title)}</h1>
<div class="pr-meta">${esc(commits)} commits into <span class="branch">${esc(args.base)}</span> from <span class="branch">${esc(branch)}</span> (local preview, nothing posted)</div>
<div class="diff">
<code>git diff --stat ${esc(range)}</code>: ${esc(statLine.trim())}
<table>
<tr><td>Product</td><td>${split.product.files} files</td><td>${split.product.lines} changed lines</td></tr>
<tr><td>Test</td><td>${split.test.files} files</td><td>${split.test.lines} changed lines</td></tr>
<tr><td>Images</td><td colspan="2">${embedded} of ${referenced} embedded</td></tr>
</table>
${warnings.map(w => `<div class="warn">${esc(w)}</div>`).join("\n")}
</div>
<div class="comment"><div class="comment-head">Description</div>
<article class="markdown-body">
${body}
</article></div>
</div></body></html>
`;
writeFileSync(out, html);

console.log(`stat: ${statLine.trim()}`);
console.log(`product: ${split.product.files} files, ${split.product.lines} lines; test: ${split.test.files} files, ${split.test.lines} lines`);
console.log(`images: ${embedded} of ${referenced} embedded`);
for (const w of warnings) console.log(`warning: ${w}`);
console.log(`wrote ${out}`);
if (!args["no-open"]) {
	const [cmd, cmdArgs] =
		process.platform === "win32" ? ["explorer.exe", [out]] : process.platform === "darwin" ? ["open", [out]] : ["xdg-open", [out]];
	spawn(cmd, cmdArgs, { detached: true, stdio: "ignore" }).unref();
}

// Helpers shared by pr-preview.mjs and pr-publish.mjs.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

/** Parses `--name value` and bare `--flag` arguments. Exits with the usage text on an unknown or missing one. */
export function parseArgs(argv, { values, flags, required, usage }) {
	const out = {};
	for (let i = 0; i < argv.length; i++) {
		const name = argv[i].replace(/^--/, "");
		if (flags.includes(name)) out[name] = true;
		else if (values.includes(name) && i + 1 < argv.length) out[name] = argv[++i];
		else fail(`unknown or incomplete argument: ${argv[i]}\n${usage}`);
	}
	const missing = required.filter(name => !out[name]);
	if (missing.length) fail(`missing ${missing.map(n => `--${n}`).join(", ")}\n${usage}`);
	return out;
}

export function fail(message) {
	console.error(`error: ${message}`);
	process.exit(1);
}

/** Runs git in `cwd` and returns trimmed stdout. Throws with git's stderr when it exits non-zero. */
export function git(cwd, args, { input, allowFail = false } = {}) {
	const r = spawnSync("git", ["-C", cwd, ...args], { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
	if (r.status !== 0 && !allowFail) throw new Error(`git ${args.join(" ")} failed:\n${r.stderr.trim()}`);
	return r.status === 0 ? r.stdout.trim() : undefined;
}

/** Reads `<owner>/<repo>` from the origin URL (https or ssh form). */
export function originRepo(worktree) {
	const url = git(worktree, ["remote", "get-url", "origin"]);
	const match = /github\.com[:/]([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(url);
	if (!match) fail(`origin is not a GitHub remote: ${url}`);
	return `${match[1]}/${match[2]}`;
}

/** The title: the first non-empty line of the title file, or of `pr-title.txt` beside the body. */
export function readTitle(titleFile, bodyPath) {
	const path = titleFile ?? resolve(dirname(bodyPath), "pr-title.txt");
	if (!existsSync(path)) return undefined;
	return readFileSync(path, "utf8").split(/\r?\n/).find(line => line.trim())?.trim();
}

const MARKDOWN_IMAGE = /(!\[[^\]]*\]\(\s*<?)([^)\s>]+)(>?(?:\s+"[^"]*")?\s*\))/g;
const HTML_IMAGE = /(<img\b[^>]*?\ssrc=)(["'])([^"']+)\2/gi;

/**
 * Calls `replace(src)` for each image source in a markdown body, in markdown image syntax and in
 * `<img src>` tags, and returns the body with each source swapped for the result.
 */
export function mapImages(body, replace) {
	return body
		.replace(MARKDOWN_IMAGE, (_, head, src, tail) => head + replace(src) + tail)
		.replace(HTML_IMAGE, (_, head, quote, src) => head + quote + replace(src) + quote);
}

/** Lists every image source in a markdown body, in order, duplicates included. */
export function imageSources(body) {
	const sources = [];
	mapImages(body, src => {
		sources.push(src);
		return src;
	});
	return sources;
}

/** A source is local when it has no URL scheme. A drive letter (`C:/`) is a local path. */
export function isLocal(src) {
	return /^[A-Za-z]:[\\/]/.test(src) || !/^[a-z][a-z0-9+.-]*:/i.test(src);
}

/** Resolves a local image source against the body file's folder. */
export function localPath(src, bodyPath) {
	const path = decodeURIComponent(src.split(/[?#]/)[0]);
	return isAbsolute(path) ? path : resolve(dirname(bodyPath), path);
}

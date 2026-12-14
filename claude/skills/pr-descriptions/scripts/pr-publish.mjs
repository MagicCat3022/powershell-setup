#!/usr/bin/env node
// Publishes an approved PR: commits the body's local images to pr-assets/<KEY>, links them by
// commit, pushes the branch, and creates or edits the PR. Run it after the user approves the
// preview.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { fail, git, imageSources, isLocal, localPath, mapImages, originRepo, parseArgs, readTitle } from "./pr-lib.mjs";

const USAGE =
	"usage: node pr-publish.mjs --body <md> --worktree <path> --base <branch> --ticket <KEY> [--title-file <txt>] [--pr <n>] [--draft] [--dry-run]";
const args = parseArgs(process.argv.slice(2), {
	values: ["body", "worktree", "base", "ticket", "title-file", "pr"],
	flags: ["draft", "dry-run"],
	required: ["body", "worktree", "base", "ticket"],
	usage: USAGE,
});
const dryRun = Boolean(args["dry-run"]);
const bodyPath = resolve(args.body).replace(/\\/g, "/");
const worktree = resolve(args.worktree).replace(/\\/g, "/");
const { base, ticket } = args;
if (!existsSync(bodyPath)) fail(`no body file at ${bodyPath}`);
if (!/^[A-Za-z0-9._-]+$/.test(ticket)) fail(`--ticket must be a plain ref name part: ${ticket}`);
if (args.pr && !/^\d+$/.test(args.pr)) fail(`--pr must be a PR number: ${args.pr}`);
const title = readTitle(args["title-file"], bodyPath);
if (!title) fail("no title: pass --title-file or put pr-title.txt beside the body");

const branch = git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch === "HEAD") fail("HEAD is detached; check out the PR branch");
if (branch === base || branch === "dev" || branch === "main") fail(`refusing to publish branch ${branch} against base ${base}`);
const repo = originRepo(worktree);
const assetsRef = `refs/heads/pr-assets/${ticket}`;

const show = argv => argv.map(a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`)).join(" ");

/** Prints a command, then runs it unless this is a dry run. Returns trimmed stdout. */
function run(cmd, argv, { input, cwd } = {}) {
	console.log(`$ ${show([cmd, ...argv])}${input === undefined ? "" : `  (stdin: ${input.split("\n").filter(Boolean).length} lines)`}`);
	if (dryRun) return undefined;
	const r = spawnSync(cmd, argv, { input, cwd, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] });
	if (r.status !== 0) fail(`${cmd} exited ${r.status}`);
	const stdout = r.stdout.trim();
	if (stdout) console.log(stdout);
	return stdout;
}

if (dryRun) console.log("dry run: the commands below are printed, not run.");

run("git", ["-C", worktree, "fetch", "origin", base]);
if (git(worktree, ["merge-base", "--is-ancestor", `origin/${base}`, "HEAD"], { allowFail: true }) === undefined) {
	const message = `HEAD does not contain origin/${base}; rebase onto it first`;
	// The dry run did not fetch, so it checks the local origin/<base> and goes on to print the rest.
	if (!dryRun) fail(message);
	console.log(`warning: ${message} (local origin/${base}; the real run stops here)`);
}

const body = readFileSync(bodyPath, "utf8");
const images = new Map();
for (const src of imageSources(body).filter(isLocal)) {
	const path = localPath(src, bodyPath);
	if (!existsSync(path)) fail(`image not found: ${src} (${path})`);
	const name = basename(path);
	const other = [...images.values()].find(i => i.name === name && i.path !== path);
	if (other) fail(`two images share the file name ${name}: ${other.path} and ${path}`);
	images.set(src, { path, name });
}

let commit = "<assets-commit>";
if (images.size === 0) {
	console.log("No local images in the body; no pr-assets commit.");
} else {
	const listed = run("git", ["-C", worktree, "ls-remote", "origin", assetsRef]);
	const tip = dryRun ? "<assets-tip, if the branch exists>" : listed.split(/\s/)[0] || undefined;
	if (tip) run("git", ["-C", worktree, "fetch", "origin", assetsRef]);
	const names = [...new Map([...images.values()].map(i => [i.name, i.path]))];
	const entries = names
		.map(([name, path]) => `100644 blob ${run("git", ["-C", worktree, "hash-object", "-w", path]) ?? "<blob>"}\t${name}`)
		.join("\n");
	const tree = run("git", ["-C", worktree, "mktree"], { input: `${entries}\n` }) ?? "<tree>";
	// The commit extends the existing assets branch, so the commits that older bodies link stay reachable.
	const parent = tip ? ["-p", tip] : [];
	commit = run("git", ["-C", worktree, "commit-tree", tree, ...parent, "-m", `Added ${ticket} PR screenshots`]) ?? commit;
	if (!dryRun && !/^[0-9a-f]{40}$/.test(commit)) fail(`commit-tree printed no commit: ${commit}`);
	run("git", ["-C", worktree, "push", "origin", `${commit}:${assetsRef}`]);
}

const published = mapImages(body, src => {
	const image = images.get(src);
	return image ? `https://github.com/${repo}/blob/${commit}/${encodeURIComponent(image.name)}?raw=true` : src;
});
for (const [src, { name }] of images) console.log(`image: ${src} -> blob/${commit}/${name}?raw=true`);
const bodyFile = resolve(tmpdir(), `pr-body-${ticket}.md`).replace(/\\/g, "/");
if (!dryRun) writeFileSync(bodyFile, published);
console.log(`body: ${bodyFile}${dryRun ? " (not written in a dry run)" : ""}`);

run("git", ["-C", worktree, "push", "-u", "origin", `${branch}:refs/heads/${branch}`]);

const prOut = args.pr
	? run("gh", ["pr", "edit", args.pr, "--repo", repo, "--title", title, "--body-file", bodyFile], { cwd: worktree })
	: run(
			"gh",
			["pr", "create", "--repo", repo, "--base", base, "--head", branch, "--title", title, "--body-file", bodyFile, ...(args.draft ? ["--draft"] : [])],
			{ cwd: worktree },
		);

console.log("\nconfirm:");
const refs = [`refs/heads/${branch}`, ...(images.size ? [assetsRef] : [])];
const remote = run("git", ["-C", worktree, "ls-remote", "origin", ...refs]);
if (!dryRun) {
	const sha = new Map(remote.split("\n").filter(Boolean).map(line => line.split("\t").reverse()));
	const expected = [[`refs/heads/${branch}`, git(worktree, ["rev-parse", "HEAD"])], ...(images.size ? [[assetsRef, commit]] : [])];
	for (const [ref, want] of expected) console.log(`${sha.get(ref) === want ? "ok" : "MISMATCH"} ${ref} remote ${sha.get(ref) ?? "missing"} local ${want}`);
	const url = args.pr ? run("gh", ["pr", "view", args.pr, "--repo", repo, "--json", "url", "-q", ".url"], { cwd: worktree }) : prOut;
	console.log(`PR: ${url}`);
}

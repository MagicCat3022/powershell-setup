// Run: node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/test-exit-status.check.ts
// Checks that test-exit-status.ts rewrites a test run piped into filters, leaves every other
// command alone, and that a rewritten command exits with the test runner's status.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { withTestExitStatus } from "../extensions/test-exit-status.ts";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
	if (!ok) failed++;
	console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${detail}`}`);
};

const rewritten = [
	"cd ~/Work/worktrees/app/ABC-1 && npx vitest run --project client client/a.test.tsx 2>&1 | tail -40",
	"python -m unittest discover -s scripts -p 'test_*.py' 2>&1 | tail -5",
	"R=run.txt; { npx vitest run a.test.ts; echo exit=$?; } 2>&1 | tee $R | tail -20",
	"(cd server && npx jest auth) 2>&1 | tail",
	"npx vitest run a.test.ts 2>&1 | head -20",
	"npx vitest run a.test.ts 2>&1 | grep -E 'Test Files|Tests '",
	"uv run pytest tests/offline -q 2>&1 | grep -v '^$' | tail -3",
	"./tools/kunit.py run --kunitconfig=drivers/gpu 2>&1 | tail -20",
	"cargo test --workspace |& tail -5",
];
const untouched = [
	"npx vitest run a.test.ts > run.txt 2>&1; echo exit=$?; tail -5 run.txt",
	"git log --oneline | tail -5",
	"cat jest.config.js | head",
	"set -o pipefail; npx vitest run a.test.ts | tail -5",
	"echo vitest | tail -1 && cat <<EOF\nx\nEOF",
	"npx vitest run 'a.test.ts | tail",
];
for (const c of rewritten) check(`rewrites: ${c.slice(0, 70)}`, withTestExitStatus(c) !== undefined);
for (const c of untouched) check(`leaves: ${c.slice(0, 70)}`, withTestExitStatus(c) === undefined);

// Windows resolves a bare `bash` to WSL's launcher, which expands `$?` before bash sees it.
const GIT_BASH = "C:/Program Files/Git/bin/bash.exe";
const bash = (script: string) => spawnSync(existsSync(GIT_BASH) ? GIT_BASH : "bash", ["-c", script], { encoding: "utf8" });
const run = (fake: string, command: string) => bash(`${fake}\n${withTestExitStatus(command)}`);
// Fake runners named vitest, shaped like vitest's summary line and exit status.
const failing = "vitest() { echo ' Tests  1 failed (1)'; return 1; }";
const passing = "vitest() { echo ' Tests  3 passed (3)'; }";
// Like Node: ignores SIGPIPE, so a write to a closed pipe fails with EPIPE and the run exits 1.
const chatty = "vitest() { trap '' PIPE; local i; for i in $(seq 1 20000); do echo \"line $i\" || return 1; done; }";

const plain = bash(`${failing}\nvitest run | tail -1`);
check("unrewritten: tail hides the failing status", plain.status === 0, `status ${plain.status}`);
const red = run(failing, "vitest run | tail -1");
check("a failing test fails the command, output kept", red.status === 1 && red.stdout.includes("1 failed"), `${red.status} ${red.stdout}`);
const chained = run("vitest() { echo ' Tests  1 failed'; echo noise; return 1; }", "vitest run 2>&1 | grep Tests | tail -1");
check("chained filters all read the output, in order", chained.status === 1 && chained.stdout === " Tests  1 failed\n", JSON.stringify(chained));
const commented = run(failing, "vitest run | tail -1  # summary\necho next");
check("a trailing comment stays a comment", commented.status === 0 && commented.stdout === " Tests  1 failed (1)\nnext\n", JSON.stringify(commented));
const nomatch = run(passing, "vitest run | grep FAIL");
check("a passing test passes when grep matches nothing", nomatch.status === 0, `status ${nomatch.status}`);
const head = run(chatty, "vitest run | head -1");
check("a passing test passes when head stops reading early", head.status === 0 && head.stdout === "line 1\n", `${head.status} ${JSON.stringify(head.stdout.slice(0, 40))}`);
const chain = run(passing, "cd /no/such/dir && vitest run | tail -1");
check("a failed step before && skips the test", chain.status !== 0 && !chain.stdout.includes("passed"), `${chain.status} ${chain.stdout}`);
const after = run(failing, "vitest run | tail -1; echo next");
check("statements after the test still run", after.stdout.includes("1 failed") && after.stdout.endsWith("next\n"), after.stdout);
const grouped = run(failing, "{ vitest run; echo exit=$?; } 2>&1 | tail -2");
check("a group keeps the status of its last command", grouped.status === 0 && grouped.stdout.includes("exit=1"), `${grouped.status} ${grouped.stdout}`);
const stderr = run("vitest() { echo 'Error: boom' >&2; echo ok; }", "vitest run | grep ok");
check("stderr the runner does not redirect stays unfiltered", stderr.stderr.includes("Error: boom") && stderr.stdout === "ok\n", JSON.stringify(stderr));
const both = run("vitest() { echo 'Error: boom' >&2; return 1; }", "vitest run |& grep boom");
check("|& filters stderr too", both.status === 1 && both.stdout === "Error: boom\n", JSON.stringify(both));
const cleaned = run(passing, 'vitest run | tail -1; test -e "$__test_out" && echo leftover');
check("the temp file is removed", !cleaned.stdout.includes("leftover"), cleaned.stdout);

console.log(failed ? `${failed} check(s) failed` : "all checks pass");
process.exit(failed ? 1 : 0);

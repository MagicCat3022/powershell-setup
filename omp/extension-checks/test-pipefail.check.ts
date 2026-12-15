// Run: node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/test-pipefail.check.ts
// Checks that test-pipefail.ts wraps a test command piped into tail, leaves every other command
// alone, and that a wrapped command fails when the test fails and leaves pipefail off afterwards.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { withPipefail } from "../extensions/test-pipefail.ts";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
	if (!ok) failed++;
	console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${detail}`}`);
};

const wrapped = [
	"cd ~/Work/worktrees/app/ABC-1 && npx vitest run --project client client/a.test.tsx 2>&1 | tail -40",
	"python -m unittest discover -s scripts -p 'test_*.py' 2>&1 | tail -5",
	"npm run test &> out.txt | tail -3",
	"R=run.txt; { npx vitest run a.test.ts; echo exit=$?; } 2>&1 | tee $R | tail -20",
	"(cd server && npx jest auth) 2>&1 | tail",
	"npm test | tail -n 30",
	'npx vitest run --project server a.test.ts 2>&1 | grep -v "^\\s*$" | tail',
];
const untouched = [
	"npx vitest run a.test.ts > run.txt 2>&1; echo exit=$?; tail -5 run.txt",
	"npx vitest run a.test.ts 2>&1 | head -20",
	"npx vitest run a.test.ts 2>&1 | grep -E 'Test Files|Tests '",
	"npx vitest run a.test.ts 2>&1 | grep -i fail | tail -5",
	"git log --oneline | tail -5",
	"set -o pipefail; npx vitest run a.test.ts | tail -5",
];
for (const c of wrapped) check(`wraps: ${c.slice(0, 70)}`, withPipefail(c) !== undefined);
for (const c of untouched) check(`leaves: ${c.slice(0, 70)}`, withPipefail(c) === undefined);

// A fake runner named vitest that prints a failing summary and exits 1, the way vitest does.
const runner = "vitest() { echo ' Tests  1 failed (1)'; return 1; }";
// Windows resolves a bare `bash` to WSL's launcher, which expands `$?` before bash sees it.
const GIT_BASH = "C:/Program Files/Git/bin/bash.exe";
const bash = (script: string) => spawnSync(existsSync(GIT_BASH) ? GIT_BASH : "bash", ["-c", script], { encoding: "utf8" });
const plain = bash(`${runner}\nvitest run | tail -1`);
check("unwrapped: tail hides the failing exit", plain.status === 0, `status ${plain.status}`);
const failing = bash(`${runner}\n${withPipefail("vitest run | tail -1")}`);
check("wrapped: the failing test fails the command", failing.status === 1, `status ${failing.status}`);
const passing = bash(`vitest() { echo ' Tests  3 passed (3)'; }\n${withPipefail("vitest run | tail -1")}`);
check("wrapped: a passing test passes", passing.status === 0, `status ${passing.status}`);
const after = bash(`${runner}\n${withPipefail("vitest run | tail -1")}\nfalse | true; echo "next=$?"`);
check("wrapped: pipefail is off for the next command", after.stdout.includes("next=0"), after.stdout);
const grouped = bash(`${runner}\n${withPipefail("{ vitest run; echo exit=$?; } 2>&1 | tail -2")}`);
check("wrapped group: the echo after the test keeps its own exit", grouped.status === 0 && grouped.stdout.includes("exit=1"), `${grouped.status} ${grouped.stdout}`);

console.log(failed ? `${failed} check(s) failed` : "all checks pass");
process.exit(failed ? 1 : 0);

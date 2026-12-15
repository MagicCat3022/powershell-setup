/**
 * Makes a bash call that pipes a test run into filters (`tail`, `grep`, `head`, …) exit with the
 * test runner's status. `runner | tail` exits with the last filter's status, so a failing test
 * reports success. The rewrite sends the runner's stdout to a temp file, keeps its exit status,
 * runs the filters on the file, and exits with the kept status:
 *
 *   { __test_out=$(mktemp); { runner; } >"$__test_out"; __test_rc=$?; { filters; } <"$__test_out"; …; (exit $__test_rc); }
 *
 * The runner writes to a file, not a pipe, so a `head` that stops reading early cannot turn a
 * passing run red (Node ignores SIGPIPE and exits 1 on EPIPE). The brace group keeps the pipeline's place
 * in a `&&` / `||` / `;` list. stderr that the runner does not redirect stays unfiltered, as in the
 * original pipeline.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

// A test runner word, not a file name such as `jest.config.js`.
const RUNNER =
	/\b(?:vitest|jest|pytest|unittest|(?:npm|pnpm|yarn|bun) (?:run )?test|cargo (?:test|nextest)|go test|kunit(?:\.py)? (?:run|exec))(?![\w.-])/;
const NOTE =
	"test-exit-status ran the test with its output in a temp file and the filters on that file: the call's exit status is the test runner's.";

interface Pipeline {
	start: number;
	end: number;
	/** Offsets of the top-level `|` or `|&` operators. */
	pipes: number[];
	/** True when the first pipe is `|&`, which also pipes stderr. */
	firstPipeStderr: boolean;
}

/**
 * Splits a bash command into the pipelines of its top-level list (`;`, `&&`, `||`, `&`, newline).
 * Returns undefined when a quote, group, or substitution is left open.
 */
function topLevelPipelines(command: string): Pipeline[] | undefined {
	const pipelines: Pipeline[] = [];
	let current: Pipeline = { start: 0, end: 0, pipes: [], firstPipeStderr: false };
	let depth = 0;
	let quote: "'" | '"' | "`" | undefined;
	const close = (end: number, next: number) => {
		current.end = end;
		pipelines.push(current);
		current = { start: next, end: next, pipes: [], firstPipeStderr: false };
	};
	for (let i = 0; i < command.length; i++) {
		const c = command[i];
		if (quote) {
			if (c === "\\" && quote !== "'") i++;
			else if (c === quote) quote = undefined;
			continue;
		}
		if (c === "\\") {
			i++;
		} else if (c === "'" || c === '"' || c === "`") {
			quote = c;
		} else if (c === "(" || c === "{") {
			depth++;
		} else if (c === ")" || c === "}") {
			depth--;
		} else if (c === "#" && (i === 0 || /\s/.test(command[i - 1]))) {
			const newline = command.indexOf("\n", i);
			const stop = newline === -1 ? command.length : newline;
			// A top-level comment ends the pipeline, so the rewrite leaves it after the group.
			if (depth === 0) close(i, stop);
			i = stop - 1;
		} else if (depth === 0) {
			const next = command[i + 1];
			if (c === "|" && next === "|") {
				close(i, i + 2);
				i++;
			} else if (c === "|") {
				if (current.pipes.length === 0) current.firstPipeStderr = next === "&";
				current.pipes.push(i);
				if (next === "&") i++;
			} else if (c === "&" && next === "&") {
				close(i, i + 2);
				i++;
			} else if (c === "&" && next !== ">" && command[i - 1] !== ">" && command[i - 1] !== "<") {
				close(i, i + 1);
			} else if (c === ";" || c === "\n") {
				close(i, i + 1);
			}
		}
	}
	if (quote || depth !== 0) return undefined;
	close(command.length, command.length);
	return pipelines;
}

/** Returns the command with each test run that pipes into filters rewritten, or undefined when none does. */
export function withTestExitStatus(command: string): string | undefined {
	// A heredoc body is not shell syntax; a command that already handles the status is left alone.
	if (/<<|pipefail|PIPESTATUS|__test_rc/.test(command)) return undefined;
	const pipelines = topLevelPipelines(command);
	if (!pipelines) return undefined;
	let out = "";
	let from = 0;
	for (const p of pipelines) {
		if (p.pipes.length === 0) continue;
		const firstPipe = p.pipes[0];
		const producer = command.slice(p.start, firstPipe).trim();
		if (!RUNNER.test(producer)) continue;
		const filters = command.slice(firstPipe + (p.firstPipeStderr ? 2 : 1), p.end).trim();
		const lead = command.slice(p.start, firstPipe).match(/^\s*/)?.[0] ?? "";
		const stderr = p.firstPipeStderr ? " 2>&1" : "";
		out +=
			command.slice(from, p.start) +
			`${lead}{ __test_out=$(mktemp); { ${producer}; } >"$__test_out"${stderr}; __test_rc=$?; { ${filters}; } <"$__test_out"; rm -f "$__test_out"; (exit $__test_rc); }`;
		const trailing = command.slice(p.start, p.end).match(/\s*$/)?.[0] ?? "";
		out += trailing;
		from = p.end;
	}
	return from === 0 ? undefined : out + command.slice(from);
}

export default function testExitStatus(pi: ExtensionAPI): void {
	pi.on("tool_call", event => {
		if (event.toolName !== "bash") return;
		const command = typeof event.input.command === "string" ? withTestExitStatus(event.input.command) : undefined;
		if (command) return { input: { ...event.input, command } };
	});
	// tool_call context is dropped when the call fails, which is the case this note explains.
	pi.on("tool_result", event => {
		const command = event.input.command;
		if (event.toolName === "bash" && event.isError && typeof command === "string" && command.includes("__test_rc")) {
			return { additionalContext: NOTE };
		}
	});
}

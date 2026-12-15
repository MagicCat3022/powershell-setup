/**
 * Runs a bash command with `set -o pipefail` when a test command pipes into `tail`.
 * `cmd | tail` exits with tail's status, so a failing test reports success. Only `tail`
 * qualifies: it reads all its input, while `head` closes early and pipefail would turn that
 * into a failure. The option is reset after the command, because the shell persists across calls.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

// A test runner, or a `{ … }` or `( … )` group holding one, piped into tail directly or through
// filters that exit 0 on any input: tee, tr, sed, cut, and an inverted grep. `2>&1` and `&>` stay
// inside the statement. A plain grep between them is left alone: it exits 1 when nothing
// matches, which pipefail would report as a failed test.
const RUNNER = String.raw`\b(?:vitest|jest|pytest|unittest|npm (?:run )?test)\b`;
const REDIRECT_OR_WORD = String.raw`(?:[^\n;&|]|[0-9]?>&[0-9]?|&>|\|\s*(?:tee|tr|sed|cut|grep\s+-\w*v\w*)\b)*?`;
const TEST_INTO_TAIL = new RegExp(
	`(?:${RUNNER}|\\{[^{}]*${RUNNER}[^{}]*\\}|\\([^()]*${RUNNER}[^()]*\\))${REDIRECT_OR_WORD}\\|\\s*tail\\b`,
);
const NOTE = "test-pipefail ran this command with set -o pipefail: the call fails when the test fails.";

const RESET = "\n__pipefail_rc=$?; set +o pipefail; (exit $__pipefail_rc)";

/** Returns the command wrapped in pipefail, or undefined when it needs no change. */
export function withPipefail(command: string): string | undefined {
	if (command.includes("pipefail") || !TEST_INTO_TAIL.test(command)) return undefined;
	return `set -o pipefail\n${command}${RESET}`;
}

export default function testPipefail(pi: ExtensionAPI): void {
	pi.on("tool_call", event => {
		if (event.toolName !== "bash") return;
		const command = typeof event.input.command === "string" ? withPipefail(event.input.command) : undefined;
		if (command) return { input: { ...event.input, command } };
	});
	// tool_call context is dropped when the call fails, which is the case this note explains.
	pi.on("tool_result", event => {
		const command = event.input.command;
		if (event.toolName === "bash" && typeof command === "string" && command.endsWith(RESET)) {
			return { additionalContext: NOTE };
		}
	});
}

// Run: node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/statusline.check.ts
// Checks that the status line quota follows a model switch and reports written by other
// sessions without waiting for a turn, and that it shows the tightest window of the other
// providers named in modelRoles. omp, Bun's YAML parser, and the usage cache are faked.
import { formatOtherQuotas } from "../extensions/lib/statusline-core.ts";
import statusline from "../extensions/statusline.ts";

// The checks drive the plain-terminal version, also when they run in a Tern pane.
process.env.PI_TUI_NATIVE = "0";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
	if (!ok) failed++;
	console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${detail}`}`);
};

// Report shapes copied from `omp usage --json`.
const limit = (provider: string, windowId: "5h" | "7d", usedFraction: number) => ({
	id: `${provider}:${windowId}`,
	scope: { provider, windowId, shared: true },
	window: { id: windowId, durationMs: windowId === "5h" ? 18_000_000 : 604_800_000 },
	amount: { usedFraction, remainingFraction: 1 - usedFraction, unit: "percent" },
});
const report = (provider: string, used5h: number, used7d: number) => ({
	provider,
	fetchedAt: Date.now(),
	limits: [limit(provider, "5h", used5h), limit(provider, "7d", used7d)],
});

const roles = {
	default: "anthropic/claude-opus-5-5",
	smol: "openai-codex/gpt-6.1-terra:high",
	tiny: "local/lfm2.5-230m",
	task: "opencode-go/deepseek-v4.1-flash:high",
};
// statusline.ts reads config.yml through Bun's YAML parser; node has no Bun global.
Object.assign(globalThis, { Bun: { YAML: { parse: () => ({ modelRoles: roles }) } } });

const plain = (_color: string, text: string) => text;
const stripped = (s: string) => s.replace(/[\uf000-\uf8ff]/g, "").replace(/\s+/g, " ").trim();

const others = stripped(formatOtherQuotas(
	[report("openai-codex", 0.27, 0.58), report("opencode-go", 0, 0)],
	["openai-codex", "local", "opencode-go"],
).map(s => s.t).join(""));
check("other providers show every window, in order, skipping providers without a report", others === "codex 5h 73% · 7d 42% │ go 5h 100% · 7d 100%", others);

// One session with a fake omp around it.
let model = { provider: "anthropic", id: "claude-opus-5-5" };
let cached: unknown[] = [report("anthropic", 0.12, 0.02), report("openai-codex", 0.27, 0.58), report("opencode-go", 0, 0)];
let status = "";
let second = "";
const handlers: Record<string, (event: unknown, ctx: unknown) => void> = {};
const timers: { fn: () => void; ms: number }[] = [];
const ctx = {
	cwd: process.cwd(),
	ui: {
		theme: { fg: plain },
		setStatus: (key: string, text: string | undefined) => {
			if (key === "statusline") status = stripped(text ?? "");
			else if (key === "statusline-others") second = stripped(text ?? "");
		},
	},
	models: { current: () => model },
	modelRegistry: { authStorage: { usage: { reports: async () => cached } }, getProviderBaseUrl: () => undefined },
	getContextUsage: () => undefined,
	sessionManager: { getBranch: () => [] },
	setInterval: (fn: () => void, ms: number) => timers.push({ fn, ms }),
};
statusline({ setLabel: () => {}, on: (name: string, h: (e: unknown, c: unknown) => void) => (handlers[name] = h) } as never);
const settle = () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, 0);
	return promise;
};
const tick = async (ms: number) => {
	for (const t of timers) if (t.ms === ms) t.fn();
	await settle();
};
const fastest = () => Math.min(...timers.map(t => t.ms));

handlers.session_start({}, ctx);
await settle();
check(
	"start: claude quota on the first line, codex and go on the second",
	status.endsWith("5h 88% · 7d 98%") && second === "codex 5h 73% · 7d 42% │ go 5h 100% · 7d 100%",
	`${status} / ${second}`,
);

model = { provider: "openai-codex", id: "gpt-6.1-terra" };
await tick(fastest());
check(
	"a model switch shows the new provider's quota on the next redraw, without a turn",
	status.endsWith("5h 73% · 7d 42%") && second === "claude 5h 88% · 7d 98% │ go 5h 100% · 7d 100%",
	`${status} / ${second}`,
);

cached = [report("anthropic", 0.12, 0.02), report("openai-codex", 0.5, 0.6), report("opencode-go", 0, 0)];
const poll = timers.find(t => t.ms <= 30_000 && t.ms !== fastest());
check("the usage cache is polled at least every 30 s", poll !== undefined, JSON.stringify(timers.map(t => t.ms)));
await tick(poll?.ms ?? -1);
check("a report another session wrote shows after the poll", status.endsWith("5h 50% · 7d 40%"), status);

console.log(failed ? `${failed} check(s) failed` : "all checks pass");
process.exit(failed ? 1 : 0);

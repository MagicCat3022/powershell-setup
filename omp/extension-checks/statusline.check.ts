// Run: node --experimental-strip-types --no-warnings ~/.omp/agent/extension-checks/statusline.check.ts
// Checks that the status line quota follows a model switch and reports written by other
// sessions without waiting for a turn, and that it shows the tightest window of the other
// providers named in modelRoles, and that in Tern's native interface only the Tern version shows it.
// omp, pi-tui, Bun's YAML parser, and the usage cache are faked.
import "./stub-pi-tui.ts";
import { setNative } from "./stubs/pi-tui.ts";

// Dynamic: the extensions import pi-tui, which resolves only once stub-pi-tui.ts has run.
const { formatOtherQuotas } = await import("../extensions/lib/statusline-core.ts");
const { default: statusline } = await import("../extensions/statusline.ts");
const { default: statuslineTern } = await import("../extensions/statusline-tern.ts");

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

// Tern's native interface: both extensions load, as omp loads every file in extensions/.
type Span = { t: string; s?: string };
type Node = { type: string; props: { spans?: Span[]; children?: Node[]; value?: number; tone?: string; label?: Span[] } };
const tern = { statuses: [] as string[], widget: undefined as Node | undefined };
const ternHandlers: Record<string, ((event: unknown, ctx: unknown) => void)[]> = {};
const ternTimers: { fn: () => void; ms: number }[] = [];
const ternCtx = {
	...ctx,
	// No compaction settings: omp compacts at the window less a 15% reserve, 318,750 of 375,000 tokens.
	getContextUsage: () => ({ tokens: 159_375, contextWindow: 375_000 }),
	models: { current: () => ({ provider: "anthropic", id: "claude-opus-5-5" }) },
	modelRegistry: { authStorage: { usage: { reports: async () => [report("anthropic", 0.12, 0.02), report("openai-codex", 0.27, 0.58), report("opencode-go", 0, 0)] } }, getProviderBaseUrl: () => undefined },
	setInterval: (fn: () => void, ms: number) => ternTimers.push({ fn, ms }),
	ui: {
		theme: { fg: plain },
		setStatus: (key: string, text: string | undefined) => text && tern.statuses.push(key),
		setWidget: (key: string, content: (() => Node) | undefined) => {
			if (key === "statusline") tern.widget = content?.();
		},
	},
};
const ternApi = { setLabel: () => {}, on: (name: string, h: (e: unknown, c: unknown) => void) => (ternHandlers[name] ??= []).push(h) };
statusline(ternApi as never);
statuslineTern(ternApi as never);
setNative(true);
for (const h of ternHandlers.session_start) h({}, ternCtx);
await settle();
for (const t of ternTimers) t.fn();
await settle();
const topRows = tern.widget?.props.children ?? [];
const rows = topRows.map(row => (row.type === "row" ? (row.props.children ?? []).flatMap(n => n.props.spans ?? []) : (row.props.spans ?? [])));
const rowText = rows.map(spans => stripped(spans.map(s => s.t).join("")));
const bar = (topRows[0]?.props.children ?? []).find(n => n.type === "progress");
check(
	"Tern: quota shows in the widget, the other providers on its second row, and no hook status",
	tern.statuses.length === 0 && rowText[0]?.endsWith("5h 88% · 7d 98%") && rowText[1] === "codex 5h 73% · 7d 42% │ go 5h 100% · 7d 100%",
	JSON.stringify({ statuses: tern.statuses, rowText }),
);
check(
	"Tern: context shows as a progress bar at its share of the compaction point, with its figures",
	bar?.props.value === 0.5 && bar.props.tone === "success" && stripped((bar.props.label ?? []).map(s => s.t).join("")) === "50% 159k/319k",
	JSON.stringify(bar),
);
check(
	"Tern: percentages carry Tern's color tokens",
	rows[0]?.find(s => s.t === "88%")?.s === "success" && rows[1]?.find(s => s.t === "73%")?.s === "success",
	JSON.stringify(rows),
);

console.log(failed ? `${failed} check(s) failed` : "all checks pass");
process.exit(failed ? 1 : 0);

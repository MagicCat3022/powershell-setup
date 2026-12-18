/**
 * Data and formatting shared by the status line extensions: `statusline.ts` draws it as
 * hook-status lines in a plain terminal, `statusline-tern.ts` as a native widget in Tern.
 * This folder has no index.ts, so omp's loader does not load it as an extension.
 *
 * Parts: path · context · remaining quota, and a second line with the other providers' quota.
 *
 * - path: inside a git repo the path starts at the repo root; elsewhere home is `~`.
 *   At most the last 3 folders are kept (`…/a/b/c`).
 * - context: a bar and percent of the auto-compaction point for the active model
 *   (`▰▰▰▰▱▱▱▱▱▱ 42% 126k/300k`).
 * - cache: share of prompt tokens read from the prompt cache across the session's branch
 *   (`cache 92%`), green from 80%, yellow from 50%, red below.
 * - quota: REMAINING subscription quota for the active model's provider
 *   (`5h 88% (2h 24m) · 7d 95% (6d 8h)`), colored by what is left.
 * - other quotas, on a second line: every window of each other provider named in `modelRoles`,
 *   such as the subagent providers (`codex 5h 73% · 7d 42%  │  go 5h 100% · 7d 100%`).
 *
 * Quota comes from omp's usage cache in agent.db, which every omp process shares: a process
 * that probes a provider or reads its rate-limit response headers writes the report there, and
 * omp probes upstream only when the cached report expires. Reading it costs milliseconds, so the
 * line polls it and shows what any session saw last, and redraws at once on a model switch.
 */
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const MAX_DEPTH = 3;
const QUOTA_REFRESH_MS = 15_000;
const CONTEXT_REFRESH_MS = 1_500;
const FOLDER_ICON = "\uf07b";
const CLOCK_ICON = "\uf017";
const CONTEXT_ICON = "\uf1c0";
const CONFIG_PATH = path.join(os.homedir(), ".omp", "agent", "config.yml");
export type Color = "success" | "warning" | "error" | "muted" | "dim" | "text" | "statusLinePath";
/** A run of text in one color; `text` is the theme's plain text color. */
export interface Span {
	t: string;
	c: Color;
}
type Spans = Span[];

const span = (c: Color, t: string): Span => ({ t, c });

/** The non-empty groups with `sep` between them. */
export function joinSpans(groups: readonly Spans[], sep: Span): Spans {
	const out: Spans = [];
	for (const group of groups) {
		if (group.length === 0) continue;
		if (out.length > 0) out.push(sep);
		out.push(...group);
	}
	return out;
}

export const PART_SEP = span("dim", "  │  ");
const ITEM_SEP = span("dim", " · ");

const BAR_WIDTH = 10;

/** `▰▰▰▰▱▱▱▱▱▱`: each filled cell colored by where it ends (green to 40%, yellow to 80%, red past it). */
function bar(percent: number): Spans {
	const filled = Math.min(BAR_WIDTH, Math.max(0, Math.round((percent / 100) * BAR_WIDTH)));
	const out: Spans = [];
	for (let i = 1; i <= filled; i++) {
		const end = (i / BAR_WIDTH) * 100;
		out.push(span(end <= 40 ? "success" : end <= 80 ? "warning" : "error", "▰"));
	}
	if (filled < BAR_WIDTH) out.push(span("dim", "▱".repeat(BAR_WIDTH - filled)));
	return out;
}

// ── path ────────────────────────────────────────────────────────────────────

function findRepoRoot(dir: string): string | undefined {
	let current = dir;
	for (;;) {
		if (fs.existsSync(path.join(current, ".git"))) return current;
		const parent = path.dirname(current);
		if (parent === current) return undefined;
		current = parent;
	}
}

function components(relative: string): string[] {
	return relative.split(/[\\/]+/).filter(Boolean);
}

function cap(prefix: string, parts: string[]): string {
	if (parts.length > MAX_DEPTH) return `…/${parts.slice(-MAX_DEPTH).join("/")}`;
	return prefix + parts.join("/");
}

export function shortPath(cwd: string, home: string = os.homedir()): string {
	const abs = path.resolve(cwd);
	const repoRoot = findRepoRoot(abs);
	if (repoRoot) {
		return cap("", [path.basename(repoRoot), ...components(path.relative(repoRoot, abs))]);
	}
	const fromHome = path.relative(home, abs);
	if (!fromHome.startsWith("..") && !path.isAbsolute(fromHome)) {
		const parts = components(fromHome);
		return parts.length === 0 ? "~" : cap("~/", parts);
	}
	const root = path.parse(abs).root;
	return cap(root.replaceAll("\\", "/"), components(abs.slice(root.length)));
}

// ── quota ───────────────────────────────────────────────────────────────────

interface QuotaLimit {
	scope?: { windowId?: string; modelId?: string; tier?: string };
	amount?: { usedFraction?: number; remainingFraction?: number };
	window?: { durationMs?: number; resetsAt?: number };
}
interface QuotaReport {
	provider?: string;
	limits?: QuotaLimit[];
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Display order and matching rules mirror the built-in `usage` segment. */
const WINDOWS = [
	{ label: "5h", ids: ["5h"], durationMs: 5 * HOUR_MS, resetUnit: "m" },
	{ label: "1d", ids: ["daily", "24h", "1d"], durationMs: DAY_MS, resetUnit: "m" },
	{ label: "7d", ids: ["7d"], durationMs: 7 * DAY_MS, resetUnit: "h" },
] as const;

function formatReset(resetsAt: number, unit: "m" | "h", now: number): string {
	if (unit === "m") {
		const minutes = Math.max(0, Math.round((resetsAt - now) / 60_000));
		if (minutes < 60) return `${minutes}m`;
		const mins = minutes % 60;
		return mins > 0 ? `${Math.floor(minutes / 60)}h ${mins}m` : `${Math.floor(minutes / 60)}h`;
	}
	const hours = Math.max(0, Math.round((resetsAt - now) / HOUR_MS));
	if (hours < 24) return `${hours}h`;
	const rest = hours % 24;
	return rest > 0 ? `${Math.floor(hours / 24)}d ${rest}h` : `${Math.floor(hours / 24)}d`;
}

/** The limit shown for each window label of `provider`'s report; limits scoped to another model are skipped. */
function windowLimits(reports: unknown, provider: string, modelId: string | undefined): Map<string, QuotaLimit> {
	const limits = new Map<string, QuotaLimit>();
	if (!Array.isArray(reports)) return limits;
	const activeModel = modelId?.trim().toLowerCase();
	// Per window: [priority, limit]. Exact-model limits outrank provider-wide ones; untiered outrank tiered.
	const best = new Map<string, [number, QuotaLimit]>();
	const report = (reports as QuotaReport[]).find(r => r?.provider === provider && Array.isArray(r.limits));
	for (const limit of report?.limits ?? []) {
		const scopedModel = limit.scope?.modelId?.trim().toLowerCase();
		if (scopedModel && scopedModel !== activeModel) continue;
		const windowId = limit.scope?.windowId;
		const duration = limit.window?.durationMs;
		const match = WINDOWS.find(
			w =>
				(windowId !== undefined && (w.ids as readonly string[]).includes(windowId)) ||
				(duration !== undefined && Math.abs(duration - w.durationMs) <= 60_000),
		);
		if (!match) continue;
		const priority = (scopedModel ? 0 : 2) + (limit.scope?.tier?.trim() ? 1 : 0);
		const current = best.get(match.label);
		if (!current || priority < current[0]) best.set(match.label, [priority, limit]);
	}
	for (const [label, [, limit]] of best) limits.set(label, limit);
	return limits;
}

/** Percent left of a limit, or undefined when the report gives no amount. */
function percentLeft(limit: QuotaLimit | undefined): number | undefined {
	const amount = limit?.amount;
	const used = amount?.usedFraction ?? (amount?.remainingFraction !== undefined ? 1 - amount.remainingFraction : undefined);
	return used === undefined ? undefined : Math.max(0, Math.min(100, Math.round((1 - used) * 100)));
}

function leftColor(left: number): Color {
	return left <= 20 ? "error" : left <= 50 ? "warning" : "success";
}

export function formatQuota(
	reports: unknown,
	provider: string,
	modelId: string | undefined,
	now = Date.now(),
): Spans {
	const limits = windowLimits(reports, provider, modelId);
	const parts: Spans[] = [];
	for (const w of WINDOWS) {
		const limit = limits.get(w.label);
		const left = percentLeft(limit);
		if (left === undefined) continue;
		const resetsAt = limit?.window?.resetsAt;
		const part = [span("text", `${w.label} `), span(leftColor(left), `${left}%`)];
		if (resetsAt !== undefined) part.push(span("muted", ` (${formatReset(resetsAt, w.resetUnit, now)})`));
		parts.push(part);
	}
	if (parts.length === 0) return [];
	return [span("muted", `${CLOCK_ICON} `), ...joinSpans(parts, ITEM_SEP)];
}

const SHORT_PROVIDER: Record<string, string> = { anthropic: "claude", "openai-codex": "codex", "opencode-go": "go" };

/** Every window of each provider, in order: `codex 5h 73% · 7d 42%  │  go 5h 100% · 7d 100%`. */
export function formatOtherQuotas(reports: unknown, providers: readonly string[]): Spans {
	const parts: Spans[] = [];
	for (const provider of providers) {
		const limits = windowLimits(reports, provider, undefined);
		const windows: Spans[] = [];
		for (const w of WINDOWS) {
			const left = percentLeft(limits.get(w.label));
			if (left !== undefined) windows.push([span("dim", `${w.label} `), span(leftColor(left), `${left}%`)]);
		}
		if (windows.length === 0) continue;
		parts.push([span("muted", `${SHORT_PROVIDER[provider] ?? provider} `), ...joinSpans(windows, ITEM_SEP)]);
	}
	return joinSpans(parts, PART_SEP);
}

// ── context and auto-compaction ─────────────────────────────────────────────

// Mirrors omp's compaction trigger (`resolveThresholdTokens` in pi-agent-core and the
// `compaction.modelThresholds` matching in coding-agent), read from the global config.yml.
const DEFAULT_RESERVE_TOKENS = 16_384;

interface CompactionConfig {
	enabled?: boolean;
	strategy?: string;
	thresholdPercent?: number;
	thresholdTokens?: number;
	reserveTokens?: number | null;
	modelThresholdsEnabled?: boolean;
	modelThresholds?: Record<string, unknown>;
}

interface StatusConfig {
	compaction: CompactionConfig;
	/** Providers of the `modelRoles` models, in order, without repeats. */
	roleProviders: string[];
}

let configCache: { mtimeMs: number; config: StatusConfig } | undefined;

function readConfig(): StatusConfig {
	try {
		const { mtimeMs } = fs.statSync(CONFIG_PATH);
		if (configCache?.mtimeMs !== mtimeMs) {
			// omp validates config.yml before this extension runs, so its blocks have omp's shape.
			const parsed = Bun.YAML.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as {
				compaction?: CompactionConfig;
				modelRoles?: Record<string, string>;
			} | null;
			const roles = Object.values(parsed?.modelRoles ?? {});
			const roleProviders = [...new Set(roles.map(model => model.split("/")[0]))];
			configCache = { mtimeMs, config: { compaction: parsed?.compaction ?? {}, roleProviders } };
		}
		return configCache.config;
	} catch {
		return { compaction: {}, roleProviders: [] };
	}
}

function matchModelEntry(thresholds: Record<string, unknown> | undefined, selector: string): unknown {
	if (!thresholds) return undefined;
	if (Object.hasOwn(thresholds, selector)) return thresholds[selector];
	let bestKey: string | undefined;
	for (const key of Object.keys(thresholds)) {
		if (!key.endsWith("*") || !selector.startsWith(key.slice(0, -1))) continue;
		if (!bestKey || key.length > bestKey.length) bestKey = key;
	}
	return bestKey === undefined ? undefined : thresholds[bestKey];
}

function promptBudgetTokens(window: number, reserveTokens: number | undefined): number {
	const proportional = Math.max(1, Math.floor(window * 0.15));
	const effective = Math.max(Math.floor(window * 0.15), reserveTokens ?? DEFAULT_RESERVE_TOKENS);
	const impossibleDefault = reserveTokens === undefined && effective >= window - proportional;
	const reserve = impossibleDefault || effective >= window ? proportional : effective;
	return Math.max(0, Math.min(window - 1, window - reserve));
}

/** Token count at which auto-compaction fires for `selector` on `window`, or undefined when it is off. */
export function compactionTriggerTokens(config: CompactionConfig, selector: string, window: number): number | undefined {
	if (config.enabled === false || config.strategy === "off" || !(window > 0)) return undefined;
	let thresholdPercent = config.thresholdPercent ?? -1;
	let thresholdTokens = config.thresholdTokens ?? -1;
	let baseWindow: number | undefined;
	const reserveTokens = config.reserveTokens ?? undefined;
	const entry = config.modelThresholdsEnabled === false ? undefined : matchModelEntry(config.modelThresholds, selector);
	if (typeof entry === "number" && Number.isSafeInteger(entry) && entry > 0) {
		thresholdTokens = -1;
		baseWindow = entry;
	} else if (typeof entry === "string") {
		const text = entry.trim();
		const fixed = /^f(\d+)$/i.exec(text);
		const percent = /^(\d+(?:\.\d+)?)%$/.exec(text);
		if (fixed) {
			thresholdPercent = -1;
			thresholdTokens = Number(fixed[1]);
		} else if (percent && Number(percent[1]) > 0 && Number(percent[1]) <= 100) {
			thresholdPercent = Number(percent[1]);
			thresholdTokens = -1;
		}
	}
	if (thresholdTokens > 0) {
		if (thresholdTokens >= window) return promptBudgetTokens(window, reserveTokens);
		return Math.min(window - 1, Math.max(1, thresholdTokens));
	}
	const scaled = baseWindow !== undefined && baseWindow > 0 ? Math.min(window, baseWindow) : window;
	if (!(thresholdPercent > 0)) return promptBudgetTokens(scaled, reserveTokens);
	return Math.floor(scaled * (Math.min(99, Math.max(1, thresholdPercent)) / 100));
}

function formatTokens(tokens: number): string {
	if (tokens >= 999_500) return `${Number((tokens / 1_000_000).toFixed(2))}M`;
	if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}k`;
	return `${tokens}`;
}

/** Context use against the auto-compaction point: a percent and its figures (`42% 126k/300k`). */
export interface ContextGauge {
	percent: number;
	/** The percent and token figures, as text after a bar. */
	label: Spans;
}

function contextGauge(ctx: ExtensionContext, selector: string, compaction: CompactionConfig): ContextGauge | undefined {
	const usage = ctx.getContextUsage();
	if (!usage || !(usage.contextWindow > 0)) return undefined;
	const { tokens, contextWindow } = usage;
	const trigger = compactionTriggerTokens(compaction, selector, contextWindow);
	const limit = trigger ?? contextWindow;
	const percent = Math.round((tokens / limit) * 100);
	const color: Color = percent >= 90 ? "error" : percent >= 70 ? "warning" : "text";
	const label = [span(color, `${percent}%`), span("muted", ` ${formatTokens(tokens)}/${formatTokens(limit)}`)];
	if (trigger === undefined) label.push(span("muted", " (auto-compact off)"));
	return { percent, label };
}

// ── cache hit rate ──────────────────────────────────────────────────────────

/** Cache reads over all prompt tokens of the branch's assistant messages. */
function formatCacheHitRate(ctx: ExtensionContext): Spans {
	let read = 0;
	let total = 0;
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const { input, cacheRead, cacheWrite } = entry.message.usage;
		read += cacheRead;
		total += input + cacheRead + cacheWrite;
	}
	if (total === 0) return [];
	const percent = Math.round((read / total) * 100);
	const color: Color = percent >= 80 ? "success" : percent >= 50 ? "warning" : "error";
	return [span("muted", "cache "), span(color, `${percent}%`)];
}

// ── wiring ──────────────────────────────────────────────────────────────────

export interface StatusParts {
	path: Spans;
	/** Context bar and cache hit rate. */
	context: Spans;
	/** The context figures alone, for a host that draws its own bar. */
	gauge: ContextGauge | undefined;
	/** Cache hit rate. */
	cache: Spans;
	/** The current model's quota. */
	quota: Spans;
	/** The other `modelRoles` providers' quota. */
	others: Spans;
}

/**
 * Registers the status line's events and polls on `pi`. While `active()` holds, `show` receives
 * the parts on every redraw (every {@link CONTEXT_REFRESH_MS} and after each quota poll), changed
 * or not; the first redraw after it stops holding passes `undefined` to clear what it showed.
 * `active` is read per redraw, because whether omp renders natively can change while it runs.
 */
export function installStatusline(
	pi: ExtensionAPI,
	label: string,
	active: () => boolean,
	show: (ctx: ExtensionContext, parts: StatusParts | undefined) => void,
): void {
	pi.setLabel(label);
	let reports: unknown;
	let cache: Spans = [];
	let shownModel = "";
	let shown = false;

	const refreshQuota = async (ctx: ExtensionContext) => {
		const usage = ctx.modelRegistry.authStorage.usage;
		if (!usage.reports || !active()) return;
		try {
			reports = await usage.reports({
				baseUrlResolver: (provider: string) => ctx.modelRegistry.getProviderBaseUrl(provider),
			});
		} catch {
			// Keep the last reports; the next poll retries.
		}
		publish(ctx);
	};

	const publish = (ctx: ExtensionContext) => {
		if (!active()) {
			if (shown) show(ctx, undefined);
			shown = false;
			return;
		}
		shown = true;
		const model = ctx.models.current();
		const selector = model ? `${model.provider}/${model.id}` : "";
		const config = readConfig();
		const gauge = contextGauge(ctx, selector, config.compaction);
		const bars = gauge ? [span("muted", `${CONTEXT_ICON} `), ...bar(gauge.percent), span("text", " "), ...gauge.label] : [];
		show(ctx, {
			path: [span("statusLinePath", `${FOLDER_ICON} ${shortPath(ctx.cwd)}`)],
			context: joinSpans([bars, cache], ITEM_SEP),
			gauge,
			cache,
			quota: model ? formatQuota(reports, model.provider, model.id) : [],
			others: formatOtherQuotas(
				reports,
				config.roleProviders.filter(provider => provider !== model?.provider),
			),
		});
		// The held reports cover every provider, so a model switch redraws at once; the poll fetches
		// the newest report for the new provider.
		if (selector !== shownModel) {
			shownModel = selector;
			void refreshQuota(ctx);
		}
	};

	const refresh = (_event: unknown, ctx: ExtensionContext) => {
		cache = formatCacheHitRate(ctx);
		publish(ctx);
		void refreshQuota(ctx);
	};
	pi.on("session_start", (event, ctx) => {
		refresh(event, ctx);
		ctx.setInterval(() => void refreshQuota(ctx), QUOTA_REFRESH_MS);
		// Context grows inside a turn and the model can change between turns.
		ctx.setInterval(() => publish(ctx), CONTEXT_REFRESH_MS);
	});
	pi.on("session_switch", refresh);
	pi.on("turn_end", refresh);
	pi.on("session_compact", (_event, ctx) => publish(ctx));
}

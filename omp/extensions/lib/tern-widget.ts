/**
 * Native omp widgets under the composer, for Tern. Tern draws hook statuses as plain text, but
 * draws pi-tui nodes natively: `text` spans in the theme's colors, `progress` bars, and clicks.
 */
import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { jsx } from "@oh-my-pi/pi-tui/jsx-runtime";
import type { Color, Span } from "./statusline-core.ts";

/** Tern span token for each color; `text` keeps the default text color. */
const TOKEN: Record<Color, string | undefined> = {
	success: "success",
	warning: "warning",
	error: "error",
	muted: "muted",
	dim: "dim",
	text: undefined,
	statusLinePath: "path",
};

/** Spans as Tern text spans. */
export const tsp = (spans: readonly Span[]) => spans.map(s => ({ t: s.t, s: TOKEN[s.c] }));

const shown = new Map<string, string>();
const clicks = new Map<string, () => void>();

/**
 * Shows widget `key` under the composer, built by `build` when `id` (what the content shows)
 * changes, or removes it when `id` is undefined. A click on it runs the latest `onClick`.
 */
export function showWidget(
	ctx: ExtensionContext,
	key: string,
	id: string | undefined,
	build: () => unknown[],
	onClick?: () => void,
): void {
	if (onClick) clicks.set(key, onClick);
	else clicks.delete(key);
	// A key never shown counts as removed, so removing it costs nothing outside Tern.
	if ((shown.get(key) ?? "") === (id ?? "")) return;
	shown.set(key, id ?? "");
	if (id === undefined) {
		ctx.ui.setWidget(key, undefined);
		return;
	}
	const rows = build();
	const click = onClick && { actions: { click: "open" }, onAction: () => clicks.get(key)?.() };
	ctx.ui.setWidget(key, () => jsx("col", { children: rows, ...click }), { placement: "belowEditor" });
}

/** {@link showWidget} with one text row per non-empty line; no lines removes the widget. */
export function setSpanWidget(
	ctx: ExtensionContext,
	key: string,
	lines: readonly Span[][] | undefined,
	onClick?: () => void,
): void {
	const kept = (lines ?? []).filter(line => line.length > 0);
	const build = () => kept.map((line, index) => jsx("text", { spans: tsp(line), wrap: "none" }, `${key}-${index}`));
	showWidget(ctx, key, kept.length ? JSON.stringify(kept) : undefined, build, onClick);
}

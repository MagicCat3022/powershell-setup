/**
 * Colored lines as a native omp widget, for Tern. Tern draws hook statuses as plain text, but
 * draws pi-tui `text` nodes with their span tokens in the theme's colors.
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

const shown = new Map<string, string>();

/** Shows `lines` under the composer as widget `key`, or removes it when `lines` is empty or undefined. */
export function setSpanWidget(ctx: ExtensionContext, key: string, lines: readonly Span[][] | undefined): void {
	const kept = (lines ?? []).filter(line => line.length > 0);
	const id = JSON.stringify(kept);
	// A key never shown counts as empty, so clearing it costs nothing outside Tern.
	if ((shown.get(key) ?? "[]") === id) return;
	shown.set(key, id);
	if (kept.length === 0) {
		ctx.ui.setWidget(key, undefined);
		return;
	}
	const rows = kept.map((line, index) =>
		jsx("text", { spans: line.map(s => ({ t: s.t, s: TOKEN[s.c] })), wrap: "none" }, `${key}-${index}`),
	);
	ctx.ui.setWidget(key, () => jsx("col", { children: rows }), { placement: "belowEditor" });
}

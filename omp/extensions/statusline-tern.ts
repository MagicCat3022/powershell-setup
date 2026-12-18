/**
 * The status line in Tern's native interface, as a widget under the composer: a context bar with
 * its figures, the cache hit rate and the current model's quota on the first row, the other
 * providers' quota on the second. Tern's own composer row shows the model, token rate and folder,
 * so the path is left out. `statusline.ts` draws the plain-terminal version; see
 * `lib/statusline-core.ts` for each part.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { nativeRendering } from "@oh-my-pi/pi-tui";
import { jsx } from "@oh-my-pi/pi-tui/jsx-runtime";
import { installStatusline, joinSpans, PART_SEP } from "./lib/statusline-core.ts";
import { showWidget, tsp } from "./lib/tern-widget.ts";

export default function (pi: ExtensionAPI) {
	installStatusline(pi, "Status line for Tern: context, remaining quota", nativeRendering, (ctx, parts) => {
		if (!parts) return showWidget(ctx, "statusline", undefined, () => []);
		const { gauge, others } = parts;
		const figures = joinSpans([parts.cache, parts.quota], PART_SEP);
		const build = () => {
			const bar =
				gauge &&
				jsx("progress", {
					value: Math.min(1, gauge.percent / 100),
					label: tsp(gauge.label),
					tone: gauge.percent >= 90 ? "error" : gauge.percent >= 70 ? "warning" : "success",
					max: { w: "30ch" },
				});
			const first = jsx("row", { gap: "md", align: "center", children: [bar, jsx("text", { spans: tsp(figures), wrap: "none" })].filter(Boolean) });
			return others.length ? [first, jsx("text", { spans: tsp(others), wrap: "none" })] : [first];
		};
		showWidget(ctx, "statusline", JSON.stringify([gauge, figures, others]), build);
	});
}

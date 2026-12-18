/**
 * The status line in a plain terminal: colored hook-status lines under omp's status bar.
 * `statusline-tern.ts` draws the same parts in Tern's native interface; see
 * `lib/statusline-core.ts` for what each part shows.
 *
 * omp strips colors from statuses inside the bar's `status` segment and keeps them only on the
 * hook-status lines below the bar, so this needs `statusLine.showHookStatus: true` and no
 * `status` in `statusLine.leftSegments`/`rightSegments`.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { nativeRendering } from "@oh-my-pi/pi-tui";
import { installStatusline, joinSpans, PART_SEP } from "./lib/statusline-core.ts";

export default function (pi: ExtensionAPI) {
	installStatusline(pi, "Status line: path, context, remaining quota", () => !nativeRendering(), (ctx, parts) => {
		const [main, others] = (parts ? [joinSpans([parts.path, parts.context, parts.quota], PART_SEP), parts.others] : [[], []]).map(
			spans => spans.map(s => ctx.ui.theme.fg(s.c, s.t)).join(""),
		);
		ctx.ui.setStatus("statusline", main || undefined);
		// omp draws each status key on its own line, sorted by key, so this line sits under the first.
		ctx.ui.setStatus("statusline-others", others || undefined);
	});
}

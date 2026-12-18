/**
 * The status line in Tern's native interface: context, cache and the current model's quota on
 * one line, the other providers' quota on the next, as a colored widget under the composer.
 * Tern's own composer row shows the model, token rate and folder, so the path is left out.
 * `statusline.ts` draws the plain-terminal version; see `lib/statusline-core.ts` for each part.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { installStatusline, joinSpans, PART_SEP } from "./lib/statusline-core.ts";
import { isTernNative } from "./lib/tern-env.ts";
import { setSpanWidget } from "./lib/tern-widget.ts";

export default function (pi: ExtensionAPI) {
	if (!isTernNative()) return;
	installStatusline(pi, "Status line for Tern: context, remaining quota", (ctx, parts) => {
		setSpanWidget(ctx, "statusline", [joinSpans([parts.context, parts.quota], PART_SEP), parts.others]);
	});
}

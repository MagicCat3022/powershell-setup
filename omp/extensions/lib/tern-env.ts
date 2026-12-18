/**
 * Whether omp draws its native interface in Tern for this process. Mirrors omp's own check
 * (`#tspBlocker` in pi-tui's terminal input, with its multiplexer session markers): a Tern pane,
 * without `PI_TUI_NATIVE=0`, `TERN_TSP=0`, or a multiplexer between omp and Tern. A tmux session
 * counts as text mode even when its `@tern-tsp` option passes the native interface through.
 */
export function isTernNative(env: NodeJS.ProcessEnv = process.env): boolean {
	if (env.PI_TUI_NATIVE === "0" || env.TERN_TSP === "0" || env.TMUX) return false;
	if (env.PI_TUI_NATIVE === "1") return true;
	if (env.TERM_PROGRAM?.toLowerCase() !== "tern") return false;
	const herdr = env.HERDR_ENV === "1" || env.HERDR_PANE_ID || env.HERDR_TAB_ID || env.HERDR_WORKSPACE_ID;
	const cmux = env.CMUX_WORKSPACE_ID || env.CMUX_SURFACE_ID || env.CMUX_REMOTE_TRANSPORT;
	const wmux = env.WMUX === "1" || env.WMUX_SURFACE_ID;
	return !(herdr || env.STY || env.ZELLIJ || cmux || wmux);
}

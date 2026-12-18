// Resolves omp's pi-tui to the stubs in ./stubs, which node has no package for. Import this module
// first, then import the extensions dynamically: static imports resolve before this module runs.
import { registerHooks } from "node:module";

const stubs: Record<string, string> = {
	"@oh-my-pi/pi-tui": new URL("./stubs/pi-tui.ts", import.meta.url).href,
	"@oh-my-pi/pi-tui/jsx-runtime": new URL("./stubs/pi-tui-jsx-runtime.ts", import.meta.url).href,
};

registerHooks({
	resolve: (specifier, context, next) =>
		specifier in stubs ? { url: stubs[specifier], shortCircuit: true } : next(specifier, context),
});

// omp's pi-tui for checks under node: `setNative` stands in for Tern's native interface starting.
let native = false;

export const nativeRendering = (): boolean => native;

export function setNative(value: boolean): void {
	native = value;
}

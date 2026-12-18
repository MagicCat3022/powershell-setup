// pi-tui's JSX factory for checks under node: a node is its kind and props, so a check can read the spans.
export const jsx = (type: string, props: Record<string, unknown>, key?: string) => ({ type, props, key });

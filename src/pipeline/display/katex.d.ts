declare module "katex" {
  interface RenderOptions {
    output?: "html" | "mathml" | "htmlAndMathml";
    displayMode?: boolean;
    throwOnError?: boolean;
  }
  const katex: { renderToString(latex: string, options?: RenderOptions): string };
  export default katex;
}

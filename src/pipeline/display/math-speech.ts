import katex from "katex";
import engine from "speech-rule-engine";

await engine.setupEngine({ domain: "clearspeak", locale: "en", modality: "speech" });
await engine.engineReady();

const ANNOTATION = /<annotation[\s\S]*?<\/annotation>/g;
const SEMANTICS_TAG = /<\/?semantics>/g;
const MATH_ELEMENT = /<math[\s\S]*<\/math>/;

function latexToMathml(latex: string): string {
  const rendered = katex.renderToString(latex, { output: "mathml", throwOnError: true });
  const math = MATH_ELEMENT.exec(rendered)?.[0];
  if (!math) throw new Error(`latexToMathml: KaTeX produced no math element for "${latex}"`);
  return math.replace(ANNOTATION, "").replace(SEMANTICS_TAG, "");
}

export function spokenMath(latex: string): string {
  const speech = engine.toSpeech(latexToMathml(latex)).trim();
  if (!speech) throw new Error(`spokenMath: no spoken form for "${latex}"`);
  return speech;
}

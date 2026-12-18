import rewritePattern from "regexpu-core";

export function unicodePattern(pattern: RegExp): RegExp {
  return new RegExp(
    rewritePattern(pattern.source, pattern.flags, { unicodePropertyEscapes: "transform" }),
    pattern.flags,
  );
}

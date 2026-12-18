import type { CodeCheck, CodeFiles } from "../../../contracts/course/question-forms.ts";

const PAGE_CHECK_FUNCTION = "__pageCheck";

export const PRACTICE_BASE_STYLE =
  "body{font-family:system-ui,sans-serif;margin:12px;color:#111;background:#fff}";

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/u;

type Found = Readonly<Record<string, unknown>>;

function pageCheck(check: CodeCheck, found: Found): boolean {
  const squash = (text: unknown) => String(text).replace(/\s+/g, " ").trim().toLowerCase();
  const styleOf = (property: string, value: string) => {
    const probe = document.createElement("span");
    probe.style.setProperty(property, value);
    document.body.appendChild(probe);
    const computed = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return computed;
  };
  try {
    if (check.kind === "count")
      return document.querySelectorAll(check.selector).length === check.expect;
    if (check.kind === "style") {
      const element = document.querySelector(check.selector);
      return (
        element !== null &&
        getComputedStyle(element).getPropertyValue(check.property) ===
          styleOf(check.property, check.expect)
      );
    }
    if (check.kind === "text") {
      const holder =
        check.selector === undefined ? document.body : document.querySelector(check.selector);
      return holder !== null && squash(holder.textContent).includes(squash(check.expect));
    }
    const target = found[check.fn];
    return (
      typeof target === "function" &&
      JSON.stringify(Reflect.apply(target, undefined, check.args)) === JSON.stringify(check.expect)
    );
  } catch {
    return false;
  }
}

function functionNames(checks: readonly CodeCheck[]): string[] {
  return [
    ...new Set(
      checks.flatMap((check) =>
        check.kind === "returns" && IDENTIFIER.test(check.fn) ? [check.fn] : [],
      ),
    ),
  ];
}

function checkerScript(checks: readonly CodeCheck[]): string {
  const grab = functionNames(checks)
    .map((name) => `${JSON.stringify(name)}: typeof ${name} === "function" ? ${name} : undefined`)
    .join(", ");
  const data = JSON.stringify(checks).replace(/</g, "\\u003c");
  return [
    "<script>(function () {",
    `var checks = ${data};`,
    `var pageCheck = ${pageCheck.toString()};`,
    `globalThis.${PAGE_CHECK_FUNCTION} = function (index) { return pageCheck(checks[index], { ${grab} }); };`,
    "document.currentScript.remove();",
    "})();</script>",
  ].join("\n");
}

export interface PageCheckRequest {
  readonly origin: "pipeline";
  readonly code: { readonly html: string; readonly css: string; readonly javascript: string };
  readonly checks: readonly {
    readonly kind: "returns";
    readonly function: string;
    readonly args: readonly number[];
    readonly equals: true;
  }[];
}

export function pageCheckRequest(code: CodeFiles, checks: readonly CodeCheck[]): PageCheckRequest {
  return {
    origin: "pipeline",
    code: {
      html: `${checkerScript(checks)}${code.html ?? ""}`,
      css: `${PRACTICE_BASE_STYLE}${code.css ?? ""}`,
      javascript: code.js ?? "",
    },
    checks: checks.map((_, index) => ({
      kind: "returns",
      function: PAGE_CHECK_FUNCTION,
      args: [index],
      equals: true,
    })),
  };
}

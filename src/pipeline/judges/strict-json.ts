export function parseStrictJson(raw: string, label: string): unknown {
  const fence = "`".repeat(3);
  let body = raw.trim();
  if (body.startsWith(fence)) {
    body = body.slice(fence.length);
    if (body.slice(0, 4).toLowerCase() === "json") body = body.slice(4);
  }
  if (body.endsWith(fence)) body = body.slice(0, -fence.length);
  try {
    return JSON.parse(body.trim());
  } catch (cause) {
    throw new Error(
      `JSON parser received unparseable output from ${label}: ${raw.substring(0, 200)}`,
      { cause },
    );
  }
}

import { createHash } from "node:crypto";
import { isJsonObject } from "../../framework/json-object.ts";
import { isToolRequest, type ModelRequest } from "./types.ts";

const wrappedBlock =
  /(The text between <(untrusted-[0-9a-f]{24})> and <\/\2> is [^\n]+\n<\2>\n)([\s\S]*?)\n<\/\2>/g;

function withoutBoundaries(text: string): string {
  return text.replace(
    wrappedBlock,
    (_block, header: string, boundary: string, content: string) =>
      `${header.replaceAll(boundary, "untrusted-boundary")}${content}\n</untrusted-boundary>`,
  );
}

function sortedKeys(value: unknown): unknown {
  if (!isJsonObject(value)) return Array.isArray(value) ? value.map(sortedKeys) : value;
  const fields = Object.keys(value).sort();
  return Object.fromEntries(fields.map((key) => [key, sortedKeys(value[key])]));
}

export function requestKey(request: ModelRequest): string {
  const whatTheModelSees = {
    model: request.model,
    system: withoutBoundaries(request.system),
    user: withoutBoundaries(request.user),
    maxTokens: request.maxTokens,
    thinking: request.thinking ?? null,
    tool: isToolRequest(request) ? request.tool : null,
    ...(request.webSearch === undefined ? {} : { webSearch: request.webSearch }),
    ...(request.images === undefined
      ? {}
      : {
          images: request.images.map((image) => [
            image.mediaType,
            createHash("sha256").update(image.data).digest("hex"),
          ]),
        }),
  };
  return createHash("sha256")
    .update(JSON.stringify(sortedKeys(whatTheModelSees)))
    .digest("hex");
}

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { promptDirectory, readPrompt } from "../llm/prompt-file.ts";
import { sha256 } from "../run/inputs-hash.ts";

const components = ["writing", "topic-types", "review", "editor"];

export function templateRevision(): string {
  const files = components.flatMap((section) =>
    readdirSync(join(promptDirectory, section))
      .filter((filename) => filename.endsWith(".md"))
      .map((filename) => `${section}/${filename}`),
  );
  const contents = files.sort().map((path) => [path, readPrompt(path)]);
  return sha256(JSON.stringify(contents));
}

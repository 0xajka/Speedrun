import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  type PrerequisiteMode,
  prerequisiteMode,
} from "../../src/pipeline/goal/depth/prerequisites.ts";
import { readJsonFile } from "../../src/pipeline/run/json-file.ts";

const metadata = z.object({ prerequisites: prerequisiteMode.optional() });

export function prerequisitePolicy(explicit?: string, recordings?: string): PrerequisiteMode {
  if (explicit !== undefined) {
    const mode = prerequisiteMode.safeParse(explicit);
    if (!mode.success) throw new Error("--prerequisites expects teach or assume");
    return mode.data;
  }
  if (!recordings) return "teach";
  const path = join(recordings, "recording.json");
  if (!existsSync(path)) return "assume";
  return metadata.parse(readJsonFile(path)).prerequisites ?? "assume";
}

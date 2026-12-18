import type { ScriptFormat } from "../config.ts";
import type { CellKind } from "../course/types.ts";
import type { Draft } from "../gates/types.ts";
import { type Company, companyOf } from "../judges/company.ts";
import { type Effort, writeDraft } from "../llm/writer.ts";
import type { ModelRunner } from "../model/types.ts";
import { withDossier } from "./dossier.ts";
import { revisePassage, type Tier1Verdict } from "./editor.ts";
import type { CellPorts, Take } from "./types.ts";

type ParseDraft = (raw: string) => Draft;

interface Answered {
  runner: ModelRunner;
  company(role: string): Company;
}

function answered(llm: ModelRunner): Answered {
  const seen = { model: "" };
  return {
    runner: async (request) => {
      const response = await llm(request);
      seen.model = response.model;
      return response;
    },
    company: (role) => companyOf(seen.model, role),
  };
}

interface GenerateOptions {
  format?: ScriptFormat;
  prompt: { system: string; user: string };
  label: string;
  parseDraft: ParseDraft;
  effort?: Effort;
}

export function makeGenerate(llm: ModelRunner, options: GenerateOptions): CellPorts["generate"] {
  return async (dossier, model) => {
    const call = answered(llm);
    const raw = await writeDraft(call.runner, {
      agent: "scriptWriter",
      system: options.prompt.system,
      user: withDossier(options.prompt.user, dossier, options.format),
      model,
      label: dossier === null ? `${options.label} generate` : `${options.label} regen`,
      ...(options.effort ? { effort: options.effort } : {}),
    });
    return { raw, draft: options.parseDraft(raw), madeBy: call.company("script writer") };
  };
}

interface EditOptions {
  format?: ScriptFormat;
  grounded?: boolean;
  model: string;
  kind: CellKind;
  cap: number;
  term: string;
  parseDraft: ParseDraft;
  tier1Check?: (raw: string) => Tier1Verdict;
}

export function makeEdit(llm: ModelRunner, options: EditOptions): CellPorts["edit"] {
  return async (take, fixes): Promise<Take> => {
    const call = answered(llm);
    const edited = await revisePassage(call.runner, { ...options, raw: take.raw, fixes });
    return {
      raw: edited,
      draft: options.parseDraft(edited),
      madeBy: call.company("surgical editor"),
    };
  };
}

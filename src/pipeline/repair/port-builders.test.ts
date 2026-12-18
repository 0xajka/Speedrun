import { describe, expect, it } from "vitest";
import { queuedLlm } from "../llm/fake-llm.ts";
import { MODEL_CHOICE } from "../models.ts";
import { makeEdit, makeGenerate } from "./port-builders.ts";

const WRITER = MODEL_CHOICE.scriptWriter.model;
const OTHER_WRITER = MODEL_CHOICE.scriptAccuracyJudge.model;

const parseDraft = (raw: string) => ({
  script: raw.replace(/\n<!--.*-->$/, ""),
  examples: [],
  validCaseList: raw.includes("<!-- lea-cases"),
  wordCount: 2,
});

describe("port builders", () => {
  it("generates a fresh draft and appends the regen dossier to the writer prompt", async () => {
    const { llm, requests } = queuedLlm(["Draft one.", "Draft two."]);
    const generate = makeGenerate(llm, {
      prompt: { system: "SYS", user: "USER" },
      label: "E::ion",
      parseDraft,
    });
    expect(await generate(null, WRITER)).toMatchObject({
      draft: { script: "Draft one." },
      madeBy: "anthropic",
    });
    expect((await generate("PREVIOUS ATTEMPT FAILED", OTHER_WRITER)).madeBy).toBe("openai");
    expect(requests.map((request) => request.model)).toEqual([WRITER, OTHER_WRITER]);
    expect(requests[0]?.user).toBe("USER");
    expect(requests[1]?.user).toMatch(
      /USER[\s\S]+<untrusted-[a-f0-9]+>\nPREVIOUS ATTEMPT FAILED\n<\/untrusted-/,
    );
    expect(requests[1]?.thinking).toEqual({ effort: "high" });
  });

  it("records the company that answered, not the one asked", async () => {
    const { llm } = queuedLlm([{ text: "Draft.", model: "claude-opus-5-5" }]);
    const generate = makeGenerate(llm, {
      prompt: { system: "SYS", user: "USER" },
      label: "E::ion",
      parseDraft,
    });
    expect((await generate(null, OTHER_WRITER)).madeBy).toBe("anthropic");
  });

  it("appends the short-video dossier verbatim only on a fresh draft", async () => {
    const { llm, requests } = queuedLlm(["Draft one.", "Draft two."]);
    const generate = makeGenerate(llm, {
      format: "short-video",
      prompt: { system: "SYS", user: "USER" },
      label: "E::ion",
      parseDraft,
    });
    await generate(null, WRITER);
    const dossier = "PREVIOUS ATTEMPT FAILED (regen 1/2).\n- length: too long";
    await generate(dossier, WRITER);
    const request = {
      agent: "scriptWriter",
      model: WRITER,
      system: "SYS",
      maxTokens: 16000,
      thinking: { effort: "high" },
      cacheSystem: true,
    };
    expect(requests).toEqual([
      { ...request, user: "USER", label: "E::ion generate" },
      { ...request, user: `USER\n\n${dossier}`, label: "E::ion regen" },
    ]);
  });

  it("sends the raw short-video script, marker and ordered fixes, then checks the revised length", async () => {
    const marker = '<!-- lea-cases {"examples": []} -->';
    const raw = `Old.\n${marker}`;
    const revised = `Revised.\n${marker}`;
    const final = `Final.\n${marker}`;
    const { llm, requests } = queuedLlm([
      revised,
      { text: `\`\`\`\n${final}\n\`\`\``, model: OTHER_WRITER },
    ]);
    const model = MODEL_CHOICE.surgicalEditor.model;
    const edit = makeEdit(llm, {
      format: "short-video",
      model,
      kind: "topic",
      cap: 100,
      term: "ion",
      parseDraft,
      tier1Check: (text) => ({
        wordCount: text === revised ? 170 : 90,
        ceiling: 150,
        fixDirective: "- Cut repetition.",
      }),
    });
    const result = await edit({ raw, draft: parseDraft(raw), madeBy: "anthropic" }, [
      "fix A",
      "fix B",
    ]);
    expect(result).toEqual({ raw: final, draft: parseDraft(final), madeBy: "openai" });
    const request = {
      agent: "surgicalEditor",
      model,
      label: "surgical edit",
      system: expect.stringMatching(/^Revise a short review narration/),
      cacheSystem: true,
      maxTokens: 1200,
    };
    expect(requests).toEqual([
      {
        ...request,
        user: `SCRIPT:\n${raw}\n\nMake only these edits. Limit speech to 100 words and reconcile the case list.\n- fix A\n- fix B`,
      },
      {
        ...request,
        user: `Subject: ion
Counted 170 words. Remove at least 20 to meet the limit of 150.
Shorter is acceptable. Remove repeated ideas first. Retain the definition, demonstrated reasoning, opening and conclusion.
- Cut repetition.

Revise this version:
${revised}`,
      },
    ]);
  });

  it("edits through the surgical editor and parses the result", async () => {
    const { llm, requests } = queuedLlm(['Edited.\n<!-- lea-cases {"examples": []} -->']);
    const edit = makeEdit(llm, {
      model: MODEL_CHOICE.surgicalEditor.model,
      kind: "topic",
      cap: 100,
      term: "ion",
      parseDraft,
    });
    const result = await edit({ raw: "Old.", draft: parseDraft("Old."), madeBy: "anthropic" }, [
      "fix it",
    ]);
    expect(result).toMatchObject({
      draft: { script: "Edited.", validCaseList: true },
      madeBy: "anthropic",
    });
    expect(requests[0]?.user).toMatch(/SCRIPT:[\s\S]+\nOld\.\n<\/untrusted-/);
  });
});

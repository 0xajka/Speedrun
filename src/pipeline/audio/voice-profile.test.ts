import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sseData } from "./sse.ts";
import { asVoiceProfile, loadVoiceProfile } from "./voice-profile.ts";

function streamOf(parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

describe("sseData", () => {
  it("yields data lines across chunk boundaries and ignores other lines", async () => {
    const out: string[] = [];
    for await (const data of sseData(streamOf(["event: x\nda", 'ta: {"a":1}\n\ndata: tail'])))
      out.push(data);
    expect(out).toEqual(['{"a":1}', "tail"]);
  });
});

describe("voice profile", () => {
  it("uses a local speaker only when there is no explicit profile", () => {
    const path = fileURLToPath(new URL("../../../data/cartesia-voice.json", import.meta.url));
    const speaker = (id: string) => Object.fromEntries([["CARTESIA_VOICE_ID", id]]);
    const options = speaker("   local-narrator  ");
    const standard = loadVoiceProfile(undefined, {});
    expect(standard.voiceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(loadVoiceProfile(undefined, options)).toEqual({
      ...standard,
      voiceId: "local-narrator",
    });
    expect(loadVoiceProfile(path, options)).toEqual(standard);
    expect(loadVoiceProfile(undefined, speaker(" "))).toEqual(standard);
  });

  it("loads the committed profile and applies env overrides", () => {
    expect(loadVoiceProfile(undefined, {})).toMatchObject({
      modelId: "sonic-3.6",
      emotion: "excited",
    });
    expect(
      loadVoiceProfile(
        undefined,
        Object.fromEntries([
          ["CARTESIA_MODEL", "sonic-4"],
          ["CARTESIA_EMOTION", "calm"],
        ]),
      ),
    ).toMatchObject({
      modelId: "sonic-4",
      emotion: "calm",
    });
    expect(
      loadVoiceProfile(undefined, Object.fromEntries([["CARTESIA_EMOTION", " "]])).emotion,
    ).toBe("excited");
    expect(() => asVoiceProfile({ provider: "other" }, "p.json")).toThrow(/p\.json/);
  });
});

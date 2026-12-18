import { describe, expect, it } from "vitest";
import type { VoiceProfile } from "../audio/voice-profile.ts";
import { standInVoice } from "../model/stand-ins/voice.ts";
import { pickSpeech, pickVoice } from "./pick.ts";

const voice: VoiceProfile = {
  provider: "cartesia",
  voiceId: "v1",
  modelId: "sonic-3.6",
  language: "en",
  emotion: "",
};

describe("pickVoice", () => {
  it.each(["subscription-dev", "recorded"] as const)("uses the stand-in voice on %s", (d) => {
    expect(pickVoice(d, voice, "sk-ignored")).toBe(standInVoice);
  });

  it("needs CARTESIA_API_KEY on the gateway and refuses byo", () => {
    expect(() => pickVoice("gateway", voice, undefined)).toThrow(/CARTESIA_API_KEY/);
    expect(typeof pickVoice("gateway", voice, "key")).toBe("function");
    expect(() => pickVoice("byo", voice, "key")).toThrow(/MODEL_DRIVER=byo/);
  });
});

describe("pickSpeech", () => {
  it.each(["subscription-dev", "recorded"] as const)("has no stand-in on %s", (d) => {
    expect(() => pickSpeech(d, "sk-ignored")).toThrow(/no speech-to-text stand-in/);
  });

  it("needs OPENAI_API_KEY on the gateway", () => {
    expect(() => pickSpeech("gateway", undefined)).toThrow(/OPENAI_API_KEY/);
    expect(typeof pickSpeech("gateway", "key")).toBe("function");
  });
});

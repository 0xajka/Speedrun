import { mkdtempDisposableSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { elevenLabsProfile } from "./elevenlabs-live.ts";

it("keeps live credentials in a private voice profile and rejects invalid input without disclosing it", () => {
  const folder = mkdtempDisposableSync(join(tmpdir(), "voice-profile-"));
  try {
    const file = join(folder.path, "elevenlabs.json");
    expect(elevenLabsProfile(file)).toBeNull();
    const value = { apiKey: "private", voiceId: "aBC123456789", maxCharacters: 0 };
    writeFileSync(file, JSON.stringify(value));
    expect(elevenLabsProfile(file)).toEqual(value);
    const link = join(folder.path, "linked");
    symlinkSync(file, link);
    expect(() => elevenLabsProfile(link)).toThrow(/profile file/);
    writeFileSync(file, JSON.stringify({ ...value, maxCharacters: -1 }));
    expect(() => elevenLabsProfile(file)).toThrow(
      /^Invalid ElevenLabs profile\. Check apiKey, voiceId and maxCharacters\.$/,
    );
    writeFileSync(file, "private");
    expect(() => elevenLabsProfile(file)).toThrow(
      /^Invalid ElevenLabs profile\. Check apiKey, voiceId and maxCharacters\.$/,
    );
  } finally {
    folder.remove();
  }
});

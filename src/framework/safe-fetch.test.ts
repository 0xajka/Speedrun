import { expect, it, vi } from "vitest";
import { postElevenLabsSpeech } from "./safe-fetch.ts";

it("posts speech only to the fixed ElevenLabs endpoint without following redirects", async () => {
  const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
  try {
    expect(() => postElevenLabsSpeech("../other/endpoint", {})).toThrow(/voiceId/);
    expect(send).not.toHaveBeenCalled();
    const body = JSON.stringify({ text: "Un átomo" });
    await postElevenLabsSpeech("aBC123456789", { method: "GET", redirect: "follow", body });
    expect(send).toHaveBeenCalledExactlyOnceWith(
      "https://api.elevenlabs.io/v1/text-to-speech/aBC123456789/with-timestamps?output_format=mp3_44100_128",
      { method: "POST", redirect: "error", body },
    );
  } finally {
    send.mockRestore();
  }
});

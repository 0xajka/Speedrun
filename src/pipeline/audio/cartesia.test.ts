import { describe, expect, it, vi } from "vitest";
import { cartesiaBody, createPronunciationDict, type FetchLike, synthesize } from "./cartesia.ts";
import { sseData } from "./sse.ts";
import { asVoiceProfile, loadVoiceProfile } from "./voice-profile.ts";

const voice = {
  provider: "cartesia" as const,
  voiceId: "v1",
  modelId: "sonic-3.6",
  language: "en",
  emotion: "excited",
};

function streamOf(parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

const sse = (events: unknown[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

describe("sseData", () => {
  it("yields data lines across chunk boundaries and ignores other lines", async () => {
    const out: string[] = [];
    for await (const data of sseData(streamOf(["event: x\nda", 'ta: {"a":1}\n\ndata: tail'])))
      out.push(data);
    expect(out).toEqual(['{"a":1}', "tail"]);
  });
});

describe("synthesize", () => {
  it("sends the voice request and collects audio and word times", async () => {
    let sent: RequestInit = {};
    const pcm = Buffer.alloc(44100 * 2);
    const fakeFetch: FetchLike = async (url, init) => {
      expect(url).toBe("https://api.cartesia.ai/tts/sse");
      expect(init.redirect).toBe("error");
      sent = init;
      const body = sse([
        { type: "chunk", data: pcm.subarray(0, 44100).toString("base64") },
        { type: "timestamps", word_timestamps: { words: ["Hi"], start: [0.1], end: [0.4] } },
        { type: "chunk", data: pcm.subarray(44100).toString("base64") },
        { type: "timestamps", word_timestamps: { words: ["there."], start: [0.5], end: [0.9] } },
        { type: "done" },
      ]);
      return new Response(streamOf([body]), { status: 200 });
    };
    const take = await synthesize("Hi there.", voice, "key", fakeFetch);
    expect(take.words).toEqual(["Hi", "there."]);
    expect(take.starts).toEqual([0.1, 0.5]);
    expect(take.durationSec).toBe(1);
    expect(new Headers(sent.headers).get("X-API-Key")).toBe("key");
    expect(JSON.parse(String(sent.body))).toMatchObject({
      model_id: "sonic-3.6",
      transcript: "Hi there.",
      add_timestamps: true,
      generation_config: { emotion: "excited" },
    });
  });

  it("returns one private PCM buffer without copying the assembled take again", async () => {
    const pcm = Buffer.alloc(Buffer.poolSize * 2, "audio");
    const body = sse([
      { type: "chunk", data: pcm.subarray(0, 123).toString("base64") },
      { type: "chunk", data: pcm.subarray(123).toString("base64") },
    ]);
    const response = new Response(streamOf([body]));
    const assembled = vi.spyOn(Buffer, "concat");
    try {
      const take = await synthesize("hello", voice, "key", async () => response);
      expect(take.pcm.constructor).toBe(Uint8Array);
      expect(Buffer.compare(take.pcm, pcm)).toBe(0);
      expect(take.pcm.buffer.byteLength).toBe(pcm.length);
      for (const result of assembled.mock.results) {
        if (result.type === "return" && result.value.byteLength === pcm.length)
          expect(result.value.buffer === take.pcm.buffer).toBe(true);
      }
    } finally {
      assembled.mockRestore();
    }
  });

  it("does not expose the shared buffer pool for tiny chunks", async () => {
    const body = sse([{ type: "chunk", data: "AQIDBA==" }]);
    const take = await synthesize("x", voice, "key", async () => new Response(streamOf([body])));
    expect(take.pcm).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(take.pcm.buffer.byteLength).toBe(4);
  });

  it("throws on an HTTP error or a stream error event", async () => {
    const bad: FetchLike = async () => new Response("nope", { status: 401 });
    await expect(synthesize("x", voice, "key", bad)).rejects.toThrow(/returned 401: nope/);
    const streamError: FetchLike = async () =>
      new Response(streamOf([sse([{ type: "error", error: "quota" }])]), { status: 200 });
    await expect(synthesize("x", voice, "key", streamError)).rejects.toThrow(/stream error/);
  });
});

describe("voice profile", () => {
  it("omits generation_config without an emotion", () => {
    expect(cartesiaBody("x", { ...voice, emotion: "" })).not.toHaveProperty("generation_config");
  });

  it("loads the committed profile and applies env overrides", () => {
    expect(loadVoiceProfile(undefined, {})).toMatchObject({
      modelId: "sonic-3.6",
      emotion: "excited",
    });
    expect(
      loadVoiceProfile(undefined, { CARTESIA_MODEL: "sonic-4", CARTESIA_EMOTION: "calm" }),
    ).toMatchObject({
      modelId: "sonic-4",
      emotion: "calm",
    });
    expect(loadVoiceProfile(undefined, { CARTESIA_EMOTION: " " }).emotion).toBe("excited");
    expect(() => asVoiceProfile({ provider: "other" }, "p.json")).toThrow(/p\.json/);
  });
});

const baseVoice = { ...voice, emotion: "" };

describe("the voice request", () => {
  it("sends spoken text with normalization off and the course's dictionary id", () => {
    const body = cartesiaBody("In fourteen ninety-two", {
      ...baseVoice,
      pronunciationDictId: "pdict_1",
    });
    expect(body).toMatchObject({
      model_id: "sonic-3.6",
      transcript: "In fourteen ninety-two",
      normalization: "off",
      pronunciation_dict_id: "pdict_1",
    });
  });

  it("omits the dictionary id when the course has none, and still turns normalization off", () => {
    const body = cartesiaBody("x", baseVoice);
    expect(body).toHaveProperty("normalization", "off");
    expect(body).not.toHaveProperty("pronunciation_dict_id");
  });

  it("is what goes over the wire", async () => {
    let sent = "";
    const fake: FetchLike = async (_url, init) => {
      sent = String(init.body);
      return new Response("data: {}\n\n", { status: 200 });
    };
    const take = await synthesize("hi", { ...baseVoice, pronunciationDictId: "d" }, "k", fake);
    expect(take.words).toEqual([]);
    expect(JSON.parse(sent)).toMatchObject({ normalization: "off", pronunciation_dict_id: "d" });
  });
});

describe("createPronunciationDict", () => {
  it("posts the items and returns the dictionary id", async () => {
    let body: unknown;
    const fake: FetchLike = async (url, init) => {
      expect(url).toBe("https://api.cartesia.ai/pronunciation-dicts/");
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ id: "pdict_7" }), { status: 200 });
    };
    const id = await createPronunciationDict(
      "n",
      [{ text: "Taíno", pronunciation: "TY-ee-no", caseSensitive: false }],
      "k",
      fake,
    );
    expect(id).toBe("pdict_7");
    expect(body).toEqual({
      name: "n",
      items: [{ text: "Taíno", pronunciation: "TY-ee-no", case_sensitive: false }],
    });
  });
});

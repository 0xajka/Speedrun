import { describe, expect, it } from "vitest";
import { loadSpeaker, VENDOR_NAMES } from "./espeak.ts";

type Methods = Partial<Record<keyof typeof VENDOR_NAMES, unknown>>;

function vendorWith(methods: Methods) {
  const members = Object.fromEntries(
    Object.entries(methods).map(([ours, value]) => [VENDOR_NAMES[ours as keyof Methods], value]),
  );
  class Engine {
    constructor() {
      Object.assign(this, members);
    }
  }
  return Object.fromEntries([
    [VENDOR_NAMES.load, async () => Object.fromEntries([[VENDOR_NAMES.engine, Engine]])],
  ]);
}

const working: Methods = {
  setVoice: () => 0,
  setRate: () => undefined,
  sampleRate: () => 22050,
  synthesize: (_text: string, receive: (samples: unknown) => void) => receive(new Int16Array(2)),
};

describe("loadSpeaker", () => {
  it("loads the installed package and speaks through the repo's own names", async () => {
    const speaker = await loadSpeaker();
    expect(speaker.setVoice("en-us")).toBe(0);
    expect(speaker.sampleRate()).toBeGreaterThan(0);
    const heard: Int16Array[] = [];
    speaker.synthesize("hello", (samples) => heard.push(samples));
    expect(heard.length).toBeGreaterThan(0);
  }, 30_000);

  it("fails at load, naming the vendor function that is missing", async () => {
    const { synthesize: _dropped, ...rest } = working;
    await expect(loadSpeaker(vendorWith(rest))).rejects.toThrow(
      `has no function ${VENDOR_NAMES.synthesize}`,
    );
    await expect(loadSpeaker({})).rejects.toThrow(`has no function ${VENDOR_NAMES.load}`);
  });

  it("converts global word events into zero-based character offsets and seconds", async () => {
    const event = (type: string, character: number, msec: number) => ({
      type,
      [VENDOR_NAMES.textPosition]: character,
      [VENDOR_NAMES.audioPosition]: msec,
    });
    const events = [event("word", 1, 0), event("phoneme", 2, 57), event("word", 6, 425)];
    const speaker = await loadSpeaker(
      vendorWith({
        ...working,
        synthesize: (_text: string, receive: (samples: Int16Array, events: unknown) => void) =>
          receive(new Int16Array(1), events),
      }),
    );
    const heard: number[][] = [];
    const speak = () =>
      speaker.synthesize(
        "Hold two",
        () => undefined,
        (character, seconds) => heard.push([character, seconds]),
      );
    speak();
    expect(heard).toEqual([
      [0, 0],
      [5, 0.425],
    ]);
    events.push(event("word", 6, Number.NaN));
    expect(speak).toThrow(/invalid word timing/);
  });

  it("refuses a vendor answer of the wrong type, naming the function", async () => {
    const speaker = await loadSpeaker(vendorWith({ ...working, sampleRate: () => "fast" }));
    expect(() => speaker.sampleRate()).toThrow(
      `${VENDOR_NAMES.sampleRate} returned a string, not a number`,
    );
    const silent = await loadSpeaker(
      vendorWith({
        ...working,
        synthesize: (_text: string, receive: (samples: unknown) => void) => receive([1]),
      }),
    );
    expect(() => silent.synthesize("x", () => undefined)).toThrow(/other than samples/);
  });
});

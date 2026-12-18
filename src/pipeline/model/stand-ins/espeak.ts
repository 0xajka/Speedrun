import { createRequire } from "node:module";

const PACKAGE = "@echogarden/espeak-ng-emscripten";

export const VENDOR_NAMES = {
  load: "default",
  engine: "eSpeakNGWorker",
  setVoice: "set_voice",
  setRate: "set_rate",
  sampleRate: "get_samplerate",
  synthesize: "synthesize",
  textPosition: "text_position",
  audioPosition: "audio_position",
} as const;
const require = createRequire(import.meta.url);

export interface Speaker {
  setVoice(name: string): number;
  setRate(wordsPerMinute: number): void;
  sampleRate(): number;
  synthesize(
    text: string,
    receive: (samples: Int16Array) => void,
    onWord?: (character: number, seconds: number) => void,
  ): void;
}

interface VendorFunction {
  call(self: unknown, ...args: unknown[]): unknown;
  construct(): unknown;
}

function functionOf(owner: unknown, name: string): VendorFunction {
  const value: unknown =
    typeof owner === "object" && owner !== null ? Reflect.get(owner, name) : undefined;
  if (typeof value !== "function") {
    throw new Error(`loadSpeaker: ${PACKAGE} has no function ${name}`);
  }
  return {
    call: (self, ...args) => Reflect.apply(value, self, args),
    construct: () => Reflect.construct(value, []),
  };
}

function numberFrom(name: string, value: unknown): number {
  if (typeof value !== "number") {
    throw new Error(`loadSpeaker: ${PACKAGE} ${name} returned a ${typeof value}, not a number`);
  }
  return value;
}

function wordTimings(events: unknown, onWord: (character: number, seconds: number) => void) {
  if (!Array.isArray(events)) throw new Error(`loadSpeaker: ${PACKAGE} sent no timing events`);
  const entries: unknown[] = events;
  for (const event of entries) {
    if (!event || typeof event !== "object" || Reflect.get(event, "type") !== "word") continue;
    const { textPosition, audioPosition } = VENDOR_NAMES;
    const position = numberFrom(textPosition, Reflect.get(event, textPosition));
    const time = numberFrom(audioPosition, Reflect.get(event, audioPosition));
    if (!Number.isInteger(position) || position < 1 || !Number.isFinite(time) || time < 0) {
      throw new Error(`loadSpeaker: ${PACKAGE} sent invalid word timing`);
    }
    onWord(position - 1, time / 1000);
  }
}

export async function loadSpeaker(
  vendor: unknown = require("@echogarden/espeak-ng-emscripten"),
): Promise<Speaker> {
  const engine: unknown = await functionOf(vendor, VENDOR_NAMES.load).call(vendor);
  const worker = functionOf(engine, VENDOR_NAMES.engine).construct();
  const call = (name: string) => {
    const method = functionOf(worker, name);
    return (...args: unknown[]): unknown => method.call(worker, ...args);
  };
  const setVoice = call(VENDOR_NAMES.setVoice);
  const setRate = call(VENDOR_NAMES.setRate);
  const sampleRate = call(VENDOR_NAMES.sampleRate);
  const synthesize = call(VENDOR_NAMES.synthesize);
  return {
    setVoice: (name) => numberFrom(VENDOR_NAMES.setVoice, setVoice(name)),
    setRate: (wordsPerMinute) => {
      setRate(wordsPerMinute);
    },
    sampleRate: () => numberFrom(VENDOR_NAMES.sampleRate, sampleRate()),
    synthesize: (text, receive, onWord) => {
      synthesize(text, (samples: unknown, events: unknown) => {
        if (!(samples instanceof Int16Array)) {
          throw new Error(`loadSpeaker: ${PACKAGE} synthesize sent something other than samples`);
        }
        receive(samples);
        if (onWord) wordTimings(events, onWord);
      });
    },
  };
}

import { z } from "zod";

const offset = z.number().int().nonnegative();
const seconds = z.number().nonnegative();

export const spanSchema = z.strictObject({
  displayStart: offset,
  displayEnd: offset,
  spokenStart: offset,
  spokenEnd: offset,
});

export const scriptSentenceSchema = z.strictObject({
  text: z.string().min(1),
  atomIds: z.array(z.uuid()),
});

const EXHIBIT_KINDS = ["formula", "worked", "code", "table"] as const;

export const exhibitSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(EXHIBIT_KINDS),
  atomIds: z.array(z.uuid()),
  notation: z.string().min(1),
  language: z.string().nullable(),
  steps: z.array(z.string()),
  html: z.string().min(1),
  alt: z.string().min(1),
  shownAtWord: offset,
  stepAtWord: z.array(offset),
  shownAtTime: seconds.nullable(),
  stepTimes: z.array(seconds),
});

export const displayTimeSchema = z.strictObject({
  w: z.string().min(1),
  s: seconds,
  e: seconds,
  start: offset,
  end: offset,
});

export type Span = z.infer<typeof spanSchema>;
export type ScriptSentence = z.infer<typeof scriptSentenceSchema>;
export type Exhibit = z.infer<typeof exhibitSchema>;
export type DisplayTime = z.infer<typeof displayTimeSchema>;

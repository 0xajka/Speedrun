import { expect, it } from "vitest";
import { z } from "zod";
import { sceneSchema } from "./scene-schema.ts";

const subject = { label: "Input", icon: "array" };

it("provides a closed diagram vocabulary to the storyteller", () => {
  const schema = z.toJSONSchema(sceneSchema, { target: "draft-7" });
  expect(schema.oneOf).toHaveLength(11);
  expect(sceneSchema.parse({ kind: "concept", subject, detail: "  Start here. " })).toEqual({
    kind: "concept",
    subject,
    detail: "Start here.",
  });
});

it.each([
  { kind: "svg", path: "M0 0" },
  { kind: "concept", subject, detail: "Input", style: "fill:red" },
  { kind: "concept", subject: { ...subject, src: "file:///image" }, detail: "Input" },
  { kind: "concept", subject: { ...subject, icon: "toString" }, detail: "Input" },
  { kind: "flow", title: "Trace", steps: [subject] },
  { kind: "flow", title: "Trace", steps: Array(5).fill(subject) },
  { kind: "cycle", title: "Trace", steps: [subject, subject] },
  { kind: "retrieval", question: "Why?", answer: " ".repeat(25) },
  { kind: "retrieval", question: "Why?", answer: "\u200B\u200C" },
  { kind: "retrieval", question: "Why?", answer: "y".repeat(97) },
  { kind: "retrieval", question: "Why?", answer: "x\u0000" },
  { kind: "retrieval", question: "Why?", answer: "x\ud800" },
  { kind: "retrieval", question: "Why?", answer: "x\u202e" },
])("rejects unsafe or unbounded scene %#", (draft) => {
  expect(sceneSchema.safeParse(draft).success).toBe(false);
});

it.each([-1, 1e10, Infinity, NaN, "1"])("rejects invalid quantity %s", (value) => {
  const items = [
    { label: "A", value },
    { label: "B", value: 1 },
  ];
  expect(
    sceneSchema.safeParse({ kind: "quantities", title: "Areas", unit: "m²", items }).success,
  ).toBe(false);
});

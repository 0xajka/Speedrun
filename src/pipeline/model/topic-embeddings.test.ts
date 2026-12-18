import { expect, it } from "vitest";
import { topicEmbeddings } from "./topic-embeddings.ts";

it("submits distinct texts in order, reuses only exact matches, and starts fresh for each topic", async () => {
  const sent: string[][] = [];
  const embed = async (texts: readonly string[]) => {
    sent.push([...texts]);
    return texts.map((_text, index) => [sent.length, index]);
  };
  const topic = topicEmbeddings(embed);
  expect(await topic(["one", "two", "one"])).toEqual([
    [1, 0],
    [1, 1],
    [1, 0],
  ]);
  expect(await topic(["two", "Two", "one "])).toEqual([
    [1, 1],
    [2, 0],
    [2, 1],
  ]);
  expect(await topic(["one"])).toEqual([[1, 0]]);
  expect(await topicEmbeddings(embed)(["one"])).toEqual([[3, 0]]);
  expect(sent).toEqual([["one", "two"], ["Two", "one "], ["one"]]);
});

it("does not keep failed or incomplete batches", async () => {
  const problem = new Error("offline");
  const sent: string[][] = [];
  const topic = topicEmbeddings(async (texts) => {
    sent.push([...texts]);
    if (sent.length === 1) throw problem;
    if (sent.length === 2) return [[0]];
    return [[1], [2]];
  });
  const texts = ["one", "two"];
  await expect(topic(texts)).rejects.toBe(problem);
  await expect(topic(texts)).rejects.toThrow(/topicEmbeddings/);
  expect(await topic(texts)).toEqual([[1], [2]]);
  expect(sent).toEqual([texts, texts, texts]);
});

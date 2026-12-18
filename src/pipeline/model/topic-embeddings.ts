export type TopicEmbedder = (
  texts: readonly string[],
  legacyBatch?: readonly string[],
) => Promise<number[][]>;

export function topicEmbeddings(embed: TopicEmbedder) {
  const byText = new Map<string, readonly number[]>();
  return async (texts: readonly string[]) => {
    const missing = [...new Set(texts)].filter((text) => !byText.has(text));
    if (missing.length > 0) {
      const vectors = await embed(missing, missing.length === texts.length ? undefined : texts);
      const received = missing.map((text, index) => {
        const vector = vectors[index];
        if (!vector) throw new Error("topicEmbeddings: missing vector");
        return [text, vector] as const;
      });
      for (const [text, vector] of received) byText.set(text, vector);
    }
    return texts.map((text) => byText.get(text) ?? []);
  };
}

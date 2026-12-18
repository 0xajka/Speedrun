import type { ModelRequest } from "../../types.ts";
import { between, fencedBlocks, objectivesIn } from "./prompt-read.ts";
import { pageTopic } from "./web.ts";

const learnerCanFor = (name: string) => `Explain ${name} and name its main parts`;

const topicOf = (name: string) => ({
  name,
  learnerCan: learnerCanFor(name),
  type: "concept",
  inScope: true,
});

export const goalTopics = (request: ModelRequest) => ({
  topics: objectivesIn(between(request.user, "The draft outline:")).map((entry) =>
    topicOf(entry.name),
  ),
});

const PASSAGE_LABEL = /^Passage ([a-z][1-9]\d*) \(/gm;

export function labelledPassages(text: string): { label: string; text: string }[] {
  const blocks = fencedBlocks(text);
  return [...text.matchAll(PASSAGE_LABEL)].flatMap((match) => {
    const body = blocks.find((block) => block.at > match.index);
    return body === undefined ? [] : [{ label: match[1] ?? "", text: body.text }];
  });
}

export const sourceTopics = (request: ModelRequest) => {
  const byTopic = new Map<string, string[]>();
  for (const passage of labelledPassages(between(request.user, "The passages:"))) {
    const name = pageTopic(passage.text);
    if (name !== null) byTopic.set(name, [...(byTopic.get(name) ?? []), passage.label]);
  }
  return {
    topics: [...byTopic].map(([name, evidence]) => ({ ...topicOf(name), evidence })),
  };
};

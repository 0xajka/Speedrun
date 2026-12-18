import type { ModelRequest } from "../../types.ts";

const TOPIC_LINE = /Topic: (.+)$/m;

const topicName = (request: ModelRequest) => TOPIC_LINE.exec(request.user)?.[1]?.trim() ?? "";

export const describeIllustration = (request: ModelRequest) => ({
  description: `Stand-in illustration of ${topicName(request) || "the topic"}, drawn without an image model.`,
});

export const checkImage = (request: ModelRequest) => ({
  claims: [
    { claim: `The picture is about ${topicName(request) || "the topic"}`, supportedBy: ["a1"] },
  ],
  mismatches: [],
  matchesDescription: true,
});

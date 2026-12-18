import { expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS } from "../../pipeline/model/stand-ins/embeddings.ts";
import { GatewayInvalidResponseError } from "./gateway-reply.ts";
import { gatewayEmbedder } from "./gateway-services.ts";

function vector(index: number, size = EMBEDDING_DIMENSIONS) {
  return { index, embedding: Array<number>(size).fill(index + 1) };
}

function embed(data: ReturnType<typeof vector>[]) {
  const usage = Object.fromEntries([["prompt_tokens", 7]]);
  const send = async () => JSON.stringify({ data, usage });
  return gatewayEmbedder(send)(["wheel", "pedal"]);
}

it("orders embeddings by their request positions and keeps the metered usage", async () => {
  const rows = [vector(1), vector(0)];
  await expect(embed(rows)).resolves.toEqual({
    vectors: [vector(0).embedding, vector(1).embedding],
    inputTokens: 7,
  });
});

it.each([
  ["duplicate", [vector(0), vector(0)]],
  ["missing", [vector(1)]],
  ["out of range", [vector(0), vector(2)]],
  ["wrong width", [vector(0), vector(1, 3)]],
] as const)("rejects an invalid vector batch (%s)", async (_, rows) => {
  await expect(embed([...rows])).rejects.toBeInstanceOf(GatewayInvalidResponseError);
});

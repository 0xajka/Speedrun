import { z } from "zod";
import { GATEWAY_ONLY_BY_VENDOR } from "../../pipeline/model/routing.ts";
import { EMBEDDING_DIMENSIONS } from "../../pipeline/model/stand-ins/embeddings.ts";
import type { ImageMaker, MadeImage } from "../../pipeline/model/stand-ins/images.ts";
import { SERVICE_MODELS } from "../../pipeline/models.ts";
import type { MeteredEmbedder } from "../../pipeline/tools/services.ts";
import { GatewayInvalidResponseError } from "./gateway-reply.ts";
import type { GatewaySend } from "./gateway-transport.ts";

function parsed<T>(schema: z.ZodType<T>, body: string, what: string): T {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new GatewayInvalidResponseError(`${what}: non-JSON response`);
  }
  const result = schema.safeParse(json);
  if (!result.success) throw new GatewayInvalidResponseError(`${what}: unexpected reply shape`);
  return result.data;
}

const OPENAI_ONLY = { gateway: { only: [...GATEWAY_ONLY_BY_VENDOR.openai] } };

const PROMPT_TOKENS = "prompt_tokens";
const B64 = "b64_json";

const embeddingsReply = z.object({
  data: z.array(
    z.object({ index: z.number().int().nonnegative(), embedding: z.array(z.number()) }),
  ),
  usage: z.object({ [PROMPT_TOKENS]: z.number().int().nonnegative() }),
});

export function gatewayEmbedder(send: GatewaySend): MeteredEmbedder {
  return async (texts) => {
    const body = await send(
      "/v1/embeddings",
      {
        model: SERVICE_MODELS.embeddings.model,
        input: texts,
        providerOptions: OPENAI_ONLY,
      },
      undefined,
    );
    const reply = parsed(embeddingsReply, body, "embeddings");
    const vectors: number[][] = new Array(texts.length);
    const invalid = () =>
      new GatewayInvalidResponseError(
        `embeddings: expected ${texts.length} vectors of ${EMBEDDING_DIMENSIONS} numbers`,
      );
    if (reply.data.length !== texts.length) throw invalid();
    for (const { index, embedding } of reply.data) {
      if (
        index >= vectors.length ||
        vectors[index] !== undefined ||
        embedding.length !== EMBEDDING_DIMENSIONS
      )
        throw invalid();
      vectors[index] = embedding;
    }
    return { vectors, inputTokens: reply.usage[PROMPT_TOKENS] };
  };
}

const imagesReply = z.object({
  data: z.array(z.object({ [B64]: z.base64() })).length(1),
});

const SIGNATURES: readonly (readonly [MadeImage["mediaType"], readonly number[]])[] = [
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/gif", [0x47, 0x49, 0x46, 0x38]],
];

function pictureType(bytes: Uint8Array): MadeImage["mediaType"] {
  const webp =
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (webp) return "image/webp";
  const known = SIGNATURES.find(([, magic]) => magic.every((byte, at) => bytes[at] === byte));
  if (known === undefined) throw new GatewayInvalidResponseError("images: not a picture");
  return known[0];
}

export function gatewayImageMaker(send: GatewaySend): ImageMaker {
  return async ({ prompt, width, height }) => {
    const body = await send(
      "/v1/images/generations",
      {
        model: SERVICE_MODELS.images.model,
        prompt,
        n: 1,
        size: `${width}x${height}`,
        providerOptions: OPENAI_ONLY,
      },
      undefined,
    );
    const [made] = parsed(imagesReply, body, "images").data;
    if (made === undefined) throw new GatewayInvalidResponseError("images: no picture");
    const bytes = new Uint8Array(Buffer.from(made[B64], "base64"));
    return { mediaType: pictureType(bytes), bytes, width, height };
  };
}

import { z } from "zod";
export const searchHit = z.object({ url: z.string(), title: z.string(), text: z.string() });
export const pageReadRecord = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("page"),
    page: z.object({
      link: z.string(),
      title: z.string().nullable(),
      text: z.string(),
      publishedAt: z.string().nullable(),
    }),
  }),
  z.object({ kind: z.literal("unreadable"), link: z.string(), reason: z.string() }),
]);

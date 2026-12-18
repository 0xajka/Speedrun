import { z } from "zod";

export const MAX_QUERY_LENGTH = 256;

const contactOrIdentifier =
  /@|\b\d{3}-\d{2}-\d{4}\b|\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/iu;

const phoneNumber =
  /(?:\(\d{3}\)|\b\d{3})[- .]?\d{3}[- .]?\d{4}\b|(?<![\p{L}\p{N}])\+\d(?:[- .()]?\d){6,14}\b/u;

export const searchQuery = z
  .string()
  .min(1)
  .max(MAX_QUERY_LENGTH)
  .refine(
    (query) =>
      !/[\p{C}]/u.test(query) &&
      !/\b[a-z][a-z\d+.-]*:\/\//iu.test(query.normalize("NFKC")) &&
      !contactOrIdentifier.test(query.normalize("NFKC")) &&
      !phoneNumber.test(query.normalize("NFKC")) &&
      query.trim().length > 0,
    "a search query needs short public subject terms without contact details or personal identifiers",
  );

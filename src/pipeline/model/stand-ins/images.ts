import { escapeMarkup } from "../../display/escape-markup.ts";
import type { RASTER_TYPES } from "../types.ts";

export interface ImageRequest {
  prompt: string;
  width: number;
  height: number;
}

export interface MadeImage {
  mediaType: "image/svg+xml" | (typeof RASTER_TYPES)[number];
  bytes: Uint8Array;
  width: number;
  height: number;
}

export type ImageMaker = (request: ImageRequest) => Promise<MadeImage>;

export const escapeXml = (text: string): string => escapeMarkup(text, "xml");

const PROMPT_SHOWN = 80;

export const standInImageMaker: ImageMaker = async ({ prompt, width, height }) => {
  if (![width, height].every((side) => Number.isInteger(side) && side > 0)) {
    throw new Error(
      `standInImageMaker: width and height must be positive integers, got ${width}x${height}`,
    );
  }
  const shown = escapeXml(prompt.slice(0, PROMPT_SHOWN));
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<title>${escapeXml(prompt)}</title>`,
    `<rect width="100%" height="100%" fill="#e5e7eb"/>`,
    `<text x="50%" y="50%" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#374151">placeholder: ${shown}</text>`,
    "</svg>",
  ].join("");
  return { mediaType: "image/svg+xml", bytes: new TextEncoder().encode(svg), width, height };
};

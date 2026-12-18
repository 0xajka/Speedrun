import { expect, it } from "vitest";
import { captureWeb, parseWebRecording, recordedWeb, serializeWebRecording } from "./web.ts";

const link = "https://example.edu/source";
const pages = (text: string, title: string | null = null) => ({
  [link]: { kind: "page", page: { link, title, publishedAt: null, text } },
});

it.each([
  ["<article>Gavi</article>", "Gavi"],
  ["<p>Subtract 3: 2x = 8.</p>", "Subtract 3: 2x = 8."],
  ["<span>1492</span>", "1492"],
  ["A<!-- note -->B", "AB"],
  ["i<n && x>0", "i<n && x>0"],
  ["Array<T>", "Array<T>"],
  ["5 < 9", "5 < 9"],
  ["東京", "東京"],
  ["x ≤ y", "x ≤ y"],
])("decodes legacy extracted pages and round-trips current plain text: %s", (input, historic) => {
  const saved = { searches: {}, pages: pages(input) };
  const plain = parseWebRecording(JSON.stringify(saved)).pages.get(link);
  expect(plain?.kind === "page" && plain.page.text).toBe(input);
  const legacy = parseWebRecording(
    JSON.stringify({ ...saved, pages: pages(input, "Archived HTML page") }),
  ).pages.get(link);
  expect(legacy?.kind === "page" && legacy.page.text).toBe(historic);
  const current = parseWebRecording(JSON.stringify({ ...saved, version: 2 }));
  const decoded = parseWebRecording(serializeWebRecording(current)).pages.get(link);
  expect(decoded?.kind === "page" && decoded.page.text).toBe(input);
});

it("refuses future web recording formats", () => {
  for (const version of [0, 1, 3, -1, "2", {}, []])
    expect(() => parseWebRecording(JSON.stringify({ version, searches: {}, pages: {} }))).toThrow();
});

it("filters recording keys, returned addresses and search hits before capture or replay", async () => {
  const privateLink = "https://books.internal/private";
  const publicPage = {
    kind: "page" as const,
    page: { link, text: "Public text", title: null, publishedAt: null },
  };
  const hidden = { ...publicPage, page: { ...publicPage.page, link: privateLink } };
  const calls: string[] = [];
  const capture = captureWeb(
    async () => [link, privateLink].map((url) => ({ url, title: "Title", text: "" })),
    async (url) => {
      calls.push(url);
      return hidden;
    },
  );
  expect((await capture.search("maths")).map((hit) => hit.url)).toEqual([link]);
  expect((await capture.readPage(privateLink)).kind).toBe("unreadable");
  expect((await capture.readPage(link)).kind).toBe("unreadable");
  expect(calls).toEqual([link]);
  const archived = {
    searches: new Map([
      ["maths", [privateLink, link].map((url) => ({ url, title: "Title", text: "" }))],
    ]),
    pages: new Map([
      [privateLink, publicPage],
      [link, hidden],
    ]),
  };
  const output = serializeWebRecording(archived);
  expect(output).not.toContain(privateLink);
  const replay = recordedWeb(parseWebRecording(output));
  expect((await replay.search("maths")).map((hit) => hit.url)).toEqual([link]);
  expect((await replay.readPage(privateLink)).kind).toBe("unreadable");
  expect((await replay.readPage(link)).kind).toBe("unreadable");
  expect(replay.reads).toEqual([link]);
});

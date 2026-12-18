import { describe, expect, it } from "vitest";
import { standInImageMaker } from "./images.ts";

describe("standInImageMaker", () => {
  it("makes a placeholder of the asked size that names what was asked for", async () => {
    const image = await standInImageMaker({
      prompt: "A river <delta> & its mouth",
      width: 1536,
      height: 1024,
    });
    const svg = new TextDecoder().decode(image.bytes);
    expect(image).toMatchObject({ mediaType: "image/svg+xml", width: 1536, height: 1024 });
    expect(svg).toContain('width="1536" height="1024"');
    expect(svg).toContain("placeholder: A river &lt;delta&gt; &amp; its mouth");
  });

  it("makes the same bytes for the same request", async () => {
    const request = { prompt: "a map", width: 10, height: 10 };
    const [a, b] = await Promise.all([standInImageMaker(request), standInImageMaker(request)]);
    expect(a.bytes).toEqual(b.bytes);
  });

  it("refuses a size that is not a positive whole number", async () => {
    await expect(standInImageMaker({ prompt: "x", width: 0, height: 10 })).rejects.toThrow(/width/);
  });
});

it("preserves the full description when two prompts have the same visible caption", async () => {
  const prompt = "A long shared image description. ".repeat(3);
  const [river, road] = await Promise.all(
    ["river", "road"].map((tail) =>
      standInImageMaker({ width: 80, height: 20, prompt: prompt + tail }),
    ),
  );
  expect(river?.bytes).not.toEqual(road?.bytes);
});

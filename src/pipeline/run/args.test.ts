import { describe, expect, it } from "vitest";
import { parseInjectDrafts, parseRunArgs, splitList } from "./args.ts";

describe("parseRunArgs", () => {
  it("applies the locked defaults", () => {
    const options = parseRunArgs([], "/work");
    expect(options).toMatchObject({
      coursePath: "/work/course.json",
      outDir: "/work/out",
      only: [],
      concurrency: 4,
      live: false,
      force: false,
      skipEscalated: false,
      rerunStale: false,
      finalsOnly: false,
    });
    expect(options.estimateUsd).toBeNull();
    expect(options.injectDrafts.size).toBe(0);
  });

  it("reads every flag", () => {
    const options = parseRunArgs(
      [
        "--course",
        "c.json",
        "--out",
        "/abs/out",
        "--only",
        "A::x, B ,",
        "--concurrency",
        "8",
        "--live",
        "--force",
        "--skip-escalated",
        "--rerun-stale",
        "--estimate-usd",
        "2.5",
        "--finals-only",
        "--inject-draft",
        "A::x=drafts/x.txt",
      ],
      "/work",
    );
    expect(options).toMatchObject({
      coursePath: "/work/c.json",
      outDir: "/abs/out",
      only: ["A::x", "B"],
      concurrency: 8,
      live: true,
      force: true,
      skipEscalated: true,
      rerunStale: true,
      estimateUsd: 2.5,
      finalsOnly: true,
    });
    expect([...options.injectDrafts]).toEqual([["A::x", "/work/drafts/x.txt"]]);
  });

  it.each([
    [["--concurrency", "0"], /--concurrency.*positive integer/],
    [["--concurrency", "1.5"], /--concurrency.*positive integer/],
    [["--max-usd=-1"], /Unknown option/],
    [["--hard-max-usd", "abc"], /Unknown option/],
    [["--estimate-usd=-1"], /--estimate-usd.*positive number/],
    [["--max-rounds", "6"], /Unknown option '--max-rounds'/],
    [["--max-regens", "2"], /Unknown option '--max-regens'/],
    [["--regen-rounds", "4"], /Unknown option '--regen-rounds'/],
    [["--inject-draft", "noequals"], /--inject-draft expects id=file/],
    [["--bogus"], /Unknown option/],
  ])("rejects %j", (argv, message) => {
    expect(() => parseRunArgs(argv, "/work")).toThrow(message);
  });
});

describe("splitList", () => {
  it("drops blanks", () => {
    expect(splitList(" a,,b ,")).toEqual(["a", "b"]);
    expect(splitList(undefined)).toEqual([]);
  });
});

describe("parseInjectDrafts", () => {
  it("keeps everything after the first equals sign as the file", () => {
    expect([...parseInjectDrafts("x=a=b.txt,y=/c.txt", "/w")]).toEqual([
      ["x", "/w/a=b.txt"],
      ["y", "/c.txt"],
    ]);
  });
});

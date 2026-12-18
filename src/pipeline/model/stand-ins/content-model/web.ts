import type { PageReader } from "../../../research/page.ts";
import type { SearchHit, WebSearch } from "../search.ts";

const SITES = ["reference.example.com", "handbook.example.org"] as const;
type Site = (typeof SITES)[number];
const isSite = (host: string): host is Site => SITES.some((site) => site === host);
const TOPIC_PARAM = "topic";

const slugOf = (text: string) =>
  text
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.join("-")
    .slice(0, 60) ?? "topic";

const pageLink = (site: string, topic: string) =>
  `https://${site}/stand-in/${slugOf(topic)}?${TOPIC_PARAM}=${encodeURIComponent(topic)}`;

const OPENERS = {
  "reference.example.com": "This reference entry explains",
  "handbook.example.org": "This handbook chapter walks through",
} as const satisfies Record<Site, string>;

const TOPIC_OPENER = new RegExp(
  `^(?:${Object.values(OPENERS).join("|")}) (.+) for a learner who meets the idea for the first time\\.$`,
  "m",
);

export const pageTopic = (text: string): string | null => TOPIC_OPENER.exec(text)?.[1] ?? null;

const WEB_CODE = /\b(?:html|css)\b/i;
const CODE_SAMPLES = [
  ["HTML", "<h1>My page</h1> <p>Hello there</p>"],
  ["CSS", "p { color: red; }"],
  ["HTML", "<ul> <li>Tea</li> <li>Milk</li> </ul>"],
  ["CSS", "h1 { font-size: 40px; }"],
] as const;

function codeLines(topic: string): string[] {
  if (!WEB_CODE.test(topic)) return [];
  const index = [...topic].reduce((sum, char) => sum + char.charCodeAt(0), 0) % CODE_SAMPLES.length;
  const [language, sample] = CODE_SAMPLES[index] ?? CODE_SAMPLES[0];
  return [`${topic} is written like this in ${language}: ${sample}.`];
}

const WORKED_MATH = /^A worked example in .*\b(?:algebra|equations?|maths?|arithmetic)\b/i;

const workedLines = (topic: string) =>
  WORKED_MATH.test(topic) ? [`${topic} solves 2x + 3 = 11 in two steps: 2x = 8, then x = 4.`] : [];

function standInPageText(site: Site, topic: string): string {
  return [
    `# ${topic}`,
    ...workedLines(topic),
    ...codeLines(topic),
    `${OPENERS[site]} ${topic} for a learner who meets the idea for the first time.`,
    `${topic} has a clear purpose and a small set of parts.`,
    `Each part of ${topic} has one job, and the parts work in a fixed order.`,
    `A common mistake with ${topic} is to copy the steps without their reasons.`,
    `${topic} is easiest to learn on a small example first.`,
    `Experts check their work on ${topic} by explaining each step aloud.`,
    "The best way to remember an idea is to connect it to something already known.",
    "When something goes wrong, the cause is usually a skipped step or a misunderstood part.",
    "Good teachers start with one concrete case before they state the general rule.",
    "Over time a learner moves from following the steps to choosing between them.",
    "With steady practice the whole idea becomes quick, natural and easy to explain.",
    "Short daily practice sessions help a learner keep new ideas fresh in memory.",
  ].join("\n");
}

export const contentSearch: WebSearch = async (query) =>
  SITES.map(
    (site): SearchHit => ({
      url: pageLink(site, query),
      title: `${query} | ${site}`,
      text: standInPageText(site, query).slice(0, 200),
    }),
  );

export const contentReader: PageReader = async (link) => {
  const url = new URL(link);
  const topic = url.searchParams.get(TOPIC_PARAM);
  const site = url.hostname;
  if (topic === null || !isSite(site))
    return { kind: "unreadable", link, reason: "not a stand-in page" };
  return {
    kind: "page",
    page: {
      link,
      title: `${topic} | ${site}`,
      text: standInPageText(site, topic),
      publishedAt: "2025-01-15",
    },
  };
};

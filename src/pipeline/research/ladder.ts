interface TrustRung {
  readonly tier: number | null;
  readonly what: string;
  readonly use: string;
}

const TRUST_LADDER: readonly TrustRung[] = [
  { tier: 0, what: "The user's own uploads", use: "Wins over everything" },
  {
    tier: 1,
    what: "Official frameworks, standards, exam specifications",
    use: "Defines what the course must cover",
  },
  {
    tier: 2,
    what: "Textbooks, open textbooks, university course pages",
    use: "Main source of facts",
  },
  { tier: 3, what: "Reference works, official documentation", use: "Supporting facts" },
  { tier: 4, what: "Reputable explainers", use: "Examples and misconceptions only" },
  {
    tier: null,
    what: "Forums, content farms, machine-written pages",
    use: "Never used for facts",
  },
];

export const ENOUGH_SOURCES = 2;
export const STRONG_TIER = 2;

export const ladderBlock = () =>
  TRUST_LADDER.filter((rung) => rung.tier !== 0)
    .map((rung) => `${rung.tier === null ? "none" : rung.tier}: ${rung.what} (${rung.use})`)
    .join("\n");

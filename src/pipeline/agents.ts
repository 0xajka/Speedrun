export type AgentStage = "1" | "2" | "3" | "4" | "5" | "6" | "runTime" | "afterBuild";

export type Trust = "pipeline" | "owner" | "outside";

export const INPUT_TRUST = {
  "marketplace-listing": "outside",
  "goal-text": "owner",
  "owner-chat": "owner",
  "owner-request": "owner",
  anchors: "outside",
  brief: "pipeline",
  "draft-outline": "pipeline",
  "research-question": "pipeline",
  source: "outside",
  "page-image": "outside",
  transcript: "outside",
  "contents-headings": "outside",
  library: "outside",
  "topic-packet": "outside",
  passages: "outside",
  "stored-passages": "outside",
  atoms: "pipeline",
  "sealed-questions": "pipeline",
  "atom-map": "pipeline",
  outline: "pipeline",
  "topic-prompt": "pipeline",
  script: "pipeline",
  board: "pipeline",
  failures: "pipeline",
  image: "pipeline",
  "question-plan": "pipeline",
  question: "pipeline",
  rubric: "pipeline",
  "learner-answer": "outside",
  "correction-claim": "outside",
} as const satisfies Record<string, Trust>;

export type AgentInput = keyof typeof INPUT_TRUST;

export const TOOL_RETURNS = {
  "exa-search": "outside",
  "read-course": "pipeline",
} as const satisfies Record<string, Trust>;

export type AgentTool = keyof typeof TOOL_RETURNS;

export interface Agent {
  name: string;
  stage: AgentStage;
  reads: readonly AgentInput[];
  tools: readonly AgentTool[];
  output: "record" | "links-only";
}

export const COURSE_AGENTS = {
  classifier: {
    name: "Classifier",
    stage: "1",
    reads: ["goal-text"],
    tools: [],
    output: "record",
  },
  scoper: {
    name: "Scoper",
    stage: "1",
    reads: ["owner-chat", "anchors"],
    tools: [],
    output: "record",
  },
  outliner: {
    name: "Outliner",
    stage: "1",
    reads: ["brief", "anchors"],
    tools: [],
    output: "record",
  },
  researchPlanner: {
    name: "Research planner",
    stage: "2",
    reads: ["brief", "draft-outline"],
    tools: [],
    output: "record",
  },
  searcher: {
    name: "Searcher",
    stage: "2",
    reads: ["research-question"],
    tools: ["exa-search"],
    output: "links-only",
  },
  sourceGrader: {
    name: "Source grader",
    stage: "2",
    reads: ["source"],
    tools: [],
    output: "record",
  },
  pageTranscriber: {
    name: "Page transcriber",
    stage: "2",
    reads: ["page-image"],
    tools: [],
    output: "record",
  },
  pageVerifier: {
    name: "Page verifier",
    stage: "2",
    reads: ["page-image", "transcript"],
    tools: [],
    output: "record",
  },
  sealedSetWriter: {
    name: "Sealed-set writer",
    stage: "2",
    reads: ["contents-headings"],
    tools: [],
    output: "record",
  },
  topicMapper: {
    name: "Topic mapper",
    stage: "3",
    reads: ["brief", "library"],
    tools: [],
    output: "record",
  },
  atomExtractor: {
    name: "Atom extractor",
    stage: "3",
    reads: ["topic-packet"],
    tools: [],
    output: "record",
  },
  atomJudge: {
    name: "Atom judge",
    stage: "3",
    reads: ["atoms", "passages", "page-image"],
    tools: [],
    output: "record",
  },
  kitBuilder: {
    name: "Kit builder",
    stage: "3",
    reads: ["atoms"],
    tools: [],
    output: "record",
  },
  coverageExaminer: {
    name: "Coverage examiner",
    stage: "3",
    reads: ["sealed-questions", "atoms"],
    tools: [],
    output: "record",
  },
  organizer: {
    name: "Organizer",
    stage: "4",
    reads: ["atom-map"],
    tools: [],
    output: "record",
  },
  coherenceReviewer: {
    name: "Coherence reviewer",
    stage: "4",
    reads: ["outline"],
    tools: [],
    output: "record",
  },
  scriptWriter: {
    name: "Script writer",
    stage: "5",
    reads: ["topic-prompt"],
    tools: [],
    output: "record",
  },
  scriptAccuracyJudge: {
    name: "Script judges",
    stage: "5",
    reads: ["script", "board", "atoms"],
    tools: [],
    output: "record",
  },
  scriptJudge: {
    name: "Script judges",
    stage: "5",
    reads: ["script", "board", "atoms"],
    tools: [],
    output: "record",
  },
  surgicalEditor: {
    name: "Surgical editor",
    stage: "5",
    reads: ["script", "failures"],
    tools: [],
    output: "record",
  },
  imageChecker: {
    name: "Image checker",
    stage: "5",
    reads: ["image", "atoms"],
    tools: [],
    output: "record",
  },
  questionWriter: {
    name: "Question writer",
    stage: "6",
    reads: ["question-plan", "atoms"],
    tools: [],
    output: "record",
  },
  questionSolver: {
    name: "Question solver",
    stage: "6",
    reads: ["question", "atoms"],
    tools: [],
    output: "record",
  },
  freeResponseGrader: {
    name: "Free-response grader",
    stage: "runTime",
    reads: ["rubric", "learner-answer"],
    tools: [],
    output: "record",
  },
  editAgent: {
    name: "Edit agent",
    stage: "runTime",
    reads: ["owner-request"],
    tools: ["read-course"],
    output: "record",
  },
  correctionChecker: {
    name: "Correction checker",
    stage: "afterBuild",
    reads: ["correction-claim", "stored-passages"],
    tools: [],
    output: "record",
  },
} as const satisfies Record<string, Agent>;

export const AGENTS = {
  ...COURSE_AGENTS,
  marketplacePolicyJudge: {
    name: "Marketplace policy judge",
    stage: "afterBuild",
    reads: ["marketplace-listing"],
    tools: [],
    output: "record",
  },
} as const satisfies Record<string, Agent>;

export type AgentId = keyof typeof AGENTS;

export const AGENT_LIST: readonly Agent[] = Object.values(AGENTS);

export function readsOutsideText(agent: Agent): boolean {
  return agent.reads.some((input) => INPUT_TRUST[input] === "outside");
}

function seesOutsideText(agent: Agent): boolean {
  return readsOutsideText(agent) || agent.tools.some((tool) => TOOL_RETURNS[tool] === "outside");
}

function isLinkOnlySearch(agent: Agent): boolean {
  return (
    !readsOutsideText(agent) &&
    agent.output === "links-only" &&
    agent.tools.length === 1 &&
    agent.tools[0] === "exa-search"
  );
}

export function toolPermissionViolations(agents: readonly Agent[]): string[] {
  return agents
    .filter((agent) => seesOutsideText(agent) && agent.tools.length > 0)
    .filter((agent) => !isLinkOnlySearch(agent))
    .map((agent) => agent.name);
}

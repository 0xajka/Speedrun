import { isToolRequest, type ModelRequest, type ModelRunner } from "../../types.ts";
import { buildKit, examineCoverage, extractAtoms, judgeAtoms } from "./atoms.ts";
import { solveCodeTask, writeCodeTasks } from "./code-tasks.ts";
import { checkCorrection } from "./corrections.ts";
import { checkImage, describeIllustration } from "./images.ts";
import { judgeScript } from "./judges.ts";
import { packCourse, splitTopic } from "./organize.ts";
import { gradeAnswer, solveQuestion, writeQuestions } from "./questions.ts";
import {
  gradeSource,
  keepResults,
  planResearch,
  writeSealedSet,
  writeSearchQueries,
} from "./research.ts";
import { classifyGoal, draftOutline, fillBrief } from "./scoping.ts";
import { editScript, writeScript } from "./scripts.ts";
import { goalTopics, sourceTopics } from "./topics.ts";
import { transcribePage, verifyPage } from "./uploads.ts";

type Answer = (request: ModelRequest) => unknown;

const ANSWERS: Readonly<Record<string, Answer>> = {
  "classifier:classify_goal": classifyGoal,
  "scoper:course_brief": fillBrief,
  "outliner:draft_outline": draftOutline,
  "researchPlanner:research_plan": planResearch,
  "searcher:queries": writeSearchQueries,
  "searcher:kept_results": keepResults,
  "sourceGrader:grade": gradeSource,
  "sealedSetWriter:sealed": writeSealedSet,
  "topicMapper:goal_topics": goalTopics,
  "topicMapper:source_topics": sourceTopics,
  "topicMapper:consolidated_topics": () => ({ merges: [], drops: [], renames: [] }),
  "atomExtractor:atoms": extractAtoms,
  "atomJudge:verdicts": judgeAtoms,
  "kitBuilder:kit": buildKit,
  "kitBuilder:illustration": describeIllustration,
  "imageChecker:image_check": checkImage,
  "coverageExaminer:coverage": examineCoverage,
  "organizer:soft_links": () => ({ links: [] }),
  "organizer:course_outline": packCourse,
  "organizer:split_topic": splitTopic,
  "coherenceReviewer:coherence_review": () => ({ problems: [] }),
  "scriptWriter:text": writeScript,
  "surgicalEditor:text": editScript,
  "scriptAccuracyJudge:assess_narrated_claims": judgeScript,
  "scriptAccuracyJudge:submit_output_screen": judgeScript,
  "scriptJudge:review_example_choice": judgeScript,
  "scriptJudge:report_element_load": judgeScript,
  "scriptJudge:text": judgeScript,
  "questionWriter:questions": writeQuestions,
  "questionSolver:solve": solveQuestion,
  "questionWriter:code_tasks": writeCodeTasks,
  "questionSolver:solve_code": solveCodeTask,
  "freeResponseGrader:grade_answer": gradeAnswer,
  "correctionChecker:correction_verdict": checkCorrection,
  "pageTranscriber:transcript": transcribePage,
  "pageVerifier:differences": verifyPage,
};

const ZERO_USAGE = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

const callName = (request: ModelRequest) =>
  `${request.agent}:${isToolRequest(request) ? request.tool.name : "text"}`;

export const contentModel: ModelRunner = async (request) => {
  const name = callName(request);
  const answer = ANSWERS[name];
  if (answer === undefined) throw new Error(`contentModel: no stand-in answer for ${name}`);
  const value = answer(request);
  return {
    text: typeof value === "string" ? value : JSON.stringify(value),
    stopReason: "end_turn",
    usage: ZERO_USAGE,
    model: request.model,
  };
};

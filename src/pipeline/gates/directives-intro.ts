import { LOCKED } from "../config.ts";
import { type DirectiveBuilder, offenders } from "./directive-context.ts";

const revise =
  (task: string): DirectiveBuilder =>
  (result) =>
    task + offenders(result);

export const INTRO_DIRECTIVES: Readonly<Record<string, DirectiveBuilder>> = {
  overviewStructure: ({ detail }) =>
    `Restore the overview layout. Give the central idea, the full roster, the distinguishing feature and the synthesis a paragraph apiece. Attach a fifth paragraph only for an assigned correction. ${detail}`,
  overviewRoster: revise(
    "In paragraph two supply one short sentence per missing label, with its meaning. Keep every existing member.",
  ),
  overviewPairLimit: revise(
    "Untangle the list. Use a separate sentence to explain each name. Only a direct comparison can join two names.",
  ),
  overviewAbstraction: revise(
    'Remove illustrations, names of particular cases and dates. Replace any lost meaning with a short gloss. Finish with <!-- lea-cases {"examples": []} -->.',
  ),
  overviewCorrection: revise(
    "Put the required correction after the summary, in a separate paragraph. Identify its subject explicitly and correct the error in at most two sentences.",
  ),
  introOtherLessonTerms: revise(
    "Describe these outside terms using familiar language. Retain this lesson’s name and member labels.",
  ),
  overviewBrevity: revise(
    `Keep all claims. Give one thought at a time in familiar words. Limit a sentence to ${LOCKED.introSentenceMaxWords} words.`,
  ),
  overviewGranularity: revise(
    "Stay at the assigned level of the outline. Remove these narrower types without introducing replacements.",
  ),
};

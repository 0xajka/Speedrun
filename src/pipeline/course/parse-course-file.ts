import { readClosing } from "./closing.ts";
import {
  type FieldReader,
  fieldReader,
  isJsonObject,
  readArray,
  readNullableString,
  readNumber,
  readOptionalString,
  readOptionalStringArray,
  readString,
  readStringArray,
} from "./json-fields.ts";
import { parseKit } from "./parse-kit.ts";
import type {
  CourseExample,
  CourseFile,
  CourseLesson,
  CourseTopic,
  CourseUnit,
  CourseVoicePins,
} from "./types.ts";

const idOf = (value: unknown, fallback: string): string =>
  isJsonObject(value) && typeof value.id === "string" && value.id ? value.id : fallback;

const isBlank = (text: string): boolean => text.trim().length === 0;

function requireText(reader: FieldReader, key: string): string {
  const text = readString(reader, key);
  if (isBlank(text) && key in reader.object)
    reader.problems.push(`${reader.where}: ${key} is empty`);
  return text;
}

function parseGrain(reader: FieldReader): CourseTopic["grain"] {
  const grain = reader.object.grain;
  if (grain === "class" || grain === "standalone") return grain;
  reader.problems.push(`${reader.where}: grain must be "class" or "standalone"`);
  return "standalone";
}

function parseExample(reader: FieldReader): CourseExample | null {
  const value = reader.object.example;
  if (value === undefined || value === null) return null;
  const example = fieldReader(value, `${reader.where}: example`, reader.problems);
  const label = readString(example, "label");
  const why = readString(example, "why");
  if (isBlank(label) || isBlank(why)) {
    reader.problems.push(`${reader.where}: example needs both label and why (or be null)`);
  }
  return { label, why };
}

function parseTopic(value: unknown, where: string, problems: string[]): CourseTopic {
  const reader = fieldReader(value, idOf(value, where), problems);
  const topic: CourseTopic = {
    id: readString(reader, "id"),
    term: requireText(reader, "term"),
    grain: parseGrain(reader),
    parentId: readNullableString(reader, "parentId"),
    definition: requireText(reader, "definition"),
    atoms: readStringArray(reader, "atoms"),
    example: parseExample(reader),
    closing: readClosing(reader),
  };
  const learnerCan = readOptionalString(reader, "learnerCan");
  if (learnerCan?.trim()) topic.learnerCan = learnerCan;
  const alternateNames = readOptionalStringArray(reader, "alternateNames");
  if (alternateNames !== undefined) topic.alternateNames = alternateNames;
  const type = readOptionalString(reader, "type");
  if (type !== undefined) topic.type = type;
  const genusExempt = readOptionalString(reader, "genusExempt");
  if (genusExempt !== undefined) topic.genusExempt = genusExempt;
  const kit = parseKit(reader.object.kit, reader.where, reader.problems);
  if (kit !== null) topic.kit = kit;
  return topic;
}

function parseLesson(value: unknown, where: string, problems: string[]): CourseLesson {
  const id = idOf(value, where);
  const reader = fieldReader(value, id, problems);
  const topics = readArray(reader, "topics").map((topic, index) =>
    parseTopic(topic, `${id} topic ${index + 1}`, problems),
  );
  if (topics.length === 0) problems.push(`${id}: no topics`);
  const lesson: CourseLesson = {
    id: readString(reader, "id"),
    title: readString(reader, "title"),
    statement: requireText(reader, "statement"),
    atoms: readOptionalStringArray(reader, "atoms") ?? [],
    introMisconception: readNullableString(reader, "introMisconception"),
    topics,
  };
  const bigIdea = readOptionalString(reader, "bigIdea");
  if (bigIdea?.trim()) lesson.bigIdea = bigIdea;
  const curriculumExcerpt = readOptionalString(reader, "curriculumExcerpt");
  if (curriculumExcerpt !== undefined) lesson.curriculumExcerpt = curriculumExcerpt;
  const bannedLabels = readOptionalStringArray(reader, "bannedLabels");
  if (bannedLabels !== undefined) lesson.bannedLabels = bannedLabels;
  if (reader.object.review === true) lesson.review = true;
  return lesson;
}

function parseUnit(value: unknown, index: number, problems: string[]): CourseUnit {
  const reader = fieldReader(value, `unit ${index + 1}`, problems);
  return {
    unit: readNumber(reader, "unit"),
    title: readString(reader, "title"),
    lessons: readArray(reader, "lessons").map((lesson, lessonIndex) =>
      parseLesson(lesson, `unit ${index + 1} LESSON ${lessonIndex + 1}`, problems),
    ),
  };
}

function parseVoice(value: unknown, problems: string[]): CourseVoicePins | undefined {
  if (value === undefined) return undefined;
  const reader = fieldReader(value, "course voice", problems);
  return {
    modelId: readString(reader, "modelId"),
    pronunciationDictId: readNullableString(reader, "pronunciationDictId"),
    lexiconHash: readNullableString(reader, "lexiconHash"),
  };
}

export function parseCourseFile(json: unknown, problems: string[]): CourseFile {
  const reader = fieldReader(json, "course", problems);
  const courseName = readString(reader, "courseName");
  const courseCode = readString(reader, "courseCode");
  if (isBlank(courseName)) problems.push("courseName is missing");
  if (isBlank(courseCode)) problems.push("courseCode is missing");
  const units = readArray(reader, "units").map((unit, index) => parseUnit(unit, index, problems));
  if (units.length === 0) problems.push("units is empty");
  const file: CourseFile = { courseName, courseCode, units };
  const subject = readOptionalString(reader, "subject");
  if (subject !== undefined) file.subject = subject;
  const audience = readOptionalString(reader, "audience");
  if (audience !== undefined) file.audience = audience;
  const depth = readOptionalString(reader, "depth");
  if (depth !== undefined) file.depth = depth;
  const voice = parseVoice(reader.object.voice, problems);
  if (voice !== undefined) file.voice = voice;
  return file;
}

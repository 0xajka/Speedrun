import type { Metered } from "../../atoms/deps.ts";
import { buildKit, type Kit } from "../../atoms/kit.ts";
import type { AtomBrief } from "../../atoms/library.ts";
import { allCells } from "../../course/cells.ts";
import { parseCourse } from "../../course/load-course.ts";
import { norm } from "../../course/term-variants.ts";
import { slugOf } from "../../course/topic-id.ts";
import type { ClosingTask, CourseLesson, CourseTopic, TeachingKit } from "../../course/types.ts";
import { exhibitFromNotation } from "../../display/board.ts";
import { courseFileOf } from "../../organize/course-file.ts";
import type { Need, OrganizedCourse } from "../../organize/types.ts";
import { teachingPlanFor } from "../../prompts/assessment/teaching-plan.ts";
import { sha256 } from "../../run/inputs-hash.ts";
import { mapPool } from "../../run/pool.ts";
import type { ClaimIndex } from "./lineage.ts";

function sourceFor(index: ClaimIndex, id: string) {
  const atom = index.get(id);
  if (!atom) throw new Error(`project: no admitted atom ${id}`);
  return atom;
}

type Claim = ReturnType<typeof sourceFor>;

function material(assignments: Kit, atoms: Claim[]) {
  const local = new Map(atoms.map((a) => [a.id, a]));
  const beats = assignments.beats.map(({ atomIds }) =>
    [...new Set(atomIds)].map((id) => sourceFor(local, id)),
  );
  const kit: TeachingKit = {
    beats: assignments.beats.map(({ beat }, i) => ({
      beat,
      statements: (beats[i] ?? [])
        .filter((a) => a.kind !== "misconception")
        .map((a) => a.statement),
    })),
    exhibits: atoms.flatMap(({ id, kind, notation, statement }) =>
      notation && kind !== "misconception"
        ? [{ ...exhibitFromNotation(id, notation), alt: statement }]
        : [],
    ),
    otherNames: [...assignments.otherNames],
    sayAs: assignments.sayAs.map((entry) => ({
      ...entry,
      caseSensitive: entry.form === "spell" || /\p{Lu}{2}/u.test(entry.text),
    })),
    imageKind: assignments.imageKind,
  };
  const [opening = [], practice = [], closing = []] = beats;
  return { atoms, opening, practice, closing, kit };
}

type Material = ReturnType<typeof material>;

function anchor(name: string, { atoms, opening }: Material) {
  const ordered = [...opening, ...atoms];
  const source =
    ordered.find((a) => a.kind === "definition") ??
    ordered.find((a) => a.kind === "fact" || a.kind === "relation" || a.kind === "step");
  if (!source) throw new Error(`project: ${name} lacks a grounded teaching statement`);
  return source.statement;
}

function exampleFor({ atoms, practice, kit }: Material, definition: string) {
  const worked = new Set(kit.exhibits.filter((e) => e.kind === "worked").map((e) => e.id));
  const isExample = (a: Claim) => a.kind === "example";
  const isDetail = (a: Claim) =>
    a.statement !== definition && (a.kind === "fact" || a.kind === "step" || a.kind === "relation");
  const isWorked = (a: Claim) => isDetail(a) && worked.has(a.id);
  const assigned = practice.filter(isExample);
  const notated = practice.filter(
    (a) => isDetail(a) && a.notation && (a.notation.format === "code" || a.kind === "step"),
  );
  const example =
    assigned[0] ??
    practice.find(isWorked) ??
    atoms.find(isExample) ??
    atoms.find(isWorked) ??
    (notated.length === 1 ? notated[0] : null);
  if (!example) return null;
  const details =
    practice.includes(example) && assigned.length <= 1
      ? practice.filter((a) => a !== example && isDetail(a))
      : [];
  const why =
    details.find(isWorked) ?? details.find((a) => a.kind === "relation") ?? details.at(-1);
  return { label: example.statement, why: why?.statement ?? definition };
}

function boundary(
  base: CourseTopic,
  { atoms, closing }: Material,
  needs: readonly Need[],
  courseIds: ReadonlyMap<string, string>,
): ClosingTask {
  for (const a of new Set([...closing, ...atoms])) {
    if (a.kind === "misconception") return { mode: "misrule", mistakenBelief: a.statement };
    if (a.kind === "limit") return { mode: "bound", scopeLimit: a.statement };
    if (base.type !== "concept" || a.kind !== "relation" || !closing.includes(a)) continue;
    const text = ` ${norm(a.statement)} `;
    const partners = needs.filter(
      (n) => n.hard && n.terms.some((term) => text.includes(` ${norm(term)} `)),
    );
    const [partner] = partners;
    if (!partner || partners.length !== 1) continue;
    const compareWith = courseIds.get(partner.needs);
    if (compareWith) return { mode: "contrast", compareWith, decidingProperty: a.statement };
  }
  return { mode: "bound", scopeLimit: base.definition };
}

function recap(lesson: CourseLesson, materials: ReadonlyMap<string, Material>) {
  const members = new Set(lesson.topics.map((t) => t.id));
  const facts = new Set<string>();
  for (const { id, closing, definition, example } of lesson.topics) {
    if (closing.mode === "contrast" && members.has(closing.compareWith)) {
      facts.add(closing.decidingProperty);
      if (members.size === 2) lesson.statement = closing.decidingProperty;
      continue;
    }
    const context = materials
      .get(slugOf(id))
      ?.opening.find(
        (a) =>
          (a.kind === "fact" || a.kind === "relation") &&
          !a.notation &&
          a.statement !== example?.why &&
          a.statement !== definition,
      );
    facts.add(context?.statement ?? definition);
  }
  lesson.atoms = [...facts];
  if (!facts.has(lesson.statement)) lesson.statement = lesson.atoms.join(" ");
}

function prerequisites(organized: OrganizedCourse, topics: ReadonlyMap<string, string>) {
  const priors = new Map<string, string[]>();
  for (const edge of organized.needs) {
    if (!edge.hard) continue;
    const dependent = topics.get(edge.topic);
    const prior = topics.get(edge.needs);
    if (!dependent || !prior) throw new Error("project: unknown prerequisite");
    priors.set(dependent, [...(priors.get(dependent) ?? []), prior]);
  }
  return priors;
}

interface Binding {
  readonly id: string;
  readonly atom: string;
  readonly statement: string;
  readonly role?: "misconception";
}

function lessonMaterial(
  base: CourseTopic,
  entry: Material,
  needs: readonly Need[],
  courseIds: ReadonlyMap<string, string>,
) {
  const definition = anchor(base.term, entry);
  const topic = {
    ...base,
    definition,
    atoms: entry.atoms.filter((a) => a.kind !== "misconception").map((a) => a.statement),
    example: base.type === "concept" ? exampleFor(entry, definition) : null,
    kit: entry.kit,
  };
  topic.closing = boundary(topic, entry, needs, courseIds);
  const selected =
    topic.closing.mode === "misrule"
      ? [...entry.closing, ...entry.atoms].find((a) => a.kind === "misconception")?.id
      : null;
  let fact = 0;
  let correction = 0;
  const bindings = entry.atoms.map(({ id: atom, statement, kind }): Binding => {
    if (kind !== "misconception") return { id: `${base.id}#${++fact}`, atom, statement };
    const suffix = atom === selected ? "" : `-${++correction}`;
    return { id: `${base.id}#misconception${suffix}`, atom, statement, role: "misconception" };
  });
  return { topic, bindings };
}

export async function projectCourse(
  brief: AtomBrief,
  organized: OrganizedCourse,
  index: ClaimIndex,
  meter: Metered,
  shortClips = false,
) {
  const file = courseFileOf(brief.goal, "GOAL", organized);
  if (brief.audience) file.audience = brief.audience;
  if (brief.depth) file.depth = brief.depth;
  const kitById = new Map(
    await mapPool(organized.topics, 4, async (topic) => {
      meter.signal?.throwIfAborted();
      const atoms = topic.atoms.map((a) => sourceFor(index, a.id));
      const kit = await buildKit(topic, atoms, meter);
      return [topic.id, material(kit, atoms)] as const;
    }),
  );
  const courseIds = new Map<string, string>();
  const bindings: Binding[] = [];
  for (const unit of file.units) {
    for (const lesson of unit.lessons) {
      lesson.topics = lesson.topics.map((base) => {
        const key = slugOf(base.id);
        const entry = kitById.get(key);
        if (!entry) throw new Error(`project: missing material for ${base.id}`);
        const assembled = lessonMaterial(
          base,
          entry,
          organized.needs.filter((e) => e.topic === key),
          courseIds,
        );
        bindings.push(...assembled.bindings);
        courseIds.set(key, base.id);
        return assembled.topic;
      });
      recap(lesson, kitById);
    }
  }
  const course = parseCourse(file, "course.json");
  if (shortClips) course.shortClips = true;
  const courseHash = sha256(JSON.stringify(course.file));
  const prior = prerequisites(organized, courseIds);
  const cells = allCells(course).map((cell) => teachingPlanFor(course, cell, prior.get(cell.id)));
  const plans = { format: "teaching-plans-v1", courseHash, cells };
  const lineage = { format: "course-lineage-v1", courseHash, bindings };
  return { file: course.file, lineage, plans };
}

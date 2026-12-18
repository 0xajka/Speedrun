import type { Script } from "../../atoms/fixtures/scripted.ts";
import type { ModelRequest } from "../../model/types.ts";
import { fencedOptions, requestedLabels, sourceLabels } from "./topic.ts";

export interface Behaviour {
  readonly badWriteOnce?: ReadonlySet<string>;
  readonly solverPicks?: (label: string) => string | null;
  readonly basis?: string;
  readonly note?: string;
}

function writerRecord(request: ModelRequest, behaviour: Behaviour, asked: number) {
  const items = requestedLabels(request);
  const word = (label: string) => `topic${label}`;
  return {
    choice: items
      .filter((item) => item.type === "choice")
      .map(({ label }) => {
        const bad = asked === 1 && behaviour.badWriteOnce?.has(label);
        const sources = sourceLabels(request, label);
        return {
          item: label,
          stem: `Which statement about ${word(label)} is supported?`,
          correct: `True claim ${word(label)} alpha`,
          wrong: (sources.length === 0 ? ["order"] : sources).map((source, index) => ({
            text: `Mistaken claim ${word(label)} ${index}`,
            source: bad ? "p999" : source,
            whyWrong: `That confuses ${word(label)} ${index} with the real idea.`,
          })),
          explanation: `The atoms say the true claim, not the other ${word(label)}.`,
        };
      }),
    written: items
      .filter((item) => item.type === "written")
      .map(({ label }) => ({
        item: label,
        stem: `Explain ${word(label)} in your own words.`,
        modelAnswer: "A full answer covering every rubric atom.",
        explanation: "A full answer says each rubric atom.",
      })),
    number: items
      .filter((item) => item.type === "number")
      .map(({ label }) => ({
        item: label,
        stem: "A place has {d} deaths among {p} people. What is the yearly rate?",
        formula: "d / p",
        unit: "",
        tolerance: 0.001,
        variants: [
          { d: 3, p: 12 },
          { d: 5, p: 20 },
          { d: 1, p: 0 },
        ],
        explanation: "Divide deaths by population.",
      })),
  };
}

function solverRecord(request: ModelRequest, behaviour: Behaviour) {
  const lines = fencedOptions(request.user);
  const right = lines.find((line) => /^True claim/.test(line.text));
  const choose = behaviour.solverPicks?.(request.user) ?? right?.id ?? "";
  const isNumber = request.user.includes("This is a number question");
  const isWritten = request.user.includes("This is a written question");
  return {
    option: isNumber || isWritten ? "" : choose,
    number: isNumber ? 0.25 : null,
    answer: isWritten ? "the answer covers every rubric point" : "",
    basis: behaviour.basis ?? "atoms",
    optionChecks: lines
      .filter((line) => line !== right)
      .map((line) => ({ option: line.id, falseFromAtoms: true, reason: "an atom says so" })),
    outsideInstruction: false,
    note: behaviour.note ?? "",
  };
}

function graderRecord(request: ModelRequest) {
  const labels = [...request.user.matchAll(/^(a\d+): /gm)].map((match) => match[1] ?? "");
  return {
    marks: labels.map((atom) => ({
      atom,
      mark: "present",
      quote: "answer covers",
      feedback: "You covered this point.",
    })),
  };
}

export function questionScript(behaviour: Behaviour = {}): Script {
  let writes = 0;
  return (request) => {
    if (request.label.startsWith("question writer")) {
      writes += 1;
      return { record: writerRecord(request, behaviour, writes) };
    }
    if (request.label.startsWith("question solver")) {
      return { record: solverRecord(request, behaviour) };
    }
    return { record: graderRecord(request) };
  };
}

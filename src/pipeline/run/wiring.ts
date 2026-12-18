import type { ScriptFormat } from "../config.ts";
import type { CostEvent } from "../cost/cost-event.ts";
import type { UnknownPrice } from "../cost/meter.ts";
import { allCells } from "../course/cells.ts";
import { loadCourse } from "../course/load-course.ts";
import type { Course } from "../course/types.ts";
import { isSuggestion } from "../gates/index.ts";
import { provenanceFor } from "../model/stand-ins/checker.ts";
import type { ModelDriverName, ModelRunner } from "../model/types.ts";
import { MODEL_CHOICE, type ModelChoiceTable, modelChoiceFrom } from "../models.ts";
import { writerPromptFor } from "../prompts/writer-prompt.ts";
import { type Clock, realClock } from "../tools/clock.ts";
import { ProviderWaitingError } from "../tools/failure.ts";
import { createToolLayer, type ToolLayer, type ToolLayerOptions } from "../tools/layer.ts";
import { modelTool } from "../tools/model.ts";
import type { VendorServices } from "../tools/services.ts";
import { oncePerRequest } from "../tools/spend.ts";
import { makeProcessCell } from "../wire/process-cell.ts";
import { createSpendMeter } from "./spend.ts";
import type { RunDeps, RunOptions } from "./types.ts";

export type WireRunDeps = (options: RunOptions, storedCourse?: Course) => RunDeps;

export interface ChosenDriver {
  driver: ModelDriverName;
  runner: ModelRunner;
  unknownPrice: UnknownPrice;
  services?: VendorServices;
}

type ModelSource = () =>
  | ChosenDriver
  | (Pick<ChosenDriver, "driver" | "runner"> & { layer: ToolLayer });

export type ToolOptions = Omit<ToolLayerOptions, "driver" | "unknownPrice">;

const NO_DRIVER_CHOSEN: ModelSource = () => {
  throw new Error(
    "wireRunDeps: no model driver is chosen; the config door must pass MODEL_DRIVER through wireRunDepsWith",
  );
};

const withEffort =
  (runner: ModelRunner, choice: ModelChoiceTable): ModelRunner =>
  (request) => {
    const effort = choice[request.agent].effort;
    return runner(effort && !request.thinking ? { ...request, thinking: { effort } } : request);
  };

const waitingOut =
  (run: ModelRunner, clock: Clock): ModelRunner =>
  async (request) => {
    for (;;) {
      try {
        return await run(request);
      } catch (error) {
        if (!(error instanceof ProviderWaitingError) || error.wakeAt === null) throw error;
        await clock.sleep(Math.max(0, error.wakeAt - clock.now()), request.signal);
      }
    }
  };

function memo<T>(make: () => T): () => T {
  let made: { value: T } | null = null;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

export function wireRunDepsWith(
  models: ModelSource,
  choice: ModelChoiceTable = MODEL_CHOICE,
  { format = "course", ...tools }: ToolOptions & { format?: ScriptFormat } = {},
): WireRunDeps {
  const modelFor = modelChoiceFrom(choice);
  return (_options, storedCourse) => {
    const spend = createSpendMeter();
    const once = oncePerRequest();
    const provenance = () =>
      provenanceFor(driver().driver, modelFor("scriptWriter"), modelFor("scriptAccuracyJudge"));
    let loaded: Course | null = storedCourse ?? null;
    let layer: ToolLayer | null = null;
    const course = (): Course => {
      if (!loaded) throw new Error("wireRunDeps: a cell ran before the course was loaded");
      return loaded;
    };
    const driver = memo(models);
    const llm = (onCost: (event: CostEvent) => void): ModelRunner => {
      const source = driver();
      layer ??=
        "layer" in source
          ? source.layer
          : createToolLayer({
              ...tools,
              driver: source.driver,
              unknownPrice: source.unknownPrice,
            });
      const record = once((event) => {
        spend.record(event);
        onCost(event);
      });
      return waitingOut(
        modelTool(layer, withEffort(source.runner, choice), record),
        tools.clock ?? realClock,
      );
    };
    return {
      loadCourse: (path) => {
        loaded = storedCourse ?? loadCourse(path);
        return loaded;
      },
      listCells: allCells,
      buildPrompt: (course, cell) => writerPromptFor(course, cell, format),
      processCell: makeProcessCell({
        format,
        mayRepair: async () => !spend.atCeiling,
        driver: () => driver().driver,
        course,
        llm,
        modelFor,
        writerEffort: choice.scriptWriter.effort,
      }),
      isSuggestion,
      spend,
      log: (line) => console.log(line),
      preflight: async () => {
        provenance();
        driver();
      },
    };
  };
}

export const wireRunDeps: WireRunDeps = wireRunDepsWith(NO_DRIVER_CHOSEN);

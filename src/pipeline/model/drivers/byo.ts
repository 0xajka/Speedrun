import type { ModelRequest, ModelResponse, ModelRunner } from "../types.ts";

export const BYO_ELIGIBLE_AGENTS = new Set(["scriptWriter", "surgicalEditor", "questionWriter"]);

export interface ParkedByoJob {
  readonly jobKey: string;
  readonly agent: ModelRequest["agent"];
  readonly label: string;
  readonly prompt: string;
}

export class ByoWorkParkedError extends Error {
  readonly job: ParkedByoJob;

  constructor(job: ParkedByoJob) {
    super(`BYO work parked for external AI: ${job.jobKey}`);
    this.name = "ByoWorkParkedError";
    this.job = job;
  }
}

export function createByoDriver(onPark: (job: ParkedByoJob) => void): ModelRunner {
  return async (request: ModelRequest): Promise<ModelResponse> => {
    if (!BYO_ELIGIBLE_AGENTS.has(request.agent)) {
      throw new Error(
        `byo driver refused agent "${request.agent}": only script and question writing move to the user's AI`,
      );
    }
    const job: ParkedByoJob = {
      jobKey: `byo:${request.agent}:${request.label}`,
      agent: request.agent,
      label: request.label,
      prompt: request.user,
    };
    onPark(job);
    throw new ByoWorkParkedError(job);
  };
}

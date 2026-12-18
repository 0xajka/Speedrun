import { z } from "zod";
import { codeTaskKey } from "../../contracts/course/question-forms.ts";
import { pageCheckRequest } from "../pipeline/questions/code-check-page.ts";
import type { CodeRunner } from "../pipeline/questions/code-task.ts";
import { runSolutionCheck } from "./sandbox/index.ts";

export const sandboxCodeRunner: CodeRunner = async (code, checks, timeLimitMs) => {
  try {
    const result = await runSolutionCheck(
      pageCheckRequest(code, checks),
      timeLimitMs === undefined ? {} : { pageTimeMs: timeLimitMs },
    );
    if (result.status === "refused") return { status: "stopped", reason: result.reason };
    return result;
  } catch (error) {
    console.error(
      `code tasks: the closed browser could not run (${error instanceof Error ? error.message : String(error)}); code tasks are dropped until the sandbox host is fixed`,
    );
    return { status: "stopped", reason: "sandbox-error" };
  }
};

if (import.meta.main) {
  if (!process.send) throw new Error("code-runner: expected an IPC channel");
  const envelope = z.strictObject({ id: z.int().positive(), task: z.unknown() });
  const task = codeTaskKey.pick({ checks: true, timeLimitMs: true }).extend({
    code: codeTaskKey.shape.solution,
  });
  process.once("disconnect", () => process.exit(0));
  process.on("message", async (message) => {
    const request = envelope.safeParse(message);
    if (!request.success) throw new Error("code-runner: invalid request envelope");
    const parsed = task.safeParse(request.data.task);
    const result = parsed.success
      ? await sandboxCodeRunner(parsed.data.code, parsed.data.checks, parsed.data.timeLimitMs)
      : { status: "stopped", reason: "invalid-code-task" };
    if (process.connected) process.send?.({ id: request.data.id, result });
  });
}

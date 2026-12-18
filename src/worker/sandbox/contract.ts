import { z } from "zod";

export const ORIGINS = ["pipeline", "user", "owner-edit", "mcp"] as const;

const CODE_LIMIT = 200_000;
const CHECK_LIMIT = 50;

const selector = z.string().min(1).max(500);

const check = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("count"), selector, equals: z.number().int().min(0) }),
  z.strictObject({
    kind: z.literal("style"),
    selector,
    property: z.string().min(1).max(100),
    equals: z.string().max(500),
  }),
  z.strictObject({ kind: z.literal("text"), selector, includes: z.string().min(1).max(2_000) }),
  z.strictObject({
    kind: z.literal("returns"),
    function: z.string().regex(/^[A-Za-z_$][\w$]{0,99}$/),
    args: z.array(z.json()).max(20),
    equals: z.json(),
  }),
]);
export type Check = z.infer<typeof check>;
export type DomCheck = Exclude<Check, { kind: "returns" }>;

export const solutionCheckRequest = z.strictObject({
  origin: z.enum(ORIGINS),
  code: z.strictObject({
    html: z.string().max(CODE_LIMIT),
    css: z.string().max(CODE_LIMIT),
    javascript: z.string().max(CODE_LIMIT),
  }),
  checks: z.array(check).min(1).max(CHECK_LIMIT),
});
export type SolutionCheckRequest = z.infer<typeof solutionCheckRequest>;

const pipelineCheck = solutionCheckRequest
  .extend({ origin: z.literal("pipeline") })
  .brand<"PipelineCheck">();
export type PipelineCheck = z.infer<typeof pipelineCheck>;

export function admit(request: SolutionCheckRequest): PipelineCheck | null {
  const admitted = pipelineCheck.safeParse(request);
  return admitted.success ? admitted.data : null;
}

const policy = z.strictObject({
  origin: z.url(),
  args: z.array(z.string()),
  offline: z.boolean(),
  serviceWorkers: z.enum(["block", "allow"]),
  csp: z.string().nullable(),
  otherRequests: z.enum(["abort", "continue"]),
  permissions: z.array(z.string()),
});
export type Policy = z.infer<typeof policy>;

export const driverInput = z.strictObject({
  document: z.string(),
  checks: z.array(check).max(CHECK_LIMIT),
  policy,
  home: z.string().min(1),
  pageTimeMs: z.number().int().positive().optional(),
});
export type DriverInput = z.infer<typeof driverInput>;

const BLOCKED_ACTIONS = ["request", "navigation", "popup", "download", "dialog"] as const;
export type BlockedAction = (typeof BLOCKED_ACTIONS)[number];

export const driverReport = z.discriminatedUnion("ran", [
  z.strictObject({ ran: z.literal(false), failure: z.enum(["launch", "load"]) }),
  z.strictObject({
    ran: z.literal(true),
    checks: z.array(z.boolean()).max(CHECK_LIMIT),
    blocked: z.array(z.enum(BLOCKED_ACTIONS)).max(BLOCKED_ACTIONS.length),
    crashed: z.boolean(),
    timedOut: z.boolean(),
  }),
]);
export type DriverReport = z.infer<typeof driverReport>;

export type StopReason =
  | "time-limit"
  | "memory-limit"
  | "page-crashed"
  | "blocked-action"
  | "sandbox-error";

export type SolutionCheckResult =
  | { readonly status: "refused"; readonly reason: "not-pipeline-code" }
  | { readonly status: "passed" | "failed"; readonly checks: readonly boolean[] }
  | { readonly status: "stopped"; readonly reason: StopReason };

export const sandboxResult = z.object({
  driver: driverReport.nullable(),
  stop: z.enum(["time-limit", "memory-limit"]).nullable(),
  peakMb: z.number(),
});
export type SandboxReport = z.infer<typeof sandboxResult>;

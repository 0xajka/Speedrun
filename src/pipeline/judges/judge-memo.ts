import { createHash } from "node:crypto";

interface JudgeKey {
  judge: string;
  model: string;
  script: string;
  sourceContent: string | null;
  extra?: unknown;
}

export function judgeKey(key: JudgeKey): string {
  return createHash("sha256")
    .update(
      [
        key.judge,
        key.model,
        key.script,
        key.sourceContent ?? "",
        JSON.stringify(key.extra ?? null),
      ].join("\u0000"),
    )
    .digest("hex");
}

export class JudgeMemo<Result> {
  private readonly results = new Map<string, Promise<Result>>();
  hits = 0;
  misses = 0;

  run(key: JudgeKey, judge: () => Promise<Result>): Promise<Result> {
    const id = judgeKey(key);
    const cached = this.results.get(id);
    if (cached) {
      this.hits++;
      return cached;
    }
    this.misses++;
    const pending = judge();
    this.results.set(id, pending);
    pending.catch(() => this.results.delete(id));
    return pending;
  }
}

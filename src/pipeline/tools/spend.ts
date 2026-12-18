import type { CostEvent } from "../cost/cost-event.ts";

export type WriteSpend = (event: CostEvent) => unknown;

export function oncePerRequest(): (write: WriteSpend) => (event: CostEvent) => Promise<void> {
  const writes = new Map<string, Promise<void>>();
  return (write) => (event) => {
    const known = writes.get(event.requestId);
    if (known) return known;
    const saving = Promise.resolve().then(async () => {
      try {
        await write(event);
      } catch (error) {
        writes.delete(event.requestId);
        throw error;
      }
    });
    writes.set(event.requestId, saving);
    return saving;
  };
}

import { joinCalls } from "../tools/join-calls.ts";

export async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  shouldStop: () => boolean = () => false,
): Promise<void> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error(`runPool received concurrency=${concurrency}. Choose a positive integer.`);
  }
  const remaining = items.entries();
  let failed = false;
  const lane = async (): Promise<void> => {
    try {
      while (!failed && !shouldStop()) {
        const next = remaining.next();
        if (next.done) return;
        const [index, item] = next.value;
        await worker(item, index);
      }
    } catch (error) {
      failed = true;
      throw error;
    }
  };
  const lanes = Math.min(concurrency, items.length);
  await joinCalls(Array.from({ length: lanes }, lane));
}

export async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  await runPool(items, concurrency, async (item, index) => {
    results[index] = await worker(item, index);
  });
  return results;
}

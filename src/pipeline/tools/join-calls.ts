export async function joinCalls<T extends readonly unknown[]>(calls: readonly [...T]) {
  try {
    return await Promise.all(calls);
  } catch (error) {
    await Promise.allSettled(calls);
    throw error;
  }
}

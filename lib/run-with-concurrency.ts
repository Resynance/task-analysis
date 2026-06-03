/**
 * Run async work over items with a fixed worker pool (no extra dependencies).
 */
export async function forEachWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>,
  options?: { signal?: AbortSignal },
): Promise<{ aborted: boolean }> {
  if (items.length === 0) {
    return { aborted: Boolean(options?.signal?.aborted) };
  }

  const workerCount = Math.max(1, Math.min(limit, items.length));
  let nextIndex = 0;
  let aborted = false;

  const takeIndex = (): number | null => {
    if (options?.signal?.aborted) {
      aborted = true;
      return null;
    }
    const i = nextIndex;
    if (i >= items.length) return null;
    nextIndex = i + 1;
    return i;
  };

  async function worker() {
    for (;;) {
      const i = takeIndex();
      if (i === null) return;
      await fn(items[i], i);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return { aborted: aborted || Boolean(options?.signal?.aborted) };
}

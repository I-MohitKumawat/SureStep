/** Bound UI waiting and optionally abort underlying requests on timeout. */
export async function withUiRequestTimeout<T>(
  request: Promise<T>,
  ms = 10000,
  onTimeout?: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          try {
            onTimeout?.();
          } catch {}
          reject(new Error('Refresh timed out'));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

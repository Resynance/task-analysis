/** Client-safe fetch helpers for offboarding review API routes. */

export async function parseOffboardingFetchJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(
      res.ok
        ? `Server returned an empty response (${res.status}). The API route may have failed to compile or crashed before sending a body.`
        : `Request failed (${res.status}) with an empty response body.`,
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Request failed (${res.status}): server returned a non-JSON response.`,
    );
  }
}

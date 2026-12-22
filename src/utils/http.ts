export async function parseJsonResponseSafe<T = Record<string, unknown>>(
  res: Response
): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(
        `Server returned HTTP ${res.status} (${res.statusText || 'empty response'}).`
      );
    }
    return {} as T;
  }

  if (trimmed.startsWith('<')) {
    const titleMatch = trimmed.match(/<title>([^<]+)<\/title>/i);
    const reason = titleMatch?.[1]?.trim() || `HTTP ${res.status}`;
    throw new Error(
      `Server returned an HTML error page (${reason}) instead of JSON. Please try again.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(
      `Unexpected server response (HTTP ${res.status}). Please retry in a moment.`
    );
  }
}

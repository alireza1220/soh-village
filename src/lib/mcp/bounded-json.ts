// Count actual bytes, including chunked bodies and decompressed upstream responses.
export async function boundedJson(input: Request | Response, maxBytes: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (Number(input.headers.get("content-length")) > maxBytes) {
    void input.body?.cancel().catch(() => {});
    throw new RangeError("Body too large");
  }
  if (!input.body) throw new SyntaxError("Empty body");
  const reader = input.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, json = "";
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new RangeError("Body too large");
      json += decoder.decode(value, { stream: true });
    }
    return { bytes, data: JSON.parse(json + decoder.decode()) as unknown };
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let start = 0;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(start, newline).trim();
      start = newline + 1;
      if (line.startsWith("data:")) yield line.slice(5).trim();
      newline = buffer.indexOf("\n", start);
    }
    buffer = buffer.slice(start);
  }
  const last = (buffer + decoder.decode()).trim();
  if (last.startsWith("data:")) yield last.slice(5).trim();
}

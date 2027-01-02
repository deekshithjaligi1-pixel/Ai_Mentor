export function createEventParser() {
  let buffer = "";
  return (chunk) => {
    buffer += chunk;
    const events = [];
    let boundary;
    while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
      const frame = buffer.slice(0, boundary.index);
      buffer = buffer.slice(boundary.index + boundary[0].length);
      let name = "message";
      const data = [];
      for (const line of frame.split(/\r?\n/)) {
        if (line.startsWith("event:")) name = line.slice(6).trim();
        if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (data.length) events.push({ name, data: JSON.parse(data.join("\n")) });
    }
    return events;
  };
}

// Read POST responses using the same SSE framing in Node and browsers.
export async function* readEvents(body) {
  if (!body) throw new Error("Missing stream");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parse = createEventParser();
  let complete = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      for (const event of parse(done ? decoder.decode() : decoder.decode(value, { stream: true })))
        yield event;
      if (done) {
        complete = true;
        return;
      }
    }
  } finally {
    if (!complete) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export const encodeEvent = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

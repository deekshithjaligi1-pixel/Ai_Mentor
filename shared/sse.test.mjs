import assert from "node:assert/strict";
import { test } from "node:test";
import { createEventParser, encodeEvent, readEvents } from "./sse.mjs";

test("parses events split across frames and UTF-8 bytes", async () => {
  const encoded = new TextEncoder().encode(
    encodeEvent("delta", { text: "你好" }) + encodeEvent("done", {}),
  );
  const body = new ReadableStream({
    start(controller) {
      for (const byte of encoded) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const result = [];
  for await (const item of readEvents(body)) result.push(item);
  assert.deepEqual(result, [
    { name: "delta", data: { text: "你好" } },
    { name: "done", data: {} },
  ]);
});

test("accepts CRLF and multiple events per chunk", () => {
  const parse = createEventParser();
  assert.deepEqual(parse('event: delta\r\ndata: {"text":"a"}\r\n\r\nevent: done\ndata: {}\n\n'), [
    { name: "delta", data: { text: "a" } },
    { name: "done", data: {} },
  ]);
});

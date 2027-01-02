// What the trading screen remembers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readDesk } from "../lib/desk.ts";

test("a damaged or old copy never breaks the screen", () => {
  const first = { symbol: "EURUSD", minutes: 15, indicators: [], drawings: {} };
  for (const text of [null, "", "{", "null", "5", "[]", '{"symbol":"<b>","minutes":7,"indicators":"MA","drawings":{}}']) assert.deepEqual(readDesk(text), first);
  const good = { symbol: "XAUUSD", minutes: 240, indicators: ["MA", "RSI"], drawings: { XAUUSD: [{ name: "segment", points: [{ timestamp: 1, value: 2 }, { timestamp: 3, value: 4 }] }] } };
  assert.deepEqual(readDesk(JSON.stringify(good)), good);
  assert.deepEqual(readDesk('{"drawings":{"A":[{"name":"segment","points":[null]},{"points":[]}],"B":7}}').drawings, { A: [], B: [] });
});

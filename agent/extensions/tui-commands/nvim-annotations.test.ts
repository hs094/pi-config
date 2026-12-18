import assert from "node:assert/strict";
import test from "node:test";
import { buildNvimAddAnnotationScript, buildNvimAnnotationScript } from "./nvim-annotations.ts";

test("builds valid Lua tables for saved annotations", () => {
  const annotations = [{ file: "/tmp/a.lua", line: 3, comment: "Check \"this\" ✓" }];
  const reopening = buildNvimAnnotationScript(annotations);
  const live = buildNvimAddAnnotationScript(annotations[0]!);

  for (const script of [reopening, live]) {
    assert.match(script, /file = "\\\d{3}/);
    assert.match(script, /line = 3/);
    assert.match(script, /comment = "\\\d{3}/);
    assert.doesNotMatch(script, /\{\s*\[\{/);
    assert.match(script, /virt_lines = note_lines\(item\)/);
    assert.match(script, /┄/);
    assert.doesNotMatch(script, /Agent note/);
    assert.doesNotMatch(script, /virt_text =/);
  }
  assert.match(live, /^local item = \(\{ \{/);
});

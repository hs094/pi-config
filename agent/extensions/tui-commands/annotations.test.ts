import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addAnnotation, endSession, listAnnotations, listSessions, resumeSession, startSession } from "./annotations.ts";

test("persists terminal sessions and file/line annotations in SQLite", () => {
  const previousHome = process.env.HOME;
  const home = mkdtempSync(join(tmpdir(), "pi-annotation-test-"));
  process.env.HOME = home;
  try {
    const sessionId = startSession("nvim", "nvim", "main.ts", "/project");
    addAnnotation(sessionId, "Check this branch", "/project/main.ts", 42);
    endSession(sessionId);

    assert.deepEqual(listAnnotations(sessionId).map(({ file, line, comment }) => ({ file, line, comment })), [
      { file: "/project/main.ts", line: 42, comment: "Check this branch" },
    ]);
    assert.equal(listSessions()[0]?.cwd, "/project");
    assert.equal(listSessions()[0]?.args, "main.ts");
    assert.ok(listSessions()[0]?.endedAt);
    resumeSession(sessionId);
    assert.equal(listSessions()[0]?.endedAt, null);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    rmSync(home, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { CURSOR_MARKER, visibleWidth } from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import type { IPty } from "node-pty";
import { renderTerminalRow, terminalBackground, TerminalOverlay } from "./terminal-view.ts";

const require = createRequire(import.meta.url);
const { Terminal } = require("@xterm/headless") as typeof import("@xterm/headless");
const { spawn } = require("node-pty") as typeof import("node-pty");

test("renders ANSI colors and wide characters at the PTY row width", async () => {
  const terminal = new Terminal({ cols: 10, rows: 2, allowProposedApi: true });
  await new Promise<void>((resolve) => {
    terminal.write("\x1b[38;2;12;34;56mA\x1b[0m猫", resolve);
  });

  const row = renderTerminalRow(terminal, 0, terminal.cols);
  assert.match(row, /A/);
  assert.match(row, /猫/);
  assert.match(row, /38;2;12;34;56/);
  assert.equal(visibleWidth(row), terminal.cols);
  assert.ok(renderTerminalRow(terminal, 0, terminal.cols, true).includes(CURSOR_MARKER));
  terminal.dispose();
});

test("forwards cursor keys using the terminal application-cursor mode", async () => {
  const terminal = new Terminal({ cols: 20, rows: 3, allowProposedApi: true });
  await new Promise<void>((resolve) => terminal.write("\x1b[?1h", resolve));
  const received: string[] = [];
  const pty = { write(data: string) { received.push(data); }, resize() {} } as unknown as IPty;
  const overlay = new TerminalOverlay({ terminal: { rows: 5 } } as unknown as TUI,
    { fg: (_color: string, value: string) => value } as unknown as Theme,
    "zsh", terminal, pty, () => {});

  overlay.handleInput("\x1b[D");
  overlay.handleInput("\x1b[C");
  overlay.handleInput("\x1b[57350;1u");
  overlay.handleInput("\x1b[57351;1u");
  overlay.handleInput("\x1b[1;1:1D");
  overlay.handleInput("\x1b[1;1:1C");
  assert.deepEqual(received, ["\x1bOD", "\x1bOC", "\x1bOD", "\x1bOC", "\x1bOD", "\x1bOC"]);
  terminal.dispose();
});

test("mouse wheel scrolls terminal history when the child has no mouse mode", async () => {
  const terminal = new Terminal({ cols: 20, rows: 2, scrollback: 20, allowProposedApi: true });
  await new Promise<void>((resolve) => terminal.write("one\r\ntwo\r\nthree\r\nfour", resolve));
  const tui = { terminal: { rows: 4 }, requestRender() {} } as unknown as TUI;
  const overlay = new TerminalOverlay(tui, { fg: (_color: string, value: string) => value } as unknown as Theme,
    "zsh", terminal, { write() {}, resize() {} } as unknown as IPty, () => {});
  const before = terminal.buffer.active.viewportY;
  const result = overlay.handleMouse({ type: "wheel", button: "none", x: 2, y: 1, screenX: 2, screenY: 1,
    width: 20, height: 4, shift: false, alt: false, ctrl: false, wheelDelta: -1 });
  assert.ok(terminal.buffer.active.viewportY < before);
  assert.equal(result?.handled, true);
  terminal.dispose();
});

test("wraps the PTY view in a Pi overlay frame", async () => {
  const terminal = new Terminal({ cols: 58, rows: 6, allowProposedApi: true });
  await new Promise<void>((resolve) => terminal.write("lazygit\x1b[?1000h", resolve));
  const tui = { terminal: { rows: 8 } } as unknown as TUI;
  const theme = { fg: (_color: string, value: string) => value } as unknown as Theme;
  const received: string[] = [];
  const pty = { write(data: string) { received.push(data); }, resize() {} } as unknown as IPty;
  const overlay = new TerminalOverlay(tui, theme, "lazygit", terminal, pty, () => {});

  const frame = overlay.render(60);
  assert.equal(frame.length, 8);
  assert.ok(frame[0].startsWith("╭─ Pi · /lazygit"));
  assert.match(frame[1], /lazygit/);
  assert.match(frame.at(-1)!, /Ctrl\+Q to stop and return to Pi/);
  assert.equal(visibleWidth(frame[0]), 60);
  overlay.handleInput("q");
  assert.equal(received[0], "q");
  const mouseResult = overlay.handleMouse({
    type: "press", button: "left", x: 4, y: 2, screenX: 4, screenY: 2,
    width: 60, height: 8, shift: false, alt: false, ctrl: false,
  });
  assert.equal(received[1], "\x1b[<0;4;2M");
  assert.equal(mouseResult?.handled, true);
  terminal.dispose();
});

test("Ctrl+Q stops the command without forwarding the key", () => {
  const terminal = new Terminal({ cols: 10, rows: 2, allowProposedApi: true });
  const tui = { terminal: { rows: 4 } } as unknown as TUI;
  const theme = { fg: (_color: string, value: string) => value } as unknown as Theme;
  const received: string[] = [];
  let quitCount = 0;
  const pty = { write(data: string) { received.push(data); }, resize() {} } as unknown as IPty;
  const overlay = new TerminalOverlay(tui, theme, "vim", terminal, pty, () => quitCount++);

  overlay.handleInput("\x11");
  overlay.handleInput("\x1b[113;5u");
  assert.equal(quitCount, 2);
  assert.deepEqual(received, []);
  terminal.dispose();
});

test("Ctrl+G then C opens the annotation action without forwarding editor input", () => {
  const terminal = new Terminal({ cols: 10, rows: 2, allowProposedApi: true });
  const tui = { terminal: { rows: 4 } } as unknown as TUI;
  const received: string[] = [];
  let annotations = 0;
  const pty = { write(data: string) { received.push(data); }, resize() {} } as unknown as IPty;
  const overlay = new TerminalOverlay(tui, { fg: (_color: string, value: string) => value } as unknown as Theme, "nvim", terminal, pty, () => {}, async () => { annotations++; return {}; });
  overlay.handleInput("\x07");
  overlay.handleInput("c");
  assert.equal(annotations, 1);
  assert.deepEqual(received, []);
  terminal.dispose();
});

test("annotation form saves the captured editor location without using a Pi dialog", async () => {
  const terminal = new Terminal({ cols: 30, rows: 8, allowProposedApi: true });
  const tui = { terminal: { rows: 10 }, requestRender() {} } as unknown as TUI;
  const pty = { write() {}, resize() {} } as unknown as IPty;
  let saved: unknown[] | undefined;
  const theme = { fg: (_color: string, value: string) => value, bold: (value: string) => value } as unknown as Theme;
  const overlay = new TerminalOverlay(
    tui, theme, "nvim", terminal, pty, () => {},
    async () => ({ file: "/project/main.ts", line: 17 }),
    (file, line, comment) => { saved = [file, line, comment]; },
  );
  overlay.handleInput("\x07");
  overlay.handleInput("C");
  await Promise.resolve();
  assert.match(overlay.render(80).join("\n"), /Draft note/);
  overlay.handleInput("Needs a test");
  overlay.handleInput("\x13");
  assert.deepEqual(saved, ["/project/main.ts", 17, "Needs a test"]);
  terminal.dispose();
});

test("clicking Save persists the annotation callback", async () => {
  const terminal = new Terminal({ cols: 30, rows: 8, allowProposedApi: true });
  const tui = { terminal: { rows: 10 }, requestRender() {} } as unknown as TUI;
  const saved: unknown[][] = [];
  const overlay = new TerminalOverlay(
    tui,
    { fg: (_color: string, value: string) => value, bold: (value: string) => value } as unknown as Theme,
    "nvim", terminal, { write() {}, resize() {} } as unknown as IPty, () => {},
    async () => ({ file: "/project/main.ts", line: 17 }),
    (file, line, comment) => saved.push([file, line, comment]),
  );
  overlay.handleInput("\x07");
  overlay.handleInput("C");
  await Promise.resolve();
  overlay.handleInput("Needs a test");
  const rows = overlay.render(80);
  const buttonRow = rows.findIndex((row) => row.includes("Save (^S)"));
  const x = rows[buttonRow]!.indexOf("Save (^S)");
  overlay.handleMouse({ type: "press", button: "left", x, y: buttonRow, screenX: x, screenY: buttonRow,
    width: 80, height: 10, shift: false, alt: false, ctrl: false });
  assert.deepEqual(saved, [["/project/main.ts", 17, "Needs a test"]]);
  terminal.dispose();
});

test("Escape cancels the annotation editor and returns input to the terminal", async () => {
  const terminal = new Terminal({ cols: 30, rows: 8, allowProposedApi: true });
  const tui = { terminal: { rows: 10 }, requestRender() {} } as unknown as TUI;
  const received: string[] = [];
  const pty = { write(data: string) { received.push(data); }, resize() {} } as unknown as IPty;
  const theme = { fg: (_color: string, value: string) => value, bold: (value: string) => value } as unknown as Theme;
  const overlay = new TerminalOverlay(tui, theme, "nvim", terminal, pty, () => {}, async () => ({ file: "/project/main.ts", line: 17 }), () => {});
  overlay.handleInput("\x07");
  overlay.handleInput("C");
  await Promise.resolve();
  overlay.handleInput("\x1b");
  overlay.handleInput("x");
  assert.deepEqual(received, ["x"]);
  assert.doesNotMatch(overlay.render(80).join("\n"), /Draft note/);
  terminal.dispose();
});

test("runs an interactive command in a foreground PTY", async () => {
  const pty = spawn("/bin/sh", ["-c", "printf PTY_OK"], {
    cols: 80,
    rows: 24,
    name: "xterm-256color",
    cwd: process.cwd(),
    env: process.env,
  });
  let output = "";
  await new Promise<void>((resolve) => {
    pty.onData((data) => (output += data));
    pty.onExit(() => resolve());
  });
  assert.match(output, /PTY_OK/);
});

test("draft follows selected terminal row and its Cancel button dismisses it", async () => {
  const terminal = new Terminal({ cols: 78, rows: 14, allowProposedApi: true });
  await new Promise<void>((resolve) => terminal.write("first\r\nselected\r\nnext\x1b[2;1H", resolve));
  const tui = { terminal: { rows: 16 }, requestRender() {} } as unknown as TUI;
  const received: string[] = [];
  const pty = { write(data: string) { received.push(data); }, resize() {} } as unknown as IPty;
  const theme = { fg: (_color: string, value: string) => value, bold: (value: string) => value } as unknown as Theme;
  const overlay = new TerminalOverlay(tui, theme, "nvim", terminal, pty, () => {}, async () => ({ file: "/src/file.ts", line: 5 }), () => {});
  overlay.handleInput("\x07");
  overlay.handleInput("C");
  await Promise.resolve();
  const rows = overlay.render(80);
  const selectedRow = rows.findIndex((line) => line.includes("selected"));
  const draftRow = rows.findIndex((line) => line.includes("Draft note - file.ts R5"));
  const nextRow = rows.findIndex((line) => line.includes("next"));
  assert.equal(selectedRow, 2);
  assert.match(rows[1]!, /first/);
  assert.equal(draftRow, selectedRow + 1);
  assert.ok(nextRow > draftRow);
  const buttonRow = rows.findIndex((line) => line.includes("Cancel (Esc)"));
  assert.ok(buttonRow > draftRow);
  const x = rows[buttonRow]!.indexOf("Cancel (Esc)");
  overlay.handleMouse({ type: "press", button: "left", x, y: buttonRow, screenX: x, screenY: buttonRow, width: 80, height: 16, shift: false, alt: false, ctrl: false });
  overlay.handleInput("x");
  assert.deepEqual(received, ["x"]);
  terminal.dispose();
});

test("draft near bottom scrolls only enough to keep selected row and controls visible", async () => {
  const terminal = new Terminal({ cols: 78, rows: 14, allowProposedApi: true });
  await new Promise<void>((resolve) => terminal.write("top\x1b[12;1Hselected\x1b[12;1H", resolve));
  const tui = { terminal: { rows: 16 }, requestRender() {} } as unknown as TUI;
  const pty = { write() {}, resize() {} } as unknown as IPty;
  const theme = { fg: (_color: string, value: string) => value, bold: (value: string) => value } as unknown as Theme;
  const overlay = new TerminalOverlay(tui, theme, "nvim", terminal, pty, () => {}, async () => ({ file: "/src/file.ts", line: 12 }), () => {});
  overlay.handleInput("\x07");
  overlay.handleInput("C");
  await Promise.resolve();
  const rows = overlay.render(80);
  const selected = rows.findIndex((line) => line.includes("selected"));
  const draft = rows.findIndex((line) => line.includes("Draft note - file.ts R12"));
  assert.ok(selected > 0);
  assert.equal(draft, selected + 1);
  assert.ok(rows.some((line) => line.includes("Cancel (Esc)")));
  terminal.dispose();
});


test("draft inherits editor background instead of a dark default fill", async () => {
  const terminal = new Terminal({ cols: 78, rows: 14, allowProposedApi: true });
  await new Promise<void>((resolve) => terminal.write("\x1b[48;2;31;36;52m\x1b[2J\x1b[1;1H", resolve));
  assert.equal(terminalBackground(terminal), "\x1b[48;2;31;36;52m");
  const tui = { terminal: { rows: 16 }, requestRender() {} } as unknown as TUI;
  const theme = { fg: (_color: string, value: string) => value, bold: (value: string) => value } as unknown as Theme;
  const pty = { write() {}, resize() {} } as unknown as IPty;
  const overlay = new TerminalOverlay(tui, theme, "nvim", terminal, pty, () => {}, async () => ({ file: "f", line: 1 }), () => {});
  overlay.handleInput("\x07");
  overlay.handleInput("C");
  await Promise.resolve();
  assert.ok(overlay.render(80).some((row) => row.includes("Draft note") && row.includes("\x1b[48;2;31;36;52m")));
  terminal.dispose();
});

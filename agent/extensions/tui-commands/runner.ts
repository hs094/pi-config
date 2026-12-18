/**
 * Runner — register /<name> commands and execute them in a Pi terminal overlay.
 */

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { IPty, spawn as SpawnPty } from "node-pty";
import type { Terminal as HeadlessTerminal } from "@xterm/headless";
import { addAnnotation, endSession, formatAnnotationMessages, listAnnotations, listSessions, resumeSession, startSession, type TerminalSession } from "./annotations.js";
import { buildNvimAddAnnotationScript, buildNvimAnnotationScript } from "./nvim-annotations.js";
import { TerminalOverlay, type TerminalAnnotationLocation } from "./terminal-view.js";

const require = createRequire(import.meta.url);
const { spawn } = require("node-pty") as { spawn: typeof SpawnPty };
const { Terminal } = require("@xterm/headless") as typeof import("@xterm/headless");
const registeredNames = new Set<string>();

function killCommand(pty: IPty): void {
  if (process.platform !== "win32") {
    try { process.kill(-pty.pid, "SIGKILL"); return; } catch {}
  }
  pty.kill("SIGKILL");
}

function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

function nvimLocation(socket: string): TerminalAnnotationLocation {
  try {
    const value = execFileSync("nvim", ["--server", socket, "--remote-expr", "expand('%:p') . ':' . line('.')"], {
      encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const match = value.match(/^(.*):(\d+)$/);
    if (match?.[1]) return { file: match[1], line: Number(match[2]) };
  } catch {}
  return {};
}

function applyNvimAnnotation(socket: string, socketDir: string, file: string, line: number, comment: string): void {
  const script = join(socketDir, "new-annotation.lua");
  writeFileSync(script, buildNvimAddAnnotationScript({ file, line, comment }));
  const escapedScript = script.replace(/'/g, "''");
  execFileSync("nvim", ["--server", socket, "--remote-expr", `execute('luafile ' . fnameescape('${escapedScript}'))`], {
    encoding: "utf8", timeout: 1500, stdio: ["ignore", "pipe", "ignore"],
  });
}

async function runInteractive(
  name: string,
  command: string,
  args: string,
  ctx: ExtensionCommandContext,
  reopen?: TerminalSession,
  pi?: ExtensionAPI,
): Promise<void> {
  if (ctx.mode !== "tui") {
    ctx.ui.notify("Interactive commands require TUI mode", "error");
    return;
  }

  const cwd = reopen?.cwd ?? process.cwd();
  const sessionId = reopen ? reopen.id : startSession(name, command, args, cwd);
  if (reopen) resumeSession(sessionId);

  const nvim = name === "nvim" && /^\s*nvim\s*$/.test(command);
  const socketDir = nvim ? mkdtempSync(join(tmpdir(), "pi-nvim-")) : undefined;
  const socket = socketDir ? join(socketDir, "server.sock") : undefined;
  const oldAnnotations = reopen ? listAnnotations(sessionId) : [];
  const annotationScript = nvim && socketDir && oldAnnotations.length
    ? join(socketDir, "annotations.lua")
    : undefined;
  if (annotationScript) writeFileSync(annotationScript, buildNvimAnnotationScript(oldAnnotations));
  const nvimOptions = nvim && socket
    ? ` --listen ${shellQuote(socket)}${annotationScript ? ` --cmd ${shellQuote(`luafile ${annotationScript}`)}` : ""}`
    : "";
  const fullCmd = args ? `${command}${nvimOptions} ${args}` : `${command}${nvimOptions}`;

  let pty: IPty | undefined;
  let terminal: HeadlessTerminal | undefined;
  let ptyDataSubscription: { dispose(): void } | undefined;
  let ptyExitSubscription: { dispose(): void } | undefined;
  let exitCode: number | undefined;
  let spawnError: unknown;
  let exited = false;
  let aborted = false;
  const savedAnnotations: Array<{ file?: string; line?: number; comment: string }> = [];

  try {
    await ctx.ui.custom<void>(
      (tui, theme, _keybindings, done) => {
        const columns = Math.max(1, tui.terminal.columns - 2);
        const rows = Math.max(1, tui.terminal.rows - 2);
        terminal = new Terminal({ cols: columns, rows, scrollback: 10000, allowProposedApi: true });
        try {
          pty = spawn(process.env.SHELL || "/bin/sh", ["-c", fullCmd], {
            cols: columns, rows, cwd,
            env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
            name: "xterm-256color",
          });
        } catch (error) {
          spawnError = error;
          terminal.dispose();
          terminal = undefined;
          queueMicrotask(() => done());
          return { render: () => [], invalidate: () => {} };
        }

        ptyDataSubscription = pty.onData((data) => terminal?.write(data, () => tui.requestRender()));
        ptyExitSubscription = pty.onExit(({ exitCode: code }) => {
          exitCode = code;
          exited = true;
          done();
        });

        return new TerminalOverlay(
          tui,
          theme,
          name,
          terminal,
          pty,
          () => {
            aborted = true;
            killCommand(pty!);
          },
          async () => (socket ? nvimLocation(socket) : {}),
          (file, line, comment) => {
            try {
              addAnnotation(sessionId, comment, file, line);
              savedAnnotations.push({ file, line, comment });
              if (socket && socketDir && file && line) {
                try { applyNvimAnnotation(socket, socketDir, file, line, comment); } catch (error) {
                  ctx.ui.notify(`Saved note, but could not show it in Neovim: ${String(error)}`, "warning");
                }
              }
              ctx.ui.notify("Comment saved; add more or exit the command to send all comments to Pi", "info");
            } catch (error) {
              ctx.ui.notify(`Could not save annotation: ${String(error)}`, "error");
            }
          },
        );
      },
      { overlay: true, overlayOptions: { anchor: "center", width: "100%", maxHeight: "100%" } },
    );
  } catch (error) {
    spawnError ??= error;
  } finally {
    if (!exited && pty) killCommand(pty);
    ptyDataSubscription?.dispose();
    ptyExitSubscription?.dispose();
    terminal?.dispose();
    endSession(sessionId);
    if (socketDir) rmSync(socketDir, { recursive: true, force: true });
  }

  if (spawnError) {
    ctx.ui.notify(`Could not start ${name}: ${String(spawnError)}`, "error");
    return;
  }
  if (savedAnnotations.length) {
    const message = formatAnnotationMessages(savedAnnotations);
    if (pi) {
      try {
        pi.sendUserMessage(message);
        ctx.ui.notify("Annotation saved and sent to the Pi session", "info");
      } catch (error) {
        ctx.ui.notify(`Annotation saved, but could not send it to Pi: ${String(error)}`, "error");
      }
    } else {
      ctx.ui.notify("Annotation saved", "info");
    }
    return;
  }
  const msg = aborted
    ? `"${fullCmd}" stopped`
    : exitCode === 0
      ? `"${fullCmd}" done`
      : `"${fullCmd}" exited with code ${exitCode}`;
  ctx.ui.notify(msg, aborted || exitCode === 0 ? "info" : "error");
}

export function registerTuiCommand(pi: ExtensionAPI, name: string, command: string): void {
  if (registeredNames.has(name)) return;
  registeredNames.add(name);
  pi.registerCommand(name, {
    description: `Run: ${command}`,
    handler: (args, ctx) => runInteractive(name, command, args, ctx, undefined, pi),
  });
}

function sessionLaunchDetails(session: TerminalSession): { name: string; command: string; args: string } {
  if (session.name) return { name: session.name, command: session.command, args: session.args || "" };
  const legacyNvim = session.command.match(/^\s*nvim\s+--listen\s+(?:'[^']*'|"[^"]*"|\S+)\s*(.*)$/);
  if (legacyNvim) return { name: "nvim", command: "nvim", args: legacyNvim[1] || "" };
  const command = session.command;
  const name = command.trim().split(/\s+/)[0] || "terminal";
  return { name, command, args: session.args || "" };
}

export function registerAnnotationCommand(pi: ExtensionAPI): void {
  if (registeredNames.has("annotations")) return;
  registeredNames.add("annotations");
  pi.registerCommand("annotations", {
    description: "Browse and reopen terminal sessions with annotations",
    handler: async (_args, ctx) => {
      const annotations = listAnnotations();
      const sessions = listSessions();
      if (!sessions.length) {
        ctx.ui.notify("No terminal sessions yet. Start one with /nvim or another /tuicmd command.", "info");
        return;
      }
      const choices = [
        ...sessions.map((session) => ({ key: `session:${session.id}`, label: `Session #${session.id} · ${session.name || session.command} · ${session.cwd}` })),
        ...annotations.map((item) => ({ key: `annotation:${item.id}`, label: `#${item.id} · ${item.file ? `${item.file}${item.line ? `:${item.line}` : ""}` : "session note"} · ${item.comment}` })),
      ];
      const selected = await ctx.ui.select("Sessions and annotations", choices.map((item) => item.label));
      if (!selected) return;
      const choice = choices.find((item) => item.label === selected);
      if (!choice) return;

      if (choice.key.startsWith("session:")) {
        const id = Number(choice.key.slice(8));
        const session = sessions.find((item) => item.id === id);
        if (!session) return;
        const action = await ctx.ui.select(`Session #${id}`, ["Reopen session", "View annotations"]);
        if (!action) return;
        if (action === "Reopen session") {
          const launch = sessionLaunchDetails(session);
          await runInteractive(launch.name, launch.command, launch.args, ctx, session, pi);
        } else {
          const items = listAnnotations(id);
          const details = items.length
            ? items.map((item) => `#${item.id} · ${item.file ? `${item.file}${item.line ? `:${item.line}` : ""}` : "session note"}\n${item.comment}`).join("\n\n")
            : "No annotations in this session.";
          ctx.ui.notify(`${session.name || session.command} · ${session.cwd}\n\n${details}`, "info");
        }
      } else if (choice.key.startsWith("annotation:")) {
        const id = Number(choice.key.slice(11));
        const item = annotations.find((annotation) => annotation.id === id);
        if (item) ctx.ui.notify(`${item.file ? `${item.file}${item.line ? `:${item.line}` : ""}` : "Session note"}\n\n${item.comment}`, "info");
      }
    },
  });
}

export function syncEnabled(
  pi: ExtensionAPI,
  enabled: string[],
  knownTools: { name: string; cmd: string }[],
  customs: Record<string, string>,
): void {
  for (const name of enabled) {
    const known = knownTools.find((tool) => tool.name === name);
    if (known) registerTuiCommand(pi, name, known.cmd);
    else if (customs[name]) registerTuiCommand(pi, name, customs[name]);
  }
}

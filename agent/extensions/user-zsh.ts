/**
 * Run Pi's user-entered ! / !! commands in non-interactive Zsh with the user's
 * shell environment. Agent bash tool calls remain unchanged.
 * Override the startup file with PI_ZSH_CONFIG (defaults to ~/.zshrc).
 */
import { spawn } from "node:child_process";
import { constants as osConstants, homedir } from "node:os";
import { join } from "node:path";
import type { BashOperations, ExtensionAPI } from "@earendil-works/pi-coding-agent";

const shellPath = process.env.PI_ZSH_PATH || "/bin/zsh";
const startupFile = process.env.PI_ZSH_CONFIG || join(homedir(), ".zshrc");

function quoteZsh(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

function killProcessGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // Fall back to the direct child if process-group signaling is unavailable.
  }
}

const operations: BashOperations = {
  exec(command, cwd, options) {
    return new Promise((resolve) => {
      const child = spawn(shellPath, [], {
        cwd,
        env: options.env ?? process.env,
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"],
      });

      let timedOut = false;
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const abort = () => {
        if (child.pid && process.platform !== "win32") killProcessGroup(child.pid);
        else child.kill("SIGTERM");
      };

      const finish = (exitCode: number | null) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        options.signal?.removeEventListener("abort", abort);
        resolve({ exitCode: timedOut ? 124 : exitCode });
      };

      child.stdin.on("error", () => {});
      child.stdout.on("data", options.onData);
      child.stderr.on("data", options.onData);
      child.on("error", (error) => {
        options.onData(Buffer.from(`zsh: ${error.message}\n`));
        finish(null);
      });
      child.on("close", (code, signal) => {
        const signalNumber = signal
          ? (osConstants.signals as Record<string, number>)[signal]
          : undefined;
        finish(code ?? (signalNumber ? 128 + signalNumber : null));
      });

      options.signal?.addEventListener("abort", abort, { once: true });
      if (options.signal?.aborted) abort();
      if (options.timeout && options.timeout > 0) {
        timer = setTimeout(() => {
          timedOut = true;
          abort();
        }, options.timeout);
      }

      // Load the user's complete shell setup in the command's cwd. Feeding
      // commands on stdin keeps Zsh reading line-by-line, so aliases defined by
      // the startup file are available when it parses the requested command.
      child.stdin.end(
        `setopt aliases\nsource ${quoteZsh(startupFile)} >/dev/null\n${command}\n`,
      );
    });
  },
};

export default function (pi: ExtensionAPI): void {
  pi.on("user_bash", () => ({ operations }));
}

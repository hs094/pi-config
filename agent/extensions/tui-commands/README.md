# Pi TUI Commands

Register interactive tools (lazygit, nvim, htop, and custom commands) as Pi
slash commands. Each runs in the foreground in a PTY rendered inside a Pi
overlay; it is not a background terminal.

## Commands

| Command                  | What it does                 |
| ------------------------ | ---------------------------- |
| `/tuicmd`                | Open the interactive manager |
| `/tuicmd add lg lazygit` | Register `/lg` → `lazygit`   |
| `/tuicmd rm lg`          | Remove `/lg`                 |
| `/lazygit`               | (if enabled) Run lazygit     |
| `/annotations`           | Browse saved sessions and annotations |

In the manager, Enter toggles a tool and / searches. Type the tool's normal quit
key to return to Pi. The overlay title identifies the active Pi command.

## Terminal annotations

While an interactive command is open, press **Ctrl+G**, then **C** to add a
comment without closing it. A multiline draft editor opens in the terminal overlay;
press **Ctrl+S** to save, **Esc** (or **Ctrl+Q**) to cancel, and **Tab** to
edit the location. The extension starts a session record for each interactive
command and stores comments in
`~/.pi/agent/extensions/tui-commands/annotations.sqlite`.

The form appears inside the terminal overlay (not as a Pi-wide dialog). For the
registered `/nvim` command, the extension launches Neovim with a private RPC
socket and pre-fills the current file and cursor line. Other terminal apps show
an optional `file:line` field. Use `/annotations` to browse sessions; choose a
session to view its comments or reopen it. Reopened Neovim sessions render saved
comments inline at their original file/line locations.

The key is a two-key chord rather than plain `C`, so regular editor keystrokes
remain intact. Custom commands that launch Neovim do not currently get automatic
cursor detection; they can still save comments with a manually entered location.

## Settings

The extension and its settings live together in
`~/.pi/agent/extensions/tui-commands/`. Enabled commands and custom commands
are saved in `tui-commands.json`.

Pi auto-loads extensions from this folder. Run `/reload` after installing or
updating the extension.

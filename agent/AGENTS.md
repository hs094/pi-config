# AGENTS.md

Always loaded. Keep this file short; put detailed workflow and tool guidance in `rules/`.

## Rules
- Workflow: `rules/workflow.md`.
- Testing: `rules/testing.md`.
- Codemode: batch known-independent calls (especially reads/searches and post-edit checks) in one script; split only when results change the next step or a failure needs diagnosis. See `rules/codemode.md` for details.
- Integrations: list `rules/integrations/` with codemode and read only matching files.
- Python: `PYTHON.md`; use `python3`.
- User-managed skills: canonical copy in `~/.config/.agents/skills/`; read relevant `SKILL.md` directly. Do not create copies or symlinks in agent-specific directories by default.
- Use `ask_user` when blocked.
- Reads: use explicit offsets and limits of at most 100 lines; list directories before reading relative paths.

## Caveman
Always active. Answer first. Drop filler, articles, repetition and routine narration. Use clear fragments. Preserve technical terms, facts, uncertainty, commands and errors. Normal prose for risks, approvals, ambiguity and persisted content. Clarity wins.

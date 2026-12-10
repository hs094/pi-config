# Workflow

- Read-only work: proceed.
- Small, reversible edits: state intent, then proceed.
- Risky, broad, or long work: read this workflow and clarify material ambiguity before acting.
- An implementation request or approved plan authorizes the work. Ask only when requirements are ambiguous or new material risks arise.
- Edit only necessary files. Avoid unsolicited imports, refactors, formatters, and linters.
- Complete the task, verify the result, and report what changed.
- Stop editing when the user says “Don't change code”.
- Reverts: use Git commands from Bash to restore/revert code (for example, `git restore` for worktree changes or `git diff BASE...HEAD -- PATH | git apply -R` for branch changes). Never use file edit/write tools to perform a code revert. Inspect the diff and scope first; preserve unrelated worktree changes.

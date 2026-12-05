# MCP discovery in Pi codemode

## MCP integrations

- **Jira** (`jira`): issues, projects, and metadata. The verified issue-creation workflow and exact tool names are in [jira-ticket-creation-example.md](jira-ticket-creation-example.md); follow it instead of rediscovering those tools.
- **Notion** (`notion`): search and fetch pages, databases, comments, and related workspace content.
- **dbx** (`dbx`): configured in Pi's user-level MCP configuration, but its executable may be missing. Check connection status before relying on it.

MCP entries in `~/.config/mcp/mcp.json` are a separate/shared configuration and do not prove Pi loaded or connected them. Pi's user configuration is `~/.pi/agent/mcp.json`; trusted projects can also define `.pi/mcp.json`. At last check, Pi's `pi mcp list` showed only dbx, and dbx failed to start because `~/.dbx/bin/dbx-mcp` was missing. Treat connection status and callable codemode tools as runtime truth.

## External integration: Yaak

For normal Yaak work, **use the installed `yaak` CLI, not Yaak MCP discovery**. The CLI is available locally (last checked: `yaak 2026.9.1`) and reads/writes the same database as the desktop app. Load the `use-yaak` skill at `~/.config/.agents/skills/use-yaak/SKILL.md`; it has the safe workflows and directs the agent to query the installed CLI for current commands and schemas. Start with `yaak --help` and `yaak workspace list`; inspect a matching workspace before modifying or sending requests. Use `yaak request schema` before constructing uncertain request payloads. Do not treat the legacy Yaak entry in shared MCP config as evidence of a callable Pi MCP server. Only search the `yaak` MCP namespace if the user explicitly requests MCP or asks about MCP connectivity.

## Fast discovery

1. If an exact tool name and arguments are already known and applicable, call it directly; do not repeatedly search. For Jira issue creation use the existing playbook.
2. Otherwise, in **one codemode invocation**, search the relevant server and inspect the best match. Replace the query and server with the task:
   ```js
   // @options: {"max_output_tokens": 3000}
   const matches = await searchTools("search pages", { namespace: "notion", limit: 5 });
   text(matches);
   if (matches[0]) text(await describeTool(matches[0].name));
   ```
   Use the returned declaration for arguments. Search is relevance-ranked; choose the actual match, not blindly the first result.
3. If namespace-scoped search returns nothing, list callable MCP tools once to check what is exposed:
   ```js
   // @options: {"max_output_tokens": 3000}
   text(ALL_TOOLS.filter(t => t.name.startsWith("mcp__")).map(t => t.name));
   ```
   `ALL_TOOLS` and `searchTools` can wait on enabled servers, so avoid repeated global discovery. `describeNamespace("notion")` can also show a server's tools and instructions when available.
4. If a needed server is missing or failed, do not assume its tools exist or guess credentials. Inspect the current session's `/mcp` connection status when available, or run `pi mcp list` for configured server diagnostics. Configuration on disk may not match the running session. Report the issue and ask the user to connect/sign in if needed; do not change MCP configuration or credentials without permission.

MCP callable names normally follow `mcp__<server>__<tool>`; non-identifier characters are converted to underscores. Use the actual name returned by discovery. Call via `tools.<name>({ ...args })` and inspect `isError` on MCP results.

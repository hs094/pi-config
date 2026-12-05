# Yaak

- For normal Yaak work, use the installed `yaak` CLI, not MCP discovery. Start with `yaak --help` and `yaak workspace list`; inspect a matching workspace before modifying it or sending requests.
- Use `yaak request schema` before constructing uncertain request payloads.
- Load the `use-yaak` skill for safe workflows and current CLI commands.
- Search the `yaak` MCP namespace only when the user explicitly requests MCP or asks about MCP connectivity. See [mcp-discovery.md](../../mcp-discovery.md).

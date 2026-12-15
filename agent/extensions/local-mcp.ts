import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export default function (pi) {
  const path = join(
    process.env.PI_CODING_AGENT_DIR ||
      join(homedir(), ".pi", "agent"),
    "mcp.local.json"
  );

  if (!existsSync(path)) return;

  const { mcpServers = {} } =
    JSON.parse(readFileSync(path, "utf8"));

  for (const [name, config] of Object.entries(mcpServers)) {
    pi.registerMcpServer(name, config);
  }
}

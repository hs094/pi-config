# pi

Personal configuration and tooling for the [pi coding agent](https://github.com/earendil-works/pi-coding-agent) — settings, custom extensions, curated skills, and workflows. Clone into `~/.pi` to use.

## Layout

| Path | Contents |
| --- | --- |
| `agent/AGENTS.md` | Always-loaded agent instructions and pointers to detailed rules |
| `agent/rules/workflow.md` | Workflow, edit-scope, and verification guidance |
| `agent/rules/codemode.md` | Codemode/tool-use guidance |
| `agent/rules/integrations/` | Scoped guidance for Jira, Notion, DBX, and Yaak |
| `agent/settings.json` | Agent configuration: models, themes, packages, follow-up/steering modes |
| `agent/extensions/` | Custom pi extensions |
| `agent/skills/` | Curated skills |
| `agent/themes/` | Custom themes |

## Install

```sh
git clone git@github.com:hs094/Pi.git ~/.pi
```

The `agent/` directory is pi's default config location; extensions and skills are picked up automatically. See `agent/settings.json` for the enabled package list.

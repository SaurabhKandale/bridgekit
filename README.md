# Bridgekit

**Bridgekit** is an open-source directory, compatibility layer, and config converter for AI coding agents. It indexes **100+ plugins, step-by-step skills (`SKILL.md`), and Model Context Protocol (MCP) servers**, checks cross-agent compatibility and requirements upfront, and formats ready-to-paste installs for **Google Antigravity, Cursor, Claude Code, and OpenAI Codex**.

## Features

- **Unified Directory (Plugins, Skills & MCP Servers):** Browse by category or grid with instant `Ctrl K` global search, per-agent filtering, and shareable tool deep links.
- **4-Agent Install Dock:** Ready-to-paste commands and configs (`mcp_config.json`, `.cursor/mcp.json`, `cursor://` 1-click deeplinks, `claude mcp add`, `config.toml`), with automatic persistence of your preferred coding agent.
- **1-Click Starter Stacks (`#/stacks`):** Curated bundles for students, full-stack web devs, backend/SQL engineers, and QA/code review teams that generate a single merged setup config.
- **Interactive Config & Repo Converter (`#/convert`):** Paste any `.mcp.json`, Claude `hooks.json`, or public GitHub URL to check compatibility and convert configs for all 4 coding agents directly in the browser.
- **Static Compatibility & Safety Checks (`scripts/analyze-compatibility.ts`):**
  - Flags nested `hooks/hooks.json`, `${CLAUDE_PLUGIN_ROOT}` variables, and Claude tool matchers (`Edit|Write|Bash`).
  - Wraps legacy HTTP+SSE MCP servers with an `npx -y mcp-remote` bridge for Antigravity and Codex.
  - Highlights official built-in equivalents, system prerequisites, required environment variables, trust tiers, and local script warnings.
- **Built for AI Agents:** Publishes free, zero-auth `public/catalog.json` and `public/llms.txt` feeds plus 1-click **Agent prompt** buttons.

## Local Development

```bash
npm install
npm run build:catalog
npm run typecheck
npm test
npm run dev
```

## Project Structure

```text
bridgekit/
├── .agents/product-marketing.md # Product positioning & messaging reference
├── .github/workflows/sync.yml   # Test, build & GitHub Pages deploy workflow
├── data/
│   ├── sources.json             # Pluggable GitHub sources (plugins, skills, MCP servers)
│   ├── native-antigravity.json  # Official Antigravity Marketplace registry
│   ├── native-cursor.json       # Official Cursor Directory registry
│   └── seed-plugins.json        # 100 structured catalog entries
├── scripts/
│   ├── sync-catalog.ts          # GitHub metadata fetcher
│   ├── diff-registry.ts         # Official native integration deduplication
│   ├── analyze-compatibility.ts # Manifest, hooks, subagent, MCP & license checker
│   └── build-catalog.ts         # 4-agent command generator + Zod catalog builder
├── src/                         # React + Vite + Tailwind CSS + Fuse.js UI
├── tests/                       # Vitest unit tests (compatibility + converter)
└── public/
    ├── catalog.json             # Generated JSON feed for UI & AI agents
    ├── llms.txt                 # AI-crawler index pointing to catalog.json
    ├── robots.txt               # Crawler rules
    └── favicon.svg              # Bridgekit icon
```

## License

MIT — see [LICENSE](./LICENSE).

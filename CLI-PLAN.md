# Bridgekit CLI Plan (`bridgekit-cli`)

**Status:** Planned (not yet built or published to npm)  
**Last updated:** 2026-12-28

---

## 1. Purpose & Positioning

`bridgekit-cli` is a tiny (~40 KB), zero-shell, cross-platform Node.js CLI that complements the Bridgekit web app by focusing strictly on the gaps existing tools do not cover:

- **What already exists (do NOT replace):**
  - `npx skills add <owner/repo> --skill <name> -a <agent>` (Vercel Labs) already handles standalone `SKILL.md` skills across Antigravity, Cursor, Claude Code, and Codex.
  - `agy plugin import claude` and `/migrate-agent-settings` (Google Antigravity) already migrate existing local Claude Code setups into Antigravity.
- **What `bridgekit-cli` solves:**
  1. **Pre-install compatibility & safety audit (`check`):** Inspects any local path, config file, or GitHub URL and reports exact compatibility across Antigravity, Cursor, Claude Code, and Codex (including Antigravity's fail-open `PreToolUse` exit-code-2 blocking warning, SSE bridges, missing env vars, and local scripts) — usable by developers and plugin authors in CI.
  2. **Direct cross-agent conversion & safe install (`convert` / `install`):** Converts Claude Code plugins (`commands/*.md` → `SKILL.md`, `hooks/hooks.json` → native `.agents/hooks.json` / `.codex/hooks.json`, `.mcp.json` → `mcp_config.json` / `.cursor/mcp.json` / `config.toml`) **without requiring Claude Code to be installed**.

---

## 2. Package Name & Distribution

Checked against `https://registry.npmjs.org` on `2026-12-28`:

- `bridgekit` — **Taken**
- `bridgekit-cli` — **Available** (recommended default)
- `@bridgekit/cli` — **Available** (scoped alternative)

**Zero bundled third-party tools:** The npm package contains only the CLI engine and shared rules — it **never** bundles third-party skills, plugins, or MCP servers. At runtime, it reads live `https://saurabhkandale.github.io/bridgekit/catalog.json` and fetches only the requested tool directly from GitHub on the user's machine.

> **Rollout rule:** Do **not** display `npx bridgekit-cli ...` install commands on the live Bridgekit website until the package is actually published and verified on npmjs.com.

---

## 3. Command Interface

```bash
# 1. Read-only compatibility & safety audit (safe for CI / PR checks)
npx bridgekit-cli check <local-path-or-github-url-or-catalog-id> [--agent antigravity|cursor|claude|codex|all] [--json]

# 2. Preview converted files without writing anything
npx bridgekit-cli convert <config-or-plugin-url> --agent antigravity|cursor|claude|codex [--out <dir>]

# 3. Install & convert a catalog tool or public GitHub URL safely
npx bridgekit-cli install <catalog-id-or-github-url> --agent antigravity|cursor|claude|codex [--scope project|global] [--dry-run] [--allow-hooks]
```

### Exit Codes (for CI & GitHub Action reuse)
- `0` — Compatible / converted cleanly (or warnings only)
- `1` — Hard incompatibility, invalid input, or broken config
- `2` — Safety gate triggered (e.g. `PreToolUse` blocking hook or local scripts requiring explicit `--allow-hooks` review)

---

## 4. Asset Handling Matrix (What Is Automated vs. Manual)

| Asset Type | Automation Level | CLI Behavior | Honest Limits (Must Warn) |
| :--- | :--- | :--- | :--- |
| **Skills (`SKILL.md`)** | ~99% automated | Downloads folder at `pinnedCommitSha` into `.agents/skills/`, `~/.gemini/config/skills/`, `.cursor/skills/`, or `~/.claude/skills/`; validates frontmatter (`name`, `description`). | Flags bundled `.sh`/`.py` helper scripts; never executes them. |
| **MCP Servers** | ~95% automated | Safely parses and merges into `mcp_config.json`, `.cursor/mcp.json` (translating `${VAR}` → `${env:VAR}`), `.mcp.json`, or `~/.codex/config.toml` (`[mcp_servers.<name>.env]` + `http_headers`). Wraps legacy SSE in `npx -y mcp-remote` for Antigravity & Codex. | Cannot invent API keys or install Docker/Python/Node; writes obvious placeholders and prints missing env vars. Points official native integrations (GitHub, Supabase) to the editor's official marketplace. |
| **Claude Plugins (`.claude-plugin`)** | ~75–85% automated | Copies `skills/`, converts `commands/*.md` → `SKILL.md` with valid frontmatter, merges `.mcp.json`, and converts `hooks/hooks.json` structure (Antigravity PascalCase + tool mapping, or `.codex/hooks.json`). | 1. **`PreToolUse` scripts:** Cannot safely auto-rewrite arbitrary Python/Bash from `exit 2` to Antigravity `exit 0` + `{"decision":"deny"}` — prints loud warning + example snippet.<br>2. **Subagent prose (`agents/*.md`):** Maps tool frontmatter, warns that markdown body may mention Claude-only commands.<br>3. **LSP / Proprietary OAuth:** Refuses cleanly (`Not supported`). |

---

## 5. Shared Architecture & Maintenance Model

- **Single source of truth:** Reuse `src/data/agentSupportMatrix.ts`, `src/utils/configConverter.ts`, and `src/utils/security.ts` directly inside `packages/cli` (or `cli/`). Website, Matrix, Converter, and CLI never duplicate compatibility rules.
- **When a tool changes (frequent):** Update `public/catalog.json` via `sync` / `build:catalog` / `verify:catalog` and push to GitHub Pages. Both the website and CLI pick up the new commit SHA, paths, and env vars immediately with **zero npm republish**.
- **When an agent's format changes (occasional):** Update `agentSupportMatrix.ts` + `configConverter.ts`, bump the CLI patch version, and run `npm publish`. Add a `minCliVersion` field to `catalog.json` so outdated cached CLI runs warn the user to run `npx bridgekit-cli@latest`.

---

## 6. Seven Non-Negotiable Security Invariants

1. **Zero shell execution:** Never call `git clone`, `cp`, `sh`, or `child_process.exec`. Use Node's built-in `fetch` + `fs` APIs only — zero shell-injection surface, identical behavior on Windows, macOS, and Linux.
2. **Never execute untrusted repo code during install:** Pure HTTPS download + JSON/TOML/Markdown transform only. Never run `npm install`, `postinstall`, hooks, or bundled scripts.
3. **Commit-SHA pinning:** For catalog entries, fetch strictly from `pinnedCommitSha` (not mutable `main`).
4. **Strict path-traversal containment:** Verify every output path resolves strictly inside the target agent directory (`path.resolve(dest, rel).startsWith(dest + path.sep)`). Reject `..`, absolute paths, symlinks, and prototype keys (`__proto__`, `constructor`, `prototype`).
5. **Opt-in hooks & scripts (`--allow-hooks`):** Never silently enable lifecycle hooks or local scripts. Print every script path + upstream GitHub link and require explicit confirmation (with Antigravity's `PreToolUse` fail-open warning).
6. **Atomic writes, `.bak` backups & `--dry-run`:** Show exact file paths before writing, automatically back up existing `mcp_config.json` / `config.toml` / `hooks.json` to `.bak`, and write atomically (`.tmp` → rename).
7. **Zero telemetry & zero credential access:** Never reads existing user secrets or phones home.

---

## 7. Legal & Open-Source Rules

- Only auto-install permissively licensed open-source tools (`MIT`, `Apache-2.0`, `BSD`, `ISC`). Refuse proprietary/unlicensed repos and link to upstream instead.
- Preserve upstream `LICENSE` and copyright files when copying folders.
- Never bypass proprietary OAuth, paywalls, or private repositories.
- State clearly that Bridgekit is an independent open-source project not affiliated with Anthropic, Google, Cursor, or OpenAI.

---

## 8. Testing & Rollout Checklist

- [ ] Build CLI locally in `cli/` reusing `src/utils/configConverter.ts`, `src/data/agentSupportMatrix.ts`, and `src/utils/security.ts`.
- [ ] Add automated Vitest suite covering all 30 catalog entries in `--dry-run` / temp-dir mode (verifying valid JSON/TOML/YAML, path containment, and zero crashes).
- [ ] Manually test 4 representative tools on a real machine before publishing:
  1. 1 Skill (`ui-ux-pro-max`)
  2. 1 Claude `commands/` Plugin (`code-review`)
  3. 1 Hooks Plugin (`hookify`)
  4. 2 MCP Servers (`context7-mcp` + `firecrawl-mcp`)
- [ ] Create free npm account and publish `bridgekit-cli` (`npm publish --access public`).
- [ ] Add optional **CLI / Manual config** toggle on the Bridgekit website only after `npx bridgekit-cli@latest` is verified live on npm.
- [ ] Add reusable GitHub Action (`uses: SaurabhKandale/bridgekit-action@v1`) for plugin authors to run `bridgekit-cli check` on pull requests.

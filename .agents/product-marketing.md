# Bridgekit — Product Marketing Context

**Document version:** 1.0  
**Last updated:** 2026-12-27

## 1. Product Overview
- **One-line description:** An open-source directory for finding and installing plugins, skills, and MCP servers in any AI coding agent.
- **What it does:** Bridgekit indexes 100+ open-source Claude Code plugins, step-by-step skills (`SKILL.md`), and Model Context Protocol (MCP) tool servers. For every tool, it formats ready-to-paste install commands for Google Antigravity, Cursor, Claude Code, and OpenAI Codex, and flags compatibility tweaks, prerequisites, and local scripts before you install.
- **Category:** Open-source developer tool directory / AI coding agent package index.
- **Business model:** 100% free and open source (static site + public `catalog.json` feed, zero auth required).

## 2. Target Audience
- **Primary users:** Software developers, indie builders, and computer science / software engineering students using AI coding agents (Google Antigravity, Cursor, Claude Code, OpenAI Codex).
- **Jobs to be done:**
  1. Discover trustworthy plugins, skills, and MCP servers without digging through dozens of GitHub repos.
  2. Copy the exact install command or config file for *my* coding agent without translating paths or JSON formats by hand.
  3. Know upfront if a tool needs Node/Python/Docker, API keys, local script review, or a compatibility bridge.

## 3. Competitive Landscape & Differentiation
- **Direct alternatives:** `claudemarketplaces.com`, `mcp.so`, `smithery.ai`, `cursor.directory`.
- **How they fall short:** Single-agent lock-in (Claude-only or Cursor-only), raw copy-paste commands without compatibility checks, or cluttered marketing walls.
- **Bridgekit's differentiation:**
  - **All 3 formats in one place:** Plugins, Skills (`SKILL.md`), and MCP Servers.
  - **4-agent install parity:** Side-by-side commands for Antigravity, Cursor, Claude Code, and Codex.
  - **Upfront compatibility & safety notes:** Flags Claude-only hooks, legacy SSE bridges, built-in native equivalents, prerequisites, and local scripts.
  - **Agent-readable `catalog.json` + `llms.txt`:** Coding agents can query and install directly.

## 4. Customer Language & Tone
- **Voice:** Plain-English, developer-native, respectful of beginners and students. Clear beats clever.
- **Words to use:** coding agent, plugins, skills (instruction guides), MCP servers (external tools), ready, needs tweaks, needs bridge, built-in, requirements, local scripts.
- **Words to avoid:** "AI-powered", "supercharge", "revolutionary", "missing in both", unexplained internal enum codes (`CLAUDE_HOOKS_SCHEMA`), excessive em dashes (`—`), or claims unsupported by the current audit state.

## 5. Brand Values
- **Work in your agent, not just one:** Every tool shows setup commands for Antigravity, Cursor, Claude Code, and Codex.
- **No surprises after you copy:** Requirements, env vars, local scripts, and compatibility tweaks are shown before you run anything.
- **Beginner-readable, developer-accurate:** Plain English for concepts, exact copy-paste syntax for commands and configs.
- **Open data by default:** Everything on the site is also available as a free, zero-auth `catalog.json` feed.

## Changelog
- **2026-12-27 (v1.0):** Initial product marketing context drafted from codebase audit using `coreyhaines31/marketingskills`.

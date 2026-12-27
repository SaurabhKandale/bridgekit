import { describe, expect, it } from 'vitest';
import { analyzeAndConvertConfig, parseGithubRepoInput } from '../src/utils/configConverter.ts';

describe('configConverter', () => {
  it('converts a standard stdio .mcp.json for all 4 coding agents and extracts env vars', () => {
    const input = JSON.stringify({
      mcpServers: {
        postgres: {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-postgres', '${DATABASE_URL}'],
          env: { POSTGRES_URL: '${POSTGRES_URL}' },
        },
      },
    });

    const res = analyzeAndConvertConfig(input);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.result.detectedFormat).toBe('mcp-json');
    expect(res.result.serverCount).toBe(1);
    expect(res.result.envVars).toEqual(['DATABASE_URL', 'POSTGRES_URL']);
    expect(res.result.outputs.antigravity).toContain('@modelcontextprotocol/server-postgres');
    expect(res.result.outputs.claude).toContain('claude mcp add postgres -- npx -y');
    expect(res.result.outputs.codex).toContain('[mcp_servers.postgres]');
    expect(res.result.outputs.cursorDeeplink).toMatch(/^cursor:\/\/anysphere\.cursor-deeplink/);
  });

  it('wraps legacy SSE MCP servers with mcp-remote for Antigravity and Codex', () => {
    const input = JSON.stringify({
      mcpServers: {
        datadog: {
          type: 'sse',
          url: 'https://mcp.datadoghq.example/v1/sse',
        },
      },
    });

    const res = analyzeAndConvertConfig(input);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.result.findings.some((f) => f.severity === 'warning' && f.title.includes('SSE'))).toBe(
      true,
    );
    expect(res.result.outputs.antigravity).toContain('mcp-remote');
    expect(res.result.outputs.codex).toContain('mcp-remote');
    expect(res.result.outputs.cursor).toContain('https://mcp.datadoghq.example/v1/sse');
  });

  it('converts Claude hooks.json nested schema, tool matchers, and CLAUDE_PLUGIN_ROOT', () => {
    const input = JSON.stringify({
      hooks: {
        PostToolUse: [
          {
            matcher: 'Edit|Write|Bash',
            command: '${CLAUDE_PLUGIN_ROOT}/scripts/lint.sh',
          },
        ],
      },
    });

    const res = analyzeAndConvertConfig(input);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.result.detectedFormat).toBe('claude-hooks');
    expect(res.result.findings.length).toBeGreaterThanOrEqual(3);
    expect(res.result.outputs.antigravity).toContain('postToolUse');
    expect(res.result.outputs.antigravity).toContain('edit_file|write_file|run_command');
    expect(res.result.outputs.antigravity).toContain('./scripts/lint.sh');
  });

  it('parses GitHub repository URLs and owner/repo slugs', () => {
    expect(parseGithubRepoInput('https://github.com/anthropics/skills')).toEqual({
      owner: 'anthropics',
      repo: 'skills',
    });
    expect(parseGithubRepoInput('modelcontextprotocol/servers.git')).toEqual({
      owner: 'modelcontextprotocol',
      repo: 'servers',
    });
    expect(parseGithubRepoInput('not-a-repo')).toBeNull();
  });
});

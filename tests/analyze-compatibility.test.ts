import { describe, expect, it } from 'vitest';
import {
  analyzePluginCompatibility,
  detectMcpTransport,
} from '../scripts/analyze-compatibility.ts';
import { buildCatalogFromSnapshots } from '../scripts/build-catalog.ts';
import { computeNativeStatus } from '../scripts/diff-registry.ts';
import type {
  NativeRegistryFile,
  NativeStatus,
  RawPluginSnapshot,
} from '../src/types/catalog.ts';

const MISSING_BOTH: NativeStatus = {
  antigravity: 'missing',
  cursor: 'missing',
};

function makeBaseSnapshot(overrides: Partial<RawPluginSnapshot> = {}): RawPluginSnapshot {
  return {
    id: 'clean-stdio-plugin',
    kind: 'plugin',
    name: 'clean-stdio-plugin',
    displayName: 'Clean Stdio Plugin',
    description: 'A clean Claude plugin with stdio MCP and a valid SKILL.md.',
    category: 'Developer Tools',
    license: 'MIT',
    repositoryUrl: 'https://github.com/example/clean-stdio-plugin',
    sourceRepo: 'example/clean-stdio-plugin',
    pinnedCommitSha: 'abcdef1234567890abcdef1234567890abcdef12',
    lastChecked: '2026-12-26T00:00:00.000Z',
    tags: ['mcp', 'stdio'],
    requiredEnvVars: [],
    hasLocalScripts: false,
    files: ['.claude-plugin/plugin.json', '.mcp.json', 'skills/clean-helper/SKILL.md'],
    skills: [
      {
        folderName: 'clean-helper',
        frontmatterName: 'clean-helper',
        frontmatterDescription: 'Helps with clean workflows.',
        hasFrontmatter: true,
      },
    ],
    commands: [],
    agents: [],
    mcpConfigPath: '.mcp.json',
    mcpServers: [
      {
        name: 'clean-mcp',
        command: 'npx',
        args: ['-y', '@example/clean-mcp'],
      },
    ],
    ...overrides,
  };
}

describe('analyzePluginCompatibility', () => {
  it('passes a valid clean stdio + SKILL.md plugin as ready with zero issues', () => {
    const result = analyzePluginCompatibility(makeBaseSnapshot(), MISSING_BOTH);

    expect(result.compatibility.overallStatus).toBe('ready');
    expect(result.compatibility.antigravityStatus).toBe('ready');
    expect(result.compatibility.cursorStatus).toBe('ready');
    expect(result.compatibility.codexStatus).toBe('ready');
    expect(result.compatibility.issues).toHaveLength(0);
    expect(result.components.mcpTransports).toEqual(['stdio']);
    expect(result.components.skillsCount).toBe(1);
    expect(result.securityNotice).toBeUndefined();
  });

  it('passes Streamable HTTP MCP endpoint as ready for both Antigravity and Cursor', () => {
    const snapshot = makeBaseSnapshot({
      mcpServers: [
        {
          name: 'remote-http',
          url: 'https://mcp.example.com/mcp',
        },
      ],
    });

    const result = analyzePluginCompatibility(snapshot, MISSING_BOTH);

    expect(result.compatibility.overallStatus).toBe('ready');
    expect(result.compatibility.antigravityStatus).toBe('ready');
    expect(result.compatibility.cursorStatus).toBe('ready');
    expect(result.compatibility.codexStatus).toBe('ready');
    expect(result.components.mcpTransports).toEqual(['streamable-http']);
  });

  it('detects nested Claude hooks/hooks.json and explicitly marks as partial', () => {
    const snapshot = makeBaseSnapshot({
      files: ['.claude-plugin/plugin.json', 'hooks/hooks.json', 'scripts/check.sh'],
      hooksJsonPath: 'hooks/hooks.json',
      hooksJsonContent: JSON.stringify({
        hooks: {
          SessionStart: [
            {
              hooks: [{ type: 'command', command: './scripts/check.sh' }],
            },
          ],
        },
      }),
      mcpServers: [],
    });

    const result = analyzePluginCompatibility(snapshot, MISSING_BOTH);

    expect(result.compatibility.overallStatus).toBe('partial');
    expect(result.compatibility.antigravityStatus).toBe('partial');
    expect(result.components.hasHooks).toBe(true);
    expect(result.securityNotice).toBeDefined();

    const nestedIssue = result.compatibility.issues.find((i) => i.code === 'NESTED_HOOKS_JSON');
    expect(nestedIssue).toBeDefined();
    expect(nestedIssue?.message).toBe(
      'Nested hooks/hooks.json requires manual flattening to root hooks.json with relative paths for Antigravity',
    );
  });

  it('detects ${CLAUDE_PLUGIN_ROOT} variable usage inside hooks and Claude tool matchers', () => {
    const snapshot = makeBaseSnapshot({
      files: ['.claude-plugin/plugin.json', 'hooks/hooks.json'],
      hooksJsonPath: 'hooks/hooks.json',
      hooksJsonContent: JSON.stringify({
        hooks: {
          PostToolUse: [
            {
              matcher: 'Edit|Write|Bash',
              hooks: [
                {
                  type: 'command',
                  command: '${CLAUDE_PLUGIN_ROOT}/scripts/lint.sh',
                },
              ],
            },
          ],
        },
      }),
      mcpServers: [],
    });

    const result = analyzePluginCompatibility(snapshot, MISSING_BOTH);

    expect(result.compatibility.overallStatus).toBe('partial');
    expect(result.compatibility.antigravityStatus).toBe('partial');
    const codes = result.compatibility.issues.map((i) => i.code);
    expect(codes).toContain('NESTED_HOOKS_JSON');
    expect(codes).toContain('CLAUDE_PLUGIN_ROOT_VAR');
    expect(codes).toContain('CLAUDE_TOOL_MATCHERS');
  });

  it('detects ${CLAUDE_PLUGIN_ROOT} inside MCP server args', () => {
    const snapshot = makeBaseSnapshot({
      mcpServers: [
        {
          name: 'local-node',
          command: 'node',
          args: ['${CLAUDE_PLUGIN_ROOT}/dist/server.js'],
        },
      ],
    });

    const result = analyzePluginCompatibility(snapshot, MISSING_BOTH);

    expect(result.compatibility.antigravityStatus).toBe('partial');
    expect(result.compatibility.issues.map((i) => i.code)).toContain('CLAUDE_PLUGIN_ROOT_VAR');
  });

  it('flags legacy HTTP+SSE MCP as incompatible for Antigravity and ready for Cursor', () => {
    const sseByUrl = makeBaseSnapshot({
      mcpServers: [
        {
          name: 'legacy-sse',
          url: 'https://mcp.example.com/v1/sse',
        },
      ],
    });

    const result = analyzePluginCompatibility(sseByUrl, MISSING_BOTH);

    expect(detectMcpTransport({ name: 'a', url: 'https://x.io/sse' })).toBe('sse');
    expect(detectMcpTransport({ name: 'b', url: 'https://x.io/mcp', type: 'sse' })).toBe('sse');
    expect(detectMcpTransport({ name: 'c', url: 'https://x.io/mcp' })).toBe('streamable-http');

    expect(result.compatibility.overallStatus).toBe('sse-cursor-only');
    expect(result.compatibility.antigravityStatus).toBe('incompatible');
    expect(result.compatibility.cursorStatus).toBe('ready');
    expect(result.compatibility.codexStatus).toBe('incompatible');

    const sseIssue = result.compatibility.issues.find((i) => i.code === 'MCP_LEGACY_SSE');
    expect(sseIssue).toBeDefined();
    expect(sseIssue?.workaround).toContain('npx -y mcp-remote');
  });

  it('detects SKILL.md folder/frontmatter name mismatch and missing description', () => {
    const snapshot = makeBaseSnapshot({
      skills: [
        {
          folderName: 'tf-plan',
          frontmatterName: 'wrong-skill-name',
          frontmatterDescription: '',
          hasFrontmatter: true,
        },
      ],
    });

    const result = analyzePluginCompatibility(snapshot, MISSING_BOTH);

    expect(result.compatibility.overallStatus).toBe('partial');
    expect(result.compatibility.antigravityStatus).toBe('partial');
    const codes = result.compatibility.issues.map((i) => i.code);
    expect(codes).toContain('SKILL_FRONTMATTER_MISMATCH');
    expect(codes).toContain('SKILL_MISSING_DESCRIPTION');
  });

  it('detects non-kebab-case name, legacy commands/*.md, and Claude subagent tool names', () => {
    const snapshot = makeBaseSnapshot({
      name: 'MyInvalid_Plugin',
      commands: ['commands/deploy.md'],
      agents: [
        {
          fileName: 'reviewer.md',
          tools: ['Read', 'Bash'],
          hasSubagentFlag: false,
        },
      ],
      mcpServers: [],
    });

    const result = analyzePluginCompatibility(snapshot, MISSING_BOTH);

    expect(result.compatibility.overallStatus).toBe('partial');
    const codes = result.compatibility.issues.map((i) => i.code);
    expect(codes).toContain('INVALID_NAME_KEBAB');
    expect(codes).toContain('LEGACY_COMMANDS_DIR');
    expect(codes).toContain('SUBAGENT_TOOL_MISMATCH');
  });

  it('marks proprietary OAuth or restrictive license plugins as upstream-only', () => {
    const oauthSnap = makeBaseSnapshot({ usesProprietaryOAuth: true });
    const oauthRes = analyzePluginCompatibility(oauthSnap, MISSING_BOTH);
    expect(oauthRes.compatibility.overallStatus).toBe('upstream-only');
    expect(oauthRes.compatibility.antigravityStatus).toBe('upstream-only');
    expect(oauthRes.compatibility.cursorStatus).toBe('upstream-only');

    const proprietarySnap = makeBaseSnapshot({ license: 'Proprietary' });
    const propRes = analyzePluginCompatibility(proprietarySnap, MISSING_BOTH);
    expect(propRes.compatibility.overallStatus).toBe('upstream-only');
    expect(propRes.compatibility.issues.map((i) => i.code)).toContain(
      'RESTRICTIVE_OR_MISSING_LICENSE',
    );
  });
});

describe('diff-registry & catalog builder', () => {
  it('matches native official plugins via aliases without duplicating them', () => {
    const agyReg: NativeRegistryFile = {
      tool: 'antigravity',
      lastUpdated: '2026-12-26T00:00:00.000Z',
      plugins: [
        {
          id: 'netlify',
          name: 'Netlify',
          aliases: ['netlify-deploy'],
          listingUrl: 'https://antigravity.google/marketplace/netlify',
          lastVerified: '2026-12-26',
          sourceUrl: 'https://antigravity.google/marketplace',
        },
      ],
    };
    const cursorReg: NativeRegistryFile = {
      tool: 'cursor',
      lastUpdated: '2026-12-26T00:00:00.000Z',
      plugins: [],
    };

    const status = computeNativeStatus(
      { id: 'netlify-deploy', name: 'netlify-deploy' },
      agyReg,
      cursorReg,
    );

    expect(status.antigravity).toBe('official');
    expect(status.cursor).toBe('missing');
    expect(status.antigravityUrl).toBe('https://antigravity.google/marketplace/netlify');
  });

  it('builds a Zod-valid catalog with 4-agent install commands for plugins, skills, and MCP servers', () => {
    const skillSnap = makeBaseSnapshot({
      id: 'ui-ux-pro-max',
      kind: 'skill',
      name: 'ui-ux-pro-max',
      sourceRepo: 'nextlevelbuilder/ui-ux-pro-max-skill',
      subdirectory: '.claude/skills/ui-ux-pro-max',
      mcpServers: [],
      files: ['SKILL.md'],
      skills: [
        {
          folderName: 'ui-ux-pro-max',
          frontmatterName: 'ui-ux-pro-max',
          frontmatterDescription: 'UI/UX design intelligence.',
          hasFrontmatter: true,
        },
      ],
    });
    const mcpSnap = makeBaseSnapshot({
      id: 'sqlite-mcp-server',
      kind: 'mcp-server',
      name: 'sqlite-mcp-server',
      skills: [],
      files: ['.mcp.json'],
      mcpServers: [
        {
          name: 'sqlite',
          command: 'uvx',
          args: ['mcp-server-sqlite'],
        },
      ],
    });

    const catalog = buildCatalogFromSnapshots([makeBaseSnapshot(), skillSnap, mcpSnap]);
    expect(catalog.totalPlugins).toBe(3);
    expect(catalog.stats.pluginsCount).toBe(1);
    expect(catalog.stats.skillsCount).toBe(1);
    expect(catalog.stats.mcpServersCount).toBe(1);

    const [pluginEntry, skillEntry, mcpEntry] = catalog.plugins;
    expect(pluginEntry?.installCommands.antigravity).toContain('agy plugin install');
    expect(pluginEntry?.installCommands.cursor).toContain('cursor://');
    expect(pluginEntry?.installCommands.claude).toContain('claude plugin install');
    expect(pluginEntry?.installCommands.codex).toContain('codex mcp add');

    expect(skillEntry?.installCommands.antigravity).toContain('~/.gemini/config/skills/ui-ux-pro-max');
    expect(skillEntry?.installCommands.cursor).toContain('.cursor/rules/ui-ux-pro-max.mdc');
    expect(skillEntry?.installCommands.claude).toContain('~/.claude/skills/ui-ux-pro-max');
    expect(skillEntry?.installCommands.codex).toContain('~/.codex/skills/ui-ux-pro-max');

    expect(mcpEntry?.installCommands.antigravity).toContain('"mcpServers"');
    expect(mcpEntry?.installCommands.cursor).toContain('cursor://');
    expect(mcpEntry?.installCommands.claude).toContain('claude mcp add sqlite');
    expect(mcpEntry?.installCommands.codex).toContain('codex mcp add sqlite');
  });
});

import { execFileSync } from 'node:child_process';
import type {
  AgyCliValidationResult,
  CompatibilityIssue,
  CompatibilityReport,
  McpServerSnapshot,
  McpTransport,
  NativeStatus,
  OverallStatus,
  PluginComponents,
  RawPluginSnapshot,
  ToolCompatibilityStatus,
} from '../src/types/catalog.ts';

const KEBAB_CASE_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const OPEN_SOURCE_LICENSES = new Set([
  'MIT',
  'APACHE-2.0',
  'BSD-2-CLAUSE',
  'BSD-3-CLAUSE',
  'ISC',
  'MPL-2.0',
  'GPL-3.0',
  'GPL-3.0-ONLY',
  'GPL-3.0-OR-LATER',
  'LGPL-3.0',
  'LGPL-3.0-ONLY',
  'CC0-1.0',
  'UNLICENSE',
  'ZLIB',
]);

const CLAUDE_TOOL_NAMES = new Set([
  'Bash',
  'Edit',
  'MultiEdit',
  'Write',
  'Read',
  'Glob',
  'Grep',
  'WebFetch',
  'WebSearch',
  'NotebookEdit',
]);

const CLAUDE_TOOL_MATCHER_REGEX =
  /"matcher"\s*:\s*"[^"]*\b(Bash|Edit|MultiEdit|Write|Read|Glob|Grep|WebFetch|WebSearch|NotebookEdit)\b[^"]*"/;

const ENV_PLACEHOLDER_REGEX = /\$\{([A-Z0-9_]+)\}/g;

export interface AnalyzeOptions {
  pluginDir?: string;
  runAgyCli?: boolean;
}

export interface AnalyzeResult {
  compatibility: CompatibilityReport;
  components: PluginComponents;
  securityNotice?: string;
}

export function isPermissiveOpenLicense(license: string | undefined): boolean {
  if (!license) return false;
  const normalized = license.trim().toUpperCase();
  if (!normalized || normalized === 'NONE' || normalized === 'NOASSERTION') {
    return false;
  }
  return OPEN_SOURCE_LICENSES.has(normalized);
}

export function detectMcpTransport(server: McpServerSnapshot): McpTransport | null {
  const endpoint = server.url ?? server.serverUrl;
  const normalizedType = server.type?.trim().toLowerCase();

  if (normalizedType === 'sse') {
    return 'sse';
  }

  if (endpoint) {
    try {
      const parsed = new URL(endpoint);
      const pathLower = parsed.pathname.toLowerCase();
      if (pathLower.endsWith('/sse') || pathLower.includes('/sse/')) {
        return 'sse';
      }
    } catch {
      if (/\/sse(\?|$|\/)/i.test(endpoint)) {
        return 'sse';
      }
    }
    return 'streamable-http';
  }

  if (server.command && server.command.trim().length > 0) {
    return 'stdio';
  }

  return null;
}

function isNestedClaudeHooksJson(
  hooksJsonPath: RawPluginSnapshot['hooksJsonPath'],
  hooksJsonContent: string | undefined,
): boolean {
  if (hooksJsonPath === 'hooks/hooks.json') {
    return true;
  }
  if (!hooksJsonContent) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(hooksJsonContent);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      'hooks' in parsed &&
      parsed.hooks !== null &&
      typeof parsed.hooks === 'object'
    ) {
      return true;
    }
  } catch {
    return /"hooks"\s*:\s*\{/.test(hooksJsonContent);
  }
  return false;
}

function serverContainsClaudePluginRoot(server: McpServerSnapshot): boolean {
  const fields: string[] = [];
  if (server.command) fields.push(server.command);
  if (server.args) fields.push(...server.args);
  if (server.url) fields.push(server.url);
  if (server.serverUrl) fields.push(server.serverUrl);
  if (server.env) fields.push(...Object.values(server.env));
  return fields.some((val) => val.includes('${CLAUDE_PLUGIN_ROOT}'));
}

function serverNeedsVariablesDeclaration(server: McpServerSnapshot): boolean {
  const fields: string[] = [];
  if (server.command) fields.push(server.command);
  if (server.args) fields.push(...server.args);
  if (server.url) fields.push(server.url);
  if (server.serverUrl) fields.push(server.serverUrl);

  for (const field of fields) {
    const matches = [...field.matchAll(ENV_PLACEHOLDER_REGEX)];
    for (const match of matches) {
      if (match[1] && match[1] !== 'CLAUDE_PLUGIN_ROOT') {
        return true;
      }
    }
  }

  if (server.env) {
    for (const [key, val] of Object.entries(server.env)) {
      if (val === `\${${key}}`) {
        // Simple passthrough: redundant in Antigravity stdio env (inherited automatically)
        continue;
      }
      const matches = [...val.matchAll(ENV_PLACEHOLDER_REGEX)];
      for (const match of matches) {
        if (match[1] && match[1] !== 'CLAUDE_PLUGIN_ROOT') {
          return true;
        }
      }
    }
  }

  return false;
}

export function runOptionalAgyCliValidation(pluginDir: string): AgyCliValidationResult {
  try {
    const output = execFileSync('agy', ['plugin', 'validate', '--strict', pluginDir], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000,
    });
    return {
      ran: true,
      passed: true,
      output: output.trim() || 'agy plugin validate --strict passed',
    };
  } catch (err: unknown) {
    const errorObj = err as NodeJS.ErrnoException & {
      stdout?: string | Buffer;
      stderr?: string | Buffer;
    };
    if (errorObj.code === 'ENOENT') {
      return { ran: false };
    }
    const combined = [
      typeof errorObj.stdout === 'string' ? errorObj.stdout : errorObj.stdout?.toString('utf-8'),
      typeof errorObj.stderr === 'string' ? errorObj.stderr : errorObj.stderr?.toString('utf-8'),
      errorObj.message,
    ]
      .filter((s): s is string => Boolean(s && s.trim()))
      .join('\n')
      .trim();
    return {
      ran: true,
      passed: false,
      output: combined || 'agy plugin validate --strict failed',
    };
  }
}

export function analyzePluginCompatibility(
  snapshot: RawPluginSnapshot,
  nativeStatus: NativeStatus,
  options: AnalyzeOptions = {},
): AnalyzeResult {
  const issues: CompatibilityIssue[] = [];

  // 1. Antigravity manifest naming check (kebab-case)
  if (!KEBAB_CASE_REGEX.test(snapshot.name)) {
    issues.push({
      code: 'INVALID_NAME_KEBAB',
      severity: 'warning',
      target: 'antigravity',
      message: `Plugin name "${snapshot.name}" is not lowercase kebab-case (^[a-z0-9]+(-[a-z0-9]+)*$).`,
      workaround: 'Rename plugin.json "name" and folder to lowercase kebab-case before installing.',
    });
  }

  // 2. SKILL.md frontmatter name & description checks
  for (const skill of snapshot.skills) {
    if (!skill.hasFrontmatter || skill.frontmatterName !== skill.folderName) {
      issues.push({
        code: 'SKILL_FRONTMATTER_MISMATCH',
        severity: 'warning',
        target: 'antigravity',
        message: `Skill "${skill.folderName}" frontmatter name (${skill.frontmatterName ?? 'missing'}) does not match its parent folder "${skill.folderName}".`,
        workaround: `Set frontmatter "name: ${skill.folderName}" in skills/${skill.folderName}/SKILL.md.`,
      });
    }
    if (!skill.frontmatterDescription || skill.frontmatterDescription.trim().length === 0) {
      issues.push({
        code: 'SKILL_MISSING_DESCRIPTION',
        severity: 'warning',
        target: 'antigravity',
        message: `Skill "${skill.folderName}" is missing a non-empty frontmatter "description" required by Antigravity.`,
        workaround: `Add a concise "description" field to skills/${skill.folderName}/SKILL.md frontmatter.`,
      });
    }
  }

  // 3. Legacy commands/*.md conversion check
  if (snapshot.commands.length > 0) {
    issues.push({
      code: 'LEGACY_COMMANDS_DIR',
      severity: 'warning',
      target: 'antigravity',
      message: `Contains ${snapshot.commands.length} legacy Claude commands/*.md file(s) that must be converted to skills/<name>/SKILL.md for Antigravity.`,
      workaround: 'Convert each commands/<name>.md into skills/<name>/SKILL.md with name + description frontmatter.',
    });
  }

  // 4. Hooks checks (CRITICAL)
  const hasHooks = Boolean(
    snapshot.hooksJsonPath ||
      snapshot.hooksJsonContent ||
      snapshot.files.some((f) => f === 'hooks.json' || f.endsWith('/hooks.json')),
  );

  if (hasHooks) {
    if (isNestedClaudeHooksJson(snapshot.hooksJsonPath, snapshot.hooksJsonContent)) {
      issues.push({
        code: 'NESTED_HOOKS_JSON',
        severity: 'warning',
        target: 'both',
        message:
          'Nested hooks/hooks.json requires manual flattening to root hooks.json with relative paths for Antigravity',
        workaround:
          'Antigravity: flatten into root hooks.json with named hook groups and camelCase protojson payloads. Cursor: Claude lifecycle hooks do not run automatically — invoke hook scripts manually or via git hooks.',
      });
    }

    if (snapshot.hooksJsonContent && snapshot.hooksJsonContent.includes('${CLAUDE_PLUGIN_ROOT}')) {
      issues.push({
        code: 'CLAUDE_PLUGIN_ROOT_VAR',
        severity: 'warning',
        target: 'both',
        message:
          'Hook commands reference ${CLAUDE_PLUGIN_ROOT}, which is not expanded in Antigravity or Cursor.',
        workaround:
          'Replace ${CLAUDE_PLUGIN_ROOT} with relative paths (Antigravity runs hooks from the plugin folder or exposes PLUGIN_ROOT) or absolute workspace paths in Cursor.',
      });
    }

    if (snapshot.hooksJsonContent && CLAUDE_TOOL_MATCHER_REGEX.test(snapshot.hooksJsonContent)) {
      issues.push({
        code: 'CLAUDE_TOOL_MATCHERS',
        severity: 'warning',
        target: 'antigravity',
        message:
          'Hook matchers target Claude Code tool names (e.g., Bash, Edit, Write) instead of Antigravity tool names.',
        workaround:
          'Map tool matchers to Antigravity equivalents (run_command, edit_file, write_file, read_file).',
      });
    }
  }

  // 5. Subagent checks (agents/*.md)
  if (snapshot.agents.length > 0) {
    const mismatchedAgents = snapshot.agents.filter((agent) => {
      const hasClaudeTool = (agent.tools ?? []).some((t) => CLAUDE_TOOL_NAMES.has(t));
      return hasClaudeTool || agent.hasSubagentFlag !== true;
    });
    if (mismatchedAgents.length > 0) {
      issues.push({
        code: 'SUBAGENT_TOOL_MISMATCH',
        severity: 'warning',
        target: 'both',
        message: `${mismatchedAgents.length} subagent definition(s) in agents/*.md use Claude tool names or omit subagent: true / mainAgent: false.`,
        workaround:
          'Antigravity: add subagent: true, mainAgent: false, and map tools (Bash -> run_command, Read/Glob/Grep -> read_file, Edit -> edit_file, Write -> write_file). Cursor: convert agent prompts into .cursor/rules/*.mdc files.',
      });
    }
  }

  // 6. MCP transport & variable expansion checks
  const transportsSet = new Set<McpTransport>();
  const sseEndpoints: string[] = [];
  let mcpUsesClaudeRoot = false;
  let mcpNeedsVars = false;

  for (const server of snapshot.mcpServers) {
    const transport = detectMcpTransport(server);
    if (transport) {
      transportsSet.add(transport);
      if (transport === 'sse') {
        sseEndpoints.push(server.url ?? server.serverUrl ?? server.name);
      }
    }
    if (serverContainsClaudePluginRoot(server)) {
      mcpUsesClaudeRoot = true;
    }
    if (serverNeedsVariablesDeclaration(server)) {
      mcpNeedsVars = true;
    }
  }

  if (sseEndpoints.length > 0) {
    issues.push({
      code: 'MCP_LEGACY_SSE',
      severity: 'error',
      target: 'both',
      message: `Uses legacy HTTP+SSE MCP transport (${sseEndpoints.join(', ')}), which is incompatible with Antigravity and Codex directly (allowed in Cursor).`,
      workaround: `Wrap the SSE endpoint via a stdio bridge: npx -y mcp-remote ${sseEndpoints[0]} (for Antigravity mcp_config.json or Codex CLI).`,
    });
  }

  if (mcpUsesClaudeRoot && !issues.some((i) => i.code === 'CLAUDE_PLUGIN_ROOT_VAR')) {
    issues.push({
      code: 'CLAUDE_PLUGIN_ROOT_VAR',
      severity: 'warning',
      target: 'antigravity',
      message:
        'MCP server configuration references ${CLAUDE_PLUGIN_ROOT}, which must be replaced with an absolute or plugin-relative path in Antigravity.',
      workaround: 'Resolve ${CLAUDE_PLUGIN_ROOT} paths before adding to mcp_config.json.',
    });
  }

  if (mcpNeedsVars) {
    issues.push({
      code: 'MCP_ENV_VAR_EXPANSION',
      severity: 'info',
      target: 'antigravity',
      message:
        'MCP config uses ${VAR} placeholders; Antigravity plugins only substitute ${VAR} when declared in the server variables array.',
      workaround: 'Declare each required placeholder in the MCP server variables array in mcp_config.json.',
    });
  }

  // 7. Proprietary OAuth & License checks -> upstream-only
  let isUpstreamOnly = false;
  if (snapshot.usesProprietaryOAuth) {
    isUpstreamOnly = true;
    issues.push({
      code: 'PROPRIETARY_OAUTH',
      severity: 'error',
      target: 'both',
      message:
        'Relies on Anthropic-hosted proprietary cloud OAuth; link out to upstream only (cannot be mirrored or run standalone).',
    });
  }

  if (!isPermissiveOpenLicense(snapshot.license)) {
    isUpstreamOnly = true;
    issues.push({
      code: 'RESTRICTIVE_OR_MISSING_LICENSE',
      severity: 'error',
      target: 'both',
      message: `License "${snapshot.license || 'Missing'}" is restrictive or unrecognized; link out to upstream only and never mirror code.`,
    });
  }

  // 8. Optional agy CLI strict validation
  let agyCliValidation: AgyCliValidationResult | undefined;
  if (options.runAgyCli && options.pluginDir) {
    agyCliValidation = runOptionalAgyCliValidation(options.pluginDir);
    if (agyCliValidation.ran && agyCliValidation.passed === false) {
      issues.push({
        code: 'AGY_CLI_VALIDATION_FAILED',
        severity: 'warning',
        target: 'antigravity',
        message: 'agy plugin validate --strict reported schema/manifest issues.',
        workaround: agyCliValidation.output,
      });
    }
  }

  // 9. Roll up per-tool and overall statuses
  const hasSse = transportsSet.has('sse');
  const hasAntigravityPartialIssue = issues.some(
    (issue) =>
      issue.severity === 'warning' &&
      (issue.target === 'antigravity' || issue.target === 'both'),
  );
  const hasCursorPartialIssue = issues.some(
    (issue) =>
      issue.code === 'NESTED_HOOKS_JSON' ||
      issue.code === 'CLAUDE_PLUGIN_ROOT_VAR' ||
      issue.code === 'SUBAGENT_TOOL_MISMATCH',
  );

  const hasCodexPartialIssue = Boolean(
    hasHooks ||
      snapshot.agents.length > 0 ||
      snapshot.commands.length > 0 ||
      issues.some((issue) => issue.code === 'CLAUDE_PLUGIN_ROOT_VAR'),
  );

  let antigravityStatus: ToolCompatibilityStatus;
  if (nativeStatus.antigravity === 'official') {
    antigravityStatus = 'native';
  } else if (isUpstreamOnly) {
    antigravityStatus = 'upstream-only';
  } else if (hasSse) {
    antigravityStatus = 'incompatible';
  } else if (hasAntigravityPartialIssue) {
    antigravityStatus = 'partial';
  } else {
    antigravityStatus = 'ready';
  }

  let cursorStatus: ToolCompatibilityStatus;
  if (nativeStatus.cursor === 'official') {
    cursorStatus = 'native';
  } else if (isUpstreamOnly) {
    cursorStatus = 'upstream-only';
  } else if (hasCursorPartialIssue) {
    cursorStatus = 'partial';
  } else {
    cursorStatus = 'ready';
  }

  let codexStatus: ToolCompatibilityStatus;
  if (isUpstreamOnly) {
    codexStatus = 'upstream-only';
  } else if (hasSse) {
    codexStatus = 'incompatible';
  } else if (hasCodexPartialIssue) {
    codexStatus = 'partial';
  } else {
    codexStatus = 'ready';
  }

  let overallStatus: OverallStatus;
  if (isUpstreamOnly) {
    overallStatus = 'upstream-only';
  } else if (nativeStatus.antigravity === 'official' || nativeStatus.cursor === 'official') {
    overallStatus = 'native-exists';
  } else if (antigravityStatus === 'incompatible') {
    overallStatus = 'sse-cursor-only';
  } else if (antigravityStatus === 'partial' || cursorStatus === 'partial') {
    overallStatus = 'partial';
  } else {
    overallStatus = 'ready';
  }

  const hasLocalScripts = Boolean(
    snapshot.hasLocalScripts ||
      snapshot.files.some((f) => /\.(sh|bash|ps1|py|js|ts)$/.test(f) && !f.endsWith('.d.ts')),
  );

  const components: PluginComponents = {
    mcpTransports: Array.from(transportsSet),
    skillsCount: snapshot.skills.length,
    commandsCount: snapshot.commands.length,
    subagentsCount: snapshot.agents.length,
    hasHooks,
    hasLocalScripts,
  };

  let securityNotice: string | undefined;
  if (hasHooks || hasLocalScripts) {
    securityNotice =
      'Executes local shell scripts or lifecycle hooks on your machine. Inspect scripts and hooks.json at the pinned commit before enabling.';
  }

  return {
    compatibility: {
      overallStatus,
      antigravityStatus,
      cursorStatus,
      codexStatus,
      issues,
      ...(agyCliValidation ? { agyCliValidation } : {}),
    },
    components,
    ...(securityNotice ? { securityNotice } : {}),
  };
}

import type { AgentTarget } from '../types/catalog.ts';
import { isSafeKey, safeHttpUrl, sanitizeIdentifier, shellQuote } from './security.ts';

export interface ConverterFinding {
  severity: 'info' | 'warning' | 'error';
  title: string;
  detail: string;
  fix?: string;
}

export interface ConvertedOutputs {
  antigravity: string;
  cursor: string;
  claude: string;
  codex: string;
  cursorDeeplink?: string;
}

export interface ConfigAnalysisResult {
  detectedFormat: 'mcp-json' | 'claude-hooks' | 'unknown';
  summary: string;
  serverCount: number;
  findings: ConverterFinding[];
  envVars: string[];
  outputs: ConvertedOutputs;
  fileLabels: Record<AgentTarget, string>;
}

const CLAUDE_TOOL_MAP: Record<string, string> = {
  Edit: 'edit_file',
  Write: 'write_file',
  Bash: 'run_command',
  Read: 'read_file',
  Glob: 'find_by_name',
  Grep: 'grep_search',
};

function extractEnvVarsFromText(raw: string): string[] {
  const vars = new Set<string>();
  const dollarPattern = /\$\{([A-Z][A-Z0-9_]{1,})\}/g;
  let match = dollarPattern.exec(raw);
  while (match) {
    const name = match[1];
    if (name && name !== 'CLAUDE_PLUGIN_ROOT') {
      vars.add(name);
    }
    match = dollarPattern.exec(raw);
  }
  return Array.from(vars).sort();
}

function toBase64Unicode(value: string): string {
  if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
    const bytes = new TextEncoder().encode(value);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return window.btoa(binary);
  }
  return Buffer.from(value, 'utf8').toString('base64');
}

function buildCursorDeeplink(name: string, serverConfig: Record<string, unknown>): string {
  const encoded = toBase64Unicode(JSON.stringify(serverConfig));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(encoded)}`;
}

function convertClaudeMatcher(matcher: string): string {
  return matcher
    .split('|')
    .map((part) => CLAUDE_TOOL_MAP[part.trim()] ?? part.trim())
    .join('|');
}

function analyzeHooksJson(parsed: Record<string, unknown>, rawText: string): ConfigAnalysisResult {
  const findings: ConverterFinding[] = [];
  const envVars = extractEnvVarsFromText(rawText);

  const hasNestedHooks =
    typeof parsed.hooks === 'object' && parsed.hooks !== null && !Array.isArray(parsed.hooks);
  if (hasNestedHooks) {
    findings.push({
      severity: 'warning',
      title: 'Claude-specific nested hooks format',
      detail:
        'Claude Code wraps hooks inside a top-level "hooks" object with PascalCase events (PostToolUse, PreToolUse). Antigravity expects camelCase event keys.',
      fix: 'Converted automatically in the Antigravity tab below.',
    });
  }

  if (rawText.includes('${CLAUDE_PLUGIN_ROOT}')) {
    findings.push({
      severity: 'warning',
      title: 'Uses Claude-only folder variable',
      detail:
        '${CLAUDE_PLUGIN_ROOT} is only defined inside Claude Code. Other editors do not expand it.',
      fix: 'Replaced with a relative ./ path in the converted output.',
    });
  }

  if (/\b(Edit|Write|Bash|Read|Glob|Grep)\b/.test(rawText)) {
    findings.push({
      severity: 'warning',
      title: 'Uses Claude-specific tool names in matchers',
      detail:
        'Matchers like Edit|Write|Bash target Claude Code tool names instead of Antigravity tool names.',
      fix: 'Mapped to edit_file|write_file|run_command automatically.',
    });
  }

  findings.push({
    severity: 'info',
    title: 'Runs local shell scripts',
    detail:
      'Review any referenced .sh or script files before enabling lifecycle hooks in your editor.',
  });

  // Transform nested hooks into an Antigravity-friendly structure
  const sourceHooks = (hasNestedHooks ? parsed.hooks : parsed) as Record<string, unknown>;
  const convertedEvents: Record<string, unknown> = Object.create(null) as Record<string, unknown>;

  for (const [eventKey, value] of Object.entries(sourceHooks)) {
    if (!isSafeKey(eventKey)) continue;
    const camelKey = eventKey.charAt(0).toLowerCase() + eventKey.slice(1);
    if (!isSafeKey(camelKey)) continue;
    if (Array.isArray(value)) {
      convertedEvents[camelKey] = value.map((item) => {
        if (typeof item !== 'object' || item === null) return item;
        const entry = { ...(item as Record<string, unknown>) };
        if (typeof entry.matcher === 'string') {
          entry.matcher = convertClaudeMatcher(entry.matcher);
        }
        if (typeof entry.command === 'string') {
          entry.command = entry.command.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, '.');
        }
        return entry;
      });
    } else {
      convertedEvents[camelKey] = value;
    }
  }

  const antigravityJson = JSON.stringify({ convertedHook: convertedEvents }, null, 2);

  return {
    detectedFormat: 'claude-hooks',
    summary: `Detected Claude hooks configuration (${Object.keys(convertedEvents).length} lifecycle event${Object.keys(convertedEvents).length === 1 ? '' : 's'}).`,
    serverCount: 0,
    findings,
    envVars,
    outputs: {
      antigravity: antigravityJson,
      cursor: `# Cursor does not execute Claude hooks.json directly.\n# Move the guidance into a workspace rule instead:\n# .cursor/rules/converted-guardrails.mdc\n\n---\ndescription: Guardrails adapted from Claude hooks.json\nalwaysApply: true\n---\n\nRun your project's lint/check commands after editing files.`,
      claude: JSON.stringify(parsed, null, 2),
      codex: `# OpenAI Codex does not execute Claude hooks.json directly.\n# Add equivalent instructions to your repository AGENTS.md:\n\n## Guardrails\n- Run the project's lint and verification checks after modifying code.`,
    },
    fileLabels: {
      antigravity: 'hooks.json (adapted)',
      cursor: '.cursor/rules/guardrails.mdc',
      claude: 'hooks/hooks.json (original)',
      codex: 'AGENTS.md (guidance)',
    },
  };
}

interface RawMcpServer {
  type?: string;
  transport?: string;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
}

function analyzeMcpJson(parsed: Record<string, unknown>, rawText: string): ConfigAnalysisResult {
  const serversObj = (parsed.mcpServers ?? parsed) as Record<string, RawMcpServer>;
  const entries = Object.entries(serversObj).filter(
    ([, val]) => typeof val === 'object' && val !== null && !Array.isArray(val),
  );

  const findings: ConverterFinding[] = [];
  const envVarsSet = new Set<string>(extractEnvVarsFromText(rawText));

  const antigravityServers: Record<string, Record<string, unknown>> = Object.create(null) as Record<
    string,
    Record<string, unknown>
  >;
  const cursorServers: Record<string, Record<string, unknown>> = Object.create(null) as Record<
    string,
    Record<string, unknown>
  >;
  const claudeCommands: string[] = [];
  const codexBlocks: string[] = [];
  let firstCursorDeeplink: string | undefined;

  for (const [rawName, cfg] of entries) {
    if (!isSafeKey(rawName)) continue;
    const name = sanitizeIdentifier(rawName);

    if (cfg.env && typeof cfg.env === 'object') {
      for (const k of Object.keys(cfg.env)) {
        if (isSafeKey(k)) envVarsSet.add(k);
      }
    }

    const validUrl = safeHttpUrl(cfg.url);
    if (cfg.url && !validUrl) {
      findings.push({
        severity: 'error',
        title: `Rejected unsafe URL on "${name}"`,
        detail: 'Only http:// and https:// URLs are allowed for remote MCP servers.',
      });
      continue;
    }

    const rawType = (cfg.type ?? cfg.transport ?? '').toLowerCase();
    const isSse =
      rawType === 'sse' || (typeof validUrl === 'string' && /\/sse(\b|$|\?)/i.test(validUrl));
    const isRemoteHttp = !isSse && typeof validUrl === 'string' && validUrl.length > 0;

    if (isSse && validUrl) {
      findings.push({
        severity: 'warning',
        title: `Older web connection (SSE) on "${name}"`,
        detail:
          'Server-Sent Events (SSE) works directly in Cursor, but Antigravity and Codex need the mcp-remote bridge.',
        fix: `Wrapped automatically with "npx -y mcp-remote ${validUrl}" for Antigravity and Codex.`,
      });

      antigravityServers[name] = {
        command: 'npx',
        args: ['-y', 'mcp-remote', validUrl],
        ...(cfg.env ? { env: cfg.env } : {}),
      };
      cursorServers[name] = {
        url: validUrl,
        ...(cfg.headers ? { headers: cfg.headers } : {}),
      };
      claudeCommands.push(
        `claude mcp add --transport sse ${shellQuote(name)} ${shellQuote(validUrl)}`,
      );
      codexBlocks.push(
        `[mcp_servers.${name}]\ncommand = "npx"\nargs = ["-y", "mcp-remote", ${JSON.stringify(validUrl)}]`,
      );
      if (!firstCursorDeeplink) {
        firstCursorDeeplink = buildCursorDeeplink(name, cursorServers[name]!);
      }
    } else if (isRemoteHttp && validUrl) {
      antigravityServers[name] = {
        serverUrl: validUrl,
        ...(cfg.headers ? { headers: cfg.headers } : {}),
      };
      cursorServers[name] = {
        url: validUrl,
        ...(cfg.headers ? { headers: cfg.headers } : {}),
      };
      claudeCommands.push(
        `claude mcp add --transport http ${shellQuote(name)} ${shellQuote(validUrl)}`,
      );
      codexBlocks.push(`[mcp_servers.${name}]\nurl = ${JSON.stringify(validUrl)}`);
      if (!firstCursorDeeplink) {
        firstCursorDeeplink = buildCursorDeeplink(name, cursorServers[name]!);
      }
    } else if (cfg.command) {
      const args = Array.isArray(cfg.args) ? cfg.args.map((a) => String(a)) : [];
      const cleanEntry: Record<string, unknown> = {
        command: cfg.command,
        args,
        ...(cfg.env ? { env: cfg.env } : {}),
      };
      antigravityServers[name] = cleanEntry;
      cursorServers[name] = cleanEntry;

      const joinedArgs = args.map((a) => shellQuote(a)).join(' ');
      claudeCommands.push(
        `claude mcp add ${shellQuote(name)} -- ${shellQuote(cfg.command)}${joinedArgs ? ` ${joinedArgs}` : ''}`,
      );
      const tomlArgs = args.map((a) => JSON.stringify(a)).join(', ');
      codexBlocks.push(
        `[mcp_servers.${name}]\ncommand = ${JSON.stringify(cfg.command)}\nargs = [${tomlArgs}]`,
      );
      if (!firstCursorDeeplink) {
        firstCursorDeeplink = buildCursorDeeplink(name, cleanEntry);
      }
    }
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'info',
      title: 'Ready across all 4 coding agents',
      detail:
        'Standard MCP configuration detected. Every converted snippet below is ready to paste.',
    });
  }

  return {
    detectedFormat: 'mcp-json',
    summary: `Converted ${entries.length} MCP server${entries.length === 1 ? '' : 's'} for Antigravity, Cursor, Claude Code, and Codex.`,
    serverCount: entries.length,
    findings,
    envVars: Array.from(envVarsSet).sort(),
    outputs: {
      antigravity: JSON.stringify({ mcpServers: antigravityServers }, null, 2),
      cursor: JSON.stringify({ mcpServers: cursorServers }, null, 2),
      claude: claudeCommands.join('\n'),
      codex: codexBlocks.join('\n\n'),
      cursorDeeplink: firstCursorDeeplink,
    },
    fileLabels: {
      antigravity: '~/.gemini/config/mcp_config.json',
      cursor: '.cursor/mcp.json',
      claude: 'Terminal command',
      codex: '~/.codex/config.toml',
    },
  };
}

export function analyzeAndConvertConfig(rawInput: string): {
  ok: true;
  result: ConfigAnalysisResult;
} | {
  ok: false;
  error: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste an .mcp.json or hooks.json snippet to analyze.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    return { ok: false, error: `Could not parse JSON: ${msg}` };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a JSON object (e.g. { "mcpServers": { ... } }).' };
  }

  const obj = parsed as Record<string, unknown>;

  if (
    'mcpServers' in obj &&
    typeof obj.mcpServers === 'object' &&
    obj.mcpServers !== null
  ) {
    return { ok: true, result: analyzeMcpJson(obj, trimmed) };
  }

  if (
    'hooks' in obj ||
    'PostToolUse' in obj ||
    'PreToolUse' in obj ||
    'SessionStart' in obj
  ) {
    return { ok: true, result: analyzeHooksJson(obj, trimmed) };
  }

  // Fallback: check if top-level values look like MCP server objects (command or url)
  const looksLikeServers = Object.values(obj).some(
    (v) =>
      typeof v === 'object' &&
      v !== null &&
      ('command' in (v as Record<string, unknown>) || 'url' in (v as Record<string, unknown>)),
  );
  if (looksLikeServers) {
    return { ok: true, result: analyzeMcpJson(obj, trimmed) };
  }

  return {
    ok: false,
    error:
      'Unrecognized config format. Paste a Claude .mcp.json (with "mcpServers") or a hooks.json file.',
  };
}

export function parseGithubRepoInput(raw: string): { owner: string; repo: string } | null {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

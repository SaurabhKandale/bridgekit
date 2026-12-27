import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AgentFileSnapshot,
  EntryKind,
  McpServerSnapshot,
  PluginCategory,
  PluginSourceConfig,
  RawPluginSnapshot,
  SeedPluginsFile,
  SkillFileSnapshot,
  SourcesFile,
} from '../src/types/catalog.ts';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');
const SOURCES_PATH = resolve(ROOT_DIR, 'data/sources.json');
const SEED_PATH = resolve(ROOT_DIR, 'data/seed-plugins.json');
const SYNCED_PATH = resolve(ROOT_DIR, 'data/synced-plugins.json');

interface GitTreeEntry {
  path: string;
  type: 'blob' | 'tree';
}

interface GitTreeResponse {
  sha: string;
  tree: GitTreeEntry[];
  truncated?: boolean;
}

interface ParsedFrontmatter {
  hasFrontmatter: boolean;
  fields: Record<string, string>;
  listFields: Record<string, string[]>;
}

export function parseSimpleFrontmatter(content: string): ParsedFrontmatter {
  const trimmed = content.trimStart();
  if (!trimmed.startsWith('---')) {
    return { hasFrontmatter: false, fields: {}, listFields: {} };
  }
  const endIdx = trimmed.indexOf('\n---', 3);
  if (endIdx === -1) {
    return { hasFrontmatter: false, fields: {}, listFields: {} };
  }

  const block = trimmed.slice(3, endIdx).trim();
  const fields: Record<string, string> = {};
  const listFields: Record<string, string[]> = {};
  let currentListKey: string | null = null;

  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('- ') && currentListKey) {
      const existing = listFields[currentListKey] ?? [];
      existing.push(line.slice(2).trim().replace(/^['"]|['"]$/g, ''));
      listFields[currentListKey] = existing;
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const rawValue = line.slice(colonIdx + 1).trim();

    if (!rawValue) {
      currentListKey = key;
      continue;
    }

    currentListKey = null;
    if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      listFields[key] = rawValue
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else {
      fields[key] = rawValue.replace(/^['"]|['"]$/g, '');
    }
  }

  return { hasFrontmatter: true, fields, listFields };
}

function getGithubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Bridgekit-Sync/1.0',
  };
  const token = process.env.GITHUB_TOKEN;
  if (token && token.trim().length > 0) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (response.status === 403) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    throw new Error(
      `GitHub API 403 (${remaining === '0' ? 'rate limit exceeded' : 'forbidden'}) for ${url}`,
    );
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }
  return (await response.json()) as T;
}

async function fetchTextWithTimeout(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Bridgekit-Sync/1.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

function inferCategory(name: string, description: string): PluginCategory {
  const haystack = `${name} ${description}`.toLowerCase();
  if (/(postgres|mysql|sqlite|sql|database|mongo|redis|data)/.test(haystack)) {
    return 'Databases & Data';
  }
  if (/(playwright|cypress|vitest|jest|test|qa|e2e)/.test(haystack)) {
    return 'Testing & QA';
  }
  if (/(terraform|aws|gcp|azure|docker|k8s|kubernetes|netlify|vercel|datadog|deploy|cloud|devops)/.test(haystack)) {
    return 'Cloud & DevOps';
  }
  if (/(figma|css|tailwind|design|ui|frontend|react|svelte)/.test(haystack)) {
    return 'Design & Frontend';
  }
  if (/(security|lint|audit|compliance|secret|guardrail|auth)/.test(haystack)) {
    return 'Security & Compliance';
  }
  if (/(jira|slack|notion|linear|salesforce|crm|docs|confluence|calendar|email)/.test(haystack)) {
    return 'Productivity & Docs';
  }
  if (/(research|knowledge|rag|embedding|ai|llm|agent)/.test(haystack)) {
    return 'AI & Research';
  }
  return 'Developer Tools';
}

function extractEnvVarsFromText(text: string): string[] {
  const found = new Set<string>();
  const matches = text.matchAll(/\$\{([A-Z][A-Z0-9_]{2,})\}/g);
  for (const match of matches) {
    const varName = match[1];
    if (varName && varName !== 'CLAUDE_PLUGIN_ROOT' && varName !== 'PLUGIN_ROOT' && varName !== 'PLUGIN_DATA') {
      found.add(varName);
    }
  }
  return Array.from(found);
}

function parseMcpServers(rawJson: string): McpServerSnapshot[] {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return [];
    const record = parsed as Record<string, unknown>;
    const serversObj =
      record.mcpServers && typeof record.mcpServers === 'object'
        ? (record.mcpServers as Record<string, unknown>)
        : record;

    const servers: McpServerSnapshot[] = [];
    for (const [name, cfg] of Object.entries(serversObj)) {
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
      const c = cfg as Record<string, unknown>;
      const server: McpServerSnapshot = { name };
      if (typeof c.command === 'string') server.command = c.command;
      if (Array.isArray(c.args)) {
        server.args = c.args.filter((a): a is string => typeof a === 'string');
      }
      if (c.env && typeof c.env === 'object' && !Array.isArray(c.env)) {
        const env: Record<string, string> = {};
        for (const [k, v] of Object.entries(c.env as Record<string, unknown>)) {
          if (typeof v === 'string') env[k] = v;
        }
        server.env = env;
      }
      if (typeof c.url === 'string') server.url = c.url;
      if (typeof c.serverUrl === 'string') server.serverUrl = c.serverUrl;
      if (typeof c.type === 'string') server.type = c.type;
      servers.push(server);
    }
    return servers;
  } catch {
    return [];
  }
}

async function syncGithubSource(
  source: PluginSourceConfig,
  headers: Record<string, string>,
): Promise<RawPluginSnapshot[]> {
  const repoSlug = `${source.owner}/${source.repo}`;
  const treeUrl = `https://api.github.com/repos/${repoSlug}/git/trees/${encodeURIComponent(source.branch)}?recursive=1`;
  const treeResp = await fetchJsonWithTimeout<GitTreeResponse>(treeUrl, headers);
  const pinnedSha = treeResp.sha;

  // Fetch repo license & star count in single call
  let repoLicense = 'MIT';
  let repoStars = 0;
  try {
    const repoMeta = await fetchJsonWithTimeout<{
      license?: { spdx_id?: string } | null;
      stargazers_count?: number;
    }>(
      `https://api.github.com/repos/${repoSlug}`,
      headers,
    );
    repoLicense = repoMeta.license?.spdx_id ?? 'NOASSERTION';
    repoStars = typeof repoMeta.stargazers_count === 'number' ? repoMeta.stargazers_count : 0;
  } catch {
    // Keep fallback if repo metadata call fails
  }

  const blobs = treeResp.tree.filter((item) => item.type === 'blob').map((item) => item.path);
  const prefix = source.pluginsPath ? `${source.pluginsPath.replace(/\/$/, '')}/` : '';

  // Discover plugin directories by manifest or first-level subdirectories under pluginsPath
  const pluginRoots = new Set<string>();
  if (source.type === 'github-monorepo' && prefix) {
    for (const filePath of blobs) {
      if (!filePath.startsWith(prefix)) continue;
      const remainder = filePath.slice(prefix.length);
      const firstSegment = remainder.split('/')[0];
      if (firstSegment && remainder.includes('/')) {
        pluginRoots.add(`${prefix}${firstSegment}`);
      }
    }
  } else {
    pluginRoots.add(source.pluginsPath?.replace(/\/$/, '') ?? '');
  }

  const nowIso = new Date().toISOString();
  const snapshots: RawPluginSnapshot[] = [];

  // Cap live fetch per source to keep CI fast and polite
  const rootsToInspect = Array.from(pluginRoots).slice(0, 25);

  for (const root of rootsToInspect) {
    const rootPrefix = root ? `${root}/` : '';
    const relFiles = blobs
      .filter((p) => (rootPrefix ? p.startsWith(rootPrefix) : true))
      .map((p) => (rootPrefix ? p.slice(rootPrefix.length) : p));

    const hasPluginMarker = relFiles.some(
      (f) =>
        f === '.claude-plugin/plugin.json' ||
        f === 'plugin.json' ||
        f === '.mcp.json' ||
        f === 'mcp_config.json' ||
        f === 'SKILL.md' ||
        f.endsWith('/SKILL.md'),
    );
    if (!hasPluginMarker) continue;

    const rawBase = `https://raw.githubusercontent.com/${repoSlug}/${pinnedSha}/${rootPrefix}`;
    const folderSlug = root ? root.split('/').pop() ?? source.repo : source.repo;

    // Fetch plugin manifest if present
    const manifestFile = relFiles.includes('.claude-plugin/plugin.json')
      ? '.claude-plugin/plugin.json'
      : relFiles.includes('plugin.json')
        ? 'plugin.json'
        : null;

    let pluginName = folderSlug;
    let displayName = folderSlug
      .split('-')
      .map((w) => (w ? `${w[0]?.toUpperCase() ?? ''}${w.slice(1)}` : ''))
      .join(' ');
    let description = `Claude plugin from ${repoSlug}${root ? ` (${root})` : ''}.`;
    let license = repoLicense;

    if (manifestFile) {
      const manifestRaw = await fetchTextWithTimeout(`${rawBase}${manifestFile}`);
      if (manifestRaw) {
        try {
          const parsed = JSON.parse(manifestRaw) as Record<string, unknown>;
          if (typeof parsed.name === 'string' && parsed.name.trim()) {
            pluginName = parsed.name.trim();
          }
          if (typeof parsed.displayName === 'string' && parsed.displayName.trim()) {
            displayName = parsed.displayName.trim();
          }
          if (typeof parsed.description === 'string' && parsed.description.trim()) {
            description = parsed.description.trim();
          }
          if (typeof parsed.license === 'string' && parsed.license.trim()) {
            license = parsed.license.trim();
          }
        } catch {
          // Malformed manifest JSON; keep folder defaults
        }
      }
    }

    // Fetch skills (both standalone root SKILL.md and skills/<name>/SKILL.md)
    const skillFiles = relFiles.filter((f) => f === 'SKILL.md' || /^skills\/[^/]+\/SKILL\.md$/i.test(f));
    const skills: SkillFileSnapshot[] = [];
    for (const sf of skillFiles) {
      const folderName = sf === 'SKILL.md' ? folderSlug : (sf.split('/')[1] ?? folderSlug);
      const text = await fetchTextWithTimeout(`${rawBase}${sf}`);
      const fm = text ? parseSimpleFrontmatter(text) : { hasFrontmatter: false, fields: {}, listFields: {} };
      if (sf === 'SKILL.md') {
        if (fm.fields.name) pluginName = fm.fields.name;
        if (fm.fields.description) description = fm.fields.description;
      }
      skills.push({
        folderName,
        frontmatterName: fm.fields.name,
        frontmatterDescription: fm.fields.description,
        hasFrontmatter: fm.hasFrontmatter,
      });
    }

    // Fetch agents
    const agentFiles = relFiles.filter((f) => /^agents\/[^/]+\.md$/i.test(f));
    const agents: AgentFileSnapshot[] = [];
    for (const af of agentFiles) {
      const fileName = af.split('/').pop() ?? af;
      const text = await fetchTextWithTimeout(`${rawBase}${af}`);
      const fm = text ? parseSimpleFrontmatter(text) : { hasFrontmatter: false, fields: {}, listFields: {} };
      agents.push({
        fileName,
        tools: fm.listFields.tools,
        hasSubagentFlag: fm.fields.subagent === 'true',
      });
    }

    const commands = relFiles.filter((f) => /^commands\/[^/]+\.md$/i.test(f));

    // Fetch hooks
    const hooksJsonPath = relFiles.includes('hooks/hooks.json')
      ? ('hooks/hooks.json' as const)
      : relFiles.includes('hooks.json')
        ? ('hooks.json' as const)
        : undefined;
    const hooksJsonContent = hooksJsonPath
      ? (await fetchTextWithTimeout(`${rawBase}${hooksJsonPath}`)) ?? undefined
      : undefined;

    // Fetch MCP config
    const mcpConfigPath = relFiles.includes('.mcp.json')
      ? ('.mcp.json' as const)
      : relFiles.includes('mcp_config.json')
        ? ('mcp_config.json' as const)
        : undefined;
    const mcpRaw = mcpConfigPath ? await fetchTextWithTimeout(`${rawBase}${mcpConfigPath}`) : null;
    const mcpServers = mcpRaw ? parseMcpServers(mcpRaw) : [];

    const requiredEnvVars = Array.from(
      new Set([
        ...(mcpRaw ? extractEnvVarsFromText(mcpRaw) : []),
        ...(hooksJsonContent ? extractEnvVarsFromText(hooksJsonContent) : []),
      ]),
    );

    const usesProprietaryOAuth = Boolean(
      mcpRaw && /connectors\.anthropic\.com|anthropic\.com\/oauth/i.test(mcpRaw),
    );

    const repositoryUrl = root
      ? `https://github.com/${repoSlug}/tree/${source.branch}/${root}`
      : `https://github.com/${repoSlug}`;

    const inferredKind: EntryKind =
      source.defaultKind ??
      (manifestFile || hooksJsonPath || agents.length > 0 || commands.length > 0
        ? 'plugin'
        : mcpServers.length > 0 && skills.length === 0
          ? 'mcp-server'
          : skills.length > 0 && mcpServers.length === 0
            ? 'skill'
            : 'plugin');

    snapshots.push({
      id: `${source.id === 'claude-plugins-official' ? '' : `${source.id}-`}${pluginName}`.replace(
        /^-/,
        '',
      ),
      kind: inferredKind,
      name: pluginName,
      displayName,
      description,
      category: inferCategory(pluginName, description),
      author: source.owner,
      stars: repoStars,
      license,
      repositoryUrl,
      sourceRepo: repoSlug,
      ...(source.marketplaceName ? { marketplaceName: source.marketplaceName } : {}),
      ...(root ? { subdirectory: root } : {}),
      pinnedCommitSha: pinnedSha,
      lastChecked: nowIso,
      tags: Array.from(
        new Set([
          ...pluginName.toLowerCase().split('-').filter((t) => t.length > 2),
          ...(mcpServers.length > 0 ? ['mcp'] : []),
          ...(skills.length > 0 ? ['skills'] : []),
          ...(hooksJsonPath ? ['hooks'] : []),
        ]),
      ),
      requiredEnvVars,
      usesProprietaryOAuth,
      files: relFiles,
      skills,
      commands,
      agents,
      ...(hooksJsonPath ? { hooksJsonPath } : {}),
      ...(hooksJsonContent ? { hooksJsonContent } : {}),
      ...(mcpConfigPath ? { mcpConfigPath } : {}),
      mcpServers,
    });
  }

  return snapshots;
}

export async function runSyncCatalog(): Promise<SeedPluginsFile> {
  const sourcesFile = JSON.parse(readFileSync(SOURCES_PATH, 'utf-8')) as SourcesFile;
  const seedFile = JSON.parse(readFileSync(SEED_PATH, 'utf-8')) as SeedPluginsFile;
  const headers = getGithubHeaders();

  const fetched: RawPluginSnapshot[] = [];
  let hadLiveSuccess = false;

  for (const source of sourcesFile.sources) {
    if (!source.enabled) continue;
    try {
      console.log(`[sync] Fetching ${source.owner}/${source.repo}@${source.branch}...`);
      const items = await syncGithubSource(source, headers);
      console.log(`[sync] Found ${items.length} plugin(s) in ${source.owner}/${source.repo}`);
      fetched.push(...items);
      hadLiveSuccess = true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[sync] Graceful fallback for ${source.owner}/${source.repo}: ${msg}`);
    }
  }

  if (!hadLiveSuccess) {
    if (existsSync(SYNCED_PATH)) {
      console.warn('[sync] Live fetch unavailable; keeping existing data/synced-plugins.json cache.');
      return JSON.parse(readFileSync(SYNCED_PATH, 'utf-8')) as SeedPluginsFile;
    }
    console.warn('[sync] Live fetch unavailable; falling back cleanly to data/seed-plugins.json.');
    return seedFile;
  }

  const mergedById = new Map<string, RawPluginSnapshot>();
  for (const item of seedFile.plugins) {
    mergedById.set(item.id, item);
  }
  for (const item of fetched) {
    mergedById.set(item.id, item);
  }

  const output: SeedPluginsFile = {
    generatedAt: new Date().toISOString(),
    plugins: Array.from(mergedById.values()),
  };

  writeFileSync(SYNCED_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf-8');
  console.log(`[sync] Saved ${output.plugins.length} total plugin snapshots to data/synced-plugins.json`);
  return output;
}

const isDirectExecution =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runSyncCatalog().catch((err: unknown) => {
    console.error('[sync] Unexpected error:', err);
    process.exitCode = 1;
  });
}

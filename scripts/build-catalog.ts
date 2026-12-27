import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CatalogFile,
  CatalogPlugin,
  CatalogStats,
  CompatibilityReport,
  InstallCommands,
  NativeStatus,
  RawPluginSnapshot,
  SecurityStatus,
  SeedPluginsFile,
  TrustTier,
} from '../src/types/catalog.ts';
import { catalogFileSchema } from '../src/types/schema.ts';
import { safeHttpUrl, sanitizeIdentifier, shellQuote } from '../src/utils/security.ts';
import { analyzePluginCompatibility, detectMcpTransport } from './analyze-compatibility.ts';
import { computeNativeStatus, loadNativeRegistry } from './diff-registry.ts';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..');
const SEED_PATH = resolve(ROOT_DIR, 'data/seed-plugins.json');
const SYNCED_PATH = resolve(ROOT_DIR, 'data/synced-plugins.json');
const AGY_REGISTRY_PATH = resolve(ROOT_DIR, 'data/native-antigravity.json');
const CURSOR_REGISTRY_PATH = resolve(ROOT_DIR, 'data/native-cursor.json');
const PUBLIC_CATALOG_PATH = resolve(ROOT_DIR, 'public/catalog.json');

function buildCursorDeeplink(snapshot: RawPluginSnapshot): string | undefined {
  const firstServer = snapshot.mcpServers[0];
  if (!firstServer) return undefined;

  const payload: Record<string, unknown> = {};
  if (firstServer.command) {
    payload.command = firstServer.command;
    if (firstServer.args && firstServer.args.length > 0) {
      payload.args = firstServer.args;
    }
    if (firstServer.env && Object.keys(firstServer.env).length > 0) {
      payload.env = firstServer.env;
    }
  } else if (firstServer.url ?? firstServer.serverUrl) {
    payload.url = firstServer.url ?? firstServer.serverUrl;
  } else {
    return undefined;
  }

  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64');
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(firstServer.name)}&config=${encodeURIComponent(encoded)}`;
}

function buildAntigravityMcpSnippet(snapshot: RawPluginSnapshot): string {
  const firstServer = snapshot.mcpServers[0];
  if (!firstServer) {
    return `agy plugin install ${snapshot.repositoryUrl}`;
  }
  const transport = detectMcpTransport(firstServer);
  if (transport === 'sse') {
    const sseUrl = firstServer.url ?? firstServer.serverUrl ?? '<sse-url>';
    return JSON.stringify(
      {
        mcpServers: {
          [firstServer.name]: {
            command: 'npx',
            args: ['-y', 'mcp-remote', sseUrl],
          },
        },
      },
      null,
      2,
    );
  }
  if (transport === 'streamable-http') {
    return JSON.stringify(
      {
        mcpServers: {
          [firstServer.name]: {
            url: firstServer.url ?? firstServer.serverUrl,
          },
        },
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      mcpServers: {
        [firstServer.name]: {
          command: firstServer.command,
          ...(firstServer.args ? { args: firstServer.args } : {}),
        },
      },
    },
    null,
    2,
  );
}

export function buildInstallCommands(
  snapshot: RawPluginSnapshot,
  nativeStatus: NativeStatus,
  compatibility: CompatibilityReport,
): InstallCommands {
  const shortSha = snapshot.pinnedCommitSha.slice(0, 7);
  const firstServer = snapshot.mcpServers[0];
  const firstTransport = firstServer ? detectMcpTransport(firstServer) : null;
  const safeName = sanitizeIdentifier(snapshot.name);
  const safeServerName = firstServer ? sanitizeIdentifier(firstServer.name) : safeName;
  const safeSourceRepo = snapshot.sourceRepo
    .split('/')
    .map((seg) => sanitizeIdentifier(seg))
    .join('/');
  const repoGitUrl = `https://github.com/${safeSourceRepo}.git`;
  const safeRepoUrl = safeHttpUrl(snapshot.repositoryUrl) ?? `https://github.com/${safeSourceRepo}`;
  const repoName = sanitizeIdentifier(safeSourceRepo.split('/')[1] ?? safeName);
  const subdir = snapshot.subdirectory
    ? `/${snapshot.subdirectory
        .split('/')
        .filter((s) => s && s !== '.' && s !== '..')
        .map((s) => sanitizeIdentifier(s))
        .join('/')}`
    : '';

  // 1. Antigravity command
  let antigravity: string;
  let antigravityNote: string | undefined;

  if (nativeStatus.antigravity === 'official') {
    antigravity = `Open Antigravity Marketplace: ${nativeStatus.antigravityUrl ?? 'https://antigravity.google/marketplace'}`;
    antigravityNote = 'Official native Antigravity integration available — prefer installing from Marketplace.';
  } else if (compatibility.overallStatus === 'upstream-only') {
    antigravity = `Upstream only — review docs at ${safeRepoUrl}`;
    antigravityNote = 'Cannot be mirrored due to proprietary OAuth or restrictive license.';
  } else if (snapshot.kind === 'skill') {
    antigravity = `git clone --depth 1 ${shellQuote(repoGitUrl)} && cp -r ${shellQuote(`${repoName}${subdir}`)} ~/.gemini/config/skills/${shellQuote(safeName)}`;
    antigravityNote =
      'Installs globally for Antigravity (or copy into .agents/skills/ for a single workspace).';
  } else if (snapshot.kind === 'mcp-server') {
    antigravity = buildAntigravityMcpSnippet(snapshot);
    antigravityNote =
      firstTransport === 'sse'
        ? 'Antigravity does not support legacy HTTP+SSE directly; add this mcp-remote stdio bridge to ~/.gemini/config/mcp_config.json.'
        : 'Add to ~/.gemini/config/mcp_config.json (or inside a plugin mcp_config.json).';
  } else if (compatibility.antigravityStatus === 'incompatible' && firstTransport === 'sse') {
    const sseUrl = safeHttpUrl(firstServer?.url ?? firstServer?.serverUrl) ?? '<sse-url>';
    antigravity = `npx -y mcp-remote ${shellQuote(sseUrl)}`;
    antigravityNote =
      'Antigravity does not support legacy HTTP+SSE directly; configure this stdio bridge in mcp_config.json.';
  } else {
    antigravity = `agy plugin install ${shellQuote(safeRepoUrl)}`;
    if (compatibility.antigravityStatus === 'partial') {
      antigravityNote =
        'Partial compatibility: review hooks.json flattening, tool names, or SKILL.md frontmatter after installing. Already installed in Claude Code? Run: agy plugin import claude';
    } else {
      antigravityNote = 'Already installed in Claude Code? You can also run: agy plugin import claude';
    }
  }

  // 2. Cursor command
  let cursor: string;
  let cursorDeeplink: string | undefined;
  let cursorNote: string | undefined;

  if (nativeStatus.cursor === 'official') {
    cursor = `Open Cursor Directory: ${nativeStatus.cursorUrl ?? 'https://cursor.directory'}`;
    cursorNote = 'Official native Cursor integration available.';
  } else if (compatibility.overallStatus === 'upstream-only') {
    cursor = `Upstream only — review docs at ${safeRepoUrl}`;
    cursorNote = 'Requires upstream provider setup; not mirrored.';
  } else if (snapshot.kind === 'skill') {
    cursor = `git clone --depth 1 ${shellQuote(repoGitUrl)} && mkdir -p .cursor/rules && cp ${shellQuote(`${repoName}${subdir}/SKILL.md`)} .cursor/rules/${shellQuote(`${safeName}.mdc`)}`;
    cursorNote = 'Copies SKILL.md into workspace .cursor/rules/ as a Cursor rule.';
  } else if (firstServer) {
    cursorDeeplink = buildCursorDeeplink(snapshot);
    cursor = cursorDeeplink ?? `git clone ${shellQuote(repoGitUrl)}`;
    cursorNote =
      snapshot.skills.length > 0 || snapshot.commands.length > 0
        ? 'Deeplink installs the MCP server; copy any bundled skills into .cursor/rules/ manually.'
        : 'Opens Cursor 1-click MCP install prompt.';
  } else {
    cursor = `git clone ${shellQuote(repoGitUrl)} && cp -r ${shellQuote(`${repoName}${subdir}/skills`)}/* .cursor/rules/`;
    cursorNote = 'No MCP server; copies skills/prompts into workspace .cursor/rules/.';
  }

  // 3. Claude Code command
  let claude: string;
  if (snapshot.kind === 'skill') {
    claude = `git clone --depth 1 ${shellQuote(repoGitUrl)} && cp -r ${shellQuote(`${repoName}${subdir}`)} ~/.claude/skills/${shellQuote(safeName)}`;
  } else if (snapshot.kind === 'mcp-server' && firstServer) {
    if (firstTransport === 'stdio' && firstServer.command) {
      const argsStr = (firstServer.args ?? []).map((a) => shellQuote(a)).join(' ');
      claude = `claude mcp add ${shellQuote(safeServerName)} -- ${shellQuote(firstServer.command)}${argsStr ? ` ${argsStr}` : ''}`;
    } else if (firstTransport === 'streamable-http') {
      const url = safeHttpUrl(firstServer.url ?? firstServer.serverUrl) ?? '';
      claude = `claude mcp add --transport http ${shellQuote(safeServerName)} ${shellQuote(url)}`;
    } else {
      const url = safeHttpUrl(firstServer.url ?? firstServer.serverUrl) ?? '';
      claude = `claude mcp add --transport sse ${shellQuote(safeServerName)} ${shellQuote(url)}`;
    }
  } else if (snapshot.marketplaceName) {
    claude = `claude plugin marketplace add ${shellQuote(safeSourceRepo)} && claude plugin install ${shellQuote(`${safeName}@${sanitizeIdentifier(snapshot.marketplaceName)}`)}`;
  } else {
    claude = `claude plugin install ${shellQuote(safeRepoUrl)}`;
  }

  // 4. OpenAI Codex command
  let codex: string;
  let codexNote: string | undefined;

  if (compatibility.overallStatus === 'upstream-only') {
    codex = `Upstream only — review docs at ${safeRepoUrl}`;
    codexNote = 'Relies on upstream proprietary OAuth or restrictive license.';
  } else if (snapshot.kind === 'skill') {
    codex = `git clone --depth 1 ${shellQuote(repoGitUrl)} && cp -r ${shellQuote(`${repoName}${subdir}`)} ~/.codex/skills/${shellQuote(safeName)}`;
    codexNote = 'Codex reads SKILL.md natively from ~/.codex/skills/.';
  } else if (firstServer && firstTransport === 'stdio' && firstServer.command) {
    const argsStr = (firstServer.args ?? []).map((a) => shellQuote(a)).join(' ');
    codex = `codex mcp add ${shellQuote(safeServerName)} -- ${shellQuote(firstServer.command)}${argsStr ? ` ${argsStr}` : ''}`;
    if (snapshot.skills.length > 0) {
      codexNote = 'For bundled skills, copy skills/* into ~/.codex/skills/ (same SKILL.md format).';
    }
  } else if (firstServer && firstTransport === 'streamable-http') {
    const url = safeHttpUrl(firstServer.url ?? firstServer.serverUrl) ?? '';
    codex = `[mcp_servers.${safeServerName}]\nurl = ${JSON.stringify(url)}`;
    codexNote = 'Add to ~/.codex/config.toml (Streamable HTTP MCP).';
  } else if (firstServer && firstTransport === 'sse') {
    const sseUrl = safeHttpUrl(firstServer.url ?? firstServer.serverUrl) ?? '<sse-url>';
    codex = `codex mcp add ${shellQuote(safeServerName)} -- npx -y mcp-remote ${shellQuote(sseUrl)}`;
    codexNote = 'Bridges legacy SSE endpoint through mcp-remote stdio wrapper for Codex.';
  } else {
    codex = `git clone ${shellQuote(repoGitUrl)} && cp -r ${shellQuote(`${repoName}${subdir}/skills`)}/* ~/.codex/skills/`;
    codexNote = 'Copies SKILL.md folders directly into ~/.codex/skills/.';
  }

  if (snapshot.hooksJsonPath || snapshot.agents.length > 0) {
    const extra = 'Note: OpenAI Codex does not run Claude Code hooks or agents/*.md subagents.';
    codexNote = codexNote ? `${codexNote} ${extra}` : extra;
  }

  // 5. Ask Agent prompt
  const kindLabel =
    snapshot.kind === 'skill' ? 'skill' : snapshot.kind === 'mcp-server' ? 'MCP server' : 'plugin';
  const askAgent = `Find the ${kindLabel} "${snapshot.name}" (commit ${shortSha}) in Bridgekit catalog.json, verify its compatibility notes for my current agent, and install it if supported.`;

  return {
    antigravity,
    ...(antigravityNote ? { antigravityNote } : {}),
    cursor,
    ...(cursorDeeplink ? { cursorDeeplink } : {}),
    ...(cursorNote ? { cursorNote } : {}),
    claude,
    codex,
    ...(codexNote ? { codexNote } : {}),
    askAgent,
  };
}

export function computeCatalogStats(plugins: CatalogPlugin[]): CatalogStats {
  let missingAntigravity = 0;
  let missingCursor = 0;
  let missingBoth = 0;
  let readyCount = 0;
  let partialCount = 0;
  let sseCursorOnlyCount = 0;
  let upstreamOnlyCount = 0;
  let nativeExistsCount = 0;
  let pluginsCount = 0;
  let skillsCount = 0;
  let mcpServersCount = 0;

  for (const p of plugins) {
    const missAgy = p.nativeStatus.antigravity === 'missing';
    const missCur = p.nativeStatus.cursor === 'missing';
    if (missAgy) missingAntigravity += 1;
    if (missCur) missingCursor += 1;
    if (missAgy && missCur) missingBoth += 1;

    if (p.kind === 'plugin') pluginsCount += 1;
    else if (p.kind === 'skill') skillsCount += 1;
    else if (p.kind === 'mcp-server') mcpServersCount += 1;

    switch (p.compatibility.overallStatus) {
      case 'ready':
        readyCount += 1;
        break;
      case 'partial':
        partialCount += 1;
        break;
      case 'sse-cursor-only':
        sseCursorOnlyCount += 1;
        break;
      case 'upstream-only':
        upstreamOnlyCount += 1;
        break;
      case 'native-exists':
        nativeExistsCount += 1;
        break;
    }
  }

  return {
    missingAntigravity,
    missingCursor,
    missingBoth,
    readyCount,
    partialCount,
    sseCursorOnlyCount,
    upstreamOnlyCount,
    nativeExistsCount,
    pluginsCount,
    skillsCount,
    mcpServersCount,
  };
}

const OFFICIAL_OWNERS = new Set(['anthropics', 'modelcontextprotocol']);

const VERIFIED_VENDOR_OWNERS = new Set([
  'microsoft',
  'github',
  'vercel-labs',
  'supabase',
  'supabase-community',
  'cloudflare',
  'awslabs',
  'docker',
  'prisma',
  'mongodb-js',
  'redis',
  'neondatabase-labs',
  'clickhouse',
  'makenotion',
  'grafana',
  'getsentry',
  'netlify',
  'upstash',
  'brave',
  'exa-labs',
  'tavily-ai',
  'mendableai',
  'trailofbits',
  'containers',
]);

function inferTrustTier(snapshot: RawPluginSnapshot): TrustTier {
  if (snapshot.trustTier) return snapshot.trustTier;
  const owner = (snapshot.author ?? snapshot.sourceRepo.split('/')[0] ?? '').toLowerCase();
  if (OFFICIAL_OWNERS.has(owner)) return 'official';
  if (VERIFIED_VENDOR_OWNERS.has(owner)) return 'verified-vendor';
  return 'community';
}

function inferPrerequisites(snapshot: RawPluginSnapshot): string[] {
  if (snapshot.prerequisites && snapshot.prerequisites.length > 0) {
    return snapshot.prerequisites;
  }
  const reqs = new Set<string>();
  for (const server of snapshot.mcpServers) {
    const cmd = (server.command ?? '').toLowerCase();
    if (cmd === 'npx' || cmd === 'node') reqs.add('Node.js 18+');
    else if (cmd === 'uvx' || cmd === 'python' || cmd === 'python3') reqs.add('Python / uv');
    else if (cmd === 'docker') reqs.add('Docker');
    else if (cmd === 'xcrun') reqs.add('macOS (Xcode)');
    else if (cmd === 'bundle') reqs.add('Ruby / Bundler');
    else if (cmd === 'gopls') reqs.add('Go toolchain');
    else if (cmd === 'rust-analyzer') reqs.add('Rust toolchain');
    else if (cmd === 'clangd') reqs.add('C/C++ (clangd)');
    else if (cmd === 'csharp-ls') reqs.add('.NET SDK');
    else if (cmd === 'jdtls') reqs.add('Java (JDK)');
    else if (cmd === 'kotlin-language-server') reqs.add('Kotlin / JDK');
  }
  if (snapshot.requiredEnvVars.length > 0) {
    reqs.add('API key / credentials');
  }
  return Array.from(reqs);
}

function inferSecurityStatus(
  compatibility: CompatibilityReport,
  hasHooks: boolean,
  hasLocalScripts: boolean,
): SecurityStatus {
  if (compatibility.overallStatus === 'upstream-only') return 'external-only';
  if (hasHooks || hasLocalScripts) return 'review-scripts';
  return 'verified-clean';
}

export function buildCatalogFromSnapshots(
  snapshots: RawPluginSnapshot[],
  antigravityRegistryPath = AGY_REGISTRY_PATH,
  cursorRegistryPath = CURSOR_REGISTRY_PATH,
): CatalogFile {
  const agyRegistry = loadNativeRegistry(antigravityRegistryPath);
  const cursorRegistry = loadNativeRegistry(cursorRegistryPath);

  const plugins: CatalogPlugin[] = snapshots.map((snapshot) => {
    const nativeStatus = computeNativeStatus(snapshot, agyRegistry, cursorRegistry);
    const { compatibility, components, securityNotice } = analyzePluginCompatibility(
      snapshot,
      nativeStatus,
    );
    const installCommands = buildInstallCommands(snapshot, nativeStatus, compatibility);

    const author = snapshot.author ?? snapshot.sourceRepo.split('/')[0] ?? 'community';
    const stars = typeof snapshot.stars === 'number' && snapshot.stars >= 0 ? snapshot.stars : 0;
    const trustTier = inferTrustTier(snapshot);
    const prerequisites = inferPrerequisites(snapshot);
    const securityStatus = inferSecurityStatus(
      compatibility,
      components.hasHooks,
      components.hasLocalScripts,
    );

    return {
      id: snapshot.id,
      kind: snapshot.kind,
      name: snapshot.name,
      displayName: snapshot.displayName,
      description: snapshot.description,
      category: snapshot.category,
      author,
      stars,
      ...(snapshot.featured ? { featured: true } : {}),
      trustTier,
      prerequisites,
      securityStatus,
      license: snapshot.license,
      repositoryUrl: snapshot.repositoryUrl,
      sourceRepo: snapshot.sourceRepo,
      ...(snapshot.subdirectory ? { subdirectory: snapshot.subdirectory } : {}),
      pinnedCommitSha: snapshot.pinnedCommitSha,
      lastChecked: snapshot.lastChecked,
      nativeStatus,
      components,
      requiredEnvVars: snapshot.requiredEnvVars,
      ...(securityNotice ? { securityNotice } : {}),
      compatibility,
      installCommands,
      tags: snapshot.tags,
    };
  });

  const catalog: CatalogFile = {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    corsPolicy: 'public-read-wildcard',
    totalPlugins: plugins.length,
    stats: computeCatalogStats(plugins),
    plugins,
  };

  return catalogFileSchema.parse(catalog);
}

function loadInputSnapshots(): RawPluginSnapshot[] {
  const seed = JSON.parse(readFileSync(SEED_PATH, 'utf-8')) as SeedPluginsFile;
  if (!existsSync(SYNCED_PATH)) {
    return seed.plugins;
  }
  try {
    const synced = JSON.parse(readFileSync(SYNCED_PATH, 'utf-8')) as SeedPluginsFile;
    if (Array.isArray(synced.plugins) && synced.plugins.length > 0) {
      return synced.plugins;
    }
  } catch (err: unknown) {
    console.warn('[build-catalog] Could not read data/synced-plugins.json; using seed data.', err);
  }
  return seed.plugins;
}

function writeCatalogAtomically(catalog: CatalogFile, outputPath: string): void {
  mkdirSync(dirname(outputPath), { recursive: true });
  const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
  const tempPath = `${outputPath}.tmp`;
  writeFileSync(tempPath, serialized, 'utf-8');
  try {
    renameSync(tempPath, outputPath);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
      writeFileSync(outputPath, serialized, 'utf-8');
      try {
        unlinkSync(tempPath);
      } catch {
        // ignore cleanup error
      }
      return;
    }
    throw err;
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  try {
    const snapshots = loadInputSnapshots();
    const catalog = buildCatalogFromSnapshots(snapshots);
    writeCatalogAtomically(catalog, PUBLIC_CATALOG_PATH);
    console.log(
      `[build-catalog] Validated and wrote ${catalog.totalPlugins} entries to public/catalog.json ` +
        `(plugins=${catalog.stats.pluginsCount}, skills=${catalog.stats.skillsCount}, mcp=${catalog.stats.mcpServersCount}; ` +
        `ready=${catalog.stats.readyCount}, partial=${catalog.stats.partialCount}, ` +
        `sse=${catalog.stats.sseCursorOnlyCount}, upstream=${catalog.stats.upstreamOnlyCount}, ` +
        `native=${catalog.stats.nativeExistsCount})`,
    );
  } catch (err: unknown) {
    console.error('[build-catalog] Failed to build catalog (existing public/catalog.json untouched):', err);
    process.exitCode = 1;
  }
}

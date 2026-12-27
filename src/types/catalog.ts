export type AgentTarget = 'antigravity' | 'cursor' | 'claude' | 'codex';

export type EntryKind = 'plugin' | 'skill' | 'mcp-server';

export type NativeStatusValue = 'official' | 'missing';

export interface NativeStatus {
  antigravity: NativeStatusValue;
  cursor: NativeStatusValue;
  antigravityUrl?: string;
  cursorUrl?: string;
}

export type TrustTier = 'official' | 'verified-vendor' | 'community';

export type SecurityStatus = 'verified-clean' | 'review-scripts' | 'external-only';

export type OverallStatus =
  | 'ready'
  | 'partial'
  | 'sse-cursor-only'
  | 'upstream-only'
  | 'native-exists';

export type ToolCompatibilityStatus =
  | 'ready'
  | 'partial'
  | 'incompatible'
  | 'upstream-only'
  | 'native';

export type McpTransport = 'stdio' | 'streamable-http' | 'sse';

export type PluginCategory =
  | 'Developer Tools'
  | 'Databases & Data'
  | 'Cloud & DevOps'
  | 'Design & Frontend'
  | 'Productivity & Docs'
  | 'Testing & QA'
  | 'Security & Compliance'
  | 'AI & Research';

export interface CompatibilityIssue {
  code:
    | 'INVALID_NAME_KEBAB'
    | 'SKILL_FRONTMATTER_MISMATCH'
    | 'SKILL_MISSING_DESCRIPTION'
    | 'LEGACY_COMMANDS_DIR'
    | 'NESTED_HOOKS_JSON'
    | 'CLAUDE_PLUGIN_ROOT_VAR'
    | 'CLAUDE_TOOL_MATCHERS'
    | 'SUBAGENT_TOOL_MISMATCH'
    | 'MCP_LEGACY_SSE'
    | 'MCP_ENV_VAR_EXPANSION'
    | 'PROPRIETARY_OAUTH'
    | 'RESTRICTIVE_OR_MISSING_LICENSE'
    | 'AGY_CLI_VALIDATION_FAILED';
  severity: 'info' | 'warning' | 'error';
  target: 'antigravity' | 'cursor' | 'codex' | 'both';
  message: string;
  workaround?: string;
}

export interface PluginComponents {
  mcpTransports: McpTransport[];
  skillsCount: number;
  commandsCount: number;
  subagentsCount: number;
  hasHooks: boolean;
  hasLocalScripts: boolean;
}

export interface AgyCliValidationResult {
  ran: boolean;
  passed?: boolean;
  output?: string;
}

export interface CompatibilityReport {
  overallStatus: OverallStatus;
  antigravityStatus: ToolCompatibilityStatus;
  cursorStatus: ToolCompatibilityStatus;
  codexStatus: ToolCompatibilityStatus;
  issues: CompatibilityIssue[];
  agyCliValidation?: AgyCliValidationResult;
}

export interface InstallCommands {
  antigravity: string;
  antigravityNote?: string;
  cursor: string;
  cursorDeeplink?: string;
  cursorNote?: string;
  claude: string;
  codex: string;
  codexNote?: string;
  askAgent: string;
}

export interface CatalogPlugin {
  id: string;
  kind: EntryKind;
  name: string;
  displayName: string;
  description: string;
  category: PluginCategory;
  author: string;
  stars: number;
  featured?: boolean;
  trustTier: TrustTier;
  prerequisites: string[];
  securityStatus: SecurityStatus;
  license: string;
  repositoryUrl: string;
  sourceRepo: string;
  subdirectory?: string;
  pinnedCommitSha: string;
  lastChecked: string;
  nativeStatus: NativeStatus;
  components: PluginComponents;
  requiredEnvVars: string[];
  securityNotice?: string;
  compatibility: CompatibilityReport;
  installCommands: InstallCommands;
  tags: string[];
}

export interface CatalogStats {
  missingAntigravity: number;
  missingCursor: number;
  missingBoth: number;
  readyCount: number;
  partialCount: number;
  sseCursorOnlyCount: number;
  upstreamOnlyCount: number;
  nativeExistsCount: number;
  pluginsCount: number;
  skillsCount: number;
  mcpServersCount: number;
}

export interface CatalogFile {
  schemaVersion: '1.0.0';
  generatedAt: string;
  corsPolicy: 'public-read-wildcard';
  totalPlugins: number;
  stats: CatalogStats;
  plugins: CatalogPlugin[];
}

export interface PluginSourceConfig {
  id: string;
  label: string;
  type: 'github-monorepo' | 'github-repo';
  defaultKind?: EntryKind;
  owner: string;
  repo: string;
  branch: string;
  pluginsPath?: string;
  marketplaceName?: string;
  enabled: boolean;
}

export interface SourcesFile {
  sources: PluginSourceConfig[];
}

export interface NativeRegistryEntry {
  id: string;
  name: string;
  aliases: string[];
  listingUrl: string;
  lastVerified: string;
  sourceUrl: string;
}

export interface NativeRegistryFile {
  tool: 'antigravity' | 'cursor';
  lastUpdated: string;
  plugins: NativeRegistryEntry[];
}

export interface SkillFileSnapshot {
  folderName: string;
  frontmatterName?: string;
  frontmatterDescription?: string;
  hasFrontmatter: boolean;
}

export interface AgentFileSnapshot {
  fileName: string;
  tools?: string[];
  hasSubagentFlag?: boolean;
}

export interface McpServerSnapshot {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  serverUrl?: string;
  type?: string;
}

export interface RawPluginSnapshot {
  id: string;
  kind: EntryKind;
  name: string;
  displayName: string;
  description: string;
  category: PluginCategory;
  author?: string;
  stars?: number;
  featured?: boolean;
  trustTier?: TrustTier;
  prerequisites?: string[];
  license: string;
  repositoryUrl: string;
  sourceRepo: string;
  marketplaceName?: string;
  subdirectory?: string;
  pinnedCommitSha: string;
  lastChecked: string;
  tags: string[];
  requiredEnvVars: string[];
  usesProprietaryOAuth?: boolean;
  hasLocalScripts?: boolean;
  files: string[];
  skills: SkillFileSnapshot[];
  commands: string[];
  agents: AgentFileSnapshot[];
  hooksJsonPath?: 'hooks/hooks.json' | 'hooks.json';
  hooksJsonContent?: string;
  mcpConfigPath?: '.mcp.json' | 'mcp_config.json';
  mcpServers: McpServerSnapshot[];
}

export interface SeedPluginsFile {
  generatedAt: string;
  plugins: RawPluginSnapshot[];
}

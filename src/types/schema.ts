import { z } from 'zod';

export const entryKindSchema = z.enum(['plugin', 'skill', 'mcp-server']);

export const nativeStatusValueSchema = z.enum(['official', 'missing']);

const httpUrlSchema = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'URL must use http:// or https://');

export const nativeStatusSchema = z.object({
  antigravity: nativeStatusValueSchema,
  cursor: nativeStatusValueSchema,
  antigravityUrl: httpUrlSchema.optional(),
  cursorUrl: httpUrlSchema.optional(),
});

export const trustTierSchema = z.enum(['official', 'verified-vendor', 'community']);

export const securityStatusSchema = z.enum(['verified-clean', 'review-scripts', 'external-only']);

export const overallStatusSchema = z.enum([
  'ready',
  'partial',
  'sse-cursor-only',
  'upstream-only',
  'native-exists',
]);

export const toolCompatibilityStatusSchema = z.enum([
  'ready',
  'partial',
  'incompatible',
  'upstream-only',
  'native',
]);

export const mcpTransportSchema = z.enum(['stdio', 'streamable-http', 'sse']);

export const pluginCategorySchema = z.enum([
  'Developer Tools',
  'Databases & Data',
  'Cloud & DevOps',
  'Design & Frontend',
  'Productivity & Docs',
  'Testing & QA',
  'Security & Compliance',
  'AI & Research',
]);

export const compatibilityIssueSchema = z.object({
  code: z.enum([
    'INVALID_NAME_KEBAB',
    'SKILL_FRONTMATTER_MISMATCH',
    'SKILL_MISSING_DESCRIPTION',
    'LEGACY_COMMANDS_DIR',
    'NESTED_HOOKS_JSON',
    'CLAUDE_PLUGIN_ROOT_VAR',
    'CLAUDE_TOOL_MATCHERS',
    'SUBAGENT_TOOL_MISMATCH',
    'MCP_LEGACY_SSE',
    'MCP_ENV_VAR_EXPANSION',
    'PROPRIETARY_OAUTH',
    'RESTRICTIVE_OR_MISSING_LICENSE',
    'AGY_CLI_VALIDATION_FAILED',
  ]),
  severity: z.enum(['info', 'warning', 'error']),
  target: z.enum(['antigravity', 'cursor', 'codex', 'both']),
  message: z.string().min(1),
  workaround: z.string().min(1).optional(),
});

export const pluginComponentsSchema = z.object({
  mcpTransports: z.array(mcpTransportSchema),
  skillsCount: z.number().int().nonnegative(),
  commandsCount: z.number().int().nonnegative(),
  subagentsCount: z.number().int().nonnegative(),
  hasHooks: z.boolean(),
  hasLocalScripts: z.boolean(),
});

export const agyCliValidationResultSchema = z.object({
  ran: z.boolean(),
  passed: z.boolean().optional(),
  output: z.string().optional(),
});

export const compatibilityReportSchema = z.object({
  overallStatus: overallStatusSchema,
  antigravityStatus: toolCompatibilityStatusSchema,
  cursorStatus: toolCompatibilityStatusSchema,
  codexStatus: toolCompatibilityStatusSchema,
  issues: z.array(compatibilityIssueSchema),
  agyCliValidation: agyCliValidationResultSchema.optional(),
});

export const installCommandsSchema = z.object({
  antigravity: z.string().min(1),
  antigravityNote: z.string().optional(),
  cursor: z.string().min(1),
  cursorDeeplink: z.string().optional(),
  cursorNote: z.string().optional(),
  claude: z.string().min(1),
  codex: z.string().min(1),
  codexNote: z.string().optional(),
  askAgent: z.string().min(1),
});

export const catalogPluginSchema = z.object({
  id: z.string().min(1),
  kind: entryKindSchema,
  name: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string().min(1),
  category: pluginCategorySchema,
  author: z.string().min(1),
  stars: z.number().int().nonnegative(),
  featured: z.boolean().optional(),
  trustTier: trustTierSchema,
  prerequisites: z.array(z.string()),
  securityStatus: securityStatusSchema,
  license: z.string().min(1),
  repositoryUrl: httpUrlSchema,
  sourceRepo: z.string().min(1),
  subdirectory: z.string().optional(),
  pinnedCommitSha: z.string().regex(/^[0-9a-f]{7,40}$/i),
  lastChecked: z.string().datetime(),
  nativeStatus: nativeStatusSchema,
  components: pluginComponentsSchema,
  requiredEnvVars: z.array(z.string()),
  securityNotice: z.string().optional(),
  compatibility: compatibilityReportSchema,
  installCommands: installCommandsSchema,
  tags: z.array(z.string()),
});

export const catalogStatsSchema = z.object({
  missingAntigravity: z.number().int().nonnegative(),
  missingCursor: z.number().int().nonnegative(),
  missingBoth: z.number().int().nonnegative(),
  readyCount: z.number().int().nonnegative(),
  partialCount: z.number().int().nonnegative(),
  sseCursorOnlyCount: z.number().int().nonnegative(),
  upstreamOnlyCount: z.number().int().nonnegative(),
  nativeExistsCount: z.number().int().nonnegative(),
  pluginsCount: z.number().int().nonnegative(),
  skillsCount: z.number().int().nonnegative(),
  mcpServersCount: z.number().int().nonnegative(),
});

export const catalogFileSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  generatedAt: z.string().datetime(),
  corsPolicy: z.literal('public-read-wildcard'),
  totalPlugins: z.number().int().nonnegative(),
  stats: catalogStatsSchema,
  plugins: z.array(catalogPluginSchema),
});

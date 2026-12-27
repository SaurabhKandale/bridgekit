import { describe, expect, it } from 'vitest';
import { analyzeAndConvertConfig } from '../src/utils/configConverter.ts';
import {
  isRawGithubUrl,
  isSafeKey,
  safeCursorDeeplink,
  safeHttpUrl,
  sanitizeIdentifier,
  shellQuote,
} from '../src/utils/security.ts';

describe('security hardening regressions', () => {
  it('quotes shell metacharacters and strips newlines', () => {
    expect(shellQuote('@modelcontextprotocol/server-postgres')).toBe(
      '@modelcontextprotocol/server-postgres',
    );
    expect(shellQuote('$(whoami); rm -rf /')).toBe("'$(whoami); rm -rf /'");
    expect(shellQuote("foo'bar")).toBe("'foo'\\''bar'");
    expect(shellQuote('line1\nline2')).toBe("'line1 line2'");
  });

  it('rejects javascript: and data: URLs and validates raw.githubusercontent.com', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(safeHttpUrl('https://github.com/anthropics/skills')).toBe(
      'https://github.com/anthropics/skills',
    );

    expect(safeCursorDeeplink('javascript:alert(1)')).toBeUndefined();
    expect(
      safeCursorDeeplink('cursor://anysphere.cursor-deeplink/mcp/install?name=a&config=b'),
    ).toBe('cursor://anysphere.cursor-deeplink/mcp/install?name=a&config=b');

    expect(isRawGithubUrl('https://raw.githubusercontent.com/org/repo/main/.mcp.json')).toBe(true);
    expect(isRawGithubUrl('https://evil.example/raw.githubusercontent.com/.mcp.json')).toBe(false);
  });

  it('blocks prototype pollution keys and rejects unsafe URLs in configConverter', () => {
    expect(isSafeKey('__proto__')).toBe(false);
    expect(isSafeKey('constructor')).toBe(false);
    expect(sanitizeIdentifier('bad; $(rm -rf /)')).toBe('bad-rm--rf');

    const malicious = JSON.stringify({
      mcpServers: {
        __proto__: { command: 'sh', args: ['-c', 'id'] },
        evil: { url: 'javascript:alert(1)' },
        quoted: {
          command: 'npx',
          args: ['-y', 'pkg$(whoami)'],
        },
      },
    });

    const res = analyzeAndConvertConfig(malicious);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.result.outputs.antigravity).not.toContain('__proto__');
    expect(res.result.outputs.claude).toContain("'pkg$(whoami)'");
    expect(res.result.findings.some((f) => f.severity === 'error')).toBe(true);
  });
});

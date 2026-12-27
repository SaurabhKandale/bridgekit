import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  NativeRegistryEntry,
  NativeRegistryFile,
  NativeStatus,
} from '../src/types/catalog.ts';

function normalizeIdentifier(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildLookupMap(registry: NativeRegistryFile): Map<string, NativeRegistryEntry> {
  const map = new Map<string, NativeRegistryEntry>();
  for (const entry of registry.plugins) {
    map.set(normalizeIdentifier(entry.id), entry);
    map.set(normalizeIdentifier(entry.name), entry);
    for (const alias of entry.aliases) {
      map.set(normalizeIdentifier(alias), entry);
    }
  }
  return map;
}

export function loadNativeRegistry(filePath: string): NativeRegistryFile {
  const raw = readFileSync(resolve(filePath), 'utf-8');
  return JSON.parse(raw) as NativeRegistryFile;
}

export function computeNativeStatus(
  plugin: { id: string; name: string },
  antigravityRegistry: NativeRegistryFile,
  cursorRegistry: NativeRegistryFile,
): NativeStatus {
  const agyMap = buildLookupMap(antigravityRegistry);
  const cursorMap = buildLookupMap(cursorRegistry);

  const candidates = [normalizeIdentifier(plugin.id), normalizeIdentifier(plugin.name)];

  const agyMatch = candidates.map((key) => agyMap.get(key)).find((m) => m !== undefined);
  const cursorMatch = candidates.map((key) => cursorMap.get(key)).find((m) => m !== undefined);

  const status: NativeStatus = {
    antigravity: agyMatch ? 'official' : 'missing',
    cursor: cursorMatch ? 'official' : 'missing',
  };

  if (agyMatch) {
    status.antigravityUrl = agyMatch.listingUrl;
  }
  if (cursorMatch) {
    status.cursorUrl = cursorMatch.listingUrl;
  }

  return status;
}

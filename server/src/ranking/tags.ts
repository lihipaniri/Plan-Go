import { DestinationAdvisor, TagStore } from './providers';
import { DestinationTags, INTERESTS, LIMITATIONS, PACES } from './types';

function parseGroup<K extends string>(raw: unknown, group: string, keys: readonly K[]): Record<K, boolean> {
  const source = (raw as Record<string, unknown> | null)?.[group] as Record<string, unknown> | undefined;
  const result = {} as Record<K, boolean>;
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value !== 'boolean') throw new Error(`Invalid destination tags: ${group}.${key} must be true or false`);
    result[key] = value;
  }
  return result;
}

export function parseTags(raw: unknown): DestinationTags {
  return {
    interests: parseGroup(raw, 'interests', INTERESTS),
    paces: parseGroup(raw, 'paces', PACES),
    limitations: parseGroup(raw, 'limitations', LIMITATIONS),
  };
}

export async function getTags(destination: string, advisor: DestinationAdvisor, store: TagStore): Promise<DestinationTags> {
  const known = await store.get(destination);
  if (known) return known;
  const tags = parseTags(await advisor.tag(destination));
  await store.save(destination, tags);
  return tags;
}

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mergeEquipmentAliases } from './lib/equipment.mjs';
import { writeJson } from './lib/bwiki.mjs';

const file = resolve(process.argv[2] ?? 'data/sources/bwiki/equipment.json');
const input = JSON.parse(readFileSync(file, 'utf8'));

if (input.schemaVersion !== 1) {
  throw new Error(`仅支持BWiki装备schemaVersion 1，实际为${input.schemaVersion}`);
}

const categories = ['weapons', 'armor', 'accessories'];
const migrated = {};
for (const category of categories) {
  const records = input[category].flatMap(item => {
    const { id, aliases, ...canonical } = item;
    return [
      canonical,
      ...aliases.map(alias => ({
        ...canonical,
        sourcePage: alias.sourcePage,
        sourceUrl: alias.sourceUrl,
      })),
    ];
  });
  migrated[category] = mergeEquipmentAliases(records);
}

writeJson(file, {
  ...input,
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  counts: {
    ...input.counts,
    normalized: Object.fromEntries(
      categories.map(category => [category, migrated[category].length]),
    ),
  },
  ...migrated,
});

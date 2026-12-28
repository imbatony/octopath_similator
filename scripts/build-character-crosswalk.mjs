import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeJson } from './lib/bwiki.mjs';

const readJson = file => JSON.parse(readFileSync(resolve(file), 'utf8'));
const vixay = readJson('data/sources/vixay/characters.json');
const bwiki = readJson('data/sources/bwiki/characters.json');

function groupByJapaneseName(characters) {
  const grouped = new Map();
  for (const character of characters) {
    const name = character.names.ja?.normalize('NFC');
    if (!name) continue;
    const group = grouped.get(name) ?? [];
    group.push(character);
    grouped.set(name, group);
  }
  return grouped;
}

const vixayByJapaneseName = groupByJapaneseName(vixay.characters);
const bwikiByJapaneseName = groupByJapaneseName(bwiki.characters);
const matches = [];
const ambiguous = [];

for (const [japaneseName, bwikiCharacters] of bwikiByJapaneseName) {
  const vixayCharacters = vixayByJapaneseName.get(japaneseName) ?? [];
  if (bwikiCharacters.length === 1 && vixayCharacters.length === 1) {
    const [bwikiCharacter] = bwikiCharacters;
    const [vixayCharacter] = vixayCharacters;
    matches.push({
      vixayId: vixayCharacter.id,
      bwikiId: bwikiCharacter.id,
      names: {
        en: vixayCharacter.names.en,
        ja: japaneseName,
        zhCN: bwikiCharacter.names.zhCN,
      },
      method: 'exact-unique-japanese-name',
    });
  } else if (vixayCharacters.length || bwikiCharacters.length > 1) {
    ambiguous.push({
      japaneseName,
      vixayIds: vixayCharacters.map(character => character.id),
      bwikiIds: bwikiCharacters.map(character => character.id),
    });
  }
}

const matchedVixayIds = new Set(matches.map(match => match.vixayId));
const matchedBwikiIds = new Set(matches.map(match => match.bwikiId));
const vixayOnly = vixay.characters
  .filter(character => !matchedVixayIds.has(character.id))
  .map(character => character.id);
const bwikiOnly = bwiki.characters
  .filter(character => !matchedBwikiIds.has(character.id))
  .map(character => character.id);

matches.sort((a, b) => a.vixayId.localeCompare(b.vixayId));

writeJson(resolve('data/characters/crosswalk.json'), {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  method: '日文名先做Unicode NFC规范化；仅接受两侧均唯一且完全相同的匹配，不使用模糊音译。',
  counts: {
    matches: matches.length,
    ambiguous: ambiguous.length,
    vixayOnly: vixayOnly.length,
    bwikiOnly: bwikiOnly.length,
  },
  matches,
  ambiguous,
  vixayOnly,
  bwikiOnly,
});

console.log({ matches: matches.length, ambiguous: ambiguous.length, vixayOnly: vixayOnly.length, bwikiOnly: bwikiOnly.length });

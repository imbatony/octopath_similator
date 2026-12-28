import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sleep, stableId, writeJson } from './lib/bwiki.mjs';

const COMMIT = '3b81d00193eb09a7ba9d0f4411ab634337888e29';
const RAW_BASE = `https://raw.githubusercontent.com/vixay/cotc/${COMMIT}/data`;
const SOURCE_URL = `https://github.com/vixay/cotc/tree/${COMMIT}`;

async function fetchSource(file, retries = 6) {
  const localDirectory = process.env.VIXAY_COTC_DATA_DIR;
  if (localDirectory) {
    return JSON.parse(await readFile(resolve(localDirectory, file), 'utf8'));
  }

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(`${RAW_BASE}/${file}`, {
        headers: {
          'user-agent': 'octopath-simulator-data-collector/0.1 (https://github.com/imbatony/octopath_similator)',
        },
      });
      if (response.ok) return response.json();
      if (attempt === retries) {
        throw new Error(`vixay/cotc请求失败：${response.status} ${response.statusText} (${file})`);
      }
    } catch (error) {
      if (attempt === retries) throw error;
    }
    await sleep(1000 * (2 ** (attempt - 1)));
  }
}

const [enhancedData, japaneseData] = await Promise.all([
  fetchSource('characters_enhanced_v3.json'),
  fetchSource('characters_jp.json'),
]);

const japaneseByEnglishName = new Map(
  japaneseData.characters.map(character => [character.name, character]),
);

const characters = enhancedData.characters.map(character => {
  const japanese = japaneseByEnglishName.get(character.name);
  const skills = Object.fromEntries(
    Object.entries(character.skills_full ?? {}).map(([category, entries]) => [
      category,
      [...new Map(entries.map(skill => {
        const key = `${skill.name ?? ''}|${skill.description ?? ''}|${skill.sp_cost ?? ''}`;
        return [key, {
          id: stableId('vixay-skill', `${character.id}|${category}|${key}`),
          name: skill.name || null,
          description: skill.description || null,
          spCost: skill.sp_cost,
          incomplete: !skill.name || !skill.description,
        }];
      })).values()],
    ]),
  );
  return {
    id: character.id,
    names: {
      en: character.name,
      ja: japanese?.japaneseName ?? null,
    },
    job: character.job,
    influence: character.influence,
    starRating: character.starRating,
    continent: character.continent,
    location: character.location,
    obtainedFrom: character.obtainedFrom,
    releaseDates: {
      global: character.glReleaseDate ?? null,
      japan: japanese?.jpReleaseDate ?? null,
    },
    isFree: character.isFree,
    elements: character.elements,
    weapons: character.weapons,
    weaknesses: character.weaknesses,
    stats: character.stats,
    skills,
  };
});

writeJson(resolve('data/sources/vixay/characters.json'), {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  source: {
    repository: 'https://github.com/vixay/cotc',
    revision: COMMIT,
    url: SOURCE_URL,
    license: 'CC0-1.0',
    server: 'Global/JP',
  },
  counts: {
    enhancedCharacters: enhancedData.characters.length,
    japaneseCharacters: japaneseData.characters.length,
    normalizedCharacters: characters.length,
    missingJapaneseNames: characters.filter(character => !character.names.ja).length,
  },
  characters,
});

console.log(`已写入 ${characters.length} 名CC0角色。`);

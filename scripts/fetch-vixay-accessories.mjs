import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sleep, writeJson } from './lib/bwiki.mjs';

const COMMIT = '3b81d00193eb09a7ba9d0f4411ab634337888e29';
const RAW_BASE = `https://raw.githubusercontent.com/vixay/cotc/${COMMIT}/data`;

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

const STAT_NAMES = {
  patk: 'physicalAttack',
  eatk: 'elementalAttack',
  pdef: 'physicalDefense',
  edef: 'elementalDefense',
  crit: 'critical',
  speed: 'speed',
  hp: 'hp',
  sp: 'sp',
};

function normalizeStats(stats = {}) {
  return Object.fromEntries(
    Object.entries(stats)
      .filter(([, value]) => value != null && value !== 0)
      .map(([key, value]) => [STAT_NAMES[key] ?? key, value]),
  );
}

function normalizeEffects(effects = []) {
  return effects.map(effect => typeof effect === 'string'
    ? { description: effect }
    : {
        description: effect.description,
        trigger: effect.trigger ?? null,
        duration: effect.duration ?? null,
        target: effect.target ?? null,
        value: effect.value ?? null,
      });
}

function normalizeAccessory(accessory, origin, character = null) {
  return {
    id: `vixay-accessory:${character ? `${character.id}-${origin}` : accessory.id}`,
    name: accessory.name,
    stats: normalizeStats(accessory.stats),
    effects: normalizeEffects(accessory.effects),
    characterRestriction: character ? {
      id: character.id,
      name: character.name,
    } : accessory.character_restriction
      ? { id: null, name: accessory.character_restriction }
      : null,
    origin,
  };
}

const [accessoryData, characterData] = await Promise.all([
  fetchSource('accessories.json'),
  fetchSource('characters_enhanced_v3.json'),
]);

const accessories = Object.values(accessoryData.accessories)
  .map(accessory => normalizeAccessory(accessory, 'normal'));

for (const character of characterData.characters) {
  if (character.a4_accessory?.name) {
    accessories.push(normalizeAccessory(character.a4_accessory, 'awakening-4', character));
  }
  if (character.exclusive_accessory?.name) {
    accessories.push(normalizeAccessory(character.exclusive_accessory, 'exclusive', character));
  }
}

const deduplicated = new Map();
for (const accessory of accessories) {
  if (!accessory.name) continue;
  const key = `${accessory.name}|${accessory.characterRestriction?.id ?? ''}|${accessory.origin}`;
  if (!deduplicated.has(key)) deduplicated.set(key, accessory);
}

writeJson(resolve('data/sources/vixay/accessories.json'), {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  source: {
    repository: 'https://github.com/vixay/cotc',
    revision: COMMIT,
    url: `https://github.com/vixay/cotc/tree/${COMMIT}`,
    license: 'CC0-1.0',
    server: 'Global/JP',
  },
  counts: {
    normal: accessories.filter(accessory => accessory.origin === 'normal').length,
    awakening4: accessories.filter(accessory => accessory.origin === 'awakening-4').length,
    exclusive: accessories.filter(accessory => accessory.origin === 'exclusive').length,
    normalized: deduplicated.size,
  },
  accessories: [...deduplicated.values()].sort((a, b) => a.name.localeCompare(b.name, 'en')),
});

console.log(`已写入 ${deduplicated.size} 件CC0饰品。`);

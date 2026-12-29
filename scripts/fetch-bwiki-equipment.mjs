import { resolve } from 'node:path';
import {
  DATA_LICENSE,
  SOURCE_URL,
  fetchJson,
  firstValue,
  numberOrNull,
  sleep,
  values,
  writeJson,
} from './lib/bwiki.mjs';
import { EFFECT_PROPERTY, auditAccessoryEffects, equipmentEffects, mergeEquipmentAliases, weaponSouls } from './lib/equipment.mjs';

const CATEGORIES = [
  { source: '武器', output: 'weapons' },
  { source: '防具', output: 'armor' },
  { source: '首饰', output: 'accessories' },
];

const PROPERTIES = [
  '装备中文名字',
  '装备日文名字',
  '装备英文名字',
  '装备子类型',
  '装备等级',
  '装备Grade',
  '装备物攻',
  '装备属攻',
  '装备物防',
  '装备属防',
  '装备会心',
  '装备速度',
  '装备HP',
  '装备SP',
  EFFECT_PROPERTY,
  '装备系列',
  '装备入手方法',
];

const TYPE_ALIASES = new Map([
  ['书', '本'],
  ['扇子', '扇'],
]);

function normalizeRecord(result, category) {
  const printouts = result.printouts;
  const sourceType = firstValue(printouts, '装备子类型');
  return {
    category,
    sourcePage: result.fulltext,
    sourceUrl: result.fullurl,
    names: {
      zhCN: firstValue(printouts, '装备中文名字') ?? result.fulltext,
      ja: firstValue(printouts, '装备日文名字'),
      en: firstValue(printouts, '装备英文名字'),
    },
    type: TYPE_ALIASES.get(sourceType) ?? sourceType,
    sourceType,
    level: numberOrNull(firstValue(printouts, '装备等级')),
    grade: numberOrNull(firstValue(printouts, '装备Grade')),
    stats: {
      physicalAttack: numberOrNull(firstValue(printouts, '装备物攻')),
      elementalAttack: numberOrNull(firstValue(printouts, '装备属攻')),
      physicalDefense: numberOrNull(firstValue(printouts, '装备物防')),
      elementalDefense: numberOrNull(firstValue(printouts, '装备属防')),
      critical: numberOrNull(firstValue(printouts, '装备会心')),
      speed: numberOrNull(firstValue(printouts, '装备速度')),
      hp: numberOrNull(firstValue(printouts, '装备HP')),
      sp: numberOrNull(firstValue(printouts, '装备SP')),
    },
    effects: equipmentEffects(printouts),
    ...(category === '武器' ? { souls: weaponSouls(printouts, result.fulltext) } : {}),
    series: firstValue(printouts, '装备系列'),
    acquisition: values(printouts, '装备入手方法'),
  };
}

async function fetchCategory(category) {
  const records = [];
  let offset = 0;
  do {
    const query = [
      `[[装备类型::${category}]]`,
      ...PROPERTIES.map(property => `?${property}`),
      ...(category === '武器' ? ['?装备插槽', '?装备插槽奖励'] : []),
      'limit=500',
      `offset=${offset}`,
    ].join('|');
    const payload = await fetchJson({ action: 'ask', query });
    const results = Object.values(payload.query.results);
    records.push(...results.map(result => normalizeRecord(result, category)));
    if (Number.isInteger(payload['query-continue-offset'])) {
      offset = payload['query-continue-offset'];
      await sleep(4000);
    } else {
      break;
    }
  } while (true);
  return records;
}

const outputGroups = {};
const sourceCounts = {};
for (const category of CATEGORIES) {
  const records = await fetchCategory(category.source);
  if (!records.length) throw new Error(`BWiki${category.source}为空，停止覆盖装备快照`);
  outputGroups[category.output] = mergeEquipmentAliases(records);
  sourceCounts[category.output] = records.length;
  console.log(`${category.source}: ${records.length}个源页面 -> ${outputGroups[category.output].length}条记录`);
  if (category !== CATEGORIES.at(-1)) await sleep(4000);
}

if (!outputGroups.weapons.some(item => item.souls.status === 'supported' && item.souls.bonuses.length)) {
  throw new Error('BWiki魂槽或奖励缺失，停止覆盖装备快照');
}
for (const check of auditAccessoryEffects(outputGroups.accessories)) {
  if (!check.passed) throw new Error(`首饰特性抽查失败：${check.name}，停止覆盖装备快照`);
}

writeJson(resolve('data/sources/bwiki/equipment.json'), {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  source: {
    name: '歧路旅人：大陆的霸者 BWIKI',
    url: SOURCE_URL,
    api: 'https://wiki.biligame.com/octopathsp/api.php',
    license: DATA_LICENSE,
    server: 'China/JP',
  },
  counts: {
    sourcePages: sourceCounts,
    normalized: Object.fromEntries(
      CATEGORIES.map(category => [category.output, outputGroups[category.output].length]),
    ),
  },
  ...outputGroups,
});

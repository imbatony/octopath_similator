import { resolve } from 'node:path';
import {
  DATA_LICENSE,
  SOURCE_URL,
  fetchJson,
  firstValue,
  numberOrNull,
  sleep,
  stableId,
  values,
  writeJson,
} from './lib/bwiki.mjs';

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
  '装备效果',
  '装备系列',
  '装备入手方法',
];

const TYPE_ALIASES = new Map([
  ['书', '本'],
  ['扇子', '扇'],
]);

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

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
    effects: values(printouts, '装备效果'),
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
      'limit=500',
      `offset=${offset}`,
    ].join('|');
    const payload = await fetchJson({ action: 'ask', query });
    const results = Object.values(payload.query.results);
    records.push(...results.map(result => normalizeRecord(result, category)));
    if (Number.isInteger(payload['query-continue-offset'])) {
      offset = payload['query-continue-offset'];
      await sleep(250);
    } else {
      break;
    }
  } while (true);
  return records;
}

function mergeAliases(records) {
  const groups = new Map();
  for (const record of records) {
    const identityName = record.names.ja ?? record.names.zhCN;
    const key = JSON.stringify([
      record.category,
      identityName,
      record.type,
      record.level,
      record.grade,
      ...Object.values(record.stats),
    ]);
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }

  return [...groups.values()].map(group => {
    group.sort((a, b) => {
      const aChinesePage = a.sourcePage === a.names.zhCN ? 0 : 1;
      const bChinesePage = b.sourcePage === b.names.zhCN ? 0 : 1;
      return aChinesePage - bChinesePage || a.sourcePage.localeCompare(b.sourcePage, 'zh-CN');
    });
    const [canonical, ...aliases] = group;
    const identity = [
      canonical.category,
      canonical.names.ja ?? canonical.names.zhCN,
      canonical.type,
      canonical.grade ?? '',
    ].join('|');
    return {
      id: stableId('bwiki-equipment', identity),
      ...canonical,
      effects: unique(group.flatMap(record => record.effects)),
      acquisition: unique(group.flatMap(record => record.acquisition)),
      aliases: aliases.map(record => ({
        sourcePage: record.sourcePage,
        sourceUrl: record.sourceUrl,
      })),
    };
  }).sort((a, b) =>
    (a.type ?? '').localeCompare(b.type ?? '', 'zh-CN')
    || (a.level ?? -1) - (b.level ?? -1)
    || a.names.zhCN.localeCompare(b.names.zhCN, 'zh-CN'));
}

const outputGroups = {};
const sourceCounts = {};
for (const category of CATEGORIES) {
  const records = await fetchCategory(category.source);
  outputGroups[category.output] = mergeAliases(records);
  sourceCounts[category.output] = records.length;
  console.log(`${category.source}: ${records.length}个源页面 -> ${outputGroups[category.output].length}条记录`);
}

writeJson(resolve('data/sources/bwiki/equipment.json'), {
  schemaVersion: 1,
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

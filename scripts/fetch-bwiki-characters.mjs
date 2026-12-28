import { resolve } from 'node:path';
import {
  DATA_LICENSE,
  fetchJson,
  numberOrNull,
  sleep,
  writeJson,
} from './lib/bwiki.mjs';

const PROPERTIES = [
  '角色序号',
  '角色名称国服',
  '角色名称日服',
  '角色职业',
  '角色影响力',
  '角色初始星级',
  '角色入手方法国服',
  '角色突破弱点',
  '角色国服上线时间',
  '角色日服上线时间',
];

function firstValue(printouts, key) {
  const value = printouts[key]?.[0];
  if (value == null) return null;
  if (typeof value === 'object') {
    if (value.raw != null) return String(value.raw).trim();
    if (value.fulltext != null) return String(value.fulltext).trim();
    if (value.timestamp != null) return new Date(value.timestamp * 1000).toISOString().slice(0, 10);
  }
  return String(value).trim();
}

function splitList(value) {
  return value ? value.split(/[,，]/).map(item => item.trim()).filter(Boolean) : [];
}

const query = [
  '[[角色序号::+]]',
  ...PROPERTIES.map(property => `?${property}`),
  'sort=角色序号',
  'order=asc',
  'limit=500',
].join('|');

const characters = [];
let offset = 0;
do {
  const data = await fetchJson({
    action: 'ask',
    query: `${query}|offset=${offset}`,
  });
  const results = Object.values(data.query.results);
  for (const result of results) {
    const printouts = result.printouts;
    const serial = numberOrNull(firstValue(printouts, '角色序号'));
    characters.push({
      id: serial == null ? `bwiki-title:${result.fulltext}` : `bwiki-character:${serial}`,
      serial,
      pageTitle: result.fulltext,
      names: {
        zhCN: firstValue(printouts, '角色名称国服') ?? result.fulltext,
        ja: firstValue(printouts, '角色名称日服'),
      },
      job: firstValue(printouts, '角色职业'),
      influence: firstValue(printouts, '角色影响力'),
      starRating: numberOrNull(firstValue(printouts, '角色初始星级')),
      obtainedFromChina: firstValue(printouts, '角色入手方法国服'),
      breakthroughWeaknesses: splitList(firstValue(printouts, '角色突破弱点')),
      releaseDates: {
        china: firstValue(printouts, '角色国服上线时间'),
        japan: firstValue(printouts, '角色日服上线时间'),
      },
      sourceUrl: result.fullurl,
    });
  }
  offset += results.length;
  if (results.length === 500) await sleep(500);
  else break;
} while (true);

characters.sort((a, b) => (a.serial ?? Number.MAX_SAFE_INTEGER) - (b.serial ?? Number.MAX_SAFE_INTEGER));

writeJson(resolve('data/sources/bwiki/characters.json'), {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  source: {
    url: 'https://wiki.biligame.com/octopathsp/旅人图鉴',
    api: 'https://wiki.biligame.com/octopathsp/api.php',
    license: DATA_LICENSE,
    server: 'China',
  },
  counts: {
    characters: characters.length,
    releasedInChina: characters.filter(character => character.releaseDates.china).length,
    missingJapaneseNames: characters.filter(character => !character.names.ja).length,
  },
  characters,
});

console.log(`已写入 ${characters.length} 名BWiki角色。`);

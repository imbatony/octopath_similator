import { resolve } from 'node:path';
import {
  DATA_LICENSE,
  SOURCE_URL,
  fetchAllPages,
  fetchRevisions,
  numberOrNull,
  parseShieldData,
  parseTemplateBlocks,
  parseWeaknessGroups,
  writeJson,
} from './lib/bwiki.mjs';

function bossSkills(fields) {
  const skills = [];
  for (let index = 1; index <= 100; index += 1) {
    const name = fields[`BOSS技能名称${index}`];
    const description = fields[`BOSS技能描述${index}`];
    if (name || description) skills.push({ name: name ?? null, description: description ?? null });
  }
  return skills;
}

function minionSkills(fields, minionIndex) {
  const skills = [];
  for (let skillIndex = 1; skillIndex <= 100; skillIndex += 1) {
    const name = fields[`随从技能名称${minionIndex}-${skillIndex}`];
    const description = fields[`随从技能描述${minionIndex}-${skillIndex}`];
    if (name || description) skills.push({ name: name ?? null, description: description ?? null });
  }
  return skills;
}

function minions(fields) {
  const result = [];
  for (let index = 1; index <= 20; index += 1) {
    const chineseName = fields[`随从名称中文${index}`];
    const japaneseName = fields[`随从名称日文${index}`];
    if (!chineseName && !japaneseName) continue;
    result.push({
      names: {
        zhCN: chineseName ?? null,
        ja: japaneseName ?? null,
      },
      level: numberOrNull(fields[`随从等级${index}`]),
      ...parseShieldData(fields[`随从护盾值${index}`]),
      weaknessGroups: parseWeaknessGroups(fields[`随从弱点${index}`]),
      weaknessNote: fields[`随从弱点描述${index}`] || null,
      skills: minionSkills(fields, index),
    });
  }
  return result;
}

const pages = await fetchAllPages('BOSS-');
const revisions = await fetchRevisions(pages);
const bosses = [];
const failures = [];

for (const revision of revisions) {
  if (!revision.content) {
    failures.push({ page: revision.title, reason: 'missing-content' });
    continue;
  }
  const fields = parseTemplateBlocks(revision.content, 'BOSS/资料')[0];
  if (!fields?.BOSS名称中文) {
    failures.push({ page: revision.title, reason: 'missing-template-or-name' });
    continue;
  }
  const bossId = fields.BOSSID || revision.title.replace(/^BOSS-/, '');
  bosses.push({
    id: `bwiki-boss:${bossId.toLowerCase()}`,
    bossId,
    names: {
      zhCN: fields.BOSS名称中文,
      ja: fields.BOSS名称日文 || null,
    },
    isAdversary: fields.是否宿敌 === 'true',
    chapter: fields.所属主章节 || null,
    subchapter: fields.所属子章节 || null,
    level: numberOrNull(fields.BOSS等级),
    ...parseShieldData(fields.BOSS护盾值),
    weaknessGroups: parseWeaknessGroups(fields.BOSS弱点),
    weaknessNote: fields.BOSS弱点描述 || null,
    skills: bossSkills(fields),
    minions: minions(fields),
    source: {
      pageTitle: revision.title,
      pageId: revision.pageId,
      revisionId: revision.revisionId,
      url: `https://wiki.biligame.com/octopathsp/${encodeURIComponent(revision.title)}`,
    },
  });
}

if (!bosses.length || failures.length || bosses.length !== pages.length) {
  throw new Error('BWiki Boss页面不完整，停止覆盖快照');
}
bosses.sort((a, b) => a.bossId.localeCompare(b.bossId, 'en'));

writeJson(resolve('data/sources/bwiki/bosses.json'), {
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
    indexedPages: pages.length,
    parsedBosses: bosses.length,
    failures: failures.length,
  },
  failures,
  bosses,
});

console.log({ indexedPages: pages.length, parsedBosses: bosses.length, failures: failures.length });

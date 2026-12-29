import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DATA_LICENSE,
  chunk,
  fetchAllPages,
  fetchJson,
  fetchRevisions,
  firstValue,
  numberOrNull,
  parseTemplateBlocks,
  sleep,
  stableId,
  writeJson,
} from './lib/bwiki.mjs';
import { parseCombat } from './lib/skill-combat.mjs';
import { supplementSkills } from './lib/character-modules.mjs';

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

const STAT_FIELDS = {
  HP: 'hp',
  SP: 'sp',
  ATK: 'physicalAttack',
  DEF: 'physicalDefense',
  MAG: 'elementalAttack',
  MDEF: 'elementalDefense',
  CRT: 'critical',
  SPD: 'speed',
};

const SKILL_OWNER_ALIASES = new Map([
  ['爱格妮娅', '爱格妮雅'],
  ['爱格妮娅Ex', '爱格妮雅Ex'],
  ['蒂特蕾娜', '迪特蕾娜'],
  ['多尔西尼亚', '多尔茜尼娅'],
  ['加特尔德', '加特露德'],
  ['拉尔柯', '拉尔戈'],
  ['玛格诺利亚', '马格诺利亚'],
  ['欧修提', '欧修缇'],
  ['斯特雷伯格', '斯特雷博格'],
  ['修吉布', '休吉普'],
  ['グロッサム', '戈洛萨姆'],
  ['ニヴェル', '尼维尔'],
  ['ヒュージブ', '休吉普'],
  ['ルメール', '露梅尔'],
]);

function splitList(value) {
  return value ? value.split(/[,，]/).map(item => item.trim()).filter(Boolean) : [];
}

function cleanText(value) {
  if (!value) return null;
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\r/g, '')
    .trim() || null;
}

function parseLuaObject(body, name) {
  const match = body.match(new RegExp(`${name}=\\{([^}]*)\\}`));
  if (!match) return null;
  const values = {};
  for (const pair of match[1].matchAll(/(\w+)="([^"]*)"/g)) {
    values[pair[1]] = numberOrNull(pair[2]);
  }
  return values;
}

function normalizeStats(values) {
  if (!values) return null;
  const stats = {};
  for (const [source, target] of Object.entries(STAT_FIELDS)) {
    stats[target] = values[source] ?? null;
  }
  return stats;
}

function parseStatsModule(wikitext) {
  const statsBySerial = new Map();
  for (const match of wikitext.matchAll(/\{owner_order="(\d+)"/g)) {
    const start = match.index;
    let depth = 0;
    let end = -1;
    for (let index = start; index < wikitext.length; index += 1) {
      if (wikitext[index] === '{') depth += 1;
      else if (wikitext[index] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = index + 1;
          break;
        }
      }
    }
    if (end < 0) continue;
    const body = wikitext.slice(start, end);
    const japanese = parseLuaObject(body, 'Data_jp') ?? {};
    const china = parseLuaObject(body, 'Data_cn') ?? {};
    const merged = { ...japanese, ...china };
    const baseValues = {};
    const maxValues = {};
    for (const [key, value] of Object.entries(merged)) {
      if (key.startsWith('Base')) baseValues[key.slice(4)] = value;
      if (key.startsWith('MAX')) maxValues[key.slice(3)] = value;
    }
    statsBySerial.set(Number(match[1]), {
      base: normalizeStats(baseValues),
      max: normalizeStats(maxValues),
      sourceSet: Object.keys(china).length ? 'china-over-japan' : 'japan',
      ...(Object.keys(china).length ? { chinaFields: Object.keys(china).map(key => {
        const tier = key.startsWith('Base') ? 'base' : 'max';
        return tier + '.' + STAT_FIELDS[key.slice(tier.length)];
      }) } : {}),
    });
  }
  return statsBySerial;
}

function parseSkill(fields, source) {
  const description = cleanText(fields.描述国服) ?? cleanText(fields.描述日服);
  const boostEffect = cleanText(fields.威力强化效果国服) ?? cleanText(fields.威力强化效果日服);
  const traits = splitList(fields.特性);
  const name = cleanText(fields.名称国服) ?? cleanText(fields.名称日服) ?? cleanText(fields.名称);
  const sequence = numberOrNull(fields.角色技能序号);
  const japaneseName = cleanText(fields.名称日服);
  return {
    sequence,
    relatedSequence: numberOrNull(fields.关联技能序号),
    name,
    japaneseName,
    type: cleanText(fields.类型),
    traits,
    state: cleanText(fields.状态),
    spCost: numberOrNull(fields.消耗SP),
    description,
    boostEffect,
    upgrades: [
      {
        effect: cleanText(fields.能力强化效果国服) ?? cleanText(fields.能力强化效果日服),
        requirement: cleanText(fields.强化学习条件国服) ?? cleanText(fields.强化学习条件日服),
      },
      {
        effect: cleanText(fields.能力强化效果2国服) ?? cleanText(fields.能力强化效果2日服),
        requirement: cleanText(fields.强化学习条件2国服) ?? cleanText(fields.强化学习条件2日服),
      },
    ].filter(upgrade => upgrade.effect || upgrade.requirement),
    learnRequirement: cleanText(fields.习得条件国服) ?? cleanText(fields.习得条件日服),
    relatedSkill: cleanText(fields.关联技能),
    combat: parseCombat(description, boostEffect, traits),
    source,
  };
}

async function fetchCharacterIndex() {
  const cachedFile = resolve('data/sources/bwiki/characters.json');
  if (existsSync(cachedFile)) {
    const cached = JSON.parse(readFileSync(cachedFile, 'utf8'));
    if (cached.characters?.length) {
      return cached.characters.map(character => ({
        id: character.id,
        serial: character.serial,
        pageTitle: character.pageTitle,
        names: character.names,
        job: character.job,
        influence: character.influence,
        starRating: character.starRating,
        obtainedFromChina: character.obtainedFromChina,
        breakthroughWeaknesses: character.breakthroughWeaknesses,
        releaseDates: character.releaseDates,
        sourceUrl: character.sourceUrl,
      }));
    }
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
    const data = await fetchJson({ action: 'ask', query: `${query}|offset=${offset}` });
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
        breakthroughWeaknesses: splitList(firstValue(printouts, '角色突破弱点'))
          .map(item => item === '书' ? '本' : item === '扇子' ? '扇' : item),
        releaseDates: {
          china: firstValue(printouts, '角色国服上线时间'),
          japan: firstValue(printouts, '角色日服上线时间'),
        },
        sourceUrl: result.fullurl,
      });
    }
    offset += results.length;
    if (results.length === 500) await sleep(250);
    else break;
  } while (true);
  return characters.sort((a, b) => a.serial - b.serial);
}

async function fetchModules(characters) {
  const chunks = new Set(characters.filter(c => c.releaseDates.china && !c.skills.length)
    .map(c => Math.ceil(c.serial / 100)));
  const titles = ['模块:角色属性数据', '模块:角色名称索引',
    ...[...chunks].map(n => '模块:角色技能数据中文/' + n)];
  const inputs = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
  const pages = inputs.length
    ? inputs.flatMap(file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).query.pages)
    : (await fetchJson({
        action: 'query', prop: 'revisions', rvprop: 'ids|content', formatversion: 2, titles: titles.join('|'),
      })).query.pages;
  return titles.map(title => {
    const matches = pages.filter(item => item.title === title);
    const [page] = matches;
    const revision = page?.revisions?.[0];
    if (matches.length !== 1 || !page.pageid || !revision?.revid || !revision.content) {
      throw new Error('角色模块缺失或重复：' + title);
    }
    return { title, pageId: page.pageid, revisionId: revision.revid, content: revision.content };
  });
}

async function fetchSkills() {
  const pages = await fetchAllPages('Data/');
  const revisions = await fetchRevisions(pages);
  const byOwner = new Map();
  const failures = [];

  for (const revision of revisions) {
    if (revision.content == null) {
      failures.push({ page: revision.title, reason: 'missing-content' });
      continue;
    }
    const blocks = parseTemplateBlocks(revision.content, '角色技能数据');
    if (!blocks.length) continue;
    const sourceOwner = cleanText(blocks[0].拥有者);
    const owner = SKILL_OWNER_ALIASES.get(sourceOwner) ?? sourceOwner;
    if (!owner) {
      failures.push({ page: revision.title, reason: 'missing-owner' });
      continue;
    }
    const group = byOwner.get(owner) ?? new Map();
    for (const fields of blocks) {
      const skill = parseSkill(fields, {
        pageTitle: revision.title,
        pageId: revision.pageId,
        revisionId: revision.revisionId,
      });
      const key = `${skill.sequence}|${skill.japaneseName}|${skill.type}|${skill.state}`;
      const previous = group.get(key);
      if (!previous || (!previous.name && skill.name) || (!previous.description && skill.description)) {
        group.set(key, skill);
      }
    }
    byOwner.set(owner, group);
  }

  return {
    pageCount: pages.length,
    byOwner: new Map([...byOwner].map(([owner, skills]) => [
      owner,
      [...skills.values()].sort((a, b) => (a.sequence ?? 999) - (b.sequence ?? 999)),
    ])),
    failures,
  };
}

async function fetchImages(characters) {
  const expected = [];
  for (const character of characters) {
    expected.push({
      characterId: character.id,
      locale: 'zhCN',
      title: `文件:角色立绘-角色编号${character.serial}-cn.png`,
    });
    expected.push({
      characterId: character.id,
      locale: 'ja',
      title: `文件:角色立绘-角色编号${character.serial}.png`,
    });
  }
  const byTitle = new Map(expected.map(item => [item.title, item]));
  const byCharacter = new Map();

  for (const batch of chunk(expected, 50)) {
    const payload = await fetchJson({
      action: 'query',
      titles: batch.map(item => item.title).join('|'),
      prop: 'imageinfo',
      iiprop: 'url|mime|size',
      iiurlwidth: '200',
    });
    for (const page of Object.values(payload.query.pages)) {
      const expectedImage = byTitle.get(page.title);
      const info = page.imageinfo?.[0];
      if (!expectedImage || !info) continue;
      const images = byCharacter.get(expectedImage.characterId) ?? {};
      images[expectedImage.locale] = {
        thumbnailUrl: info.thumburl ?? info.url,
        filePageUrl: info.descriptionurl,
        width: info.width,
        height: info.height,
      };
      byCharacter.set(expectedImage.characterId, images);
    }
    await sleep(500);
  }
  return byCharacter;
}

async function fetchLegacyData(characters) {
  const skillData = await fetchSkills();
  const imagesByCharacter = await fetchImages(characters);
  const matchedSkillOwners = new Set();
  for (const character of characters) {
    const skills = skillData.byOwner.get(character.names.zhCN)
      ?? skillData.byOwner.get(character.pageTitle)
      ?? [];
    character.skills = skills.map(skill => ({
      ...skill,
      id: stableId(
        'bwiki-skill',
        `${character.id}|${skill.sequence ?? ''}|${skill.japaneseName ?? skill.name}|${skill.state ?? ''}`,
      ),
    }));
    if (skills.length) {
      matchedSkillOwners.add(character.names.zhCN);
      matchedSkillOwners.add(character.pageTitle);
    }
    const images = imagesByCharacter.get(character.id) ?? {};
    character.media = {
      thumbnailUrl: images.zhCN?.thumbnailUrl ?? images.ja?.thumbnailUrl ?? null,
      filePageUrl: images.zhCN?.filePageUrl ?? images.ja?.filePageUrl ?? null,
      locale: images.zhCN ? 'zhCN' : images.ja ? 'ja' : null,
    };
  }
  return {
    pageCount: skillData.pageCount,
    failures: skillData.failures,
    owners: [...skillData.byOwner.keys()].filter(owner => !matchedSkillOwners.has(owner)),
  };
}

const file = resolve('data/sources/bwiki/characters.json');
const cached = process.argv.includes('--modules-only') ? JSON.parse(readFileSync(file, 'utf8')) : null;
const characters = cached?.characters ?? await fetchCharacterIndex();
const legacy = cached ? {
  pageCount: cached.counts.skillDataPages,
  failures: cached.coverage.skillPageFailures,
  owners: [...cached.coverage.unmatchedSkillOwners, ...Object.keys(cached.coverage.legacySkillOwners ?? {})],
} : await fetchLegacyData(characters);
for (const character of characters) {
  if (character.skills[0]?.source.pageTitle.startsWith('模块:角色技能数据中文/')) character.skills = [];
}
const modules = await fetchModules(characters);
const stats = parseStatsModule(modules[0].content);
for (const character of characters) {
  character.stats = stats.get(character.serial);
  if (!character.stats) throw new Error('角色属性模块缺少序号：' + character.serial);
}
supplementSkills(characters, modules);
if (characters.some(c => c.releaseDates.china && !c.skills.length)) {
  throw new Error('国服角色技能模块不完整，停止覆盖快照');
}
// Reviewed against the Japanese skill modules; use the numbered Chinese data, not the legacy translations.
const reviewed = { 尤妮: 106, 索妮雅: 155, 赛尔: 176, 猎人猫: 187, 米尔加蒂: 191, 简: 201 };
const legacySkillOwners = Object.fromEntries(Object.entries(reviewed).filter(([owner, serial]) =>
  legacy.owners.includes(owner) && characters.some(c => c.serial === serial && c.skills.length)));
const unmatchedSkillOwners = legacy.owners.filter(owner => !legacySkillOwners[owner]).sort();

writeJson(file, {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  source: {
    url: 'https://wiki.biligame.com/octopathsp/旅人图鉴',
    api: 'https://wiki.biligame.com/octopathsp/api.php',
    license: DATA_LICENSE,
    server: 'China',
    modules: modules.map(({ title, pageId, revisionId }) => ({ title, pageId, revisionId })),
  },
  counts: {
    characters: characters.length,
    releasedInChina: characters.filter(character => character.releaseDates.china).length,
    withStats: characters.filter(character => character.stats).length,
    withSkills: characters.filter(character => character.skills.length).length,
    withThumbnails: characters.filter(character => character.media.thumbnailUrl).length,
    skillDataPages: legacy.pageCount,
    unmatchedSkillOwners: unmatchedSkillOwners.length,
    skillPageFailures: legacy.failures.length,
  },
  coverage: {
    unmatchedSkillOwners,
    legacySkillOwners,
    skillPageFailures: legacy.failures,
  },
  characters,
});

console.log({
  characters: characters.length,
  withStats: characters.filter(character => character.stats).length,
  withSkills: characters.filter(character => character.skills.length).length,
  withThumbnails: characters.filter(character => character.media.thumbnailUrl).length,
  unmatchedSkillOwners: unmatchedSkillOwners.length,
});

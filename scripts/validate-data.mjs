import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeJson } from './lib/bwiki.mjs';

const readJson = file => JSON.parse(readFileSync(resolve(file), 'utf8'));
const readJsonIfExists = file => existsSync(resolve(file)) ? readJson(file) : null;
const vixayCharacters = readJsonIfExists('data/sources/vixay/characters.json');
const bwikiCharacters = readJsonIfExists('data/sources/bwiki/characters.json');
const crosswalk = readJsonIfExists('data/characters/crosswalk.json');

const errors = [];
const warnings = [];
const seenByKind = new Map();
const addUnique = (kind, item) => {
  const seen = seenByKind.get(kind) ?? new Set();
  if (seen.has(item.id)) errors.push(`${kind} ID重复：${item.id}`);
  seen.add(item.id);
  seenByKind.set(kind, seen);
};

const jobs = new Set(['Warrior', 'Merchant', 'Thief', 'Apothecary', 'Hunter', 'Cleric', 'Scholar', 'Dancer']);
if (vixayCharacters) {
  for (const character of vixayCharacters.characters) {
    addUnique('CC0角色', character);
    if (!character.names.en) errors.push(`CC0角色缺少英文名：${character.id}`);
    if (!character.names.ja) warnings.push(`CC0角色缺少日文名：${character.names.en}`);
    if (!jobs.has(character.job)) errors.push(`CC0角色职业异常：${character.names.en} (${character.job})`);
    if (![3, 4, 5].includes(character.starRating)) errors.push(`CC0角色星级异常：${character.names.en} (${character.starRating})`);
    const baseStats = character.stats?.base;
    if (!baseStats) {
      errors.push(`CC0角色缺少base属性：${character.names.en}`);
    } else {
      for (const [stat, value] of Object.entries(baseStats)) {
        if (!Number.isFinite(value) || value <= 0) errors.push(`CC0角色属性异常：${character.names.en}.base.${stat}=${value}`);
      }
    }
    const maxStats = character.stats?.max;
    if (maxStats) {
      const values = Object.values(maxStats);
      const present = values.filter(value => value != null);
      if (present.length > 0 && present.length < values.length) {
        errors.push(`CC0角色max属性部分缺失：${character.names.en}`);
      }
      for (const [stat, value] of Object.entries(maxStats)) {
        if (value != null && (!Number.isFinite(value) || value <= 0)) {
          errors.push(`CC0角色属性异常：${character.names.en}.max.${stat}=${value}`);
        }
      }
    }
  }
}

const bwikiJobs = new Set(['剑士', '商人', '游侠', '药师', '猎人', '星官', '学者', '舞者']);
if (bwikiCharacters) {
  for (const character of bwikiCharacters.characters) {
    addUnique('BWiki角色', character);
    if (!character.names.zhCN) errors.push(`BWiki角色缺少中文名：${character.id}`);
    if (!character.names.ja) warnings.push(`BWiki角色缺少日文名：${character.names.zhCN}`);
    if (!bwikiJobs.has(character.job)) errors.push(`BWiki角色职业异常：${character.names.zhCN} (${character.job})`);
    if (![3, 4, 5].includes(character.starRating)) errors.push(`BWiki角色星级异常：${character.names.zhCN} (${character.starRating})`);
    if (!character.sourceUrl?.startsWith('https://wiki.biligame.com/octopathsp/')) {
      errors.push(`BWiki角色来源链接异常：${character.names.zhCN}`);
    }
  }
}

const jobMap = {
  Warrior: '剑士',
  Merchant: '商人',
  Thief: '游侠',
  Apothecary: '药师',
  Hunter: '猎人',
  Cleric: '星官',
  Scholar: '学者',
  Dancer: '舞者',
};
const auditExpectations = {
  cyrus: { zhCN: '赛拉斯', ja: 'サイラス', job: '学者', starRating: 5, pAtk: 236, eAtk: 454 },
  ochette: { zhCN: '欧修缇', ja: 'オーシュット', job: '猎人', starRating: 5, pAtk: 457, eAtk: 220 },
  auguste: { zhCN: '亚久斯特', ja: 'アーギュスト', job: '游侠', starRating: 5, pAtk: 408, eAtk: 286 },
};
const audit = [];
if (crosswalk && vixayCharacters && bwikiCharacters) {
  const vixayById = new Map(vixayCharacters.characters.map(character => [character.id, character]));
  const bwikiById = new Map(bwikiCharacters.characters.map(character => [character.id, character]));
  const matchedVixayIds = new Set();
  const matchedBwikiIds = new Set();
  for (const match of crosswalk.matches) {
    if (matchedVixayIds.has(match.vixayId)) errors.push(`交叉映射重复CC0角色：${match.vixayId}`);
    if (matchedBwikiIds.has(match.bwikiId)) errors.push(`交叉映射重复BWiki角色：${match.bwikiId}`);
    matchedVixayIds.add(match.vixayId);
    matchedBwikiIds.add(match.bwikiId);
    const vixayCharacter = vixayById.get(match.vixayId);
    const bwikiCharacter = bwikiById.get(match.bwikiId);
    if (!vixayCharacter || !bwikiCharacter) {
      errors.push(`交叉映射引用不存在：${match.vixayId} / ${match.bwikiId}`);
      continue;
    }
    if (vixayCharacter.names.ja.normalize('NFC') !== bwikiCharacter.names.ja.normalize('NFC')) {
      errors.push(`交叉映射日文名不一致：${match.vixayId}`);
    }
    if (jobMap[vixayCharacter.job] !== bwikiCharacter.job) {
      warnings.push(`跨源职业冲突：${match.names.zhCN} (${vixayCharacter.job} / ${bwikiCharacter.job})`);
    }
    if (vixayCharacter.starRating !== bwikiCharacter.starRating) {
      warnings.push(`跨源星级冲突：${match.names.zhCN} (${vixayCharacter.starRating} / ${bwikiCharacter.starRating})`);
    }
  }

  for (const [id, expected] of Object.entries(auditExpectations)) {
    const match = crosswalk.matches.find(item => item.vixayId === id);
    const vixayCharacter = vixayById.get(id);
    const bwikiCharacter = match && bwikiById.get(match.bwikiId);
    const actual = {
      zhCN: bwikiCharacter?.names.zhCN,
      ja: bwikiCharacter?.names.ja,
      job: bwikiCharacter?.job,
      starRating: bwikiCharacter?.starRating,
      pAtk: vixayCharacter?.stats.base.pAtk,
      eAtk: vixayCharacter?.stats.base.eAtk,
    };
    const passed = Object.entries(expected).every(([key, value]) => actual[key] === value);
    audit.push({ id, expected, actual, passed, sourceUrl: bwikiCharacter?.sourceUrl ?? null });
    if (!passed) errors.push(`固定抽查失败：${id}`);
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  summary: {
    vixayCharacters: vixayCharacters?.characters.length ?? null,
    bwikiCharacters: bwikiCharacters?.characters.length ?? null,
    characterMatches: crosswalk?.matches.length ?? null,
    characterAmbiguous: crosswalk?.ambiguous.length ?? null,
    auditsPassed: audit.filter(item => item.passed).length,
    auditsTotal: audit.length,
    errors: errors.length,
    warnings: warnings.length,
  },
  errors,
  warnings,
  audit,
};
writeJson(resolve('data/reports/validation.json'), report);
console.log(report.summary);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeJson } from './lib/bwiki.mjs';
import { auditAccessoryEffects, supportsSouls } from './lib/equipment.mjs';

const readJson = file => JSON.parse(readFileSync(resolve(file), 'utf8'));
const readJsonIfExists = file => existsSync(resolve(file)) ? readJson(file) : null;

const vixayCharacters = readJsonIfExists('data/sources/vixay/characters.json');
const vixayAccessories = readJsonIfExists('data/sources/vixay/accessories.json');
const bwikiCharacters = readJsonIfExists('data/sources/bwiki/characters.json');
const bwikiEquipment = readJsonIfExists('data/sources/bwiki/equipment.json');
const bwikiBosses = readJsonIfExists('data/sources/bwiki/bosses.json');
const crosswalk = readJsonIfExists('data/characters/crosswalk.json');

const errors = [];
const warnings = [];
const seenByKind = new Map();
const addUnique = (kind, id) => {
  const seen = seenByKind.get(kind) ?? new Set();
  if (seen.has(id)) errors.push(`${kind} ID重复：${id}`);
  seen.add(id);
  seenByKind.set(kind, seen);
};

const finitePositive = value => Number.isFinite(value) && value > 0;
const finiteNonNegative = value => Number.isFinite(value) && value >= 0;
const finiteNumber = value => Number.isFinite(value);

const englishJobs = new Set(['Warrior', 'Merchant', 'Thief', 'Apothecary', 'Hunter', 'Cleric', 'Scholar', 'Dancer']);
if (!vixayCharacters) {
  errors.push('缺少CC0角色数据');
} else {
  for (const character of vixayCharacters.characters) {
    addUnique('CC0角色', character.id);
    if (!character.names.en) errors.push(`CC0角色缺少英文名：${character.id}`);
    if (!character.names.ja) warnings.push(`CC0角色缺少日文名：${character.names.en}`);
    if (!englishJobs.has(character.job)) errors.push(`CC0角色职业异常：${character.names.en} (${character.job})`);
    if (![3, 4, 5].includes(character.starRating)) errors.push(`CC0角色星级异常：${character.names.en} (${character.starRating})`);
    for (const [tier, stats] of Object.entries(character.stats ?? {})) {
      const values = Object.values(stats);
      const present = values.filter(value => value != null);
      if (present.length > 0 && present.length < values.length) {
        errors.push(`CC0角色${tier}属性部分缺失：${character.names.en}`);
      }
      for (const [stat, value] of Object.entries(stats)) {
        if (value != null && !finitePositive(value)) {
          errors.push(`CC0角色属性异常：${character.names.en}.${tier}.${stat}=${value}`);
        }
      }
    }
    for (const [category, skills] of Object.entries(character.skills ?? {})) {
      for (const skill of skills) {
        addUnique('CC0技能', skill.id);
        if (!skill.name) errors.push(`CC0技能缺少名称：${character.names.en}.${category}.${skill.id}`);
        else if (!skill.description) warnings.push(`CC0技能缺少描述：${character.names.en}.${category}.${skill.name}`);
        if (skill.spCost != null && !finiteNonNegative(skill.spCost)) {
          errors.push(`CC0技能SP异常：${skill.id}=${skill.spCost}`);
        }
      }
    }
  }
}

if (!vixayAccessories) {
  errors.push('缺少CC0饰品数据');
} else {
  for (const accessory of vixayAccessories.accessories) {
    addUnique('CC0饰品', accessory.id);
    if (!accessory.name) errors.push(`CC0饰品缺少名称：${accessory.id}`);
    for (const [stat, value] of Object.entries(accessory.stats)) {
      if (!finiteNonNegative(value)) errors.push(`CC0饰品属性异常：${accessory.name}.${stat}=${value}`);
    }
    for (const effect of accessory.effects) {
      if (!effect.description) errors.push(`CC0饰品效果缺少描述：${accessory.name}`);
    }
  }
}

const chineseJobs = new Set(['剑士', '商人', '游侠', '药师', '猎人', '星官', '学者', '舞者']);
const bwikiById = new Map();
if (!bwikiCharacters || bwikiCharacters.schemaVersion < 2) {
  errors.push('缺少完整BWiki角色数据（需要schemaVersion 2）');
} else {
  const skillPageFailures = bwikiCharacters.coverage?.skillPageFailures ?? [];
  if (skillPageFailures.length) {
    errors.push(`BWiki技能页读取失败：${skillPageFailures.length}`);
  }
  for (const owner of bwikiCharacters.coverage?.unmatchedSkillOwners ?? []) {
    warnings.push(`BWiki技能拥有者未匹配角色：${owner}`);
  }
  for (const character of bwikiCharacters.characters) {
    bwikiById.set(character.id, character);
    addUnique('BWiki角色', character.id);
    if (!character.names.zhCN || !character.names.ja) errors.push(`BWiki角色名称缺失：${character.id}`);
    if (!chineseJobs.has(character.job)) errors.push(`BWiki角色职业异常：${character.names.zhCN} (${character.job})`);
    if (![3, 4, 5].includes(character.starRating)) errors.push(`BWiki角色星级异常：${character.names.zhCN} (${character.starRating})`);
    if (!character.sourceUrl?.startsWith('https://wiki.biligame.com/octopathsp/')) {
      errors.push(`BWiki角色来源链接异常：${character.names.zhCN}`);
    }
    if (bwikiCharacters.schemaVersion >= 2) {
      if (!character.stats) warnings.push(`BWiki角色缺少属性：${character.names.zhCN}`);
      if (character.releaseDates.china && !character.skills.length) {
        warnings.push(`BWiki国服已实装角色缺少技能：${character.names.zhCN}`);
      }
      if (!character.media.thumbnailUrl) warnings.push(`BWiki角色缺少缩略图：${character.names.zhCN}`);
      for (const [tier, stats] of Object.entries(character.stats ?? {})) {
        if (tier === 'sourceSet' || tier === 'chinaFields') continue;
        for (const [stat, value] of Object.entries(stats ?? {})) {
          if (value != null && !finitePositive(value)) {
            errors.push(`BWiki角色属性异常：${character.names.zhCN}.${tier}.${stat}=${value}`);
          }
        }
      }
      for (const skill of character.skills) {
        addUnique('BWiki技能', skill.id);
        if (skill.source.pageTitle.startsWith('模块:角色技能数据中文/') && skill.relatedSequence != null
            && !character.skills.some(parent => parent.sequence === skill.relatedSequence)) {
          errors.push(`BWiki模块技能关联不存在：${skill.id}`);
        }
        if (!skill.name || !skill.description) errors.push(`BWiki技能缺少名称或描述：${skill.id}`);
        if (skill.combat) {
          if (!finitePositive(skill.combat.hitCount) || !finitePositive(skill.combat.potency)) {
            errors.push(`BWiki技能伤害结构异常：${skill.id}`);
          }
          const { boostPotencies, boostVariants = [], boostHitCounts, hitsPerType, attackTypes, hitCount } = skill.combat;
          const tiers = [boostPotencies, ...boostVariants.map(variant => variant.potencies)];
          if (tiers.some(values => ![0, 3, 4].includes(values.length)
            || values.some(value => value !== null && !finitePositive(value)))) {
            errors.push(`BWiki技能BP威力异常：${skill.id}`);
          }
          if (tiers.some(values => values.includes(null))
              || (skill.boostEffect?.includes('威力') && tiers.every(values => !values.length))) {
            warnings.push(`BWiki技能BP威力未知：${character.names.zhCN}.${skill.name}`);
          }
          const validHits = (counts, values) => !counts || (counts.length === values.length
            && counts.every(value => Number.isSafeInteger(value) && value > 0));
          if (!validHits(boostHitCounts, boostPotencies)
              || boostVariants.some(v => !validHits(v.hitCounts, v.potencies))) {
            errors.push(`BWiki技能BP段数异常：${skill.id}`);
          }
          if (hitsPerType && hitCount !== hitsPerType * attackTypes.length) {
            errors.push(`BWiki技能各类型段数异常：${skill.id}`);
          }
          if (skill.traits.includes('短') && !attackTypes.includes('短剑')) {
            errors.push(`BWiki技能缺少短剑类型：${skill.id}`);
          }
        } else if (/[（(]\s*威力\s*\d+/.test(skill.description)) {
          warnings.push(`BWiki技能含威力但未结构化：${character.names.zhCN}.${skill.name}`);
        }
      }
    }
  }
}

const equipmentTypes = {
  weapons: new Set(['剑', '枪', '短剑', '斧', '弓', '杖', '本', '扇']),
  armor: new Set(['头', '身体']),
  accessories: new Set(['饰品', '古代遗物']),
};
const equipmentServers = new Set(['china', 'japan', 'both']);
if (!bwikiEquipment) {
  errors.push('缺少BWiki装备数据');
} else {
  for (const [category, allowedTypes] of Object.entries(equipmentTypes)) {
    for (const item of bwikiEquipment[category]) {
      addUnique('BWiki装备', item.id);
      if (!item.names.zhCN) errors.push(`BWiki装备缺少中文名：${item.id}`);
      if (!allowedTypes.has(item.type)) errors.push(`BWiki装备类型异常：${item.names.zhCN} (${item.type})`);
      if (!equipmentServers.has(item.server)) {
        errors.push(`BWiki装备服务器异常：${item.names.zhCN} (${item.server})`);
      }
      for (const [stat, value] of Object.entries(item.stats)) {
        const valid = category === 'accessories' ? finiteNumber(value) : finiteNonNegative(value);
        if (value != null && !valid) {
          errors.push(`BWiki装备属性异常：${item.names.zhCN}.${stat}=${value}`);
        }
      }
      if (category === 'weapons' && item.grade == null) warnings.push(`BWiki武器缺少Grade：${item.names.zhCN}`);
      if (category === 'weapons') {
        const souls = item.souls;
        if (!['supported', 'unsupported'].includes(souls?.status)
            || (souls.status === 'supported' && (!supportsSouls(item.series, souls.slots, item.sourcePage) || !Array.isArray(souls.bonuses)))
            || (souls.status === 'unsupported' && (souls.slots || souls.bonuses || supportsSouls(item.series, souls.reportedSlots, item.sourcePage)))) {
          errors.push(`BWiki武器魂槽状态异常：${item.sourcePage}`);
        }
      }
      if (item.grade != null && (item.grade < 0 || item.grade > 10)) {
        errors.push(`BWiki装备Grade异常：${item.names.zhCN} (${item.grade})`);
      }
    }
  }
}

if (!bwikiBosses) {
  errors.push('缺少BWiki Boss数据');
} else {
  if (bwikiBosses.failures.length) errors.push(`BWiki Boss解析失败：${bwikiBosses.failures.length}页`);
  for (const boss of bwikiBosses.bosses) {
    addUnique('BWiki Boss', boss.id);
    if (!boss.names.zhCN) errors.push(`BWiki Boss缺少中文名：${boss.id}`);
    if (!boss.weaknessGroups.length) warnings.push(`BWiki Boss缺少弱点：${boss.names.zhCN}`);
    if (!Object.keys(boss.shields).length) warnings.push(`BWiki Boss缺少盾数：${boss.names.zhCN}`);
    for (const entity of [boss, ...boss.minions]) {
      for (const weakness of entity.weaknessGroups.flat()) {
        if (!equipmentTypes.weapons.has(weakness) && !['火', '冰', '雷', '风', '光', '暗'].includes(weakness)) {
          errors.push(`BWiki弱点未规范化：${entity.names.zhCN}.${weakness}`);
        }
      }
      for (const [difficulty, shield] of Object.entries(entity.shields)) {
        if (!Number.isSafeInteger(shield) || shield <= 0) {
          errors.push(`BWiki盾数异常：${entity.names.zhCN}.${difficulty}=${shield}`);
        }
      }
      for (const [difficulty, phases] of Object.entries(entity.shieldPhases ?? {})) {
        if ((phases[0] ?? null) !== (entity.shields[difficulty] ?? null)
            || phases.some(value => value !== null && (!Number.isSafeInteger(value) || value <= 0))) {
          errors.push(`BWiki阶段盾数异常：${entity.names.zhCN}.${difficulty}`);
        }
      }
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
const statMap = {
  hp: 'hp',
  sp: 'sp',
  pAtk: 'physicalAttack',
  pDef: 'physicalDefense',
  eAtk: 'elementalAttack',
  eDef: 'elementalDefense',
  crit: 'critical',
  spd: 'speed',
};
const statDifferences = [];
const audit = [];

if (crosswalk && vixayCharacters && bwikiCharacters) {
  const vixayById = new Map(vixayCharacters.characters.map(character => [character.id, character]));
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
      errors.push(`跨源职业冲突：${match.names.zhCN} (${vixayCharacter.job} / ${bwikiCharacter.job})`);
    }
    if (vixayCharacter.starRating !== bwikiCharacter.starRating) {
      errors.push(`跨源星级冲突：${match.names.zhCN} (${vixayCharacter.starRating} / ${bwikiCharacter.starRating})`);
    }
    if (bwikiCharacter.stats) {
      const differences = [];
      for (const tier of ['base', 'max']) {
        for (const [vixayStat, bwikiStat] of Object.entries(statMap)) {
          const left = vixayCharacter.stats[tier]?.[vixayStat];
          const right = bwikiCharacter.stats[tier]?.[bwikiStat];
          if (left != null && right != null && left !== right) {
            const bwikiServer = bwikiCharacter.stats.chinaFields?.includes(tier + '.' + bwikiStat)
              ? 'china' : 'japan';
            differences.push({ tier, stat: vixayStat, vixay: left, bwiki: right, bwikiServer });
          }
        }
      }
      if (differences.length) statDifferences.push({ vixayId: match.vixayId, bwikiId: match.bwikiId, differences });
    }
  }

  const expectations = {
    cyrus: { zhCN: '赛拉斯', ja: 'サイラス', job: '学者', pAtk: 236, eAtk: 454 },
    ochette: { zhCN: '欧修缇', ja: 'オーシュット', job: '猎人', pAtk: 457, eAtk: 220 },
    auguste: { zhCN: '亚久斯特', ja: 'アーギュスト', job: '游侠', pAtk: 408, eAtk: 286 },
  };
  for (const [id, expected] of Object.entries(expectations)) {
    const match = crosswalk.matches.find(item => item.vixayId === id);
    const vixayCharacter = vixayById.get(id);
    const bwikiCharacter = match && bwikiById.get(match.bwikiId);
    const actual = {
      zhCN: bwikiCharacter?.names.zhCN,
      ja: bwikiCharacter?.names.ja,
      job: bwikiCharacter?.job,
      pAtk: vixayCharacter?.stats.base.pAtk,
      eAtk: vixayCharacter?.stats.base.eAtk,
    };
    const passed = Object.entries(expected).every(([key, value]) => actual[key] === value);
    audit.push({ id, expected, actual, passed, sourceUrl: bwikiCharacter?.sourceUrl ?? null });
    if (!passed) errors.push(`固定角色抽查失败：${id}`);
  }
}

if (bwikiCharacters?.schemaVersion >= 2) {
  const cyrus = bwikiCharacters.characters.find(character => character.names.zhCN === '赛拉斯');
  const cyrusStatsPassed = cyrus?.stats?.base.physicalAttack === 236
    && cyrus?.stats?.base.elementalAttack === 454
    && cyrus?.stats?.max.physicalAttack === 286
    && cyrus?.stats?.max.elementalAttack === 519;
  audit.push({ id: 'cyrus-bwiki-stats', passed: cyrusStatsPassed, actual: cyrus?.stats ?? null });
  if (!cyrusStatsPassed) errors.push('固定属性抽查失败：BWiki赛拉斯');
  const skill = cyrus?.skills.find(item => item.name?.includes('特大冰') && item.combat?.potency === 80);
  const passed = skill?.combat.hitCount === 3
    && JSON.stringify(skill.combat.boostPotencies) === JSON.stringify([90, 105, 130]);
  audit.push({ id: 'cyrus-ice-skill', passed, actual: skill?.combat ?? null });
  if (!passed) errors.push('固定技能抽查失败：赛拉斯特大冰冻魔法');
}

if (bwikiEquipment) {
  const lucky = bwikiEquipment.weapons.find(item => item.sourcePage === '幸运魔法书3')?.souls;
  const soulsPassed = lucky?.slots?.join(',') === '遊魂虹,遊魂金,遊魂金,星虹'
    && lucky.bonuses?.some(text => text.includes('【付与数4】物攻+20、属攻+20'));
  audit.push({ id: 'fortune-tome-3-souls', passed: soulsPassed, actual: lucky ?? null });
  if (!soulsPassed) errors.push('固定魂槽和奖励抽查失败：幸运魔法书3');

  const weapon = bwikiEquipment.weapons.find(item => item.names.zhCN === '炼狱之书4');
  const passed = weapon?.grade === 4.7 && weapon?.stats.elementalAttack === 515 && weapon?.type === '本';
  audit.push({ id: 'inferno-tome-4', passed, actual: weapon ?? null });
  if (!passed) errors.push('固定武器抽查失败：炼狱之书4');

  const beltVariants = bwikiEquipment.accessories
    .filter(item => item.names.zhCN === '必敏腰带1')
    .map(item => ({ server: item.server, critical: item.stats.critical }))
    .sort((a, b) => a.server.localeCompare(b.server));
  const beltVariantsPassed = JSON.stringify(beltVariants) === JSON.stringify([
    { server: 'china', critical: 20 },
    { server: 'japan', critical: 10 },
  ]);
  audit.push({ id: 'critical-speed-belt-1-variants', passed: beltVariantsPassed, actual: beltVariants });
  if (!beltVariantsPassed) errors.push('固定装备变体抽查失败：必敏腰带1');

  for (const check of auditAccessoryEffects(bwikiEquipment.accessories)) {
    audit.push(check);
    if (!check.passed) errors.push(`固定首饰特性抽查失败：${check.name}`);
  }
}

if (bwikiBosses) {
  const phases = bwikiBosses.bosses.find(item => item.bossId === 'B062SD')?.shieldPhases;
  const phasesPassed = phases?.RANK3?.join(',') === '15,18,21,24' && phases?.EX3?.join(',') === '33,36,39,42';
  audit.push({ id: 'adversary-shield-phases', passed: phasesPassed, actual: phases ?? null });
  if (!phasesPassed) errors.push('固定宿敌阶段盾数抽查失败：B062SD');

  const boss = bwikiBosses.bosses.find(item => item.bossId === 'B037SD');
  const expectedShields = { RANK1: 15, RANK2: 17, RANK3: 19, EX1: 30, EX2: 32, EX3: 34 };
  const passed = boss?.names.zhCN === '【宿敌】侠公子亚久斯特'
    && JSON.stringify(boss.shields) === JSON.stringify(expectedShields);
  audit.push({ id: 'adversary-auguste', passed, actual: boss ? { name: boss.names.zhCN, shields: boss.shields } : null });
  if (!passed) errors.push('固定Boss抽查失败：侠公子亚久斯特');
}

const report = {
  generatedAt: new Date().toISOString(),
  summary: {
    vixayCharacters: vixayCharacters?.characters.length ?? null,
    vixaySkills: vixayCharacters
      ? vixayCharacters.characters.reduce(
          (total, character) => total + Object.values(character.skills ?? {}).flat().length,
          0,
        )
      : null,
    vixayAccessories: vixayAccessories?.accessories.length ?? null,
    bwikiCharacters: bwikiCharacters?.characters.length ?? null,
    bwikiCharactersWithStats: bwikiCharacters?.characters.filter(character => character.stats).length ?? null,
    bwikiCharactersWithSkills: bwikiCharacters?.characters.filter(character => character.skills?.length).length ?? null,
    bwikiSkills: bwikiCharacters?.characters.reduce((sum, c) => sum + c.skills.length, 0) ?? null,
    bwikiCharactersWithBaseStats: bwikiCharacters?.characters.filter(c => c.stats?.base.hp != null).length ?? null,
    characterMatches: crosswalk?.matches.length ?? null,
    characterAmbiguous: crosswalk?.ambiguous.length ?? null,
    bwikiWeapons: bwikiEquipment?.weapons.length ?? null,
    bwikiWeaponsWithSouls: bwikiEquipment?.weapons.filter(item => item.souls?.status === 'supported').length ?? null,
    bwikiArmor: bwikiEquipment?.armor.length ?? null,
    bwikiAccessories: bwikiEquipment?.accessories.length ?? null,
    bwikiBosses: bwikiBosses?.bosses.length ?? null,
    crossSourceStatDifferences: statDifferences.length,
    statDifferencesByServer: Object.fromEntries(['china', 'japan'].map(server => [
      server, statDifferences.flatMap(item => item.differences).filter(diff => diff.bwikiServer === server).length,
    ])),
    auditsPassed: audit.filter(item => item.passed).length,
    auditsTotal: audit.length,
    errors: errors.length,
    warnings: warnings.length,
  },
  errors,
  warnings,
  statDifferences,
  audit,
};

writeJson(resolve('data/reports/validation.json'), report);
console.log(report.summary);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { auditAccessoryEffects, equipmentEffects, mergeEquipmentAliases, weaponSouls } from '../scripts/lib/equipment.mjs';

function accessory(sourcePage, zhCN, ja, critical) {
  return {
    category: '首饰',
    sourcePage,
    sourceUrl: `https://example.test/${encodeURIComponent(sourcePage)}`,
    names: { zhCN, ja, en: null },
    type: '饰品',
    sourceType: '饰品',
    level: 1,
    grade: null,
    stats: {
      physicalAttack: null,
      elementalAttack: null,
      physicalDefense: null,
      elementalDefense: null,
      critical,
      speed: null,
      hp: null,
      sp: null,
    },
    effects: [],
    series: null,
    acquisition: [],
  };
}

test('enables only eligible weapon stages with listed slots and preserves repeated slots', () => {
  const souls = weaponSouls({ 装备系列: ['边狱・蚀'], 装备插槽: ['人金,人金,星虹'], 装备插槽奖励: ['【付与数1】HP+50<br/>【付与数2】属攻+10'] });
  assert.deepEqual(souls.slots, ['人金', '人金', '星虹']);
  assert.deepEqual(souls.bonuses, ['【付与数1】HP+50\n【付与数2】属攻+10']);
  assert.equal(weaponSouls({}, '虚空魔法书3').status, 'unsupported');
  assert.equal(weaponSouls({ 装备系列: ['神域・煌'] }).status, 'unsupported');
  assert.equal(weaponSouls({ 装备系列: ['幸运'], 装备插槽: ['星虹'] }).status, 'supported');
  const other = weaponSouls({ 装备系列: ['专业'], 装备插槽: ['人虹,人金'] });
  assert.equal(other.status, 'unsupported');
  assert.equal(other.slots, undefined);
  assert.deepEqual(other.reportedSlots, ['人虹', '人金']);
  assert.equal(weaponSouls({}, '炼狱之书4').status, 'unsupported');
});

test('only enables fourth-stage void weapons with recorded slots', () => {
  const fields = { 装备系列: ['虚空'], 装备插槽: ['人虹,人金,星虹,月金'] };
  assert.equal(weaponSouls(fields, '虚空魔法书3').status, 'unsupported');
  assert.equal(weaponSouls(fields, '虚空魔法书4').status, 'supported');
  assert.equal(weaponSouls(fields, 'エリアルグリモアⅣ').status, 'supported');
  assert.equal(weaponSouls({ 装备系列: ['虚空'] }, '虚空魔法书4').status, 'unsupported');
});

test('does not merge weapons with different soul slots or rewards', () => {
  const weapon = (page, slots, bonus) => ({
    ...accessory(page, '剑', '剣', 0), category: '武器', type: '剑',
    souls: weaponSouls({ 装备系列: ['神域・秘'], 装备插槽: [slots], 装备插槽奖励: [bonus] }),
  });
  const china = weapon('剑', '人金', 'HP+10');
  assert.equal(mergeEquipmentAliases([china, weapon('剣', '人銀', 'HP+10')]).length, 2);
  assert.equal(mergeEquipmentAliases([china, weapon('剣', '人金', 'HP+20')]).length, 2);
});

test('merges identical Chinese and Japanese equipment pages as a shared variant', () => {
  const records = [
    accessory('测试腰带', '测试腰带', 'テストベルト', 10),
    accessory('テストベルト', '测试腰带', 'テストベルト', 10),
  ];

  const actual = mergeEquipmentAliases(records);

  assert.equal(actual.length, 1);
  assert.equal(actual[0].server, 'both');
  assert.deepEqual(actual[0].aliases.map(alias => alias.sourcePage), ['テストベルト']);
});

test('reads equipment traits as text without dropping limits or inventing effects', () => {
  assert.deepEqual(equipmentEffects({
    装备特性: [' 暴击伤害提升15%<br/>上限：30％ ', '<br>', '速度提升<battle_hide>道具背景故事'],
  }), ['暴击伤害提升15%\n上限：30％', '速度提升']);
  assert.deepEqual(equipmentEffects({}), []);
});

test('audits damage bonuses and caps independently of other populated accessories', () => {
  const necklace = {
    sourcePage: '暴伤项链',
    effects: equipmentEffects({ 装备特性: ['对自身赋予暴击时<br/>伤害提升15%的效果<br/>支援能力和装备性能带来的效果上限：30％'] }),
  };
  const rune = {
    sourcePage: '冰之符文2',
    effects: equipmentEffects({ 装备特性: ['赋予冰属性伤害提升10%的效果<br/>支援能力和装备性能带来的效果上限：30%'] }),
  };
  const failures = () => auditAccessoryEffects([necklace, rune]).filter(check => !check.passed).map(check => check.name);
  assert.deepEqual(failures(), []);
  necklace.effects = [];
  assert.deepEqual(failures(), ['暴伤项链']);
  rune.effects = ['冰属性伤害提升10%'];
  assert.deepEqual(failures(), ['暴伤项链', '冰之符文2']);
});

test('does not merge equal stats when equipment traits differ', () => {
  const china = accessory('测试腰带', '测试腰带', 'テストベルト', 10);
  const japan = accessory('テストベルト', '测试腰带', 'テストベルト', 10);
  china.effects = equipmentEffects({ 装备特性: ['冰伤提升10%'] });
  japan.effects = equipmentEffects({ 装备特性: ['冰伤提升15%'] });
  const variants = mergeEquipmentAliases([china, japan]);
  assert.deepEqual(variants.map(item => [item.server, item.effects]), [
    ['china', ['冰伤提升10%']],
    ['japan', ['冰伤提升15%']],
  ]);
});

test('keeps same-name Chinese and Japanese stat variants separate', () => {
  const records = [
    accessory('必敏腰带1', '必敏腰带1', '必敏ベルトⅠ', 20),
    accessory('必敏ベルトⅠ', '必敏腰带1', '必敏ベルトⅠ', 10),
  ];

  const actual = mergeEquipmentAliases(records);

  assert.equal(actual.length, 2);
  assert.equal(new Set(actual.map(item => item.id)).size, 2);
  assert.deepEqual(
    actual.map(item => ({ server: item.server, critical: item.stats.critical })),
    [
      { server: 'china', critical: 20 },
      { server: 'japan', critical: 10 },
    ],
  );
});

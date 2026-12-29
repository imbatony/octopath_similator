import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCombat } from '../scripts/lib/skill-combat.mjs';

const data = JSON.parse(readFileSync(new URL('../data/sources/bwiki/characters.json', import.meta.url), 'utf8'));

function combat(owner, name) {
  const character = data.characters.find(item => item.names.zhCN === owner);
  const skill = character.skills.find(item => item.name === name);
  const parsed = parseCombat(skill.description, skill.boostEffect, skill.traits);
  assert.deepEqual(parsed, skill.combat);
  return parsed;
}

test('counts each attack type once per repetition, not once per skill level', () => {
  assert.equal(combat('赛拉斯', '连续魔法的秘术').hitCount, 3);
  assert.equal(combat('赛西莉', '集中突破').hitCount, 6);
  const mixed = combat('特蕾莎', '呼叫援军');
  assert.equal(mixed.damageType, 'mixed');
  assert.deepEqual(mixed.attackTypes, ['剑', '短剑', '斧', '光']);
  assert.equal(mixed.hitCount, 4);
  assert.equal(combat('萨赞特斯', '圣炎连斩').hitCount, 2);
});

test('separates numbered upgrades and conditional attacks from base boosts', () => {
  const dagger = combat('温格特', '宽裂纹');
  assert.deepEqual(dagger.attackTypes, ['短剑']);
  assert.deepEqual(dagger.boostPotencies, [135, 175, 200]);
  assert.deepEqual(dagger.boostVariants, [{ label: '强化2后', potencies: [170, 200, 245] }]);
  const summon = combat('海茵特', '呼唤林德');
  assert.deepEqual(summon.boostPotencies, []);
  assert.deepEqual(summon.boostVariants, [
    { label: '枪', potencies: [170, 210, 300] },
    { label: '剑', potencies: [145, 185, 220] },
  ]);
});

test('preserves four tiers and stores changing hit counts separately', () => {
  const arrow = combat('欧修缇', '连续射击');
  assert.equal(arrow.hitCount, 2);
  assert.deepEqual(arrow.boostPotencies, [65, 55, 60]);
  assert.deepEqual(arrow.boostHitCounts, [3, 4, 5]);
  const bullet = combat('凯妮', '蓝色的魔弹');
  assert.deepEqual(bullet.boostPotencies, [75, 50, 50, 90]);
  assert.deepEqual(bullet.boostHitCounts, [4, 5, 6, 8]);
});

test('keeps torch levels separate and ignores weakness grant counts', () => {
  const hit = parseCombat('对单体施以3次杖物理攻击（威力65）并赋予雷、风弱点（各2次）',
    '【灯火LV1】威力95/85/100攻击次数3/4/5次\n【灯火LV2】威力95/85/100攻击次数4/5/6次', ['杖', '雷', '风']);
  assert.equal(hit.hitCount, 3);
  assert.deepEqual(hit.boostVariants.map(v => v.hitCounts), [[3, 4, 5], [4, 5, 6]]);
  assert.equal(parseCombat('对敌方单体施以1～8次的无魔法攻击（威力25）', null, ['无属性']), null);
});

test('keeps unknown positions and excludes duration from potency', () => {
  const parse = text => parseCombat('剑物理攻击（威力55）', text, ['剣']);
  assert.deepEqual(parse('威力？/？/100').boostPotencies, [null, null, 100]);
  assert.deepEqual(parse('威力260/300/400强化后:回合数3/4/5').boostPotencies, [260, 300, 400]);
  assert.deepEqual(parse('强化后:威力45/50/70').boostPotencies, []);
});

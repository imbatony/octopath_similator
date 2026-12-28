import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseShieldVariants,
  parseTemplateBlocks,
  parseWeaknessGroups,
} from '../scripts/lib/bwiki.mjs';

test('parses multiline template fields without losing continuation lines', () => {
  const [fields] = parseTemplateBlocks(`{{BOSS/资料
|BOSSID=B037SD
|BOSS名称中文=【宿敌】侠公子亚久斯特
|BOSS护盾值=Rank1：15
Rank2：17
EX1：30
|BOSS弱点=剑,枪,弓,冰,风;剑,短剑,书,火,雷
}}`, 'BOSS/资料');
  assert.equal(fields.BOSSID, 'B037SD');
  assert.equal(fields.BOSS护盾值, 'Rank1：15\nRank2：17\nEX1：30');
});

test('parses rank, EX and phase shield variants', () => {
  assert.deepEqual(parseShieldVariants('Rank1：15\nRank2：17\nEX1：30'), {
    RANK1: 15,
    RANK2: 17,
    EX1: 30,
  });
  assert.deepEqual(parseShieldVariants('13/15/15'), {
    PHASE1: 13,
    PHASE2: 15,
    PHASE3: 15,
  });
});

test('normalizes weakness aliases', () => {
  assert.deepEqual(parseWeaknessGroups('剑,书,冰;短剑,扇子,雷'), [
    ['剑', '本', '冰'],
    ['短剑', '扇', '雷'],
  ]);
});

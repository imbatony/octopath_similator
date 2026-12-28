import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeEquipmentAliases } from '../scripts/lib/equipment.mjs';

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

test('keeps same-name Chinese and Japanese stat variants separate', () => {
  const records = [
    accessory('必敏腰带1', '必敏腰带1', '必敏ベルトⅠ', 20),
    accessory('必敏ベルトⅠ', '必敏腰带1', '必敏ベルトⅠ', 10),
  ];

  const actual = mergeEquipmentAliases(records);

  assert.equal(actual.length, 2);
  assert.equal(new Set(actual.map(item => item.id)).size, 2);
  assert.deepEqual(
    actual.map(item => ({ server: item.server, critical: item.stats.critical }))
      .sort((a, b) => a.server.localeCompare(b.server)),
    [
      { server: 'china', critical: 20 },
      { server: 'japan', critical: 10 },
    ],
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supplementSkills } from '../scripts/lib/character-modules.mjs';

const readJson = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

test('numbered modules require a matching name and do not replace existing skills', () => {
  const character = { id: 'test', serial: 201, names: { zhCN: '杰因' }, releaseDates: { china: '2026' }, skills: [] };
  const index = { title: '模块:角色名称索引', content: '["201"] = "其他角色"' };
  const page = {
    title: '模块:角色技能数据中文/3', pageId: 15100, revisionId: 21864,
    content: '{owner_order="201",owner_skill={{skill_order="1",skill_type="EX",skill_name="试验",skill_sp="2次",skill_content="攻击<br/>目标"},},}',
  };
  assert.throws(() => supplementSkills([character], [index, page]), /索引冲突/);
  index.content = '["201"] = "杰因"';
  supplementSkills([character], [index, page]);
  const [skill] = character.skills;
  assert.equal(skill.spCost, null);
  assert.equal(skill.costText, '2次');
  assert.equal(skill.description, '攻击\n目标');
  page.content = page.content.replace('试验', '更名');
  supplementSkills([character], [index, page]);
  assert.equal(character.skills[0], skill);
});

test('released characters include module-only travelers with verifiable source revisions', () => {
  const { characters } = readJson('data/sources/bwiki/characters.json');
  assert.deepEqual(characters.filter(c => c.releaseDates.china && !c.skills.length).map(c => c.id), []);
  const slash = characters.find(c => c.names.zhCN === '赛拉斯Ex').skills.find(s => s.name === '火焰斩');
  assert.equal(slash.source.pageTitle, '模块:角色技能数据中文/3');
  assert.ok(slash.source.revisionId);
  assert.equal(slash.combat.hitCount, 2);
  assert.deepEqual(slash.combat.boostPotencies, [105, 125, 180]);
});

test('character crosswalk only contains exact unique Japanese-name matches', () => {
  const vixay = readJson('data/sources/vixay/characters.json');
  const bwiki = readJson('data/sources/bwiki/characters.json');
  const crosswalk = readJson('data/characters/crosswalk.json');
  const vixayById = new Map(vixay.characters.map(character => [character.id, character]));
  const bwikiById = new Map(bwiki.characters.map(character => [character.id, character]));

  for (const match of crosswalk.matches) {
    assert.equal(match.method, 'exact-unique-japanese-name');
    assert.equal(vixayById.get(match.vixayId).names.ja.normalize('NFC'), match.names.ja);
    assert.equal(bwikiById.get(match.bwikiId).names.ja.normalize('NFC'), match.names.ja);
  }
});

test('fixed audit characters are mapped to their Chinese names', () => {
  const crosswalk = readJson('data/characters/crosswalk.json');
  const expected = new Map([
    ['cyrus', '赛拉斯'],
    ['ochette', '欧修缇'],
    ['auguste', '亚久斯特'],
  ]);
  for (const [id, chineseName] of expected) {
    assert.equal(crosswalk.matches.find(match => match.vixayId === id)?.names.zhCN, chineseName);
  }
});

test('CC0 data has stable unique skill IDs and expected coverage', () => {
  const data = readJson('data/sources/vixay/characters.json');
  const ids = data.characters.flatMap(character =>
    Object.values(character.skills).flat().map(skill => skill.id));
  assert.equal(data.characters.length, 244);
  assert.equal(ids.length, 3743);
  assert.equal(new Set(ids).size, ids.length);
});

test('CC0 accessory IDs are unique', () => {
  const data = readJson('data/sources/vixay/accessories.json');
  const ids = data.accessories.map(accessory => accessory.id);
  assert.equal(data.accessories.length, 415);
  assert.equal(new Set(ids).size, ids.length);
});

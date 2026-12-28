import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readJson = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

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

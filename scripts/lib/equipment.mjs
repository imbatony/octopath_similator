import { firstValue, stableId, values } from './bwiki.mjs';

export const EFFECT_PROPERTY = '装备特性';

export function supportsSouls(series, slots, sourcePage) {
  if (!slots?.length) return false;
  if (series === '虚空') return /(?:[^0-9]4|Ⅳ)$/.test(sourcePage);
  return /^(边狱|神域|幸运)(?:・|$)/.test(series);
}

export function weaponSouls(printouts, sourcePage) {
  const slots = values(printouts, '装备插槽').flatMap(value => value.split(/[,，]/))
    .map(slot => slot.trim()).filter(Boolean);
  const bonuses = values(printouts, '装备插槽奖励')
    .map(value => value.replace(/<br\s*\/?>/gi, '\n'));
  const series = firstValue(printouts, '装备系列');
  if (supportsSouls(series, slots, sourcePage)) return { status: 'supported', slots, bonuses };
  if (sourcePage === '炼狱之书4') {
    return { status: 'unsupported', evidence: '国服玩家确认，2026-12-29' };
  }
  return slots.length
    ? { status: 'unsupported', reportedSlots: slots, reportedBonuses: bonuses }
    : { status: 'unsupported' };
}

export function equipmentEffects(printouts) {
  return values(printouts, EFFECT_PROPERTY)
    .map(effect => effect.split('<battle_hide>', 1)[0]
      .replace(/<br\s*\/?>/gi, '\n').replace(/\r\n?/g, '\n').trim())
    .filter(Boolean);
}

export function auditAccessoryEffects(accessories) {
  return [
    ['critical-necklace', '暴伤项链', /暴击时\s*伤害提升15[%％]/],
    ['ice-rune-2', '冰之符文2', /冰属性伤害提升10[%％]/],
  ].map(([id, name, pattern]) => {
    const actual = accessories.find(item => item.sourcePage === name)?.effects ?? [];
    const passed = actual.some(effect => pattern.test(effect) && /上限[：:]\s*30[%％]/.test(effect));
    return { id, name, passed, actual };
  });
}

const normalize = value => value?.normalize('NFC').trim() || null;
const unique = items => [...new Set(items.filter(Boolean))];
const SERVER_ORDER = new Map([
  ['china', 0],
  ['both', 1],
  ['japan', 2],
  ['unknown', 3],
]);

function inferServer(record) {
  const sourcePage = normalize(record.sourcePage);
  const zhCN = normalize(record.names.zhCN);
  const ja = normalize(record.names.ja);

  if (sourcePage && sourcePage === zhCN && sourcePage === ja) return 'both';
  if (sourcePage && sourcePage === zhCN) return 'china';
  if (sourcePage && sourcePage === ja) return 'japan';
  return null;
}

export function mergeEquipmentAliases(records) {
  const groups = new Map();
  for (const record of records) {
    const identityName = normalize(record.names.ja) ?? normalize(record.names.zhCN);
    const key = JSON.stringify([
      record.category,
      identityName,
      record.type,
      record.level,
      record.grade,
      record.souls,
      ...Object.values(record.stats),
      ...unique(record.effects).sort(),
    ]);
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }

  return [...groups.values()].map(group => {
    group.sort((a, b) => {
      const aChinesePage = normalize(a.sourcePage) === normalize(a.names.zhCN) ? 0 : 1;
      const bChinesePage = normalize(b.sourcePage) === normalize(b.names.zhCN) ? 0 : 1;
      return aChinesePage - bChinesePage || a.sourcePage.localeCompare(b.sourcePage, 'zh-CN');
    });
    const [canonical, ...aliases] = group;
    const sourceServers = new Set(group.map(inferServer).filter(Boolean));
    const server = sourceServers.has('both') || sourceServers.size > 1
      ? 'both'
      : [...sourceServers][0] ?? 'unknown';
    const identity = [canonical.category, server, canonical.sourcePage].join('|');

    return {
      id: stableId('bwiki-equipment', identity),
      ...canonical,
      server,
      effects: unique(group.flatMap(record => record.effects)),
      acquisition: unique(group.flatMap(record => record.acquisition)),
      aliases: aliases.map(record => ({
        sourcePage: record.sourcePage,
        sourceUrl: record.sourceUrl,
      })),
    };
  }).sort((a, b) =>
    (a.type ?? '').localeCompare(b.type ?? '', 'zh-CN')
    || (a.level ?? -1) - (b.level ?? -1)
    || a.names.zhCN.localeCompare(b.names.zhCN, 'zh-CN')
    || (SERVER_ORDER.get(a.server) ?? 4) - (SERVER_ORDER.get(b.server) ?? 4)
    || a.sourcePage.localeCompare(b.sourcePage, 'zh-CN'));
}

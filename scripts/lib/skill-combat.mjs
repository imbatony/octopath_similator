const ATTACK_TYPE_ALIASES = new Map([
  ['剣', '剑'],
  ['剑', '剑'],
  ['槍', '枪'],
  ['枪', '枪'],
  ['短', '短剑'],
  ['短剑', '短剑'],
  ['短剣', '短剑'],
  ['斧', '斧'],
  ['弓', '弓'],
  ['杖', '杖'],
  ['本', '本'],
  ['書', '本'],
  ['书', '本'],
  ['扇', '扇'],
  ['火', '火'],
  ['氷', '冰'],
  ['冰', '冰'],
  ['雷', '雷'],
  ['風', '风'],
  ['风', '风'],
  ['光', '光'],
  ['闇', '暗'],
  ['暗', '暗'],
]);

function parseBoost(text) {
  const result = { boostPotencies: [] };
  if (!text?.includes('威力')) return result;
  if (text.startsWith('【灯火LV')) {
    result.boostVariants = [];
    for (const [, label, body] of text.matchAll(/(【灯火LV\d+】)([\s\S]*?)(?=【灯火LV\d+】|$)/g)) {
      const power = body.match(/威力\s*[\d?？]+(?:\/[\d?？]+)+/);
      if (!power) continue;
      const parsed = parseBoost(body.slice(power.index));
      const variant = { label, potencies: parsed.boostPotencies };
      if (parsed.boostHitCounts) variant.hitCounts = parsed.boostHitCounts;
      result.boostVariants.push(variant);
    }
    return result;
  }

  // Preserve the source label: an upgrade, a follow-up and a stance are not BP levels.
  const variants = [];
  const series = /([\d?？]+(?:\/[\d?？]+)+)/g;
  let offset = 0;
  for (const match of text.matchAll(series)) {
    const prefix = text.slice(offset, match.index).trim();
    const values = match[0];
    offset = match.index + values.length;
    const label = prefix.replace(/威力$/, '').trim().replace(/[:：]$/, '').trim();
    if (!prefix.endsWith('威力') && !/^[强強]化\d*后$/.test(label)) continue;
    const potencies = values.split('/').map(value => /^\d+$/.test(value) ? Number(value) : null);
    if (label) variants.push({ label, potencies });
    else result.boostPotencies = potencies;
  }
  if (variants.length) result.boostVariants = variants;
  const hits = text.match(/(?:攻击次数|次数|回数)\s*(\d+(?:\/\d+){2,3})[次回]/);
  if (hits && !text.includes('持续次数')) result.boostHitCounts = hits[1].split('/').map(Number);
  return result;
}

export function parseCombat(description, boostEffect, traits) {
  const potency = description?.match(/威力\s*(\d+)/)?.[1];
  if (!potency) return null;

  const attackTypes = traits
    .map(trait => ATTACK_TYPE_ALIASES.get(trait))
    .filter(Boolean);
  const explicitHits = description.match(/(\d+)\s*次/)?.[1];
  const eachHits = description.match(/攻击(?:[（(]威力\s*\d+[）)])?\s*各\s*(\d+)\s*次/)?.[1];
  if (/\d+～\d+次|仅发动各1次/.test(description)) return null;
  if (eachHits && (!attackTypes.length || /\d+次[^\n]*攻击.*\n并施以.*攻击各/.test(description))) return null;
  const hitsPerType = eachHits ? Number(eachHits) : null;
  const hitCount = hitsPerType && attackTypes.length
    ? hitsPerType * attackTypes.length
    : Number(explicitHits ?? 1);

  let target = null;
  if (/随机/.test(description)) target = 'random';
  else if (/全体敌人|敌方全体/.test(description)) target = 'all-enemies';
  else if (/敌方单体|单个敌人|敌人单体/.test(description)) target = 'single-enemy';

  let damageType = null;
  if (hitsPerType && /物理攻击/.test(description) && /属性攻击/.test(description)) damageType = 'mixed';
  else if (/物理攻击/.test(description)) damageType = 'physical';
  else if (/属性攻击|魔法攻击/.test(description)) damageType = 'elemental';

  return {
    damageType,
    attackTypes,
    target,
    hitCount,
    hitsPerType,
    potency: Number(potency),
    ...parseBoost(boostEffect),
  };
}

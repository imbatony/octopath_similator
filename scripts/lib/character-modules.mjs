import { numberOrNull, stableId } from './bwiki.mjs';
import { parseCombat } from './skill-combat.mjs';

const clean = value => value?.replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;|&#160;/g, ' ').trim() || null;

function moduleSkill(fields, character, source) {
  const sequence = numberOrNull(fields.skill_order);
  const description = clean(fields.skill_content);
  const boostEffect = clean(fields.skill_boost);
  const traits = (fields.skill_tag ?? '').split(/[,，]/).map(tag => tag.trim()).filter(Boolean);
  const spCost = fields.skill_type === 'EX' ? null : numberOrNull(fields.skill_sp);
  if (!Number.isSafeInteger(sequence) || !fields.skill_name || !description) {
    throw new Error('不完整的模块技能：' + character.pageTitle);
  }
  return {
    sequence,
    relatedSequence: numberOrNull(fields.skill_parent),
    name: fields.skill_name,
    japaneseName: null,
    type: fields.skill_type,
    traits,
    state: fields.skill_tag2 ?? null,
    spCost,
    ...(fields.skill_sp && spCost == null ? { costText: clean(fields.skill_sp) } : {}),
    description,
    boostEffect,
    upgrades: ['', '2'].flatMap(suffix => {
      const effect = clean(fields['skill_up_content' + suffix]);
      const level = fields['skill_up' + suffix];
      return effect || level ? [{ effect, requirement: level ? '角色等级达到' + level + '以上并习得该技能' : null }] : [];
    }),
    learnRequirement: clean(fields.skill_up_note),
    relatedSkill: null,
    combat: parseCombat(description, boostEffect, traits),
    source,
    id: stableId('bwiki-skill', [character.id, 'module', sequence].join('|')),
  };
}

// Read only the generated Lua tables; never execute source-page code.
export function supplementSkills(characters, pages) {
  const index = pages.find(page => page.title === '模块:角色名称索引');
  if (!index?.content) throw new Error('角色名称索引缺失');
  const names = new Map();
  for (const [, id, name] of index.content.matchAll(/\["(\d+)"\]\s*=\s*"([^"]+)"/g)) {
    if (names.has(Number(id))) throw new Error('角色名称索引序号重复：' + id);
    names.set(Number(id), name);
  }
  const missing = new Map(characters.filter(c => c.releaseDates.china && !c.skills.length).map(c => [c.serial, c]));
  for (const page of pages) {
    if (!page.title.startsWith('模块:角色技能数据中文/')) continue;
    if (!page.content) throw new Error('技能模块缺失：' + page.title);
    const source = { pageTitle: page.title, pageId: page.pageId, revisionId: page.revisionId };
    for (const line of page.content.split(/\r?\n/)) {
      const serial = Number(line.match(/^\s*\{owner_order="(\d+)",owner_skill=/)?.[1]);
      const character = missing.get(serial);
      if (!character) continue;
      if (names.get(serial) !== character.names.zhCN || character.skills.length) {
        throw new Error('技能模块角色索引冲突：' + serial);
      }
      const skills = [];
      for (const block of line.matchAll(/\{skill_order="(?:[^"\\]|\\.)*"(?:,\w+="(?:[^"\\]|\\.)*")*,?\}/g)) {
        const fields = Object.fromEntries([...block[0].matchAll(/(\w+)=("(?:[^"\\]|\\.)*")/g)]
          .map(([, key, value]) => [key, JSON.parse(value)]));
        skills.push(moduleSkill(fields, character, source));
      }
      if (!skills.length || skills.length !== line.split('skill_order=').length - 1
          || new Set(skills.map(skill => skill.sequence)).size !== skills.length) {
        throw new Error('技能模块记录缺失或重复：' + serial);
      }
      character.skills = skills;
    }
  }
}

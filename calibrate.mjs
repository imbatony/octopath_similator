import { readFileSync } from 'node:fs';

// Each row: equipment attack, followed by repeated damage rolls under identical conditions.
const usage = '用法：node calibrate.mjs 补正白值 样本.csv（每行：装备攻击,伤害1,伤害2,...；前两行拟合，其余行验证）';
const [, , attack, file] = process.argv;
const base = Number(attack);
if (!file || !Number.isFinite(base) || base <= 0) throw new Error(usage);

const rows = readFileSync(file, 'utf8').trim().split(/\r?\n/).map((line, i) => {
  const [equip, ...hits] = line.split(',').map(s => s.trim() ? Number(s) : NaN);
  if (!Number.isFinite(equip) || !hits.length || hits.some(h => !Number.isSafeInteger(h) || h <= 0)) {
    throw new Error(`第 ${i + 1} 行数据无效。${usage}`);
  }
  return { equip, count: hits.length, mean: hits.reduce((a, b) => a + b, 0) / hits.length };
});

const [a, b, ...checks] = rows;
if (!b || a.equip === b.equip) throw new Error(`需要两个不同的装备攻击值。${usage}`);
const slope = (b.mean - a.mean) / (b.equip - a.equip);
if (slope <= 0) throw new Error('伤害未随装备攻击上升，请检查样本条件、伤害上限与随机波动。');
const defense = base + a.equip - a.mean / slope;
console.log({ 每点装备攻击增伤: slope, 估计有效防御: defense, 合并系数: slope / base });
if (!checks.length) console.log('只有两个拟合点，尚未验证。');
for (const { equip, count, mean } of checks) {
  const predicted = slope * (base + equip - defense);
  console.log({ 装备攻击: equip, 样本数: count, 实测均值: mean, 预测: predicted,
    相对误差百分比: 100 * (predicted - mean) / mean });
}

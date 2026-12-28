import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const API_URL = 'https://wiki.biligame.com/octopathsp/api.php';
export const SOURCE_URL = 'https://wiki.biligame.com/octopathsp/';
export const DATA_LICENSE = 'CC BY-NC-SA';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function fetchJson(params, { retries = 6 } = {}) {
  const url = new URL(API_URL);
  for (const [key, value] of Object.entries({ ...params, format: 'json' })) {
    url.searchParams.set(key, value);
  }

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': 'octopath-simulator-data-collector/0.1 (https://github.com/imbatony/octopath_similator)',
        },
      });
      if (response.ok) return response.json();
      if (attempt === retries) {
        throw new Error(`BWiki请求失败：${response.status} ${response.statusText} ${url}`);
      }
    } catch (error) {
      if (attempt === retries) throw error;
    }
    await sleep(1000 * (2 ** (attempt - 1)));
  }
}

export { sleep };

export function numberOrNull(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function firstValue(printouts, key) {
  const value = printouts[key]?.[0];
  if (value == null) return null;
  if (typeof value === 'object') {
    if (value.raw != null) return String(value.raw).trim();
    if (value.fulltext != null) return String(value.fulltext).trim();
    if (value.timestamp != null) return new Date(value.timestamp * 1000).toISOString().slice(0, 10);
  }
  return String(value).trim();
}

export function values(printouts, key) {
  return (printouts[key] ?? []).map(value => String(value).trim()).filter(Boolean);
}

export function stableId(prefix, value) {
  return `${prefix}-${createHash('sha256').update(value).digest('hex').slice(0, 16)}`;
}

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function chunk(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export async function fetchAllPages(prefix) {
  const pages = [];
  let apcontinue;
  do {
    const payload = await fetchJson({
      action: 'query',
      list: 'allpages',
      apprefix: prefix,
      aplimit: 'max',
      ...(apcontinue ? { apcontinue } : {}),
    });
    pages.push(...payload.query.allpages);
    apcontinue = payload.continue?.apcontinue;
  } while (apcontinue);
  return pages;
}

export async function fetchRevisions(pages) {
  const revisions = [];
  for (const batch of chunk(pages, 10)) {
    try {
      const payload = await fetchJson({
        action: 'query',
        pageids: batch.map(page => page.pageid).join('|'),
        prop: 'revisions',
        rvprop: 'content|ids',
        rvslots: 'main',
        formatversion: '2',
      });
      for (const page of payload.query.pages) {
        revisions.push({
          pageId: page.pageid,
          title: page.title,
          revisionId: page.revisions?.[0]?.revid ?? null,
          content: page.revisions?.[0]?.slots?.main?.content ?? null,
        });
      }
    } catch (error) {
      console.warn(`批量修订读取失败，降级为单页读取：${error.message}`);
      for (const page of batch) {
        const payload = await fetchJson({
          action: 'parse',
          page: page.title,
          prop: 'wikitext|revid',
        });
        if (!payload.parse) {
          throw new Error(`BWiki单页修订读取失败：${page.title} (${payload.error?.info ?? 'missing parse payload'})`);
        }
        revisions.push({
          pageId: payload.parse.pageid ?? page.pageid,
          title: payload.parse.title ?? page.title,
          revisionId: payload.parse.revid ?? null,
          content: payload.parse.wikitext?.['*'] ?? null,
        });
        await sleep(250);
      }
    }
    await sleep(300);
  }
  return revisions;
}

export function parseTemplateFields(wikitext) {
  const fields = {};
  let current = null;
  for (const line of wikitext.split(/\r?\n/)) {
    const match = line.match(/^\|([^=]+)=(.*)$/);
    if (match) {
      current = match[1].trim();
      fields[current] = match[2].trim();
    } else if (current && !line.startsWith('}}')) {
      fields[current] = `${fields[current]}\n${line}`.trim();
    }
  }
  return fields;
}

export function parseTemplateBlocks(wikitext, templateName) {
  const blocks = [];
  const start = `{{${templateName}`;
  let cursor = 0;
  while (cursor < wikitext.length) {
    const startIndex = wikitext.indexOf(start, cursor);
    if (startIndex < 0) break;
    let depth = 0;
    let endIndex = -1;
    for (let index = startIndex; index < wikitext.length - 1; index += 1) {
      const pair = wikitext.slice(index, index + 2);
      if (pair === '{{') {
        depth += 1;
        index += 1;
      } else if (pair === '}}') {
        depth -= 1;
        index += 1;
        if (depth === 0) {
          endIndex = index + 1;
          break;
        }
      }
    }
    if (endIndex < 0) break;
    blocks.push(parseTemplateFields(wikitext.slice(startIndex, endIndex)));
    cursor = endIndex;
  }
  return blocks;
}

export function parseShieldVariants(value) {
  if (!value) return {};
  const variants = {};
  for (const match of value.matchAll(/(Rank\s*)?(EX\d+|\d+)\s*[：:]\s*(\d+)/gi)) {
    const rank = match[2].toUpperCase();
    variants[rank.startsWith('EX') ? rank : `RANK${rank}`] = Number(match[3]);
  }
  if (!Object.keys(variants).length && /^\d+(?:\s*\/\s*\d+)+$/.test(value.trim())) {
    value.split('/').forEach((shield, index) => {
      variants[`PHASE${index + 1}`] = Number(shield.trim());
    });
  } else if (!Object.keys(variants).length && /^\d+$/.test(value.trim())) {
    variants.DEFAULT = Number(value.trim());
  }
  return variants;
}

export function parseWeaknessGroups(value) {
  if (!value) return [];
  const aliases = new Map([['扇子', '扇'], ['书', '本']]);
  return value.split(';')
    .map(group => group.split(/[,，]/)
      .map(item => item.trim())
      .filter(Boolean)
      .map(item => aliases.get(item) ?? item))
    .filter(group => group.length);
}

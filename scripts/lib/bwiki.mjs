import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const API_URL = 'https://wiki.biligame.com/octopathsp/api.php';
export const SOURCE_URL = 'https://wiki.biligame.com/octopathsp/';
export const DATA_LICENSE = 'CC BY-NC-SA';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function fetchJson(params, { retries = 6 } = {}) {
  const url = new URL(API_URL);
  for (const [key, value] of Object.entries({ ...params, format: 'json', origin: '*' })) {
    url.searchParams.set(key, value);
  }

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    const response = await fetch(url, {
      headers: {
        'user-agent': 'octopath-simulator-data-collector/0.1 (https://github.com/imbatony/octopath_similator)',
      },
    });
    if (response.ok) return response.json();
    if (attempt === retries) {
      throw new Error(`BWiki请求失败：${response.status} ${response.statusText} ${url}`);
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

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

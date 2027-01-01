// Takes the provider logos the app already ships (public/icons.js, from LobeHub Icons, MIT) and writes them as one sprite for the site.
// node site/tools/marks.mjs   -> site/marks.svg, used as <svg><use href="marks.svg#claude"/></svg>
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const src = await readFile(path.join(import.meta.dirname, '..', '..', 'public', 'icons.js'), 'utf8');
const WANT = { claude: 'claude', codex: 'openai', cursor: 'cursor', kimi: 'kimi', opencode: 'opencode', grok: 'grok', gemini: 'gemini', deepseek: 'deepseek', qwen: 'qwen', mistral: 'mistral', glm: 'zai', muse: 'meta' };
const symbols = Object.entries(WANT).map(([id, key]) => {
  const d = new RegExp(`^\\s*${key}: logo\\(\\s*'(.+?)',?\\s*\\),?$`, 'm').exec(src)?.[1]; if (!d) throw new Error(`no logo for ${key}`);
  return `<symbol id="${id}" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">${d}</symbol>`;
});
await writeFile(path.join(import.meta.dirname, '..', 'marks.svg'), `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join('')}</svg>\n`);
console.log(`${symbols.length} marks`);

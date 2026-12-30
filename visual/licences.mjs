// The licence texts of every npm package that ends up in public/vendor/, in one file. Nearly all of them ask that their
// notice travels with the code, and a bundle keeps only the few comments that packages mark themselves.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/** The folders of the packages whose code is really in the result, read from what esbuild says about it. */
export function foldersIn(metafile) {
  const folders = new Set();
  for (const output of Object.values(metafile.outputs))
    for (const [file, { bytesInOutput }] of Object.entries(output.inputs)) {
      const folder = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(file)?.[1];
      if (folder && bytesInOutput) folders.add(folder);
    }
  return folders;
}

async function noticeOf(folder) {
  const about = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8')),
    files = (await readdir(folder)).filter(f => /^(licen[sc]e|copying|notice)/i.test(f)).sort(),
    texts = await Promise.all(files.map(f => readFile(path.join(folder, f), 'utf8'))),
    source = typeof about.repository === 'string' ? about.repository : about.repository?.url,
    licence = typeof about.license === 'string' ? about.license : 'not named in its package.json';
  return {
    name: `${about.name} ${about.version}`,
    text:
      texts.join('\n\n').replaceAll('\r\n', '\n').trim() ||
      `This package brings no licence text. Its licence: ${licence}. Its source: ${source ?? about.homepage ?? 'not named'}`,
  };
}

/** One text for all of them. Packages with the same words share one entry. */
export async function licences(folders) {
  const names = new Map();
  for (const { name, text } of await Promise.all([...folders].map(noticeOf)))
    names.set(text, [...(names.get(text) ?? []), name]);
  return [...names]
    .map(([text, list]) => `${[...new Set(list)].sort().join('\n')}\n\n${text}\n`)
    .sort()
    .join(`\n${'-'.repeat(80)}\n\n`);
}

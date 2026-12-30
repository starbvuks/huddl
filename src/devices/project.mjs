// What a folder says about the app that is made in it: whether it is one for a phone, what its device is called, and where its newest build lies.
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { HOME, run } from '../platform.mjs';

const names = d => readdir(d).catch(() => []);
/** 'ios', 'android', 'both', or '' where nothing for a phone is made. */
export async function made(folder) {
  if (!folder || folder === HOME) return '';
  const top = await names(folder),
    json = async f => (await readFile(path.join(folder, f), 'utf8').catch(() => '')).slice(0, 20_000);
  if (top.includes('pubspec.yaml')) return 'both';
  if (top.includes('package.json') && /"(expo|react-native|@capacitor\/core)"\s*:/.test(await json('package.json')))
    return 'both';
  const ios = l => l.some(f => /\.(xcodeproj|xcworkspace)$/.test(f)),
    android = l => l.some(f => /^(gradlew|settings\.gradle(\.kts)?)$/.test(f)),
    [i, a] = await Promise.all([names(path.join(folder, 'ios')), names(path.join(folder, 'android'))]),
    is = [ios(top) || ios(i), android(top) || android(a)];
  return is[0] && is[1] ? 'both' : is[0] ? 'ios' : is[1] ? 'android' : '';
}
const letters = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Whose device it is, by its name: "shop iPhone" is the one of the project shop. Empty for one that has the name Apple gave it. */
export function ownerOf(d) {
  if (/^(iPhone|iPad|Apple|Pixel|Medium|Small|Nexus|Galaxy|Television|Resizable)\b/i.test(d.name)) return '';
  return letters(/^(.+?)[\s-]+(iPhone|iPad|Android|Pixel|phone|tablet|TV)\b/i.exec(d.name)?.[1] ?? '');
}
export const isOf = (d, folder) => {
  const o = ownerOf(d);
  return !!o && !!folder && o === letters(path.basename(folder));
};
// Runner.app is Flutter's own app; ShopUITests-Runner.app is what runs tests.
const isApp = f => /\.app$/.test(f) && !/-Runner\.app$|Tests\.app$/.test(f);
const newest = async (list, most = 3) =>
  (await Promise.all(list.map(async f => ({ file: f, at: (await stat(f).catch(() => null))?.mtimeMs ?? 0 }))))
    .filter(x => x.at)
    .sort((a, b) => b.at - a.at)
    .slice(0, most)
    .map(x => ({
      ...x,
      name: path.basename(x.file).replace(/\.(app|apk)$/i, ''),
      kind: /\.apk$/i.test(x.file) ? 'android' : 'ios',
    }));
/** What was built last out of this folder and can be put on a device as it is. */
export async function builds(folder, derived = path.join(HOME, 'Library/Developer/Xcode/DerivedData')) {
  if (!folder) return [];
  const products = [path.join(folder, 'build'), path.join(folder, 'ios/build'), path.join(folder, 'build/ios')];
  if (process.platform === 'darwin')
    await Promise.all(
      (await names(derived)).map(async d => {
        const { stdout } = await run('/usr/bin/plutil', [
          ...['-extract', 'WorkspacePath', 'raw', '-o', '-'],
          path.join(derived, d, 'info.plist'),
        ]).catch(() => ({ stdout: '' }));
        if (stdout.startsWith(folder + path.sep)) products.push(path.join(derived, d));
      }),
    );
  const apps = [];
  for (const p of products)
    for (const at of [path.join(p, 'Build/Products'), p])
      for (const c of await names(at)) {
        // One lying there by itself is one for the simulator if it is flat: those for the Mac have a Contents inside.
        if (isApp(c) && (await names(path.join(at, c))).includes('Info.plist')) apps.push(path.join(at, c));
        if (/iphonesimulator$/.test(c))
          for (const f of await names(path.join(at, c))) if (isApp(f)) apps.push(path.join(at, c, f));
      }
  for (const at of ['app', 'android/app', 'build/app'])
    for (const out of ['build/outputs/apk/debug', 'outputs/flutter-apk'])
      for (const f of await names(path.join(folder, at, out)))
        if (/\.apk$/.test(f)) apps.push(path.join(folder, at, out, f));
  return newest([...new Set(apps)]);
}

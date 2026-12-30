// The download site needs Huddl's distinctive features and comparison stats, each with a source.
// This proof reads the brief in site/DISTINCTIVE.md and site/distinctive.json, then checks every
// figure against the named source file and the code. A quote that lives in another file cannot
// be sold as coming from the README. A number the code disagrees with cannot be sold as a limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MOST_PEOPLE } from '../public/tones.js';
import { THEMES } from '../public/themes.js';
import { MOST as PANES } from '../public/tiles.js';

const ROOT = path.join(import.meta.dirname, '..');
const read = (...p) => readFile(path.join(ROOT, ...p), 'utf8');

const brief = await read('site', 'DISTINCTIVE.md').catch(() => '');
const raw = await read('site', 'distinctive.json').catch(() => '');
const data = raw ? JSON.parse(raw) : null;

async function namedQuote(source, id) {
  assert.ok(source?.file && source?.quote, `${id} has no source file and quote`);
  const named = await read(source.file).catch(() => '');
  assert.ok(named.includes(source.quote), `${id}: ${source.file} does not contain "${source.quote}"`);
}

test('the brief and its machine copy are there for the site to use', () => {
  assert.ok(brief.length > 2000, 'site/DISTINCTIVE.md is missing or too thin to use');
  assert.ok(data, 'site/distinctive.json is missing');
  assert.ok(Array.isArray(data.lead) && data.lead.length >= 6, 'lead with the distinctive features');
  assert.ok(Array.isArray(data.stats) && data.stats.length >= 6, 'comparison stats, each with a source');
  assert.ok(Array.isArray(data.missing) && data.missing.length >= 6, 'features the current page barely shows');
  assert.ok(Array.isArray(data.basic) && data.basic.length >= 4, 'features not worth a section of their own');
  assert.ok(Array.isArray(data.leaveOut) && data.leaveOut.length >= 4, 'claims with no source');
});

test('every comparison stat names a figure, a comparison, a qualifier and a source that exists', async () => {
  assert.ok(data?.stats?.length, 'no stats to check');
  for (const s of data.stats) {
    assert.ok(s.id && s.figure && s.against && s.say, `${s.id ?? '?'} is missing figure, against or say`);
    await namedQuote(s.source, s.id);
    if (s.derived) assert.match(s.derived, /derived|calculated/i, `${s.id} derived figure is not labelled`);
    assert.ok(brief.includes(s.figure), `the brief never states ${s.figure}`);
    assert.ok(brief.includes(s.source.quote), `the brief never quotes the source for ${s.id}`);
  }
});

test('every lead and missing feature quotes a line that exists in the named file', async () => {
  for (const row of [...(data?.lead ?? []), ...(data?.missing ?? [])]) {
    await namedQuote(row.source, row.id ?? row.name);
    if (row.name) assert.ok(brief.includes(row.name), `the brief never names ${row.name}`);
  }
});

test('the notes comparison keeps the made-up-project qualifier, and is not sold as a benchmark', () => {
  const notes = data?.stats?.find(s => s.id === 'notes');
  assert.ok(notes, 'the 44 of 60 comparison is missing');
  assert.match(notes.figure, /44/);
  assert.match(notes.against, /32/);
  assert.match(`${notes.say} ${notes.qualifier ?? ''}`, /made-up/);
  assert.match(brief, /made-up/);
  assert.doesNotMatch(brief, /\b(best|fastest|smarter|more accurate)\b/i);
  assert.match(brief, /FEATURES\.md/);
  assert.match(brief, /no evaluation script|scripts are not in the repository/i);
  assert.doesNotMatch(brief, /README\.md only/);
});

test('the warm-start token figures stay an estimate for Claude, not a measured win across providers', () => {
  const warm = data?.stats?.find(s => s.id === 'warm');
  assert.ok(warm, 'the 4,000 versus 63,000 comparison is missing');
  assert.match(warm.figure, /4,?000/);
  assert.match(warm.against, /63,?000/);
  assert.match(`${warm.say} ${warm.qualifier ?? ''}`, /estimate|about/i);
  assert.match(`${warm.say} ${warm.qualifier ?? ''}`, /Claude/);
});

test('coded limits in the brief match the code, including sixteen people in a room', async () => {
  const tones = await read('public', 'tones.js');
  const rooms = await read('src', 'rooms.mjs');
  const store = await read('src', 'store.mjs');
  const thread = await read('src', 'thread.mjs');
  const prompt = await read('src', 'prompt.mjs');
  const hands = await read('src', 'hands.mjs');
  const files = await read('src', 'files.mjs');
  const pins = await read('src', 'pins.mjs');
  const features = await read('docs', 'FEATURES.md');

  assert.equal(MOST_PEOPLE, 16);
  assert.match(tones, /MOST_PEOPLE = 16/);
  assert.match(rooms, /PEOPLE = 8/);
  assert.equal(PANES, 4);
  assert.equal(THEMES.length, 10);
  assert.match(store, /KEEP_BACKUPS = 14/);
  assert.match(prompt, /WHOLE = 300_000/);
  assert.match(thread, /AWAY_MS = 3_600_000/);
  assert.match(hands, /const MOST = 3/);
  assert.match(hands, /Math\.min\(5,/);
  assert.match(files, /LIMIT = 25e6/);
  assert.match(files, /\.slice\(0, 10\)/);
  assert.match(pins, /EACH = 3/);
  assert.match(features, /add up to sixteen/);
  assert.doesNotMatch(features, /add up to eight/);

  const people = data?.stats?.find(s => s.id === 'people');
  assert.ok(people, 'the people limit is missing from the stats');
  assert.match(people.say, /16/);
  assert.match(people.qualifier ?? people.say, /FEATURES.*sixteen|sixteen.*FEATURES/i);
  assert.match(brief, /MOST_PEOPLE = 16/);
  assert.match(brief, /add up to sixteen/);
  assert.doesNotMatch(brief, /add up to eight/);
  assert.doesNotMatch(
    brief,
    /up to 8 (AI |models|people).{0,40}(hard limit|at most|coded)/i,
    'do not sell eight as the coded limit',
  );
});

test('the 300,000-character figure is the no-summary budget, not every restart', async () => {
  const prompt = await read('src', 'prompt.mjs');
  assert.match(prompt, /WHOLE = 300_000/);
  assert.match(prompt, /NEAR = 110_000/);
  assert.match(prompt, /story \? Math\.max\(NEAR, since\(\)\) : WHOLE/);

  const memory = data?.stats?.find(s => s.id === 'memory');
  assert.ok(memory, 'the 300,000-character figure is missing');
  assert.match(memory.figure, /300,?000/);
  assert.match(`${memory.say} ${memory.qualifier ?? ''}`, /no summary|without a summary/i);
  assert.match(brief, /no summary|without a summary/i);
  assert.match(brief, /110,?000/);
  assert.doesNotMatch(
    `${memory.say} ${brief}`,
    /after a restart or a (model swap|changed seat)[^.\n]{0,80}300,?000/i,
    'do not promise 300,000 characters after every restart',
  );
});

test('distinctive features the current page underplays are named, with a product-doc line each', async () => {
  const need = [
    ['canvas', /canvas/i],
    ['private', /private chat|Direct messages/i],
    ['helpers', /Helpers/],
    ['jobs', /Board|one takes the lead/],
    ['rooms', /Rooms for work/],
    ['notes', /Notes/],
    ['map', /Map/],
    ['who', /Who does what/],
  ];
  for (const [id, re] of need) {
    const row = data.missing.find(f => f.id === id) ?? data.lead.find(f => f.id === id);
    assert.ok(row, `${id} is not listed as distinctive or missing from the page`);
    await namedQuote(row.source, id);
    const named = await read(row.source.file);
    assert.match(named, re, `${id} source file does not mention the feature`);
    assert.ok(brief.includes(row.name), `the brief never names ${row.name}`);
  }
});

test('basic features are marked as not worth a section, and unsourced claims are listed to leave out', () => {
  const basicNames = data.basic.map(b => b.name.toLowerCase()).join(' ');
  for (const word of ['theme', 'catch me up', 'search'])
    assert.ok(basicNames.includes(word), `${word} should be marked basic`);
  const leave = data.leaveOut.join(' ').toLowerCase();
  for (const word of ['download', 'fully local', 'best'])
    assert.ok(leave.includes(word), `leave-out list should mention ${word}`);
  assert.match(brief, /not worthy of a section|not worth a section/i);
});

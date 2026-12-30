import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = () => readFileSync(new URL('../docs/HUDDL-ART-DIRECTION.md', import.meta.url), 'utf8');
test('each design decision can be traced to its own product example', () => {
  const sections = read().split(/^## /m);
  for (const [domain, evidence] of [
    ['www.raycast.com', /Homebrew/],
    ['linear.app', /Trip summary/],
    ['flighty.com', /delay/i],
  ]) {
    const section = sections.find(s => s.includes(`https://${domain}/`));
    assert.ok(section, domain);
    assert.match(section, evidence);
    assert.match(section, /Huddl/);
    assert.match(section, /Skip /);
  }
});
test('the proposed scene has a readable static version and a verifiable payoff', () => {
  const plan = read().split('## First screen')[1];
  for (const term of ['Crosslight', '390', '1440', 'reduced motion', 'two phones', 'Grok', 'Claude', 'Download'])
    assert.ok(plan?.includes(term), term);
});

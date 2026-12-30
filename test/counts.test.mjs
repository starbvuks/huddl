// What each provider's own tool reports, in the shapes it really sends, put into the same words. Nothing counts twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Totals, add, ofAcp, ofClaude, ofCodex, ofCursor, totalsOfClaude, turnOfClaude } from '../src/counts.mjs';

const OPUS = 'claude-opus-5-6',
  HAIKU = 'claude-haiku-5-5';
const claude = (input_tokens, cache_read_input_tokens, cache_creation_input_tokens, output_tokens) => ({
    input_tokens,
    cache_read_input_tokens,
    cache_creation_input_tokens,
    output_tokens,
  }),
  model = (inputTokens, cacheReadInputTokens, cacheCreationInputTokens, outputTokens, costUSD) => ({
    inputTokens,
    cacheReadInputTokens,
    cacheCreationInputTokens,
    outputTokens,
    costUSD,
    contextWindow: 200000,
  }),
  end = (usage, total_cost_usd, modelUsage) => ({ type: 'result', usage, total_cost_usd, modelUsage });
const turn = (m, was) => turnOfClaude({ used: ofClaude(m.usage), now: totalsOfClaude(m), was, model: OPUS });

test('Claude: the first turn of a conversation is all there is so far', () => {
  const m = end({ ...claude(10, 0, 500, 40), output_tokens_details: { thinking_tokens: 15 } }, 0.02, {
    [OPUS]: model(10, 0, 500, 40, 0.02),
  });
  assert.deepEqual(turn(m, null), { used: { in: 10, hit: 0, make: 500, out: 40, think: 15, cost: 0.02 }, helpers: [] });
});
test('Claude: totals that run on are not counted again, and what helpers used stands apart', () => {
  const one = end(claude(10, 0, 500, 40), 0.02, { [OPUS]: model(10, 0, 500, 40, 0.02) }),
    two = end(claude(5, 500, 60, 30), 0.05, {
      [OPUS]: model(15, 500, 560, 70, 0.03),
      [HAIKU]: model(900, 0, 0, 100, 0.02),
    }),
    got = turn(two, totalsOfClaude(one));
  assert.equal(got.used.in, 5);
  assert.equal(got.used.out, 30);
  assert.ok(Math.abs(got.used.cost - 0.03) < 1e-9);
  assert.deepEqual(got.helpers, [{ model: HAIKU, used: { in: 900, hit: 0, make: 0, out: 100 } }]);
});
test('Claude: helpers on the same model as the one who sent them', () => {
  const m = end(claude(10, 100, 0, 40), 0.1, { [OPUS]: model(210, 100, 0, 90, 0.1) });
  assert.deepEqual(turn(m, null).helpers, [{ model: OPUS, used: { in: 200, hit: 0, make: 0, out: 50 } }]);
});
test('Claude: taken up again without anybody knowing its totals, only the turn itself counts', () => {
  const m = end(claude(5, 500, 60, 30), 9.5, { [OPUS]: model(9015, 80500, 7560, 4070, 9.5) });
  assert.deepEqual(turn(m, undefined), { used: { in: 5, hit: 500, make: 60, out: 30 }, helpers: [] });
});
test('Claude: totals that began at 0 again are seen as that, and a lost part never becomes a helper', () => {
  const was = { cost: 9, by: { [OPUS]: { in: 9000, hit: 80000, make: 7000, out: 4000, cost: 9 } } };
  const anew = end(claude(5, 500, 60, 30), 0.04, { [OPUS]: model(5, 500, 60, 30, 0.04) });
  assert.equal(turn(anew, was).used.cost, 0.04);
  assert.equal(turn(anew, undefined).used.cost, 0.04);
  // It went on from totals older than the ones known here.
  const older = end(claude(500, 500, 60, 300), 9.01, { [OPUS]: model(9001, 80001, 7001, 4001, 9.01) });
  assert.deepEqual(turn(older, was), { used: { in: 500, hit: 500, make: 60, out: 300 }, helpers: [] });
});
test('Claude: a crash reports zeros, and that is no report', () => {
  assert.deepEqual(turn(end(claude(0, 0, 0, 0), 0, {}), null), { used: null, helpers: [] });
  assert.equal(totalsOfClaude({}), null);
  assert.equal(ofClaude(undefined), null);
});

const codex = (inputTokens, cachedInputTokens, outputTokens, reasoningOutputTokens = 0, cacheWriteInputTokens = 0) => ({
  totalTokens: inputTokens + outputTokens,
  inputTokens,
  cachedInputTokens,
  cacheWriteInputTokens,
  outputTokens,
  reasoningOutputTokens,
});
test('Codex: the cached part is inside its input, the thinking inside its output', () => {
  assert.deepEqual(ofCodex(codex(1000, 800, 50, 20, 100)), { in: 100, hit: 800, make: 100, out: 50, think: 20 });
});
test('Codex: a total that runs on counts what is new, each thread for itself', () => {
  const t = new Totals();
  assert.equal(t.take('a', { total: codex(1000, 0, 50), last: codex(1000, 0, 50) }).in, 1000);
  assert.equal(t.take('a', { total: codex(1000, 0, 50), last: codex(1000, 0, 50) }), null, 'said twice');
  const next = t.take('a', { total: codex(2200, 900, 80), last: codex(1200, 900, 30) });
  assert.deepEqual([next.in, next.hit, next.out], [300, 900, 30]);
  assert.equal(t.take('kid', { total: codex(70, 0, 5), last: codex(70, 0, 5) }).in, 70);
  // First heard of in the middle: what was before belongs to other turns.
  assert.equal(t.take('old', { total: codex(90_000, 0, 5000), last: codex(400, 0, 9) }).in, 400);
});
test('Cursor and OpenCode: the turn itself, thinking added only where it stands beside the output', () => {
  assert.deepEqual(ofCursor({ inputTokens: 7, outputTokens: 3, cacheReadTokens: 90, cacheWriteTokens: 0 }), {
    in: 7,
    hit: 90,
    make: 0,
    out: 3,
  });
  const beside = { inputTokens: 100, outputTokens: 20, thoughtTokens: 30, cachedReadTokens: 50, totalTokens: 200 };
  assert.deepEqual(ofAcp(beside), { in: 100, hit: 50, out: 50, think: 30 });
  assert.equal(ofAcp({ ...beside, totalTokens: 170 }).out, 20);
  assert.equal(ofAcp(undefined), null);
  assert.equal(ofCursor({}), null);
});
test('what is not reported stays away from a sum, and never turns into 0', () => {
  assert.deepEqual(add({ in: 1 }, { in: 2, think: 3 }), { in: 3, think: 3 });
  assert.equal(add(null, null), null);
  assert.equal('think' in ofCodex({ inputTokens: 5, outputTokens: 1 }), false);
});

test('a report that makes no sense counts as not reported and never throws', () => {
  for (const x of [undefined, {}, { used: {}, now: {}, was: {} }, { used: {}, now: {} }])
    assert.deepEqual(turnOfClaude(x), { used: null, helpers: [] });
});

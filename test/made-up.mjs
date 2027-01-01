// Conversations as Claude Code and Codex write them down, made up for the tests.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { slug } from '../src/sessions.mjs';

export const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  stamp = s => new Date(Date.UTC(2026, 10, 3, 10, 0, s)).toISOString();
/** A conversation as Claude writes it. `more` is put on every line. */
export async function claudeFile(n, cwd, list, { home, entry = 'cli', folder = slug(cwd), more = {} } = {}) {
  let parent = null;
  const out = list.map((x, i) => {
    const line = {
      type: x.type ?? (x.user !== undefined ? 'user' : 'assistant'),
      uuid: x.uuid ?? `${n}-${i}`,
      parentUuid: x.parent !== undefined ? x.parent : parent,
      isSidechain: false,
      cwd,
      entrypoint: entry,
      sessionId: id(n),
      timestamp: stamp(i),
      ...(x.user !== undefined ? { message: { role: 'user', content: x.user } } : {}),
      ...(x.says !== undefined
        ? {
            message: {
              model: x.model ?? 'claude-opus-5-6',
              stop_reason: x.stop ?? 'end_turn',
              content: [{ type: 'text', text: x.says }],
            },
          }
        : {}),
      ...(x.uses ? { message: { model: 'claude-opus-5-6', stop_reason: 'tool_use', content: x.uses } } : {}),
      ...x.raw,
      ...more,
    };
    if (x.type !== 'ai-title') parent = line.uuid;
    return JSON.stringify(line);
  });
  const file = path.join(home, 'projects', folder, `${id(n)}.jsonl`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${out.join('\n')}\n`);
  return file;
}
export async function codexFile(n, cwd, list, { home, originator = 'codex_cli_rs', source = 'cli' } = {}) {
  const lines = [
      {
        type: 'session_meta',
        payload: {
          id: id(n),
          timestamp: stamp(0),
          cwd,
          originator,
          source,
          base_instructions: { text: 'x'.repeat(19_000) },
        },
      },
      {
        type: 'response_item',
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions' }] },
      },
      { type: 'turn_context', payload: { model: 'gpt-6-luna', cwd } },
      ...list,
    ].map((x, i) => JSON.stringify({ timestamp: stamp(i), ...x })),
    file = path.join(home, 'sessions/2026/11/03', `rollout-2026-11-03T10-00-00-${id(n)}.jsonl`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${lines.join('\n')}\n`);
  return file;
}
export const event = (type, more) => ({ type: 'event_msg', payload: { type, ...more } }),
  item = (type, more) => event('item_completed', { item: { type, ...more } });

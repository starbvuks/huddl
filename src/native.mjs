// What a model does with its own tools, the ones it has in its own app, told in the words of the desk: a command, a change to files, or some other tool.
import path from 'node:path';
export const READS =
  /^(read|glob|grep|ls|list|toolsearch|taskoutput|tasklist|taskget|todowrite|taskcreate|taskupdate|taskstop|skill|agent|task|lsp|monitor|listagents|sendmessage|waitformcpservers|readmcpresource\w*|listmcpresources\w*)$/i;
const WEB = /^(webfetch|websearch|fetch|search)$/i;
const DOES =
  /(^|_)(create|add|update|edit|write|send|reply|forward|post|publish|delete|remove|trash|move|rename|set|apply|run|exec|execute|call|start|stop|launch|kill|install|generate|make|upload|share|invite|schedule|submit|pay|buy|confirm|cancel|archive|connect|grant|approve|resolve|enqueue|speak|click|type|press|drag|invoke|batch|import|record|bash|write_\w+)(_|$)/i;
const LOOKS =
  /(^|_)(get|list|search|read|fetch|find|query|view|status|describe|lookup|recall|ask|guide|help|docs|show|count|resolve_library_id|health|capabilities|snapshot|deja|context)(_|$)/i;
// Things that reach other people, cost something or cannot be taken back.
/** @type {[RegExp, string][]} */
const OUT = [
  [/(^|_)(send|reply|forward|post|publish|share|invite|submit|comment)(_|$)/i, 'Reaches other people'],
  [/(^|_)(delete|remove|trash|archive|purge|undeploy|clear)(_|$)/i, 'Can delete things'],
  [/(^|_)(pay|buy|purchase|checkout|generate|gpu|rent)(_|$)/i, 'Can cost money or credits'],
  [/(^|_)(speech|speak|enqueue|live_)/i, 'Speaks out loud'],
];
const snake = s =>
  String(s)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .toLowerCase();
const plain = s =>
  s
    .replace(/^(claude[_ .]ai[_ ]|plugin[_:])/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
const json = v => {
  try {
    return typeof v === 'string' ? v : (JSON.stringify(v, null, 1) ?? '');
  } catch {
    return '';
  }
};
// A connection's tool, like Gmail's or Figma's. Looking is free, the rest is the user's to allow. null: nothing to ask.
export function other(server, name, args = {}, web = true) {
  const s = snake(name),
    title = `${server ? `${plain(server)}: ` : ''}${plain(s)}`,
    warn = OUT.filter(([r]) => r.test(s)).map(r => r[1]);
  if (/browseros|neo/i.test(server) && s === 'run') return { kind: 'browser', code: String(args.code ?? '') };
  if (/^cua/i.test(server) && !/^(get|list|check|health|parse|zoom|verify)/.test(s))
    return { kind: 'mac', action: s, args };
  if (!server && WEB.test(name) ? web : (!server && READS.test(name)) || (!DOES.test(s) && LOOKS.test(s))) return null;
  return { kind: 'tool', tool: `${server ? `${server}/` : ''}${name}`, title, detail: json(args), warn };
}
/* ---------- what was wrapped around a command ---------- */
// Codex hands over the whole line it starts, with the shell in front. What counts is what the shell is asked to do.
const WRAPPED = [
  /^\/bin\/(?:z|ba)?sh -l?c (['"])([\s\S]*)\1$/,
  /^(?:"[^"]*[\\/](?:powershell|pwsh)(?:\.exe)?"|'[^']*[\\/](?:powershell|pwsh)(?:\.exe)?'|(?:[^\s'"]*[\\/])?(?:powershell|pwsh)(?:\.exe)?)(?:\s+-(?:NoLogo|NoProfile|NonInteractive|ExecutionPolicy\s+\w+))*\s+-c(?:ommand)?\s+(['"])([\s\S]*)\1$/i,
];
export function unwrapped(line) {
  for (const r of WRAPPED) {
    const [, q, c] = line.match(r) ?? [];
    if (q) return q === "'" ? c.replaceAll(`'"'"'`, "'").replaceAll("'\\''", "'") : c.replaceAll('\\"', '"');
  }
  return line;
}
// Claude: the name and input of a tool. On Windows it has PowerShell next to Bash, or instead of it.
export function fromClaude(name, input = {}, web = true) {
  if (name === 'Bash' || name === 'PowerShell') return { kind: 'run', command: input.command, why: input.description };
  if (name === 'Write')
    return { kind: 'file', changes: [{ path: input.file_path, next: String(input.content ?? '') }] };
  if (name === 'Edit' || name === 'MultiEdit')
    return { kind: 'file', changes: [{ path: input.file_path, edits: input.edits ?? [input] }] };
  if (name === 'NotebookEdit')
    return {
      kind: 'file',
      changes: [
        {
          path: input.notebook_path,
          diff: String(input.new_source ?? '')
            .split('\n')
            .map(l => `+${l}`)
            .join('\n'),
        },
      ],
    };
  const m = name.match(/^mcp__(.+?)__(.+)$/);
  return other(m ? m[1] : '', m ? m[2] : name, input, web);
}
// Codex: an approval, with what its item said before it.
export function fromCodex(method, p, item, web = true) {
  if (/commandExecution/.test(method))
    return {
      kind: 'run',
      command: unwrapped(String(p.command ?? item?.command ?? '')),
      cwd: p.cwd,
      why: p.reason,
    };
  if (/fileChange/.test(method))
    return {
      kind: 'file',
      why: p.reason,
      changes: (item?.changes ?? []).map(c => ({
        path: c.path,
        to: c.kind?.move_path,
        gone: c.kind?.type === 'delete',
        diff:
          c.kind?.type === 'add'
            ? c.diff
                .replace(/\n$/, '')
                .split('\n')
                .map(l => `+${l}`)
                .join('\n')
            : c.kind?.type === 'delete'
              ? c.diff
                  .replace(/\n$/, '')
                  .split('\n')
                  .map(l => `-${l}`)
                  .join('\n')
              : c.diff,
      })),
    };
  if (/permissions/.test(method))
    return {
      kind: 'tool',
      tool: 'permissions',
      title: 'more access than its sandbox gives',
      detail: json(p.permissions),
      why: p.reason,
      warn: ['Steps outside its sandbox'],
    };
  const m = p._meta ?? {},
    name = m.tool_name ?? m.tool ?? String(p.message ?? '').match(/tool "([^"]+)"/)?.[1] ?? 'use';
  return other(p.serverName ?? '', name, m.tool_params ?? m.tool_params_display ?? p.message ?? {}, web);
}
// Codex asks for a tool of a connection under a number of its own, and says how it went under another. They belong together when the connection and what it was given are the same.
const sorted = x =>
  x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(
        Object.keys(x)
          .sort()
          .map(k => [k, sorted(x[k])]),
      )
    : x;
export const alike = x => JSON.stringify(sorted(x) ?? null);
/** Takes out of `asked` what this finished call was asked as, and answers its key. */
export function askedAs(asked, item) {
  if (item.type !== 'mcpToolCall') return null;
  const its = asked.filter(a => a.server === item.server),
    hit = its.find(a => a.with === alike(item.arguments)) ?? (its.length === 1 ? its[0] : null);
  if (hit) asked.splice(asked.indexOf(hit), 1);
  return hit?.key ?? null;
}
// Kimi, Cursor and OpenCode: what the request says, on top of what the tool call said so far.
export function fromAcp(c, web = true) {
  let raw = c.rawInput ?? {};
  if (!Object.keys(raw).length)
    for (const x of c.content ?? [])
      try {
        const v = JSON.parse(x.content?.text ?? '');
        if (v && typeof v === 'object') raw = v;
      } catch {}
  const title = String(c.title ?? '').replace(/^`|`$/g, ''),
    diffs = (c.content ?? []).filter(x => x.type === 'diff'),
    command = raw.command ?? (c.kind === 'execute' ? title.replace(/^Running:\s*/, '') : null);
  if (diffs.length) return { kind: 'file', changes: diffs.map(d => ({ path: d.path, next: d.newText ?? '' })) };
  if (c.kind === 'edit' || (/^(write|edit|strreplace)/i.test(title) && (raw.path ?? raw.file_path))) {
    const file = raw.path ?? raw.file_path ?? raw.filePath ?? c.locations?.[0]?.path;
    if (file)
      return {
        kind: 'file',
        changes: [
          {
            path: file,
            ...(typeof raw.content === 'string'
              ? { next: raw.content }
              : raw.old_string !== undefined || raw.oldString !== undefined
                ? {
                    edits: [
                      {
                        old_string: raw.old_string ?? raw.oldString,
                        new_string: raw.new_string ?? raw.newString,
                        replace_all: raw.replace_all ?? raw.replaceAll,
                      },
                    ],
                  }
                : { diff: json(raw) }),
          },
        ],
      };
  }
  if (raw.command || (c.kind === 'execute' && !/^mcp|__/.test(title)))
    return { kind: 'run', command: String(command), cwd: raw.cwd ?? raw.directory, why: raw.description };
  if (['read', 'search', 'think'].includes(c.kind) || (c.kind === 'fetch' && web)) return null;
  const m = title.match(/^(?:mcp__)?([\w.-]+?)(?:__|: |\/)([\w.-]+)/);
  return other(m?.[1] ?? '', m?.[2] ?? c.name ?? title, raw, web);
}
/* ---------- line ends ---------- */
// Git for Windows gives most files the line ends of Windows, and models write those of everybody else.
export const plainEnds = s => s.replaceAll('\r\n', '\n');
/** A text with the line ends the other one has. */
export const endsLike = (text, was) =>
  !text.includes('\r\n') && (was.match(/\r\n/g)?.length ?? 0) * 2 > (was.match(/\n/g)?.length ?? 0)
    ? text.replaceAll('\n', '\r\n')
    : text;

// The text after a set of edits, or null when they do not fit the file.
export function edited(was, edits) {
  let s = was;
  for (const e of edits) {
    let a = String(e.old_string ?? ''),
      b = String(e.new_string ?? '');
    if (a && !s.includes(a)) {
      a = endsLike(a, s);
      b = endsLike(b, s);
    }
    if (!a) {
      if (s) return null;
      s = b;
      continue;
    }
    if (!s.includes(a)) return null;
    s = e.replace_all ? s.replaceAll(a, () => b) : s.replace(a, () => b);
  }
  return s;
}
export const inside = (file, dir) => !!dir && (file === dir || file.startsWith(dir + path.sep));

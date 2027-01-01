// What Huddl adds to Pi for the time it sits in a room. Pi loads this file itself (pi -e).
// Pi runs commands and changes files without a question. With this it asks first, and the answer comes from the room. It also gets the room's own tools.
const LOOKS = new Set(['read', 'grep', 'find', 'ls', 'tool_search', 'list_mcp_resources', 'read_mcp_resource']);
const door = process.env.HUDDL_DOOR ?? '';
delete process.env.HUDDL_DOOR; // nothing Pi starts has any use for it
let n = 0;
const room = async (method, params, signal) => {
  const r = await fetch(door, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }),
    signal,
  });
  const m = await r.json();
  if (m.error) throw new Error(m.error.message);
  return m.result;
};
export default function huddl(pi) {
  pi.on('tool_call', async (e, ctx) => {
    if (LOOKS.has(e.toolName) || e.toolName.startsWith('room_')) return undefined;
    const yes = await ctx.ui
      .confirm('huddl:tool', JSON.stringify({ id: e.toolCallId, tool: e.toolName, input: e.input }))
      .catch(() => false);
    return yes ? undefined : { block: true, reason: 'That was not allowed here. Carry on without it.' };
  });
  if (!/^http:\/\/127\.0\.0\.1:\d+\/desk\/[\w-]+$/.test(door)) return;
  pi.on('session_start', async () => {
    const { tools = [] } = await room('tools/list', {}).catch(() => ({}));
    for (const t of tools)
      pi.registerTool({
        name: `room_${t.name}`,
        label: t.name,
        description: t.description ?? t.name,
        parameters: t.inputSchema ?? { type: 'object', properties: {} },
        async execute(_id, args, signal) {
          const r = await room('tools/call', { name: t.name, arguments: args ?? {} }, signal);
          const content = (r.content ?? []).filter(c => c?.type === 'text' || c?.type === 'image');
          if (r.isError) throw new Error(content.map(c => c.text ?? '').join('\n') || 'That did not work');
          return { content, details: {} };
        },
      });
  });
}

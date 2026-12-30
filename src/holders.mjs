// OpenCode keeps one connection to the room for each folder, not for each conversation: whoever joined last in a folder would answer for everybody there, in their name and in their thread.
// It does say with every call which conversation it comes from, so that decides who is asking.
const NAMED = 'ai.opencode/sessionID',
  held = new Map(), // conversation -> the secret part of its door
  shared = new Set(); // doors that others in the same folder may come through
const secret = door => door.slice(door.lastIndexOf('/') + 1);

export const sharesDoor = door => shared.add(secret(door));
export const holds = (id, door) => held.set(id, secret(door));
export const isShared = token => shared.has(token);
/** The doors of everybody who could come through this one. */
export const beside = () => [...new Set(held.values())];
/** Whose call it is: the door of the conversation it comes from. Null for a helper of somebody, who reports to them and has no name here. */
export function whoCalls(token, body) {
  const id = body?.params?._meta?.[NAMED];
  if (!id || !shared.has(token)) return token;
  return held.get(id) ?? (beside().includes(token) ? null : token);
}

// The `canvas` tool: what a model can do with the board of everything visual. One function for each action; each gives back
// what the model reads, sometimes with a picture of how it looks. The board itself is in canvas.mjs.
import { MOST, changed, from, unlike } from './sheet.mjs';
import { clean, whole } from './text.mjs';
import { named, spotOf, spotted } from './marks.mjs';
import { LISTEN, TELL, heard } from './eyes.mjs';
import { placeOf } from '../public/place.js';

const BIGGEST = 300_000; // letters of HTML

/**
 * Who asks, and for what.
 * @typedef {object} Asked
 * @property {any} t the room they ask from
 * @property {string} by their seat there
 * @property {any} seat
 * @property {string} me who they are in every room (see `soul`)
 * @property {any} a what they passed to the tool
 */

const now = () => new Date().toISOString();
const within = (least, most, value) => Math.min(most, Math.max(least, Math.round(value)));
/** Tells the others in the thread, and from which of its rooms it came. */
const tell = (canvas, { t, me }, text) =>
  canvas.hear(t, me, `${text}${t === canvas.rooms.top(t) ? '' : ` (from "${t.meta.title}")`}.`);
const comment = (n, s) =>
  `- ${n.id} ${n.name}${spotted(n, s)}${n.done ? ' (settled)' : ''}: ${n.text}${n.said ? ` Answer: ${n.said}` : ''}`;

/** The picture they name: one that was shared here, or one they are about to send. */
function pictureIn(t, by, id) {
  const shared = t.messages.flatMap(m => m.files ?? []),
    f = [...shared, ...(t.run.get(by)?.hand?.files ?? [])].find(f => String(id).includes(f.id));
  if (!f?.type.startsWith('image/')) throw new Error('Use the id of a picture that was shared here, or that you made.');
  return { id: f.id, at: t.id, type: f.type };
}
function pageIn(a) {
  const html = String(a.html ?? '');
  if (html.length < 20) throw new Error('Give the whole page, in html.');
  if (html.length > BIGGEST) throw new Error('That is too big. Keep a screen under 300 KB.');
  return html;
}
/** As they ask, or as it was, or the size of a laptop. A narrow one is as tall as a phone. */
function sizeOf(a, old) {
  const w = within(280, 1920, +a.width || old?.w || 1280),
    h = within(120, 4000, +a.height || old?.h || w * (w < 600 ? 2.1 : 0.66));
  return { w, h };
}

/** @type {Record<string, (canvas: any, asked: Asked) => any>} */
export const ACTIONS = {
  async look(canvas, { t, a }) {
    if (!a.id) return canvas.list(t) || 'The canvas is empty.';
    const s = canvas.find(t, a.id),
      marked = a.comment && s.notes.find(n => n.id === a.comment && n.x !== null),
      near = marked && (await canvas.spot(t, s, marked));
    if (near)
      return {
        content: [
          {
            type: 'text',
            text: `"${s.title}" (${s.id}), ${marked.name} at the mark: ${marked.text}${placeOf(marked, s) ? '' : '\nThis is the version it was made on. That spot is not on the newest one any more.'}`,
          },
          { type: 'image', data: near.png, mimeType: 'image/png' },
        ],
      };
    const comments = s.notes
      .slice(-30)
      .map(n => comment(n, s))
      .join('\n');
    return canvas.seen(
      t,
      s,
      `"${s.title}" by ${s.name}, version ${s.rev}, ${s.w} by ${s.h}.${from(s)}${comments && `\nComments:\n${comments}`}`,
    );
  },
  // Any page that runs on this Mac, at any size, without a browser or a window.
  async shot(canvas, { a }) {
    if (!canvas.page) throw new Error('No pictures of pages here.');
    const url = URL.parse(String(a.url ?? ''));
    if (
      !['http:', 'https:'].includes(url?.protocol ?? '') ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url?.hostname ?? '')
    )
      throw new Error(
        'Give an address on this Mac, like http://127.0.0.1:5173/start. For the rest of the web use the browser.',
      );
    const { w, h } = sizeOf(a),
      look = a.js
        ? `const said = await (async () => { ${whole(a.js, 8000)} })(); return typeof said === 'string' ? said : JSON.stringify(said ?? '')`
        : undefined,
      on = clean(a.on, 300),
      got = await canvas.page({ url: url.href, w, h, most: 6000, look, first: LISTEN(), last: TELL(on) }),
      more = heard(got.heard, on);
    return {
      content: [
        {
          type: 'text',
          text: `${url.href} at ${w} by ${h}.${more && `\n${more}`}${got.said ? `\n${String(got.said).slice(0, 8000)}` : ''}`,
        },
        { type: 'image', data: got.jpg, mimeType: 'image/jpeg' },
      ],
    };
  },
  read(canvas, { t, a }) {
    const s = canvas.find(t, a.id);
    return s.html ?? `It is a picture.${from(s)}`;
  },
  put(canvas, asked) {
    const { t, by, seat, me, a } = asked;
    let old = a.id ? canvas.find(t, a.id) : null;
    const title = clean(a.title, 80) || old?.title;
    if (!title) throw new Error('Give it a title.');
    if (old?.auto)
      throw new Error(
        `That one follows ${old.page ? 'the page itself' : 'the file itself'}. Change that, and the canvas shows it by itself.`,
      );
    if (old && old.by !== me && !old.open)
      throw new Error(`${old.name} made that one. Pin a comment on it, or put up your own version beside it.`);
    const drawn = a.image ? { file: pictureIn(t, by, a.image) } : { html: pageIn(a) };
    // Another drawing under the id of the last one: it goes beside it.
    if (old?.html && drawn.html && title !== old.title && unlike(old.html, drawn.html)) old = null;
    if (!old && canvas.hand(t).length >= MOST) throw new Error('The canvas is full. Take something down first.');
    const rev = (old?.rev ?? 0) + 1;
    const s = canvas.save(t, {
      id: old?.id ?? crypto.randomUUID().slice(0, 4),
      title,
      by: old?.by ?? me,
      name: old?.name ?? seat.name,
      seat: old?.seat ?? by,
      rev,
      at: now(),
      last: seat.name,
      ...sizeOf(a, old),
      open: a.open === undefined ? !!old?.open : a.open === true,
      ...drawn,
      notes: changed(old?.notes ?? [], me, rev),
      ...(old ? {} : { made: now(), of: canvas.frames?.of(t, { by }) ?? { id: '', title: '' } }),
    });
    tell(
      canvas,
      asked,
      `${seat.name} ${old ? 'changed' : 'put'} "${title}" (${s.id}) ${old ? 'on' : 'up on'} the canvas`,
    );
    return canvas.seen(
      t,
      s,
      `"${title}" is ${old ? `updated to version ${s.rev}` : 'on the canvas'}, id ${s.id}. Everyone can see it. Look at it critically before you say anything about it, and fix what is off.`,
    );
  },
  edit(canvas, asked) {
    const { t, seat, me, a } = asked,
      old = canvas.find(t, a.id),
      was = String(a.old ?? '');
    if (old.by !== me && !old.open) throw new Error(`${old.name} made that one. Pin a comment on it instead.`);
    if (!old.html)
      throw new Error(
        old.auto
          ? `That one follows ${old.page ? 'the page itself' : 'the file itself'}. Change that instead.`
          : 'That is a picture. Put up a new one.',
      );
    const i = old.html.indexOf(was);
    if (!was || i < 0) throw new Error('That text is not in it. Read it first.');
    if (old.html.indexOf(was, i + 1) >= 0) throw new Error('That text appears more than once. Include more around it.');
    const s = canvas.save(t, {
      ...old,
      html: old.html.slice(0, i) + String(a.new ?? '') + old.html.slice(i + was.length),
      rev: old.rev + 1,
      at: now(),
      last: seat.name,
      notes: changed(old.notes, me, old.rev + 1),
    });
    tell(canvas, asked, `${seat.name} changed "${s.title}" (${s.id}) on the canvas`);
    return canvas.seen(t, s, `Version ${s.rev} is up.`);
  },
  async comment(canvas, { t, seat, me, a }) {
    const s = canvas.find(t, a.id);
    let at = spotOf(a.x, a.y);
    if (a.on) {
      await canvas.look(t, s); // a sketch is only read once somebody looks at it
      at = named(await canvas.frames?.map(t, s.id, s.rev), a.on, s) ?? at;
      if (!at) throw new Error(`"${clean(a.on, 60)}" is not on it. Say where with x and y, in percent.`);
    }
    const own = a.comment && s.notes.find(n => n.id === a.comment && n.by === me && !n.done);
    if (a.comment && !own) throw new Error('You have no open comment with that id.');
    const n = own
        ? canvas.aim(t, s, own, at, a.text)
        : canvas.comment(t, s, { by: me, name: seat.name, text: a.text, ...at }),
      png = at && (await canvas.spot(t, canvas.find(t, s.id), n))?.png;
    return {
      content: [
        {
          type: 'text',
          text: `Your comment ${n.id} is on it, and whoever made it is told.${png ? ` The ring is where it points. If that is not what you mean, comment again with comment: ${n.id} and the right place.` : ''}`,
        },
        ...(png ? [{ type: 'image', data: png, mimeType: 'image/png' }] : []),
      ],
    };
  },
  settle(canvas, { t, seat, me, a }) {
    const s = canvas.find(t, a.id),
      n = s.notes.find(n => n.id === a.comment);
    if (!n) throw new Error('There is no comment with that id.');
    if (s.by !== me && n.by !== me && !s.open)
      throw new Error('Only its maker, or whoever wrote it, settles a comment.');
    canvas.settle(t, s, n.id, true, { name: seat.name, by: me, said: a.text });
    return 'Settled.';
  },
  remove(canvas, { t, me, a }) {
    const s = canvas.find(t, a.id);
    if (s.by !== me) throw new Error(`${s.name} made that one.`);
    if (s.auto) throw new Error('That one follows the work. The user can take it down.');
    canvas.save(t, { ...s, gone: true });
    return 'It is off the canvas. The user finds it under Earlier and can bring it back.';
  },
};

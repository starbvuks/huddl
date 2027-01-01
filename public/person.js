// The card of one person in the room: their name, colour, picture, model and role. The same card adds someone new.
import {
  EFFORT,
  S,
  api,
  askFile,
  brings,
  esc,
  face,
  mark,
  modelName,
  note,
  placePop,
  seat,
  show,
  shut,
  ui,
} from './core.js';
import { tones, wireTones } from './hues.js';
import { nextTone, paint } from './tones.js';
import { iceItems, iceMenu, iceTip } from './ice.js';
import { signOf } from './icons.js';
import { ROLES, roleName, roleOf } from './roles.js';
import { NAMES } from './usage.js';

let open, // opens a thread, from app.js
  accounts; // opens the page where AI accounts are connected
export function startPerson(app) {
  ({ open, accounts } = app);
}

/* ---------- what the card looks like ---------- */
const toggle = (name, on) =>
  `<b class="grow">${name}</b><button class="switch" role="switch" aria-checked="${on}" data-x="fast" aria-label="${name}"><i class="sw"></i></button>`;
const iconButton = (act, tip, icon) =>
  `<button class="ib" data-x="${act}" data-tip="${tip}" aria-label="${tip}">${icon}</button>`;
/** The frame. What depends on the model and the role is filled in by draw() and drawRoles(). */
function frameOf(person, color) {
  const onIce = person && (person.ice ? esc(iceTip(person)) : 'Put on ice'),
    toRemove = person ? iconButton('remove', 'Remove from the room', ui['user-minus']) : '',
    toIce = person && iceItems(person).length ? iconButton('ice', onIce, ui.snowflake) : '';
  return [
    '<div class="idline"><span class="face big"></span>',
    '<input id="sName" maxlength="24" autocomplete="off" aria-label="Name" placeholder="Name">',
    person ? '<button class="btn sm" data-x="photo">Picture</button>' : '',
    '</div>',
    tones(color),
    '<div class="chooser"><div class="rail" role="group" aria-label="Provider"></div>',
    `<div class="models"><label class="find">${ui.search}<input id="sFind" placeholder="Search models" autocomplete="off" aria-label="Search models"></label>`,
    '<div class="mlist scroll"></div></div></div>',
    '<p class="over quiet" hidden></p>',
    '<div class="srow eff"></div><div class="srow fast"></div>',
    `<button class="srow rolerow" data-x="roles" aria-expanded="false"><b>Role</b><span class="grow"></span><span class="cut"></span>${ui['chevron-down']}</button>`,
    '<div class="roles" hidden><div class="rlist scroll" role="radiogroup" aria-label="Role"></div>',
    '<textarea id="sRole" class="field" rows="2" maxlength="400" placeholder="Or say it in your own words" aria-label="Role in your own words"></textarea></div>',
    !person && brings()
      ? `<button class="srow oldJoin" data-x="old"><b>Bring in a conversation</b><span class="grow"></span><span class="cut">With whoever had it</span>${ui['chevron-right']}</button>`
      : '',
    `<div class="ends">${toRemove}${toIce}<span class="grow"></span><button class="btn" data-x="cancel">Cancel</button>`,
    `<button class="btn main" data-x="save">${person ? 'Save' : 'Add'}</button></div>`,
  ].join('');
}
// Only what is connected here, and one way to connect another. Whoever is in the room keeps theirs, also when it was signed out.
const railOf = s => {
  const here = S.catalog ?? [];
  return !s.provider || !S.catalog || here.some(p => p.id === s.provider)
    ? here
    : [...here, { id: s.provider, name: NAMES[s.provider] ?? s.provider }];
};
const providersOf = s =>
  railOf(s)
    .map(
      p =>
        `<button class="ib" data-p="${p.id}" aria-pressed="${p.id === s.provider}" data-tip="${esc(p.name)}" aria-label="${esc(p.name)}">${signOf(p)}</button>`,
    )
    .join('') + iconButton('connect', 'Connect another', ui.plus);
const modelsOf = (s, provider, query) =>
  (provider?.models ?? [])
    .filter(m => `${m.name} ${m.id}`.toLowerCase().includes(query))
    .map(
      x =>
        `<button class="opt" data-m="${esc(x.id)}" aria-checked="${x.id === s.model}">${mark({ provider: s.provider, model: x.id })}<span class="grow cut">${esc(x.name.split(' / ').pop())}</span>${x.id === s.model ? `<span class="tick">${ui.check}</span>` : ''}</button>`,
    )
    .join('') ||
  (S.catalog && !provider
    ? `<div class="unlinked"><p class="quiet">${s.provider ? `${esc(NAMES[s.provider] ?? 'This provider')} is not connected on this computer.` : 'No AI account is connected yet.'}</p><button class="btn sm" data-x="connect">Connect</button></div>`
    : `<p class="quiet pad">${esc(provider?.error ?? (S.catalog ? 'No models match' : 'Loading models'))}</p>`);
const effortsOf = (s, efforts) => {
  const picks = efforts.map(
    e => `<button data-e="${esc(e)}" aria-pressed="${e === s.effort}">${esc(EFFORT[e] ?? e)}</button>`,
  );
  return `<b>Reasoning</b><span class="grow"></span><div class="seg">${picks.join('')}</div>${s.provider === 'cursor' && S.cur?.hands ? '<small class="eff-note">While the models may act on this Mac, Cursor picks the reasoning and speed itself: usually high and fast.</small>' : ''}`;
};
/** The roles there are, and who already plays each, so a team does not end up with three of the same. */
function rolesOf(s) {
  const row = (text, title, line, who = '') =>
      `<button class="opt two" role="radio" data-role="${esc(text)}" aria-checked="${(s.role ?? '') === text}"><span class="grow"><b class="cut">${esc(title)}</b><small class="cut">${esc(line)}</small></span>${who}<span class="tick">${(s.role ?? '') === text ? ui.check : ''}</span></button>`,
    playing = title =>
      S.cur.seats
        .filter(q => q.id !== s.id && (q.role || q.part) && roleName(q.role || q.part) === title)
        .map(q => face(q, 'tiny'))
        .join(''),
    theirs = s.part && !s.role ? `Right now: ${s.part}` : 'Sees what the team is missing and takes that place',
    groups = ROLES.map(
      g =>
        `<div class="cap">${g.name}</div>${g.roles.map(r => row(r.text, r.title, r.line, playing(r.title))).join('')}`,
    );
  return row('', 'They decide', theirs) + groups.join('');
}

/* ---------- who they start as ---------- */
// A provider that is not in the room yet, of those that are connected here.
function someoneNew() {
  const here = (S.catalog ?? []).filter(p => p.models.length),
    p = here.find(p => !S.cur.seats.some(q => q.provider === p.id)) ?? here[0],
    m = p && firstOf(p.models);
  return {
    id: `s${Date.now().toString(36)}`,
    name: '',
    provider: p?.id ?? '',
    model: m?.id ?? '',
    effort: m?.effort ?? '',
    color: nextTone(S.cur.seats, p?.id),
  };
}
function someoneHere(id) {
  const s = structuredClone(seat(id));
  s.color ??= S.cur.seats.findIndex(q => q.id === id);
  return s;
}
// Picked first where the app's own list begins with something else.
const FIRST = ['kimi-code/k3.1-pro-highspeed', 'grok-4.7'];
const firstOf = models =>
  models.find(m => FIRST.includes(m.id)) ?? models.find(m => !/retiring/i.test(m.name)) ?? models[0];
// Some lists say more than the name, in brackets.
const plainName = s => (modelName(s.provider, s.model) ?? '').replace(/\s*\(.*$/, '');
/** The name of their model, with a number when somebody has it already. */
function freeName(s) {
  const base = plainName(s) || 'Guest',
    used = S.cur.seats.map(q => q.name.toLowerCase());
  let name = base;
  for (let i = 2; used.includes(name.toLowerCase()); i++) name = `${base} ${i}`;
  return name.replace('@', '').slice(0, 24);
}

/** Opens the card at a button: for somebody in the room, or without an id for someone new. */
export function editSeat(at, id) {
  const s = id ? someoneHere(id) : someoneNew(),
    lazy = {}; // what a model's own app says about its efforts, asked for when it is picked
  let query = '',
    named = !!id && s.name !== plainName(s),
    dyed = !!id;
  const before = { ...s };
  const box = show(at, frameOf(id && seat(id), s.color), { cls: 'edit' });
  if (!box) return;
  const part = c => box.querySelector(c),
    provider = () => S.catalog?.find(p => p.id === s.provider),
    model = () => provider()?.models.find(m => m.id === s.model),
    efforts = () => lazy[s.model]?.efforts ?? model()?.efforts ?? [],
    showPicked = list => part(`${list} [aria-checked=true]`)?.scrollIntoView({ block: 'nearest' });

  const suggest = () => {
    if (!named) s.name = part('#sName').value = freeName(s);
  };
  // Not every model has every effort, or the fast way.
  const fix = () => {
    if (!efforts().includes(s.effort)) s.effort = lazy[s.model]?.effort || model()?.effort || '';
    if (!model()?.fast) s.fast = false;
  };
  const draw = () => {
    const portrait = part('.face');
    portrait.style.setProperty('--c', paint(s.color));
    portrait.innerHTML = mark(s);
    portrait.classList.toggle('photo', !!s.image);
    part('.rail').innerHTML = providersOf(s);
    part('.mlist').innerHTML = modelsOf(s, provider(), query);
    part('.eff').hidden = !efforts().length;
    part('.eff').innerHTML = effortsOf(s, efforts());
    part('.over').hidden = !id || s.provider === before.provider;
    part('.over').textContent =
      `Same person, same jobs. ${modelName(before.provider, before.model)} writes down where it was and what it knows, and nobody else is interrupted. It remembers its place, so you can change back.`;
    part('[data-x=save]').disabled = !id && !s.model;
    part('.fast').hidden = !model()?.fast;
    part('.fast').innerHTML = toggle('Faster replies', !!s.fast);
  };
  const drawRoles = () => {
    const list = part('.rlist'),
      y = list.scrollTop;
    list.innerHTML = rolesOf(s);
    list.scrollTop = y;
    const own = s.role?.trim() && roleName(s.role);
    part('.rolerow .cut').textContent = own || (s.part ? `They decide: ${roleName(s.part)}` : 'They decide');
  };
  const askEfforts = async () => {
    const key = s.model;
    if (!model()?.lazy || lazy[key]) return;
    lazy[key] = await api(`efforts?provider=${s.provider}&model=${encodeURIComponent(key)}`).catch(() => ({
      efforts: [],
    }));
    if (!box.isConnected || s.model !== key) return;
    fix();
    draw();
  };
  const choose = id => {
    s.model = id;
    fix();
    suggest();
    draw();
    askEfforts();
  };
  const chooseProvider = id => {
    s.provider = id;
    if (!dyed) {
      s.color = nextTone(S.cur.seats, id);
      part('.tones').outerHTML = tones(s.color);
    }
    query = part('#sFind').value = '';
    choose(firstOf(provider()?.models ?? [])?.id ?? (id === before?.provider ? before.model : ''));
  };
  const save = async () => {
    if (!s.name.trim()) return part('#sName').focus();
    const thread = S.cur.id,
      seats = id ? S.cur.seats.map(q => (q.id === id ? s : q)) : [...S.cur.seats, s];
    try {
      await api(`threads/${thread}`, { seats });
      shut();
      await open(thread, true);
      if (!id) note(`${s.name} joined the room`);
      else if (before.provider === s.provider && before.model !== s.model)
        note(`${s.name} is now ${modelName(s.provider, s.model)}`);
    } catch (e) {
      note(e.message);
    }
  };
  const press = {
    photo: () => (s.image || s.mark ? wear(s, '') : photo(s)),
    fast: () => {
      s.fast = !s.fast;
      draw();
    },
    cancel: shut,
    connect: () => {
      shut();
      accounts();
    },
    roles: button => {
      const on = part('.roles').hidden;
      part('.roles').hidden = !on;
      box.classList.toggle('picking', on);
      button.setAttribute('aria-expanded', on);
      if (on) showPicked('.rlist');
      placePop(false, true);
    },
    remove: () => leave(s),
    ice: () => {
      shut();
      iceMenu(at, s.id);
    },
    old: () => {
      shut();
      document.dispatchEvent(new CustomEvent('bringin', { detail: at }));
    },
    save,
  };

  part('#sName').value = s.name;
  part('#sRole').value = roleOf(s.role) ? '' : (s.role ?? '');
  drawRoles();
  choose(s.model);
  placePop(false, true);
  showPicked('.mlist');

  part('#sName').oninput = e => {
    s.name = e.target.value;
    named = !!s.name;
  };
  part('#sName').onkeydown = part('#sRole').onkeydown = e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    save();
  };
  part('#sRole').oninput = e => {
    s.role = e.target.value;
    drawRoles();
  };
  part('#sFind').oninput = e => {
    query = e.target.value.trim().toLowerCase();
    draw();
  };
  wireTones(box, {
    seen: c => part('.face').style.setProperty('--c', c),
    chosen: c => {
      dyed = true;
      s.color = c;
      part('.face').style.setProperty('--c', paint(c));
    },
  });
  box.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const { p, m, e: effort, role, x } = button.dataset;
    if (p) return chooseProvider(p);
    else if (m) {
      const y = part('.mlist').scrollTop;
      choose(m);
      part('.mlist').scrollTop = y;
      return;
    } else if (effort) s.effort = effort;
    else if (role !== undefined) {
      s.role = role;
      part('#sRole').value = '';
      return drawRoles();
    } else return press[x]?.(button);
    draw();
  });
}

/* ---------- what else can be done with someone ---------- */
export async function leave(s) {
  const id = S.cur.id,
    seats = S.cur.seats.filter(q => q.id !== s.id);
  if (!seats.length) return note('Someone has to stay in the room.');
  shut();
  try {
    await api(`threads/${id}`, { seats });
    await open(id, true);
    note(`${s.name} left the room`);
  } catch (e) {
    note(e.message);
  }
}
// The user can hand someone a picture, or take their look off again. They can also choose one themselves.
const wear = async (s, image) => {
  const id = S.cur.id;
  shut();
  try {
    await api(`threads/${id}/face`, { seat: s.id, image });
    note(image ? `${s.name} has a new picture` : `${s.name} is back to the plain look`);
    await open(id, true);
  } catch (e) {
    note(e.message);
  }
};
function photo(s) {
  const id = S.cur.id;
  askFile(
    async f => {
      try {
        const r = await fetch(`/api/threads/${id}/upload`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-room-file', 'x-name': 'face.png' },
          body: f,
        });
        if (!r.ok) throw new Error(await r.text());
        await wear(s, (await r.json()).id);
      } catch (e) {
        note(e.message);
      }
    },
    { accept: 'image/*' },
  );
}

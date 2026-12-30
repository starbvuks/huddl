// Question cards in the conversation: tap, order, slide or type, and the whole room hears the answer.
import { S, $, esc, node, ui, act, setHtml, menu, face, nameOf, seat, list } from './core.js';
import { parseAsk, askBlocks, openAsks, already, told as said } from './asks.js';
const drafts = new Map(),
  locate = el => {
    const m = el.closest('.msg'),
      k = [...m.querySelectorAll('.part.ask')].indexOf(el);
    return { n: +m.dataset.n, k, key: `${S.cur.id}:${m.dataset.n}:${k}` };
  };
const answerTo = (n, k) => S.cur.messages.findLast(m => m.reply?.n === n && m.reply.values && (m.reply.k ?? 0) === k);
const draft = el => {
  const { key } = locate(el);
  if (!drafts.has(key))
    drafts.set(key, { v: el._qs.map(q => (q.type === 'many' ? [] : null)), other: {}, open: false });
  return drafts.get(key);
};
const full = (el, d) =>
  el._qs.map((q, i) => {
    const o = d.other[i]?.trim();
    return q.type === 'many' && o
      ? [...d.v[i], o]
      : q.type === 'one' && o
        ? o
        : q.type === 'rank' && !d.v[i] && el._qs.length === 1
          ? q.options
          : typeof d.v[i] === 'string'
            ? d.v[i].trim()
            : d.v[i];
  });
const ready = (el, d) => full(el, d).some((v, i) => said(el._qs[i], v));

function control(q, i, d) {
  const v = d.v[i],
    other = `<label class="choice other${d.other[i]?.trim() ? ' on' : ''}"><span class="mark">${ui.pencil}</span><input data-other="${i}" maxlength="600" placeholder="Something else" value="${esc(d.other[i] ?? '')}" autocomplete="off"></label>`;
  if (q.type === 'one' || q.type === 'many')
    return `<div class="choices${q.options.every(o => o.length < 17) ? ' short' : ''}" role="${q.type === 'one' ? 'radiogroup' : 'group'}">${q.options
      .map((o, j) => {
        const on = q.type === 'one' ? v === o && !d.other[i]?.trim() : v.includes(o);
        return `<button class="choice${on ? ' on' : ''}" data-pick="${i}" data-j="${j}" role="${q.type === 'one' ? 'radio' : 'checkbox'}" aria-checked="${on}"><span class="mark ${q.type}">${on ? ui.check : ''}</span><span class="grow">${esc(o)}</span></button>`;
      })
      .join('')}${other}</div>`;
  if (q.type === 'rank')
    return `<div class="choices ranks">${(v ?? q.options).map((o, j) => `<div class="choice" data-rank="${i}" data-j="${j}" tabindex="0" role="button" aria-label="${esc(o)}, place ${j + 1}. Use the arrow keys to move it."><span class="mark place">${j + 1}</span><span class="grow">${esc(o)}</span><span class="grab"></span></div>`).join('')}</div>`;
  if (q.type === 'scale') {
    const at = v ?? Math.round((q.min + q.max) / 2);
    return `<div class="slide${v === null ? ' idle' : ''}"><input type="range" min="${q.min}" max="${q.max}" value="${at}" data-scale="${i}" aria-label="${esc(q.q)}" style="--p:${(100 * (at - q.min)) / (q.max - q.min)}%"><output>${v ?? ''}</output><span>${esc(q.low || q.min)}</span><span>${esc(q.high || q.max)}</span></div>`;
  }
  return `<textarea class="field" data-text="${i}" rows="1" maxlength="4000" placeholder="${esc(q.hint || 'Write your answer')}">${esc(v ?? '')}</textarea>`;
}
// Who else wanted to know this, or who asks it now.
function too(n) {
  const m = S.cur.messages.find(m => m.n === n),
    l = [...new Set((m?.also ?? []).map(a => a.id))],
    now = m?.instead && S.cur.messages.find(x => x.n === m.instead);
  const f = id => (seat(id) ? face(seat(id), 'tiny') : '');
  return now
    ? `<div class="too">${f(now.from)}<span>${esc(nameOf(now.from))} asks you this now, in <button class="ref" data-do="goto" data-n="${now.n}">#${now.n}</button></span></div>`
    : l.length
      ? `<div class="too">${l.map(f).join('')}<span>${esc(list(l.map(nameOf)))} wanted to know this too</span></div>`
      : '';
}
export function drawAsk(el, live) {
  const { n, k } = locate(el);
  el._qs = parseAsk(el._src);
  const old = answerTo(n, k),
    d = live || !n ? null : draft(el);
  if (!d) return setHtml(el, `<div class="wait"><span class="shine">Writing you a question</span></div>`);
  if (old && !d.open)
    return setHtml(
      el,
      `<div class="answered">${el._qs
        .map((q, i) => {
          const v = said(q, old.reply.values[i]);
          return `<div class="q">${esc(q.q)}</div><div class="a">${v ? `${ui.check}<span>${esc(v)}</span>` : '<span class="quiet">Skipped</span>'}</div>`;
        })
        .join(
          '',
        )}<button class="ib sm" data-ask="change" data-tip="Change your answer" aria-label="Change your answer">${ui.pencil}</button></div>`,
    );
  const known = el._qs.map(q => (old ? '' : already(S.cur.messages, q, n))),
    left = known.filter(x => !x).length;
  if (!left)
    return setHtml(
      el,
      `<div class="answered">${el._qs.map((q, i) => `<div class="q">${esc(q.q)}</div><div class="a">${ui.check}<span>${esc(known[i])}</span></div>`).join('')}</div>`,
    );
  const tap = el._qs.length === 1 && el._qs[0].type === 'one' && !d.other[0]?.trim(); // one simple choice needs no Send button
  setHtml(
    el,
    `${el._qs.map((q, i) => (known[i] ? `<div class="question answered"><div class="q">${esc(q.q)}</div><div class="a">${ui.check}<span>${esc(known[i])}</span></div></div>` : `<div class="question"><div class="q">${esc(q.q)}${q.type === 'many' ? '<small>Pick any</small>' : q.type === 'rank' ? '<small>Drag into order</small>' : ''}</div>${control(q, i, d)}</div>`)).join('')}<div class="ends${tap ? ' tap' : ''}"><span class="grow"></span>${old ? '<button class="btn" data-ask="keep">Keep my answer</button>' : ''}<button class="btn main" data-ask="send" ${ready(el, d) ? '' : 'disabled'}>Send answer</button></div>${too(n)}`,
  );
}
const ASKS = ':is(#list, #quiz, #digest) .part.ask',
  repaint = el => {
    el._html = null;
    drawAsk(el);
  };
export const redrawAsks = () =>
  document.querySelectorAll(ASKS).forEach(el => {
    if (!el.contains(document.activeElement) || !document.activeElement.matches('input, textarea')) repaint(el);
  });
async function send(el) {
  const d = draft(el),
    { n, k } = locate(el);
  if (el._busy || !ready(el, d)) return;
  el._busy = true;
  const values = full(el, d),
    lines = el._qs.map((q, i) => [q.q, said(q, values[i])]).filter(l => l[1]);
  el.classList.add('sending');
  d.open = false;
  await act('say', {
    text: el._qs.length === 1 ? lines[0][1] : lines.map(l => `${l[0]} ${l[1]}`).join('\n'),
    reply: { n, k, values },
  });
  el._busy = false;
  el.classList.remove('sending');
  repaint(el);
}
const box = e => e.target.closest?.(ASKS),
  check = el => {
    const d = draft(el),
      b = el.querySelector('[data-ask=send]');
    if (b) b.disabled = !ready(el, d);
    el.querySelector('.ends')?.classList.toggle(
      'tap',
      el._qs.length === 1 && el._qs[0].type === 'one' && !d.other[0]?.trim(),
    );
  };
document.addEventListener('click', e => {
  const el = box(e);
  if (!el) return;
  const b = e.target.closest('button');
  if (!b) return;
  const d = draft(el),
    i = +b.dataset.pick;
  if (b.dataset.ask === 'send') return send(el);
  if (b.dataset.ask === 'keep') {
    d.open = false;
    return repaint(el);
  }
  if (b.dataset.ask === 'change') {
    const o = locate(el),
      v = answerTo(o.n, o.k).reply.values;
    d.v = el._qs.map((q, j) => v[j] ?? (q.type === 'many' ? [] : null));
    d.v = d.v.map((x, j) => {
      const q = el._qs[j];
      if (q.type === 'one' && x && !q.options.includes(x)) {
        d.other[j] = x;
        return null;
      }
      if (q.type === 'many') {
        const extra = x.filter(y => !q.options.includes(y));
        if (extra.length) d.other[j] = extra.join(', ');
        return x.filter(y => q.options.includes(y));
      }
      return x;
    });
    d.open = true;
    return repaint(el);
  }
  if (b.dataset.pick !== undefined) {
    const q = el._qs[i],
      o = q.options[+b.dataset.j];
    if (q.type === 'one') {
      d.other[i] = '';
      d.v[i] = o;
    } else d.v[i] = d.v[i].includes(o) ? d.v[i].filter(x => x !== o) : [...d.v[i], o];
    repaint(el);
    if (q.type === 'one' && el._qs.length === 1) return send(el);
    el.querySelector(`[data-pick="${i}"][data-j="${b.dataset.j}"]`)?.focus({ focusVisible: false });
  }
});
document.addEventListener('input', e => {
  const el = box(e);
  if (!el) return;
  const d = draft(el),
    t = e.target,
    s = t.dataset;
  if (s.other !== undefined) {
    d.other[s.other] = t.value;
    const on = !!t.value.trim();
    t.closest('.choice').classList.toggle('on', on);
    if (el._qs[s.other].type === 'one' && on) {
      d.v[s.other] = null;
      el.querySelectorAll(`[data-pick="${s.other}"].on`).forEach(b => {
        b.classList.remove('on');
        b.setAttribute('aria-checked', false);
        b.querySelector('.mark').innerHTML = '';
      });
    }
  }
  if (s.text !== undefined) {
    d.v[s.text] = t.value;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }
  if (s.scale !== undefined) {
    d.v[s.scale] = +t.value;
    t.style.setProperty('--p', `${(100 * (t.value - t.min)) / (t.max - t.min)}%`);
    t.parentNode.classList.remove('idle');
    t.nextElementSibling.textContent = t.value;
  }
  check(el);
});
const move = (el, i, from, to) => {
  const d = draft(el),
    l = [...(d.v[i] ?? el._qs[i].options)];
  if (to < 0 || to >= l.length || from === to) return false;
  l.splice(to, 0, ...l.splice(from, 1));
  d.v[i] = l;
  repaint(el);
  return true;
};
document.addEventListener('keydown', e => {
  const el = box(e);
  if (!el || e.isComposing) return;
  const s = e.target.dataset;
  if (s.rank !== undefined && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    const to = +s.j + (e.key === 'ArrowUp' ? -1 : 1);
    if (move(el, +s.rank, +s.j, to)) el.querySelector(`[data-rank="${s.rank}"][data-j="${to}"]`).focus();
  }
  if (e.key === 'Enter' && (s.other !== undefined || (s.text !== undefined && !e.shiftKey))) {
    e.preventDefault();
    if (el._qs.length === 1 || e.metaKey || e.ctrlKey) send(el);
  }
});
let drag = null; // ordering follows the pointer; a row moves as soon as it passes its neighbour
document.addEventListener('pointerdown', e => {
  const el = box(e),
    r = el && e.target.closest('[data-rank]');
  if (!r || e.button) return;
  e.preventDefault();
  drag = { el, i: +r.dataset.rank, j: +r.dataset.j };
  r.classList.add('held');
});
document.addEventListener('pointermove', e => {
  if (!drag) return;
  const rows = [...drag.el.querySelectorAll(`[data-rank="${drag.i}"]`)];
  let to = rows.findIndex(r => {
    const b = r.getBoundingClientRect();
    return e.clientY < b.bottom;
  });
  if (to < 0) to = rows.length - 1;
  if (to !== drag.j && move(drag.el, drag.i, drag.j, to)) {
    drag.j = to;
    check(drag.el);
  }
  drag.el.querySelector(`[data-rank="${drag.i}"][data-j="${drag.j}"]`)?.classList.add('held');
});
const drop = () => {
  drag?.el.querySelectorAll('.held').forEach(r => {
    r.classList.remove('held');
  });
  drag = null;
};
document.addEventListener('pointerup', drop);
document.addEventListener('pointercancel', drop);

/* ---------- above the composer: every question still waiting, one at a time ---------- */
// Writing about something else never takes these away. They go when they are answered or skipped.
let at = null,
  spot = 0,
  wide = false;
const begun = n =>
  [...drafts].some(
    ([k, d]) =>
      k.startsWith(`${S.cur.id}:${n}:`) &&
      (d.v.some(v => v !== null && v !== '' && String(v).length) || Object.values(d.other).some(o => o?.trim())),
  );
// A question that was taken back stays when an answer to it is already being written.
const gone = () => (S.cur.skipped ?? []).filter(n => !(S.cur.messages.find(m => m.n === n)?.instead && begun(n)));
const waiting = () => (!S.cur || S.cur.dm ? [] : openAsks(S.cur.messages, gone()).toReversed()),
  first = m => askBlocks(m.text)[0]?.[0]?.q ?? 'A question';
export const questionOpen = () => wide;
export function drawQuiz() {
  const box = $('quiz'),
    l = waiting();
  box.hidden = !l.length;
  if (!l.length) {
    at = null;
    wide = false;
    box._n = null;
    return box.replaceChildren();
  }
  let i = l.findIndex(m => m.n === at);
  if (i < 0) i = Math.min(at === null ? 0 : spot, l.length - 1);
  spot = i;
  const m = l[i];
  at = m.n;
  if (!box.firstChild)
    box.append(node('<div class="qz-head"></div>'), node('<div class="qz-body scroll" hidden></div>'));
  const s = seat(m.from),
    [head, body] = box.children,
    more = l.length > 1;
  box.classList.toggle('wide', wide);
  setHtml(
    head,
    `<button class="qz-line" data-do="quiz" aria-expanded="${wide}">${s ? face(s, 'tiny') : ui['circle-question-mark']}<b>${esc(nameOf(m.from))}</b><span class="cut grow">${wide ? 'asks you' : esc(first(m))}</span></button>${more ? `<span class="qz-turn"><button class="ib sm" data-do="quizTurn" data-by="-1" aria-label="Question before">${ui['chevron-left']}</button><button class="num" data-do="quizAll" data-tip="See all of them">${i + 1} of ${l.length}</button><button class="ib sm" data-do="quizTurn" data-by="1" aria-label="Next question">${ui['chevron-right']}</button></span>` : ''}${wide ? `<button class="ib sm" data-do="goto" data-n="${m.n}" data-tip="See it in the chat" aria-label="See it in the chat">${ui['message-circle']}</button>` : `<button class="btn sm" data-do="quiz">Answer</button>`}<button class="btn sm plain" data-do="quizSkip" data-n="${m.n}">Skip</button>`,
  );
  body.hidden = !wide;
  if (!wide) {
    box._n = null;
    return body.replaceChildren();
  }
  if (box._n === m.n) return;
  box._n = m.n;
  const el = node(`<div class="msg" data-n="${m.n}"></div>`);
  body.replaceChildren(el);
  for (const [, src] of m.text.matchAll(/```ask[^\n]*\n([\s\S]*?)(?:```|$)/g)) {
    const p = node('<div class="part ask"></div>');
    p._src = src;
    el.append(p);
    drawAsk(p, false);
  }
  body.scrollTop = 0;
}
const skip = ns => {
  S.cur.skipped = [...(S.cur.skipped ?? []), ...ns];
  drawQuiz();
  act('skip', { ns });
};
export const QUIZ = {
  quiz: () => {
    wide = !wide;
    drawQuiz();
    if (wide)
      $('quiz').querySelector('.qz-body :is(button, input, textarea, [tabindex])')?.focus({ focusVisible: false });
  },
  quizTurn: b => {
    const l = waiting(),
      i = l.findIndex(m => m.n === at);
    at = l[(i + +b.dataset.by + l.length) % l.length]?.n;
    drawQuiz();
  },
  quizAll: b =>
    menu(
      b,
      [
        { head: 'Waiting for you' },
        ...waiting().map(m => ({
          label: first(m).slice(0, 90),
          sub: nameOf(m.from),
          on: m.n === at,
          run: () => {
            at = m.n;
            wide = true;
            drawQuiz();
          },
        })),
        '-',
        { label: 'Skip all of them', icon: ui.x, run: () => skip(waiting().map(m => m.n)) },
      ],
      { up: true, end: true, cls: 'long' },
    ),
  quizSkip: b => skip([+b.dataset.n]),
};
export const toQuestion = n => {
  at = n;
  wide = true;
  drawQuiz();
};

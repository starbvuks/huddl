// The code view's editor: CodeMirror 6 and its merge view, both MIT.
import {
  EditorState,
  StateEffect,
  StateField,
  Compartment,
  Text,
  RangeSetBuilder,
  Transaction,
  Annotation,
} from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  Decoration,
  WidgetType,
  gutter,
  GutterMarker,
  lineNumbers,
  highlightSpecialChars,
  drawSelection,
  keymap,
  highlightActiveLine,
  highlightActiveLineGutter,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  runScopeHandlers,
} from '@codemirror/view';
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeAnyWord,
  completionKeymap,
} from '@codemirror/autocomplete';
import { setDiagnostics } from '@codemirror/lint';
import {
  HighlightStyle,
  syntaxHighlighting,
  StreamLanguage,
  bracketMatching,
  foldGutter,
  codeFolding,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from '@codemirror/language';
import {
  unifiedMergeView,
  MergeView,
  presentableDiff,
  diff,
  Chunk,
  getChunks,
  goToNextChunk,
  goToPreviousChunk,
} from '@codemirror/merge';
import {
  search,
  searchKeymap,
  highlightSelectionMatches,
  SearchQuery,
  setSearchQuery,
  getSearchQuery,
  findNext,
  findPrevious,
  replaceNext,
  replaceAll,
  selectMatches,
  openSearchPanel,
  closeSearchPanel,
  searchPanelOpen,
} from '@codemirror/search';
import { showMinimap } from '@replit/codemirror-minimap';
import { indentationMarkers } from '@replit/codemirror-indentation-markers';
import { tags as t } from '@lezer/highlight';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { yaml } from '@codemirror/lang-yaml';
import { sql } from '@codemirror/lang-sql';
import { rust } from '@codemirror/lang-rust';
import { go } from '@codemirror/lang-go';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { xml } from '@codemirror/lang-xml';
import { php } from '@codemirror/lang-php';
import { swift } from '@codemirror/legacy-modes/mode/swift';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { kotlin, csharp, dart, scala, objectiveC } from '@codemirror/legacy-modes/mode/clike';
import { lua } from '@codemirror/legacy-modes/mode/lua';
const old = m => () => StreamLanguage.define(m),
  LANG = [
    [/\.(m?jsx?|cjs)$/i, () => javascript({ jsx: true })],
    [/\.(m|c)?tsx?$/i, () => javascript({ jsx: true, typescript: true })],
    [/\.(html?|vue|svelte|astro)$/i, () => html()],
    [/\.(css|scss|less)$/i, () => css()],
    [/\.(jsonc?|webmanifest)$/i, () => json()],
    [/\.(md|mdx|markdown)$/i, () => markdown()],
    [/\.pyi?$/i, () => python()],
    [/\.ya?ml$/i, () => yaml()],
    [/\.(sql|prisma)$/i, () => sql()],
    [/\.rs$/i, () => rust()],
    [/\.go$/i, () => go()],
    [/\.java$/i, () => java()],
    [/\.(c|cc|cpp|cxx|h|hpp|ino)$/i, () => cpp()],
    [/\.(xml|svg|plist|xib|storyboard|entitlements)$/i, () => xml()],
    [/\.php$/i, () => php()],
    [/\.swift$/i, old(swift)],
    [/(\.(sh|zsh|bash|command)|\/?\.(zsh|bash)rc)$/i, old(shell)],
    [/\.toml$/i, old(toml)],
    [/(\.(rb|podspec)|(Gem|Pod|Fast)file)$/i, old(ruby)],
    [/Dockerfile[^/]*$/i, old(dockerFile)],
    [/\.kts?$/i, old(kotlin)],
    [/\.cs$/i, old(csharp)],
    [/\.dart$/i, old(dart)],
    [/\.scala$/i, old(scala)],
    [/\.mm?$/i, old(objectiveC)],
    [/\.lua$/i, old(lua)],
  ];
const look = HighlightStyle.define([
  {
    tag: [t.keyword, t.modifier, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword],
    color: 'var(--c-key)',
  },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], color: 'var(--c-str)' },
  { tag: [t.number, t.bool, t.null, t.atom, t.unit, t.color], color: 'var(--c-num)' },
  { tag: [t.comment, t.meta, t.docComment], color: 'var(--c-com)', fontStyle: 'italic' },
  {
    tag: [
      t.function(t.variableName),
      t.function(t.propertyName),
      t.definition(t.function(t.variableName)),
      t.labelName,
    ],
    color: 'var(--c-fn)',
  },
  { tag: [t.typeName, t.className, t.namespace, t.tagName], color: 'var(--c-type)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--c-prop)' },
  { tag: [t.heading, t.strong], fontWeight: '600' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: [t.link, t.url], color: 'var(--c-fn)' },
  { tag: t.invalid, color: 'var(--bad)' },
]);
/* ---------- who is writing where: a cursor with a name, and the lines they just wrote glow for a moment ---------- */
const put = StateEffect.define({ map: (v, m) => v && { ...v, at: m.mapPos(v.at, 1) } }),
  wrote = StateEffect.define(),
  cool = StateEffect.define();
class Caret extends WidgetType {
  constructor(p) {
    super();
    this.p = p;
  }
  eq(o) {
    return o.p.name === this.p.name && o.p.color === this.p.color && o.p.on === this.p.on;
  }
  toDOM() {
    const e = document.createElement('span');
    e.className = `cm-who${this.p.on ? ' on' : ''}`;
    e.style.setProperty('--by', this.p.color);
    e.dataset.name = this.p.name;
    e.ariaHidden = 'true';
    return e;
  }
  ignoreEvent() {
    return true;
  }
}
const caret = StateField.define({
  create: () => null,
  update(v, tr) {
    if (v && tr.docChanged) v = { ...v, at: tr.changes.mapPos(v.at, 1) };
    for (const e of tr.effects) if (e.is(put)) v = e.value;
    return v && { ...v, at: Math.min(v.at, tr.newDoc.length) };
  },
  provide: f =>
    EditorView.decorations.from(f, v =>
      v ? Decoration.set([Decoration.widget({ widget: new Caret(v), side: 1 }).range(v.at)]) : Decoration.none,
    ),
});
const hot = Decoration.line({ class: 'cm-hot' }),
  glow = StateField.define({
    create: () => Decoration.none,
    update(set, tr) {
      set = set.map(tr.changes);
      for (const e of tr.effects) {
        if (e.is(cool)) set = Decoration.none;
        if (e.is(wrote)) {
          const add = [];
          for (let p = e.value.from; ; ) {
            const l = tr.newDoc.lineAt(Math.min(p, tr.newDoc.length));
            add.push(hot.range(l.from));
            if (l.to >= e.value.to || add.length > 400) break;
            p = l.to + 1;
          }
          const has = new Set();
          set.between(e.value.from, e.value.to, a => {
            has.add(a);
          });
          set = set.update({ add: add.filter(r => !has.has(r.from)), sort: true });
        }
      }
      return set;
    },
    provide: f => EditorView.decorations.from(f),
  });
// A line that does not fit goes on under its own beginning, not at the edge.
const indented = v => {
  const b = new RangeSetBuilder();
  for (const { from, to } of v.visibleRanges)
    for (let p = from; p <= to; ) {
      const l = v.state.doc.lineAt(p),
        n = Math.min(24, l.text.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length);
      if (n) b.add(l.from, l.from, Decoration.line({ attributes: { style: `--in:${n}ch` } }));
      p = l.to + 1;
    }
  return b.finish();
};
const hang = ViewPlugin.fromClass(
  class {
    constructor(v) {
      this.set = indented(v);
    }
    update(u) {
      if (u.docChanged || u.viewportChanged) this.set = indented(u.view);
    }
  },
  { decorations: p => p.set },
);
/* ---------- what is new against how it was: a bar beside the line ---------- */
class Bar extends GutterMarker {
  constructor(k) {
    super();
    this.elementClass = `cm-bar ${k}`;
  }
}
const NEW = new Bar('new'),
  CUT = new Bar('cut'),
  MOD = new Bar('mod'),
  bars = StateEffect.define();
const barsOf = (base, doc) => {
  const b = new RangeSetBuilder(),
    out = [];
  for (const c of Chunk.build(base, doc, { scanLimit: 500, timeout: 60 })) {
    if (c.fromB === c.toB) {
      out.push([doc.lineAt(Math.min(c.fromB, doc.length)).from, CUT]);
      continue;
    }
    for (let p = c.fromB; p <= Math.min(c.endB, doc.length); ) {
      const l = doc.lineAt(p);
      out.push([l.from, c.fromA === c.toA ? NEW : MOD]);
      p = l.to + 1;
    }
  }
  let last = -1;
  for (const [p, m] of out)
    if (p > last) {
      b.add(p, p, m);
      last = p;
    }
  return b.finish();
};
const marks = StateField.define({
  create: () => new RangeSetBuilder().finish(),
  update(v, tr) {
    v = v.map(tr.changes);
    for (const e of tr.effects) if (e.is(bars)) v = e.value;
    return v;
  },
});

const quiet = Annotation.define(),
  unitOf = text => {
    const l = text.slice(0, 40_000).split('\n');
    if (l.filter(x => x[0] === '\t').length > l.filter(x => /^ {2}/.test(x)).length) return '\t';
    const n = l.map(x => x.match(/^( +)\S/)?.[1].length).filter(x => x > 1);
    return ' '.repeat(n.length && n.every(x => x % 4 === 0) ? 4 : 2);
  };
export class Editor {
  // write: the user types in it themselves. Without it, it only shows.
  constructor({ parent, onScroll, onPick, write = false, onChange, onSave }) {
    this.lang = new Compartment();
    this.diff = new Compartment();
    this.unit = new Compartment();
    this.own = write;
    this.base = Text.empty;
    this.showing = false;
    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: '',
        extensions: [
          EditorView.lineWrapping,
          hang,
          EditorState.tabSize.of(4),
          lineNumbers(),
          marks,
          gutter({ class: 'cm-bars', markers: v => v.state.field(marks) }),
          codeFolding(),
          foldGutter({ openText: '', closedText: '›' }),
          highlightSpecialChars(),
          drawSelection(),
          bracketMatching(),
          search({ top: true }),
          highlightSelectionMatches(),
          keymap.of([
            ...(write
              ? [
                  {
                    key: 'Mod-s',
                    preventDefault: true,
                    run: () => {
                      onSave?.();
                      return true;
                    },
                  },
                  ...closeBracketsKeymap,
                  ...defaultKeymap.filter(k => k.key !== 'Mod-Enter'),
                  ...historyKeymap,
                  indentWithTab,
                ]
              : []),
            ...searchKeymap,
          ]),
          ...(write
            ? [
                history(),
                closeBrackets(),
                indentOnInput(),
                highlightActiveLine(),
                highlightActiveLineGutter(),
                dropCursor(),
                EditorView.updateListener.of(u => {
                  if (u.docChanged && !u.transactions.some(t => t.annotation(quiet))) {
                    this.soon();
                    onChange?.();
                  }
                }),
              ]
            : []),
          this.unit.of([]),
          syntaxHighlighting(look),
          caret,
          glow,
          this.lang.of([]),
          this.diff.of([]),
          EditorState.readOnly.of(!write),
          EditorView.contentAttributes.of({ 'aria-label': 'Code', tabindex: '0' }),
          EditorView.updateListener.of(u => {
            if (u.selectionSet || u.focusChanged) onPick?.(this.picked());
          }),
        ],
      }),
    });
    for (const e of ['wheel', 'pointerdown', 'touchstart'])
      this.view.scrollDOM.addEventListener(e, () => onScroll?.(), { passive: true });
  }
  get doc() {
    return this.view.state.doc.toString();
  }
  open(path, base, text) {
    this.stop();
    this.base = Text.of(base.split('\n'));
    const l = LANG.find(([r]) => r.test(path));
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: text },
      selection: { anchor: 0 },
      annotations: [Transaction.addToHistory.of(false), quiet.of(true)],
      effects: [
        this.lang.reconfigure(l ? l[1]() : []),
        ...(this.own ? [this.unit.reconfigure(indentUnit.of(unitOf(text)))] : []),
        this.diff.reconfigure(this.merge()),
        put.of(null),
        cool.of(null),
      ],
    });
    this.measure();
    this.view.scrollDOM.scrollTop = 0;
  }
  merge() {
    return this.showing
      ? unifiedMergeView({
          original: this.base,
          mergeControls: false,
          gutter: false,
          highlightChanges: this.base.length > 0,
          syntaxHighlightDeletions: true,
          collapseUnchanged: { margin: 4, minSize: 8 },
          diffConfig: { scanLimit: 500, timeout: 80 },
        })
      : [];
  }
  compare(on) {
    if (this.showing === on) return;
    this.showing = on;
    this.view.dispatch({ effects: this.diff.reconfigure(this.merge()) });
  }
  measure() {
    clearTimeout(this.due);
    this.due = null;
    this.view.dispatch({ effects: bars.of(barsOf(this.base, this.view.state.doc)) });
  }
  soon() {
    this.due ??= setTimeout(() => this.measure(), 220);
    clearTimeout(this.cooling);
    this.cooling = setTimeout(() => this.view.dispatch({ effects: cool.of(null) }), 1600);
  }
  edit(from, to, insert, who, follow) {
    const end = from + insert.length,
      effects = [put.of({ at: end, ...who, on: true })];
    if (insert) effects.push(wrote.of({ from, to: end }));
    if (follow)
      effects.push(
        EditorView.scrollIntoView(end, { y: this.near(end) ? 'nearest' : 'center', yMargin: 60, x: 'nearest' }),
      );
    this.view.dispatch({ changes: { from, to, insert }, effects, annotations: Transaction.addToHistory.of(false) });
    this.soon();
  }
  near(p) {
    const v = this.view.viewport;
    return p >= v.from && p <= v.to;
  }
  // Typed by the model: it goes in as it comes. Written in one go: it plays in, quickly, from top to bottom, so you see what changed and where.
  write(from, cut, text, who, { play, follow }) {
    this.stop();
    if (!play || cut + text.length > 60_000) return this.edit(from, from + cut, text, who, follow());
    const was = this.view.state.sliceDoc(from, from + cut),
      parts = presentableDiff(was, text, { scanLimit: 400, timeout: 60 }).map(c => ({
        at: from + c.fromB,
        cut: c.toA - c.fromA,
        put: text.slice(c.fromB, c.toB),
      })),
      all = parts.reduce((n, p) => n + p.put.length, 0),
      ms = Math.min(1500, Math.max(180, all * 5)),
      speed = all / ms,
      target = () => this.edit(0, this.view.state.doc.length, whole, who, follow());
    const before = this.view.state.doc.toString(),
      whole = before.slice(0, from) + text + before.slice(from + cut);
    let i = 0,
      done = 0,
      last = performance.now();
    const step = now => {
      let left = Math.max(1, Math.round((now - last) * speed));
      last = now;
      while (left > 0 && i < parts.length) {
        const p = parts[i],
          piece = p.put.slice(done, done + left);
        this.edit(p.at + done, p.at + done + (done ? 0 : p.cut), piece, who, follow());
        done += piece.length;
        left -= Math.max(1, piece.length);
        if (done >= p.put.length) {
          i++;
          done = 0;
        }
      }
      if (i < parts.length) this.playing = requestAnimationFrame(step);
      else {
        this.playing = 0;
        this.finish = null;
      }
    };
    this.finish = () => {
      const d = this.view.state.doc.toString();
      if (d !== whole) target();
    };
    this.playing = requestAnimationFrame(step);
  }
  stop() {
    if (this.playing) cancelAnimationFrame(this.playing);
    this.playing = 0;
    const f = this.finish;
    this.finish = null;
    f?.();
  }
  still() {
    const c = this.view.state.field(caret);
    if (c?.on) this.view.dispatch({ effects: put.of({ ...c, on: false }) });
  }
  toCaret() {
    const c = this.view.state.field(caret),
      at = c?.at ?? this.view.state.field(marks).iter().from;
    this.view.dispatch({
      effects: EditorView.scrollIntoView(Math.min(at, this.view.state.doc.length), { y: 'center' }),
    });
  }
  picked() {
    const s = this.view.state.selection.main;
    return s.empty
      ? null
      : {
          text: this.view.state.sliceDoc(s.from, s.to),
          from: this.view.state.doc.lineAt(s.from).number,
          to: this.view.state.doc.lineAt(s.to).number,
          box: this.view.coordsAtPos(s.head),
        };
  }
  focus() {
    this.view.focus();
  }
  // A newer version from someone else: only what differs moves, so the place on screen and the cursor stay.
  swap(base, text) {
    this.base = Text.of(base.split('\n'));
    const was = this.doc;
    let a = 0,
      b = 0;
    const n = Math.min(was.length, text.length);
    while (a < n && was[a] === text[a]) a++;
    while (b < n - a && was[was.length - 1 - b] === text[text.length - 1 - b]) b++;
    this.view.dispatch({
      changes: { from: a, to: was.length - b, insert: text.slice(a, text.length - b) },
      annotations: [Transaction.addToHistory.of(false), quiet.of(true)],
      effects: this.showing ? [this.diff.reconfigure(this.merge())] : [],
    });
    this.measure();
  }
  end() {
    clearTimeout(this.due);
    clearTimeout(this.cooling);
    if (this.playing) cancelAnimationFrame(this.playing);
    this.view.destroy();
  }
}

/* ---------- a file the user works in ---------- */
const hush = Annotation.define(),
  DIFF = { scanLimit: 500, timeout: 80 },
  el = (tag, cls, more = {}) => Object.assign(document.createElement(tag), { className: cls, ...more });
const words = EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]);
// Finding and replacing inside the file. The buttons get their signs from the app, so they look like the rest of it.
function finder(view) {
  const I = Sheet.icons,
    q0 = getSearchQuery(view.state),
    dom = el('div', 'cmFind'),
    btn = (icon, tip, run, cls = '') => {
      const b = el('button', `ib sm ${cls}`, { type: 'button', innerHTML: I[icon] ?? icon });
      b.dataset.tip = tip;
      b.setAttribute('aria-label', tip);
      b.onclick = () => {
        run();
      };
      return b;
    },
    flick = (text, tip, k) => {
      const b = el('button', 'cmFlick', { type: 'button', textContent: text });
      b.dataset.tip = tip;
      b.setAttribute('aria-label', tip);
      b.setAttribute('aria-pressed', String(on[k]));
      b.onclick = () => {
        on[k] = !on[k];
        b.setAttribute('aria-pressed', String(on[k]));
        tell();
        find.focus();
      };
      return b;
    };
  const on = { caseSensitive: q0.caseSensitive, wholeWord: q0.wholeWord, regexp: q0.regexp },
    find = el('input', '', { value: q0.search, placeholder: 'Find in this file', spellcheck: false }),
    put = el('input', '', { value: q0.replace, placeholder: 'Replace with', spellcheck: false }),
    n = el('span', 'cmCount');
  find.setAttribute('main-field', 'true');
  find.setAttribute('aria-label', 'Find in this file');
  put.setAttribute('aria-label', 'Replace with');
  const query = () => new SearchQuery({ search: find.value, replace: put.value, literal: !on.regexp, ...on }),
    tell = () => {
      const q = query();
      if (!q.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(q) });
    };
  const count = st => {
    const q = getSearchQuery(st);
    if (!q.search) {
      n.textContent = '';
      return;
    }
    if (!q.valid) {
      n.textContent = 'Not a pattern';
      return;
    }
    let all = 0,
      at = 0;
    const s = st.selection.main,
      c = q.getCursor(st);
    for (let x = c.next(); !x.done && all < 1000; x = c.next()) {
      all++;
      if (x.value.from === s.from && x.value.to === s.to) at = all;
    }
    n.textContent = all ? `${at || '–'} of ${all >= 1000 ? '1000+' : all}` : 'Not found';
    n.classList.toggle('none', !all);
  };
  const one = el('div', 'cmRow'),
    two = el('div', 'cmRow'),
    a = el('label', 'cmField'),
    b = el('label', 'cmField');
  a.append(
    find,
    n,
    flick('Aa', 'Capitals matter', 'caseSensitive'),
    flick('ab', 'Whole words', 'wholeWord'),
    flick('.*', 'As a pattern', 'regexp'),
  );
  b.append(put);
  one.append(
    a,
    btn('arrow-up', 'The one before', () => findPrevious(view)),
    btn('arrow-down', 'The next one', () => findNext(view)),
    btn('list-checks', 'Select all of them', () => {
      selectMatches(view);
      view.focus();
    }),
    btn('x', 'Close', () => {
      closeSearchPanel(view);
      view.focus();
    }),
  );
  const r1 = el('button', 'btn sm', { type: 'button', textContent: 'Replace' }),
    r2 = el('button', 'btn sm', { type: 'button', textContent: 'All' });
  r1.onclick = () => replaceNext(view);
  r2.onclick = () => replaceAll(view);
  two.append(b, r1, r2);
  dom.append(one, ...(view.state.readOnly ? [] : [two]));
  find.oninput = put.oninput = tell;
  dom.onkeydown = e => {
    if (runScopeHandlers(view, e, 'search-panel')) return e.preventDefault();
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.target === find) (e.shiftKey ? findPrevious : findNext)(view);
    else if (e.target === put) replaceNext(view);
  };
  let due = 0;
  const later = st => {
    clearTimeout(due);
    due = setTimeout(() => count(st), st.doc.length > 200_000 ? 120 : 0);
  };
  return {
    dom,
    top: true,
    mount: () => {
      find.select();
      later(view.state);
    },
    update: u => {
      for (const t of u.transactions)
        for (const e of t.effects)
          if (e.is(setSearchQuery) && !e.value.eq(query())) {
            find.value = e.value.search;
            put.value = e.value.replace;
          }
      if (u.docChanged || u.selectionSet || u.transactions.some(t => t.effects.some(e => e.is(setSearchQuery))))
        later(u.state);
    },
    destroy: () => clearTimeout(due),
  };
}
// One file in one pane. It keeps its place, its undo steps and its folds while another tab is in front, without costing anything on screen.
export class Sheet {
  static icons = {};
  // look: { wrap, tab, map, lines, fold, guides, brackets, hints }. on: { change(changes), save, picked, moved, ask, line, bar, take }
  constructor({ path, text, base = '', look: l, on = {}, still = false }) {
    this.path = path;
    this.on = on;
    this.l = l;
    this.still = still;
    this.base = Text.of(base.split('\n'));
    this.mode = 'off';
    this.against = this.base;
    this.takes = false;
    this.c = { look: new Compartment(), lang: new Compartment(), unit: new Compartment(), diff: new Compartment() };
    this.unit = unitOf(text);
    this.view = null;
    this.snap = null;
    this.state = EditorState.create({ doc: text, extensions: this.kit() });
    this.bars();
  }
  get st() {
    return this.view?.state ?? this.state;
  }
  get text() {
    return this.st.doc.toString();
  }
  get length() {
    return this.st.doc.length;
  }
  send(spec) {
    if (this.view) return this.view.dispatch(spec);
    const tr = this.state.update(spec);
    this.state = tr.state;
    if (tr.docChanged && this.snap) this.snap = this.snap.map(tr.changes);
  }
  looks() {
    const l = this.l,
      tabs = this.unit === '\t',
      size = +l.tab || (tabs ? 4 : this.unit.length);
    return [
      EditorState.tabSize.of(size),
      l.wrap ? [EditorView.lineWrapping, hang] : [],
      l.lines ? lineNumbers() : [],
      gutter({
        class: 'cm-bars',
        markers: v => v.state.field(marks),
        domEventHandlers: {
          mousedown: () => {
            this.on.bar?.();
            return true;
          },
        },
      }),
      l.fold ? [codeFolding(), foldGutter({ openText: '', closedText: '›' }), keymap.of(foldKeymap)] : [],
      l.guides
        ? indentationMarkers({
            thickness: 1,
            colors: {
              light: 'var(--guide)',
              dark: 'var(--guide)',
              activeLight: 'var(--guide-on)',
              activeDark: 'var(--guide-on)',
            },
          })
        : [],
      l.brackets && !this.still ? [closeBrackets(), keymap.of(closeBracketsKeymap)] : [],
      l.hints && !this.still
        ? [autocompletion({ icons: false, maxRenderedOptions: 40 }), keymap.of(completionKeymap), words]
        : [],
      l.map
        ? showMinimap.of({ create: () => ({ dom: el('div', 'cmMap') }), displayText: 'blocks', showOverlay: 'always' })
        : [],
    ];
  }
  kit(hist) {
    const still = this.still,
      ask = v => {
        if (v.state.selection.main.empty) return false;
        this.on.ask?.(this.picked());
        return true;
      },
      line = () => {
        this.on.line?.();
        return true;
      },
      lang = LANG.find(([r]) => r.test(this.path));
    return [
      this.c.look.of(this.looks()),
      marks,
      highlightSpecialChars(),
      drawSelection(),
      bracketMatching(),
      EditorState.allowMultipleSelections.of(true),
      rectangularSelection(),
      crosshairCursor(),
      EditorView.clickAddsSelectionRange.of(e => e.altKey || e.metaKey || e.ctrlKey),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      search({ top: true, createPanel: finder }),
      highlightSelectionMatches(),
      keymap.of([
        {
          key: 'Mod-s',
          preventDefault: true,
          run: () => {
            this.on.save?.();
            return true;
          },
        },
        { key: 'Mod-l', run: ask },
        { key: 'Ctrl-g', run: line },
        ...defaultKeymap.filter(k => k.key !== 'Mod-Enter'),
        ...historyKeymap,
        ...(still ? [] : [indentWithTab]),
        { key: 'Mod-g', run: findNext, scope: 'editor search-panel', preventDefault: true },
        ...searchKeymap.filter(k => !['Mod-Alt-g', 'Mod-g'].includes(k.key)),
      ]),
      hist ? [history(), historyField.init(() => hist)] : history(),
      still ? [] : [indentOnInput(), dropCursor()],
      this.c.unit.of(indentUnit.of(this.unitNow())),
      syntaxHighlighting(look),
      caret,
      glow,
      this.c.lang.of(lang ? lang[1]() : []),
      this.c.diff.of(this.merge()),
      EditorState.readOnly.of(still),
      EditorView.contentAttributes.of({ 'aria-label': `Code of ${this.path}` }),
      EditorView.updateListener.of(u => {
        if (u.docChanged) {
          this.soon();
          if (!u.transactions.some(t => t.annotation(hush))) this.on.change?.(u.changes);
        }
        if (u.docChanged || u.selectionSet || u.focusChanged) {
          this.on.moved?.(this.at());
          this.on.picked?.(this.view && this.view.root.activeElement === this.view.contentDOM ? this.picked() : null);
        }
      }),
    ];
  }
  unitNow() {
    return this.unit === '\t' ? '\t' : +this.l.tab ? ' '.repeat(+this.l.tab) : this.unit;
  }
  dress(l) {
    this.l = l;
    this.send({
      effects: [this.c.look.reconfigure(this.looks()), this.c.unit.reconfigure(indentUnit.of(this.unitNow()))],
    });
  }

  /* ---------- on the page and off it ---------- */
  mount(box) {
    this.leave();
    this.box = box;
    if (this.mode === 'side') {
      const s = this.state,
        hist = s.field(historyField),
        other = [
          highlightSpecialChars(),
          drawSelection(),
          lineNumbers(),
          this.l.wrap ? [EditorView.lineWrapping, hang] : [],
          syntaxHighlighting(look),
          EditorState.readOnly.of(true),
          EditorState.tabSize.of(+this.l.tab || 4),
          LANG.find(([r]) => r.test(this.path))?.[1]() ?? [],
        ];
      this.pair = new MergeView({
        parent: box,
        a: { doc: this.against, extensions: other },
        b: { doc: s.doc, selection: s.selection, extensions: this.kit(hist) },
        revertControls: this.still ? undefined : 'a-to-b',
        renderRevertControl: () => this.hands(true),
        highlightChanges: true,
        gutter: false,
        collapseUnchanged: { margin: 4, minSize: 8 },
        diffConfig: DIFF,
      });
      this.view = this.pair.b;
      this.view.dispatch({ effects: bars.of(s.field(marks)) });
      if (this.said) this.say(this.said);
      return;
    }
    this.view = new EditorView({ parent: box, state: this.state, ...(this.snap ? { scrollTo: this.snap } : {}) });
  }
  leave() {
    if (!this.view) return;
    this.state = this.view.state;
    this.snap = this.pair ? null : this.view.scrollSnapshot();
    (this.pair ?? this.view).destroy();
    this.pair = this.view = null;
  }
  end() {
    clearTimeout(this.due);
    clearTimeout(this.cooling);
    clearTimeout(this.gone);
    this.leave();
  }
  focus() {
    this.view?.focus();
  }

  /* ---------- comparing ---------- */
  // What stands on each change: take it over or keep it, or undo it.
  hands(side) {
    const w = el('div', 'cmHands'),
      b = (cls, icon, tip, run) => {
        const x = el('button', cls, { type: 'button', innerHTML: Sheet.icons[icon] ?? '' });
        x.dataset.tip = tip;
        x.setAttribute('aria-label', tip);
        if (run)
          x.onmousedown = e => {
            e.preventDefault();
            e.stopPropagation();
            run(+w.dataset.chunk);
          };
        return x;
      };
    if (side)
      w.append(
        ...(this.takes ? [b('take', 'git-merge', 'Take this change into the project', i => this.take(i))] : []),
        b('undo', 'undo-2', 'Undo this change'),
      );
    return w;
  }
  merge() {
    if (this.mode !== 'in') return [];
    const label = (type, action) => {
      const take = type === 'accept',
        b = el('button', take ? 'cmTake' : 'cmUndo', {
          type: 'button',
          textContent: take ? (this.takes ? 'Take' : 'Keep') : 'Undo',
        });
      b.dataset.tip = take
        ? this.takes
          ? 'Bring only this change into the project'
          : 'It is fine. Leaves this comparison'
        : 'Put it back the way it was';
      b.onmousedown = e => {
        e.preventDefault();
        if (take && this.takes) {
          const at = this.view.posAtDOM(b),
            i = this.chunks().findIndex(c => at >= c.fromB - 1 && at <= c.endB + 1);
          if (i >= 0) return this.take(i);
        }
        action(e);
      };
      return b;
    };
    return unifiedMergeView({
      original: this.against,
      mergeControls: this.still ? false : label,
      gutter: false,
      highlightChanges: this.against.length > 0,
      syntaxHighlightDeletions: true,
      collapseUnchanged: { margin: 4, minSize: 8 },
      diffConfig: DIFF,
    });
  }
  chunks() {
    return getChunks(this.st)?.chunks ?? [];
  }
  take(i) {
    const c = this.chunks()[i];
    if (!c) return;
    const now = this.st.doc,
      old = this.pair ? this.pair.a.state.doc : this.against,
      one = old.replace(c.fromA, Math.min(c.toA, old.length), now.slice(c.fromB, Math.min(c.toB, now.length)));
    this.on.take?.({ was: old.toString(), next: one.toString() });
  }
  // mode: 'off', 'in' (in one text) or 'side' (two next to each other). text: what it is held against.
  compare(mode, text = this.base.toString(), takes = false) {
    const box = this.box,
      up = !!this.view,
      was = this.mode;
    this.against = Text.of(text.split('\n'));
    this.takes = takes;
    this.mode = mode;
    if (up && (mode === 'side' || was === 'side')) {
      this.leave();
      this.snap = null;
      this.state = EditorState.create({
        doc: this.state.doc,
        selection: this.state.selection,
        extensions: this.kit(this.state.field(historyField)),
      });
      this.mount(box);
      this.bars();
    } else {
      if (was === 'side')
        this.state = EditorState.create({
          doc: this.state.doc,
          selection: this.state.selection,
          extensions: this.kit(this.state.field(historyField)),
        });
      else this.send({ effects: this.c.diff.reconfigure(this.merge()) });
    }
  }
  hop(d) {
    if (!this.view) return;
    if (this.mode === 'off') {
      const l = [],
        it = this.st.field(marks).iter();
      for (let last = -9; it.value; it.next()) {
        const n = this.st.doc.lineAt(it.from).number;
        if (n > last + 1) l.push(it.from);
        last = n;
      }
      if (!l.length) return;
      const at = this.st.selection.main.head,
        to = d > 0 ? (l.find(p => p > at) ?? l[0]) : (l.findLast(p => p < this.st.doc.lineAt(at).from) ?? l.at(-1));
      this.view.dispatch({ selection: { anchor: to }, effects: EditorView.scrollIntoView(to, { y: 'center' }) });
      return;
    }
    (d > 0 ? goToNextChunk : goToPreviousChunk)(this.view);
  }

  /* ---------- what others do to it ---------- */
  sync(changes) {
    this.send({ changes, annotations: [hush.of(true), Transaction.addToHistory.of(false)] });
    if (!this.view) this.soon();
  }
  // Someone else's version comes in: only what differs moves, so your cursor and your place stay, and the new lines glow for a moment.
  swap(text, who) {
    const was = this.text;
    if (was === text) return;
    const l =
        was.length + text.length > 3e6
          ? [{ fromA: 0, toA: was.length, fromB: 0, toB: text.length }]
          : diff(was, text, DIFF),
      changes = l.map(c => ({ from: c.fromA, to: c.toA, insert: text.slice(c.fromB, c.toB) })),
      effects =
        who && this.view
          ? [
              ...l
                .slice(0, 40)
                .filter(c => c.toB > c.fromB)
                .map(c => wrote.of({ from: c.fromB, to: c.toB })),
              put.of({ at: l.at(-1).toB, ...who, on: true }),
            ]
          : [];
    this.send({ changes, effects, annotations: [hush.of(true), Transaction.addToHistory.of(false)] });
    this.soon();
    if (who && this.view) {
      clearTimeout(this.gone);
      this.gone = setTimeout(() => this.send({ effects: put.of(null) }), 3500);
    }
  }
  // The whole text at once, but as steps of the user's own, so it can be undone.
  edit(text) {
    const was = this.text;
    this.send({
      changes: diff(was, text, DIFF).map(c => ({ from: c.fromA, to: c.toA, insert: text.slice(c.fromB, c.toB) })),
    });
  }
  setBase(text) {
    this.base = Text.of(text.split('\n'));
    this.bars();
  }
  soon() {
    this.due ??= setTimeout(() => this.bars(), 220);
    clearTimeout(this.cooling);
    this.cooling = setTimeout(() => this.send({ effects: cool.of(null) }), 1600);
  }
  bars() {
    clearTimeout(this.due);
    this.due = null;
    this.send({ effects: bars.of(barsOf(this.base, this.st.doc)) });
  }

  /* ---------- places in it ---------- */
  at() {
    const s = this.st.selection,
      h = s.main.head,
      l = this.st.doc.lineAt(h);
    return {
      line: l.number,
      col: h - l.from + 1,
      lines: this.st.doc.lines,
      chars: s.ranges.reduce((n, r) => n + r.to - r.from, 0),
      many: s.ranges.length,
    };
  }
  picked() {
    const s = this.st.selection.main;
    return s.empty || !this.view
      ? null
      : {
          text: this.st.sliceDoc(s.from, s.to),
          from: this.st.doc.lineAt(s.from).number,
          to: this.st.doc.lineAt(s.to).number,
          box: this.view.coordsAtPos(s.head),
        };
  }
  go(line, col = 1, len = 0) {
    const l = this.st.doc.line(Math.max(1, Math.min(line, this.st.doc.lines))),
      a = Math.min(l.from + Math.max(0, col - 1), l.to);
    this.send({
      selection: { anchor: Math.min(a + len, l.to), head: a },
      effects: this.view ? EditorView.scrollIntoView(a, { y: 'center' }) : [],
    });
    if (!this.view) this.snap = EditorView.scrollIntoView(a, { y: 'center' });
  }
  // Problems a check named: [{ line, col, text, level }].
  say(l) {
    this.said = l;
    const d = this.st.doc,
      out = l
        .filter(p => p.line >= 1 && p.line <= d.lines)
        .map(p => {
          const x = d.line(p.line),
            a = p.col ? Math.min(x.from + p.col - 1, x.to) : x.from + x.text.match(/^\s*/)[0].length,
            w = p.col ? (d.sliceString(a, x.to).match(/^[\w$]+|^\S/)?.[0].length ?? 0) : x.to - a;
          return {
            from: a,
            to: Math.min(x.to, a + Math.max(1, w)),
            severity: p.level === 'warning' ? 'warning' : 'error',
            message: p.text,
          };
        });
    this.send(setDiagnostics(this.st, out));
  }
  find(more) {
    if (!this.view) return;
    openSearchPanel(this.view);
    if (more) this.view.dom.querySelector('.cmRow + .cmRow input')?.focus();
  }
  get finding() {
    return !!this.view && searchPanelOpen(this.view.state);
  }
  undo() {
    this.view && undo(this.view);
  }
  redo() {
    this.view && redo(this.view);
  }
}

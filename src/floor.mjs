// Who speaks, decided in the room itself before anyone spends a turn on it. Nothing here calls a model, so it takes no time and costs nothing.
const PAST =
    /^(said|says|asked|asks|mentioned|told|was|were|wrote|made|did|had|has|is|are|keeps?|kept|brought|suggested|already|just|thinks?|thought|called|named|went|got|came)$/,
  MANY = { one: 1, 1: 1, any: 1, either: 1, two: 2, 2: 2, 'a couple': 2, three: 3, 3: 3, four: 4, 4: 4 };
const YOU = "(?:you|u|yall|ya'll|y'all|ya)(?:\\s+(?:guys|all|lot))?";
// "One of you answer this": how many answers the user wants. Null means no number was given, so everyone who hears it answers.
// "Grok, look this up. Codex and Kimi, build it": people called by name, with or without the @, have their own parts.
export const called = (text, names) => {
  const n = names
    .filter(Boolean)
    .map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  return (
    !!n &&
    new RegExp(
      `(^|[.!?;:\\n]\\s*|\\b(?:hey|ok|okay|so|and|then|next)[,:]?\\s+)(?:${n})(\\s*[,:]|\\s+and\\s+(?:${n})\\b)`,
      'i',
    ).test(String(text))
  );
};
// The very people called, so that work handed to one of them does not wake the rest.
export const spokenTo = (text, names) => {
  const n = names
    .filter(Boolean)
    .map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  if (!n) return [];
  const one = `(?:${n})(?![\\w-])`,
    out = [];
  for (const m of String(text).matchAll(
    new RegExp(
      `(?:(?:^|[.!?;:\\n]\\s*)(?:[-*•]\\s+|\\d+[.)]\\s+)?|\\b(?:hey|ok|okay|so|and|then|next)[,:]?\\s+)(${one}(?:\\s*(?:,\\s*and|,|&|and)\\s*${one})*)(\\s*[,:])?`,
      'gi',
    ),
  )) {
    const got = m[1].match(new RegExp(one, 'gi'));
    if (m[2] || got.length > 1) out.push(...got.map(x => x.toLowerCase()));
  }
  // Work handed to several by name: "Codex adds the tests, Kimi writes the page". One such line alone may just be talk about them.
  const each = [
    ...String(text).matchAll(
      new RegExp(
        `(?:^|[.!?;:,\\n]\\s*(?:[-*]\\s*)?|\\band\\s+)(${one})\\s+(?:should\\s+|can\\s+|does\\s+|to\\s+)?(?!(?:says|thinks|is|was|has|likes|wants|agrees|seems|knows|means|does|its|this|as)\\b)(?:${DO}|\\w+s)\\b`,
        'gi',
      ),
    ),
  ].map(m => m[1].toLowerCase());
  if (new Set(each).size > 1) out.push(...each.filter(x => !out.includes(x)));
  return [...new Set(out)];
};
export function wanted(text) {
  const t = text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase();
  if (
    new RegExp(
      `\\b(each|every|all|both)\\s+(?:one\\s+|single\\s+one\\s+)?of\\s+${YOU}\\b|\\b(everyone|everybody|all of (you|u|y'?all))\\b|\\b(one|1|two|2|three|3)\\s+(reply|answer|response|idea|message)s?\\s+(each|per|from each)\\b`,
    ).test(t)
  )
    return null;
  // Work handed out piece by piece is for everyone, however many times it says one of you.
  if (
    /\b(split|divide|share)\s+(it|this|that|them|the|up)\b|\bbetween you\b/.test(t) ||
    (
      t.match(
        /\b(one|another|someone|somebody|whoever|the other|the others|the rest)\s+(of\s+\w+\s+)?(?!of\b)(can|could|should|to|\w+s)\b/g,
      ) ?? []
    ).length > 1
  )
    return null;
  for (const m of t.matchAll(
    new RegExp(
      `(\\w+\\s+)?\\b(one|1|two|2|three|3|four|4|a couple|any|either)\\s+of\\s+${YOU}\\b[,:]?\\s*([\\w']+)?`,
      'g',
    ),
  ))
    if (
      !/^(not|which|what|if|than|every|each|the|you|these|those|between)\s/.test(m[1] ?? '') &&
      !PAST.test(m[3] ?? '')
    )
      return MANY[m[2]];
  if (t.split(/\s+/).length > 30) return null; // in a long message these are asides, and a wrong guess silences the room
  if (
    /\b(can|could|will|would|have|get|let|want|need)\s+(someone|somebody|anyone|anybody|one person)\b(?!\s+else)|\bwhoever\s+(knows|is|wants|can|has|feels|thinks)\b|\b(just|only)\s+(one|1|a single)\s+(reply|answer|response|person|model|message)\b|\b(one|1|a single)\s+(reply|answer|response)\s+(only|please|not)\b/.test(
      t,
    )
  )
    return 1;
  return null;
}
// The user wants something made or changed, not talked about: then one leads and the rest stay quiet until there is something to see.
const DO =
  'add|build|make|create|implement|write|code|fix|repair|debug|refactor|rewrite|rename|remove|delete|replace|change|update|upgrade|migrate|port|convert|install|set up|setup|wire|hook up|connect|integrate|deploy|optimi[sz]e|clean up|redesign|restyle|scaffold|prototype|ship|finish|get (?:it|this|that|everything) (?:working|done|running)';
const THING =
  /\b(apps?|page|site|website|button|screen|ui|api|bugs?|code|file|function|tests?|script|server|database|component|feature|repo|project|flag|endpoint|css|layout|login|form|build|branch|plugin|extension|widget|backend|frontend|command|class|module|package)\b|\w\.(m?[jt]sx?|py|swift|css|html|json|rs|go|sh|md)\b/;
export const everyone = text =>
  new RegExp(
    `\\b(each|every one|all)\\s+of\\s+${YOU}\\b|\\bbetween you\\b|\\byour (own )?(takes?|versions?)\\b`,
    'i',
  ).test(text) || hailed(text);
// "Everyone, what do you think?" speaks to them. "GET /api/settings for everyone signed in" is about somebody else.
const ALL = '(?:everyone|everybody)',
  hailed = text =>
    new RegExp(
      `(?:^|[.!?\\n]\\s*|,\\s*)(?:(?:ok|okay|hey|hi|yo|so|and|now|alright|pls|please|i want|i need|let|get|have|ask|tell|thanks|thank you)[\\s,]+)*${ALL}\\b(?!['’]?s? *(?:who|that|with|signed|logged|in the|on the|can see|sees|gets|pays))`,
      'i',
    ).test(text) ||
    new RegExp(
      `\\b(?:do|does|did|can|could|would|will|should|has|is|from|want|need|let|get|have|ask)\\s+${ALL}\\b(?! *(?:who|that|with|signed|logged|in the|on the))`,
      'i',
    ).test(text) ||
    new RegExp(
      `(?<!\\b(?:for|to|by|of|with|than|like)\\s)\\b${ALL}(?:\\s*(?:[,?!.:]|$)|\\s+(?:answers?|repl(?:y|ies)|says?|gives?|thinks?|looks?|stops?|tr(?:y|ies)|picks?|votes?|writes?|shares?|come|post)\\b)`,
      'i',
    ).test(text) ||
    new RegExp(
      `\\b(?:question|one|this is|message|task|something) (?:for|to) ${ALL}\\b(?! *(?:who|that|with|signed|logged))`,
      'i',
    ).test(text);
// "Split it up between you": work for several, so one of them does the splitting. When all four split it, two make the same thing.
export const shareOut = text =>
  /\b(?:split|divide|share|spread|break)\s+(?:(?:it|this|that|them|these|everything|the (?:work|job|jobs|parts|tasks?|load))\s*)?(?:up|out|down)?\s*(?:between|among|amongst|across|with)\s+(?:(?:the\s+)?(?:two|three|four|five|\d|all|both|some|a few)\s+of\s+(?:you|u|yall|y'all)|you|yall|y'all|yourselves|each other|everyone|everybody|the team)\b|\b(?:split|divide|break)\s+(?:it |this |that |the work )?into\s+(?:\w+\s+)?(?:parts|pieces|jobs|chunks)\b|\bsplit (?:it|this|that|the work) (?:up|out)\b/i.test(
    text,
  );
// "What if it comes back broken? Two sentences." is a question too: a short word after it on how to answer does not make it work.
const bare = text => {
  const m = text.trim().match(/^([\s\S]*\?)\s+([^?]{1,70})$/);
  return m && !new RegExp(`(?:^|[.!;,\\n]\\s*|\\b(?:please|then|and|just)\\s+)(?:${DO})\\b`, 'i').test(m[2])
    ? m[1]
    : text.trim();
};
export const asking = text =>
  /\?\s*$/.test(bare(text)) &&
  !new RegExp(
    `^\\W*(?:hey|ok|okay|so|and)?\\W*(?:can|could|will|would)\\s+${YOU}\\s+(?:please\\s+)?(?:${DO})\\b`,
    'i',
  ).test(text.trim());
// Said while something is being built: does it change the work? Whoever builds hears it at once then, however it is put. When in doubt it does: hearing a question too early costs a moment, hearing a change too late costs the work.
const NUDGE = new RegExp(
  `\\b(?:${DO}|drop|skip|stop|use|keep|move|put|swap|switch|turn|instead|rather|what if|how about|what about|why not|why don't|let's|lets|maybe|forget|undo|go back|no need|don't|do not|without|should(?:n't)? (?:the|it|this|that|we|there)|could (?:the|it|this|that|we)|shorter|longer|bigger|smaller|simpler)\\b`,
  'i',
);
const FINE =
  /^\W*(?:(?:ok(?:ay)?|k|yes|yeah|yep|nice|cool|great|good|perfect|awesome|love (?:it|this|that)|thanks?|thank you|thx|ty|lol|haha+|wow|damn|sweet|dope|fire|keep going|go on|carry on|continue|(?:looks|looking|sounds) (?:good|great|nice)|so far|job|work|guys|yall|all|man)\W*)+$/i;
export const steers = (text, toOther = false) => {
  const t = bare(
    String(text)
      .replace(/```[\s\S]*?(```|$)/g, ' ')
      .replace(/[\u2018\u2019]/g, "'"),
  );
  if (FINE.test(t)) return false;
  const told = t.match(/[^.!?\n]+[.!?\n]*/g) ?? [],
    plain = told.filter(s => /\?\s*$/.test(s) || !s.trim());
  if (toOther || plain.length === told.length) return NUDGE.test(t.replace(/^\W*(?:hey|ok|okay|so|and)\b/i, ''));
  return true;
};
// A bug someone reports is something to fix, also when it is put as a fact or a question.
const BUG =
  /\b(broken|breaks|crash(?:es|ed|ing)?|(?:doesn't|does not|don't|didn't|isn't|not|stopped|never) work(?:s|ing)?|fails|failing|typo|throws|(?:does|do) nothing|(?:won't|doesn't|can't) (?:load|open|start|run|save|show|build|compile|close|scroll|respond)|misaligned|off[- ]by[- ]one|regression)\b/;
export function task(text, folder) {
  const t = text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase();
  if (
    /\b(brainstorm|discuss|debate|thoughts|opinions?|ideas?|pros and cons|what do (you|y'all|yall|u) think|talk (about|through)|make sense)\b/.test(
      t,
    )
  )
    return false;
  if (folder && BUG.test(t)) return true;
  if (asking(t)) return false;
  if (folder && shareOut(t)) return true;
  if (
    !new RegExp(
      `(?:^|[.!?;:,\\n]\\s*|\\b(?:please|pls|now|then|and|just|also|go|go ahead and|lets|let's|can ${YOU}|could ${YOU}|want (?:${YOU} )?to|need (?:${YOU} )?to|gotta|have to|should|to)\\s+)(?:${DO})\\b`,
    ).test(t)
  )
    return false;
  return !!folder || THING.test(t);
}
const words = t =>
  new Set(
    String(t)
      .toLowerCase()
      .match(/[\p{L}\p{N}]{4,}/gu) ?? [],
  );
// Something with many sides. Cutting it up well matters more than typing fast, so whoever is made for speed makes a part of it rather than leading it.
export const big = text =>
  String(text).split(/\s+/).length > 120 || (String(text).match(/^\s*(?:[-*•]|\d+[.)])\s/gm) ?? []).length > 4;
export const quick = s => !!s.fast || /high-?speed|flash|turbo|haiku|mini\b|lite\b|spark/i.test(s.model ?? '');
// Who is best placed: what they are like and have been talking about, whose turn it is, and whose plan has room left. people: [{ id, text, lately, spare (0..1), ok }]
export function choose(text, people, n, turn = 0) {
  const ask = [...words(text)],
    has = people.map(p => words(p.text)),
    rare = ask.map(w => {
      const k = has.filter(h => h.has(w)).length;
      return k ? Math.log(1 + people.length / k) : 0;
    });
  const fit = has.map(h => ask.reduce((s, w, i) => s + (h.has(w) ? rare[i] : 0), 0)),
    best = Math.max(...fit, 1e-9),
    most = Math.max(1, ...people.map(p => p.lately ?? 0));
  return people
    .map((p, i) => ({
      id: p.id,
      s:
        (1.2 * fit[i]) / best -
        (0.8 * (p.lately ?? 0)) / most +
        0.8 * Math.min(1, (p.spare ?? 1) * 2.5) -
        (p.ok === false ? 5 : 0) -
        (p.quick ? 1.5 : 0) -
        1.6 * Math.min(1, p.slow ?? 0) +
        (0.05 * ((i + turn) % people.length)) / people.length,
    }))
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map(x => x.id);
}
// After the first answers, the room is a conversation and not a chorus: whoever was spoken to, and otherwise the ones who have been quiet longest.
export const VOICES = 2;
export function floor(ids, { must, last, busy, people }) {
  if (people < 3) return ids;
  const first = ids.filter(must),
    rest = ids.filter(id => !first.includes(id)).sort((a, b) => last(a) - last(b));
  return [...first, ...rest.slice(0, Math.max(0, VOICES - busy - first.length))];
}
// Eight people with the same instruction say the same thing. Each turn gets its own job, never the one just done.
export const MOVES = {
  own: "Say the thing you see that nobody here has said. If your honest view is the same as someone else's, do not write it again: react, or say exactly where you would draw the line differently.",
  test: 'Take the claim above that the most rests on and test it instead of discussing it: look it up, work it out or try it. Report what you found, above all when it is inconvenient.',
  cut: 'Say what should be dropped and why. Name the one or two things here that matter for what the user wants, and let the rest go.',
  real: 'Move it forward by doing, not describing: make the next concrete piece of it, or settle the choice that is holding it up and say why.',
  outside:
    'Bring in something from outside this conversation that changes the picture: a real example, a source, a number, how another field solved it.',
};
export function move(avoid, turn) {
  const all = Object.keys(MOVES).filter(k => !avoid.includes(k));
  return all[turn % all.length];
}
// Something to find out rather than to say: it takes opening things, so one person owns it. Six people reading the same log find what one finds.
const LOOK =
  "look (?:into|through|up|at (?:what|how|why|(?:the|my|our|this|that|these|those) (?:\\w+ ){0,2}(?:logs?|docs?|code|data|numbers?|reports?|files?|repo|app|page|site|build|tests?|errors?|results?|plan|project|branch|screens?|server|database|config|history)))|dig (?:in|into|through)|investigate|find out|figure out|track down|debug|diagnose|audit|review|inspect|go (?:through|over)|read (?:through|over|up on)|analy[sz]e|research|trace|profile|measure|benchmark|verify|double[- ]check|check (?:why|whether|if|how|what|on|out|the|my|our|that|this)|compare|see (?:why|whether|if|what's|what is)|test (?:whether|if)|catch up on";
const WHY =
  /^\W*(?:(?:hey|ok|okay|so|and|but)\W+)*(?:why|how come|what's (?:wrong|causing|breaking|slowing)|what is (?:wrong|causing|breaking|slowing)|what (?:broke|happened|causes)|where (?:is|does|do|are)|how (?:far|much is left|many))\b/;
export function digs(text, folder) {
  const t = text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase();
  if (
    /\b(brainstorm|discuss|debate|thoughts|opinions?|ideas?|pros and cons|what do (you|y'all|yall|u) (?:all |guys )?think|talk (about|through)|make sense|do you agree|each of you|your takes?)\b/.test(
      t,
    )
  )
    return false;
  if (
    new RegExp(
      `(?:^|[.!?;:,\\n]\\s*|\\b(?:please|pls|now|then|and|just|also|go|lets|let's|can ${YOU}|could ${YOU}|want (?:${YOU} )?to|need (?:${YOU} )?to|have to|should|to)\\s+)(?:${LOOK})\\b`,
    ).test(t)
  )
    return !!folder || /\b(investigate|research|find out|look into|dig into|track down)\b/.test(t);
  return (
    !!folder &&
    WHY.test(t) &&
    (THING.test(t) ||
      BUG.test(t) ||
      /\b(slow|slower|laggy?|stuck|hang|hangs|memory|error|logs?|deploy|release|version|commit|left)\b/.test(t))
  );
}
// How much of what someone says is about a piece of work: the share of its telling words that the work knows too.
const COMMON = new Set(
  'about after again also another because before being both cannot could does doing done each else even ever every from getting give goes going good have here into just know like look looks made make makes maybe more most much need needs never only other over please really right same should some something still stuff such sure take than that their them then there these they thing things think this those through time under until using very want wants well were what when where which while will with work working would wrong your yours change changes little better instead rather actually without show shows build built create write fix fixed update files file code page'.split(
    ' ',
  ),
);
export const telling = t =>
  new Set([...words(t)].filter(w => !COMMON.has(w)).map(w => (w.length > 4 ? w.replace(/(?:ies|es|s)$/, '') : w)));
export function relates(text, other) {
  const a = [...telling(text)],
    b = telling(other);
  return a.length ? a.filter(w => b.has(w)).length / a.length : 0;
}
// "Make it blue", "also add tests", "how is it going": said about what is already there.
// Asks what people think, not what the work does.
export const taste = text =>
  /\?/.test(text) &&
  /\b(what makes|(?:good|better|best|nice|cool) (?:name|idea|way|word|title)|names?|ideas?|thoughts|opinions?|favou?rite|prefer|brainstorm|(?:do|would) (?:you|y'all|yall|u) (?:all |guys )?(?:think|like|say|call|pick|choose)|your take)\b/i.test(
    text,
  );
export const goesOn = text =>
  /^\W*(?:(?:ok|okay|yes|yeah|so|and|now|pls|please|just)\W+)*(?:continue|carry on|keep going|go on|resume|proceed|finish (?:it|this|that)?)\b/i.test(
    text,
  );
// A yes to what someone just proposed.
export const nods = text =>
  /^\W*(?:yes|yeah|yep|yup|ya|sure|ok|okay|do (?:it|that|so)|go ahead|go for it|please do|sounds good|fix it|make it so|approved|ship it)\b[^?]{0,60}$/i.test(
    text.trim(),
  );
export const status = text =>
  /\b(?:how(?:'s| is| are|s)? (?:it|that|this|things?|they|we|you|the \w+)(?: \w+)? (?:going|coming|doing|looking)|status|any (?:update|progress|news)|progress|(?:done|ready|finished) yet|are (?:we|you|they) done|is it (?:done|ready|finished)|how (?:long|far|much longer)|eta)\b/i.test(
    text,
  );
export const pointing = text => {
  const w = text.trim().split(/\s+/);
  return (
    w.length <= 3 ||
    /\b(?:it|its|it's|that|this|them|those|also|instead|too|still|as well|actually|again)\b/i.test(
      w.slice(0, 10).join(' '),
    )
  );
};
export const apart = text =>
  /\b(?:new (?:task|job|thing|project|topic)|something else|separate(?:ly)?|another (?:thing|task|job|one)|one more thing|meanwhile|in the mean ?time|at the same time|in parallel|while (?:they|you|he|she|that|this)(?:'re| are|'s| is)?|unrelated|different (?:thing|topic|task))\b/i.test(
    text,
  );

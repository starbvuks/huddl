import test from 'node:test';
import assert from 'node:assert/strict';
import { looks } from '../src/looks.mjs';
test('a command that only looks is told from one that does something', () => {
  for (const c of [
    'ls -la',
    'pwd; git status --short --branch; ls -a; wc -l /a/b.md ~/c.md 2>/dev/null',
    "rg -n 'a|b;c > d' src | head -5",
    'cat a.txt && sed -n 1,20p b.txt',
    'git -C /x log --oneline -3',
    'git branch --show-current',
    'find . -name "*.js" -maxdepth 2',
    'command -v node',
    'cat "my file.txt"',
    'echo hi 2>&1',
    ...(process.platform === 'win32' ? [] : ['ls a\\ b']), // there it is part of a path
  ])
    assert.equal(looks(c), true, c);
  for (const c of [
    '',
    'touch a',
    'ls > a',
    'ls >> a',
    'cat a | sh',
    'echo $(rm a)',
    'echo `rm a`',
    'ls & rm a',
    'ls\nrm a',
    'ls || rm a',
    "echo $'\\'' ; rm a '",
    "echo it\\'s; rm a; echo '",
    "ls # it's\nrm a '",
    'find . -delete',
    'find . -exec rm {} +',
    'sed -i s/a/b/ f',
    "sed -n 'w out' f",
    'sort -o a b',
    'sort -uo a b',
    'uniq a b',
    'git branch new',
    'git push',
    'git diff --output=x',
    'git -c core.pager=x log',
    'rg --pre sh a',
    'FOO=1 ls',
    'node a.js',
    'cat <(rm a)',
    '(ls)',
    'command rm a',
    'date -s 1',
    'awk 1 a',
    'xargs rm',
    'env ls',
    'constructor',
    'ls "a',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the shell's own way to write it
    'echo "${x:=$(rm a)}"',
    'ls |& tee a',
    'tee a',
  ])
    assert.equal(looks(c), false, c);
});
test('checking a page on this machine needs no yes, anything else over the network does', () => {
  for (const c of [
    "curl --noproxy '*' --fail --silent --show-error http://127.0.0.1:8765/page.html -o /dev/null",
    'curl -sI http://localhost:3000/',
    "curl -s -w '%{http_code}' -o /dev/null http://127.0.0.1:5173/a?b=1 | head -3",
  ])
    assert.ok(looks(c), c);
  for (const c of [
    'curl https://example.com',
    'curl -s http://127.0.0.1:4749/api/state',
    'curl -X POST http://127.0.0.1:3000',
    'curl -d a=1 http://127.0.0.1:3000',
    'curl http://127.0.0.1:3000 -o page.html',
    'curl http://127.0.0.1:3000@example.com/',
    'curl http://localhost.example.com',
    "curl -w '%output{a}x' http://127.0.0.1:3000",
    'curl -K conf http://127.0.0.1:3000',
    'curl -L http://127.0.0.1:3000',
    'curl',
    'curl http://127.0.0.1:3000 http://example.com',
    'curl --proxy http://a.b http://127.0.0.1:3000',
  ])
    assert.ok(!looks(c), c);
});

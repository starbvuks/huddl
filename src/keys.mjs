// Providers the user has a key for. Each stands on its own, with its own models and its own small engine: none sees another's key, and none of it touches what the user set up in OpenCode, which only lends the engine.
// The key lies in the vault. It reaches the engine through its environment and is never shown, logged or sent to a page.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HUSH } from './redact.mjs';
const P = (id, name, env, page, more = {}) => ({ id, name, env, page, ...more });
export const KNOWN = [
  P('deepseek', 'DeepSeek', 'DEEPSEEK_API_KEY', 'https://platform.deepseek.com/api_keys'),
  P('openai', 'OpenAI', 'OPENAI_API_KEY', 'https://platform.openai.com/api-keys'),
  P('anthropic', 'Anthropic', 'ANTHROPIC_API_KEY', 'https://console.anthropic.com/settings/keys'),
  P('google', 'Google Gemini', 'GEMINI_API_KEY', 'https://aistudio.google.com/apikey'),
  P('xai', 'xAI', 'XAI_API_KEY', 'https://console.x.ai'),
  P('openrouter', 'OpenRouter', 'OPENROUTER_API_KEY', 'https://openrouter.ai/keys'),
  P('mistral', 'Mistral', 'MISTRAL_API_KEY', 'https://console.mistral.ai/api-keys'),
  P('zai', 'Z.AI', 'ZHIPU_API_KEY', 'https://z.ai/manage-apikey/apikey-list'),
  P('zai-coding-plan', 'Z.AI Coding Plan', 'ZHIPU_API_KEY', 'https://z.ai/manage-apikey/apikey-list'),
  P('moonshotai', 'Moonshot', 'MOONSHOT_API_KEY', 'https://platform.moonshot.ai/console/api-keys'),
  P('minimax', 'MiniMax', 'MINIMAX_API_KEY', 'https://platform.minimax.io'),
  P('alibaba', 'Alibaba Qwen', 'DASHSCOPE_API_KEY', 'https://bailian.console.alibabacloud.com'),
  P('groq', 'Groq', 'GROQ_API_KEY', 'https://console.groq.com/keys'),
  P('cerebras', 'Cerebras', 'CEREBRAS_API_KEY', 'https://cloud.cerebras.ai'),
  P('togetherai', 'Together', 'TOGETHER_API_KEY', 'https://api.together.ai/settings/api-keys'),
  P('fireworks-ai', 'Fireworks', 'FIREWORKS_API_KEY', 'https://app.fireworks.ai/settings/users/api-keys'),
  P('deepinfra', 'DeepInfra', 'DEEPINFRA_API_KEY', 'https://deepinfra.com/dash/api_keys'),
  P('nvidia', 'Nvidia', 'NVIDIA_API_KEY', 'https://build.nvidia.com'),
  P('huggingface', 'Hugging Face', 'HF_TOKEN', 'https://huggingface.co/settings/tokens'),
  P('perplexity', 'Perplexity', 'PERPLEXITY_API_KEY', 'https://www.perplexity.ai/settings/api'),
  P('cohere', 'Cohere', 'COHERE_API_KEY', 'https://dashboard.cohere.com/api-keys'),
  P('vercel', 'Vercel AI Gateway', 'AI_GATEWAY_API_KEY', 'https://vercel.com/ai-gateway'),
  P('ollama-cloud', 'Ollama Cloud', 'OLLAMA_API_KEY', 'https://ollama.com/settings/keys'),
  P('xiaomi', 'Xiaomi MiMo', 'XIAOMI_API_KEY', 'https://platform.xiaomimimo.com'),
];
const here = h =>
  h === 'localhost' ||
  h === '[::1]' ||
  (/^[\d.]+$/.test(h) && /^(127|10)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)) ||
  h.endsWith('.local');
// A key never travels in the open: plain http only to this computer and the user's own network.
export function address(s) {
  let u;
  try {
    u = new URL(String(s ?? '').trim());
  } catch {
    throw new Error('That is not an address. It looks like https://api.example.com/v1.');
  }
  if (u.username || u.password || !(u.protocol === 'https:' || (u.protocol === 'http:' && here(u.hostname))))
    throw new Error('The address has to start with https://. Only your own network may use http://.');
  u.hash = '';
  u.search = '';
  return u.href.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/, '');
}
const plain = (s, key) => {
  s = String(s ?? '').split('\n')[0];
  if (key) s = s.split(key).join('…');
  return s.replace(/\b(sk|gsk|xai|key|AIza)[\w-]{8,}/g, '…').slice(0, 200);
};
export class Keys {
  // make(id, env) sets up its engine, drop(id) ends it, probe(id) says one word through it, engine() makes sure the engine is on this computer.
  constructor({ data, vault, make, drop, probe, engine = async () => {}, ask = fetch }) {
    this.dir = path.join(data, 'keys');
    this.vault = vault;
    this.make = make;
    this.drop = drop;
    this.probe = probe;
    this.engine = engine;
    this.ask = ask;
    this.list = [];
    this.trouble = new Map();
  }
  file() {
    return path.join(this.dir, 'keys.json');
  }
  save() {
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(`${this.file()}.new`, JSON.stringify(this.list, null, 1));
    renameSync(`${this.file()}.new`, this.file());
  }
  async load() {
    try {
      this.list = JSON.parse(readFileSync(this.file(), 'utf8'));
    } catch {}
    if (!Array.isArray(this.list)) this.list = [];
    for (const x of this.list)
      try {
        const { key } = await this.vault.get(`key:${x.id}`);
        if (!key && !x.url) throw new Error('Its key is gone. Put it in again.');
        this.make(x.id, this.env(x, key));
        this.trouble.delete(x.id);
      } catch (e) {
        this.trouble.set(x.id, plain(e.message));
      }
    return this;
  }
  has(id) {
    return this.list.some(x => x.id === id);
  }
  env(x, key) {
    if (key?.length > 7) HUSH.add(key);
    const k = KNOWN.find(k => k.id === x.id),
      d = path.join(this.dir, x.id),
      own = x.url
        ? {
            providers: {
              [x.id]: {
                name: x.name,
                package: '@opencode/ai/providers/openai-compatible',
                settings: { baseURL: x.url, ...(key ? { apiKey: '{env:HUDDL_KEY}' } : {}) },
                models: Object.fromEntries(
                  (x.models ?? []).map(m => [
                    m,
                    { name: m, capabilities: { tools: true, input: ['text'], output: ['text'] } },
                  ]),
                ),
              },
            },
          }
        : {};
    return {
      XDG_DATA_HOME: path.join(d, 'data'),
      XDG_CONFIG_HOME: path.join(d, 'config'),
      XDG_STATE_HOME: path.join(d, 'state'),
      ...(key ? { [k?.env ?? 'HUDDL_KEY']: key } : {}),
      config: { enabled_providers: [x.id], ...own },
    };
  }
  view() {
    return {
      known: KNOWN.map(({ id, name, page }) => ({ id, name, page })),
      have: this.list.map(x => ({
        id: x.id,
        name: x.name,
        ...(x.url ? { url: x.url } : {}),
        page: KNOWN.find(k => k.id === x.id)?.page ?? '',
        ...(this.trouble.has(x.id) ? { trouble: this.trouble.get(x.id) } : {}),
      })),
    };
  }
  // Nothing is kept until one word came back through it.
  async add({ id, name, url, key }) {
    key = String(key ?? '').trim();
    if (/\s/.test(key) || key.length > 4000) throw new Error('That does not look like a key: it has spaces in it.');
    let x = KNOWN.find(k => k.id === id),
      old = this.list.find(o => o.id === id);
    if (x) {
      if (!key) throw new Error('Paste the key first.');
      x = { id: x.id, name: x.name };
    } else {
      url = address(url ?? old?.url);
      name =
        String(name ?? old?.name ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40) || new URL(url).hostname.replace(/^(api|www)\./, '');
      id =
        old?.id ??
        `own-${
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 30) || 'provider'
        }`;
      if (!old) {
        let n = 2;
        const first = id;
        while (this.has(id)) id = `${first}-${n++}`;
      }
      key ||= old && old.url === url ? ((await this.vault.get(`key:${old.id}`)).key ?? '') : '';
      let r;
      try {
        r = await this.ask(`${url}/models`, {
          headers: key ? { authorization: `Bearer ${key}` } : {},
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        throw new Error('Nothing answered at that address.');
      }
      if (r.status === 401 || r.status === 403) throw new Error('It did not accept this key.');
      const l = r.ok ? await r.json().catch(() => null) : null,
        models = (l?.data ?? l?.models ?? [])
          .map(m => String(m.id ?? m.name ?? ''))
          .filter(m => m && m.length < 100 && !/embed|whisper|tts|rerank|moderation/i.test(m))
          .slice(0, 300);
      if (!models.length)
        throw new Error(
          'It answered, but named no models. Check that the address ends the way its maker says, often in /v1.',
        );
      x = { id, name, url, models };
    }
    if (this.busy) throw new Error('Another one is just being tried. A moment.');
    this.busy = true;
    try {
      await this.engine();
      this.make(x.id, this.env(x, key));
      let warn = '';
      try {
        await this.probe(x.id);
      } catch (e) {
        if (/authenticat|unauthori[sz]ed|invalid.{0,20}key|api.?key|\b40[13]\b/i.test(e.message))
          throw new Error('It did not accept this key.');
        warn = plain(e.message, key);
      }
      await this.vault.set(`key:${x.id}`, { key });
      this.list = [...this.list.filter(o => o.id !== x.id), x];
      this.trouble.delete(x.id);
      if (warn) this.trouble.set(x.id, warn);
      this.save();
      return x;
    } catch (e) {
      this.drop(x.id);
      if (old) await this.load();
      throw new Error(plain(e.message, key));
    } finally {
      this.busy = false;
    }
  }
  async remove(id) {
    if (!this.has(id)) return;
    this.list = this.list.filter(x => x.id !== id);
    this.trouble.delete(id);
    this.drop(id);
    this.save();
    await this.vault.set(`key:${id}`, null);
  }
}

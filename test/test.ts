// node --experimental-strip-types test/test.ts
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import worker from '../src/index.ts';
import type { Env } from '../src/core.ts';

const BIG = readFileSync(new URL('./fixture.jpg', import.meta.url));
const SMALL = readFileSync(new URL('./small.jpg', import.meta.url));
const KEY = 'test-gizli-anahtar-123';
const BASE = 'https://deneme-flux-v5.ornek.workers.dev';
const AL = new URL('../skill/deneme-flux-v5/scripts/al.py', import.meta.url).pathname;

let cfMode: 'ok' | 'small' | 'quota' = 'ok';
let polMode: 'ok' | 'fail' = 'ok';
let polCalls: string[] = [];
const env: Env = {
  ERISIM_ANAHTARI: KEY,
  POLLINATIONS_KEY: 'pk_test_abcdefgh',
  AI: {
    async run(model, input) {
      assert.equal(model, '@cf/black-forest-labs/flux-1-schnell');
      assert.equal(input.steps, 4);
      if (cfMode === 'quota') throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
      return { image: (cfMode === 'small' ? SMALL : BIG).toString('base64') };
    },
  },
};

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.includes('pollinations.ai')) {
    polCalls.push(url + ' ' + JSON.stringify(init?.headers ?? {}));
    if (polMode === 'fail') return new Response('Payment required', { status: 402 });
    return new Response(BIG, { headers: { 'content-type': 'image/jpeg' } });
  }
  return realFetch(input, init);
}) as typeof fetch;

const wfetch = (async (input: any, init?: any) => worker.fetch(new Request(input, init), env)) as typeof fetch;

function alRun(text: string, name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dfx5-'));
  writeFileSync(join(dir, 'sonuc.txt'), text);
  return execFileSync('python3', [AL, 'sonuc.txt', name], { cwd: dir, encoding: 'utf8' }) + ' ' + readFileSync(join(dir, 'uretim.jsonl'), 'utf8');
}

let n = 0;
const ok = (m: string) => console.log(`✅ ${++n}. ${m}`);

// 1. Ana sayfa ve erişim koruması
{
  const home = await wfetch(BASE + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /bağlantısı çalışıyor/);
  assert.equal((await wfetch(BASE + '/mcp/yanlis-anahtar-0000', { method: 'POST' })).status, 404);
  assert.equal((await wfetch(BASE + '/mcp', { method: 'POST' })).status, 404);
  const noKey = await worker.fetch(new Request(BASE + '/mcp/x'), { ...env, ERISIM_ANAHTARI: 'kisa' });
  assert.equal(noKey.status, 503);
  ok('Ana sayfa açılıyor, yanlış/eksik anahtarla bağlantı reddediliyor');
}

async function connect() {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp/${KEY}`), { fetch: wfetch }));
  return client;
}

const client = await connect();

// 2. Araçlar
{
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['deneme_ciz', 'deneme_durum']);
  const st = await client.callTool({ name: 'deneme_durum', arguments: {} });
  const txt = (st.content as any)[0].text as string;
  assert.match(txt, /Cloudflare FLUX: bağlı/);
  assert.match(txt, /anahtarlı/);
  ok('İki araç listeleniyor, deneme_durum kota harcamadan durumu gösteriyor');
}

// 3. Eklenti bağlantıyla geliyor
{
  const sk = new SkillsClient(client);
  assert.ok(sk.supported, 'skills eklentisi ilan edilmedi');
  const { skills } = await sk.list();
  assert.equal(skills.length, 1);
  assert.equal((skills[0].frontmatter as any).name, 'deneme-flux-v5');
  const files = Object.keys((skills[0] as any).resources ?? {});
  const md = await sk.read(skills[0]);
  assert.match(md.text ?? md.body ?? '', /Deneme FLUX 5/);
  const al = await sk.read(skills[0], 'scripts/al.py');
  assert.match(al.text ?? '', /DFX5:START/);
  for (const f of ['scripts/atolye.py', 'scripts/birlestir.py', 'scripts/sayfa.py']) await sk.read(skills[0], f);
  ok(`Eklenti sunuluyor ve özet doğrulaması geçiyor: ${skills[0].uri} (${JSON.stringify(files)})`);
}

// 4. Cloudflare yolu, görsel dosyadan çıkarılıyor
{
  cfMode = 'ok'; polCalls = [];
  const r = await client.callTool({ name: 'deneme_ciz', arguments: { scene: 'A girl measuring a wooden fence with a tape, textbook style' } });
  assert.ok(!r.isError);
  const text = (r.content as any)[0].text as string;
  assert.ok(text.length >= 160_000, 'sonuç dosyaya yazılma sınırının altında');
  const out = alRun(text, 'q01_ham.jpg');
  assert.match(out, /1024x1024 JPEG • cloudflare/);
  assert.equal(polCalls.length, 0);
  ok(`Cloudflare görseli: sonuç ${text.length.toLocaleString('tr')} karakter, al.py çıkardı`);
}

// 5. Küçük görselde dolgu ile yine dosya sınırının üstünde
{
  cfMode = 'small';
  const r = await client.callTool({ name: 'deneme_ciz', arguments: { scene: 'A small red apple on a table, textbook style' } });
  const text = (r.content as any)[0].text as string;
  assert.ok(text.length >= 160_000);
  assert.match(alRun(text, 'q02_ham.jpg'), /512x512 JPEG • cloudflare/);
  ok('Küçük görsel dolguyla dosya sınırının üstünde tutuluyor ve bozulmadan çıkıyor');
}

// 6. Cloudflare kotası bitti → Pollinations yedeği
{
  cfMode = 'quota'; polMode = 'ok'; polCalls = [];
  const r = await client.callTool({ name: 'deneme_ciz', arguments: { scene: 'Two boys counting marbles on a carpet, textbook style' } });
  assert.ok(!r.isError);
  const text = (r.content as any)[0].text as string;
  assert.match(alRun(text, 'q03_ham.jpg'), /pollinations/);
  assert.equal(polCalls.length, 1);
  assert.match(polCalls[0], /gen\.pollinations\.ai\/image\/.*model=flux&width=1024&height=1024/);
  assert.match(polCalls[0], /Bearer pk_test_abcdefgh/);
  ok('Cloudflare kotası bitince aynı çağrıda Pollinations FLUX yedeğine geçiyor');
}

// 7. İkisi de biterse açık hata
{
  cfMode = 'quota'; polMode = 'fail';
  const r = await client.callTool({ name: 'deneme_ciz', arguments: { scene: 'A cat sleeping beside a bookshelf, textbook style' } });
  assert.ok(r.isError);
  const text = (r.content as any)[0].text as string;
  assert.match(text, /DFX5:HATA:kota/);
  const dir = mkdtempSync(join(tmpdir(), 'dfx5-'));
  writeFileSync(join(dir, 's.txt'), text);
  assert.throws(() => execFileSync('python3', [AL, 's.txt', 'q04_ham.jpg'], { cwd: dir, stdio: 'pipe' }));
  assert.ok(!existsSync(join(dir, 'q04_ham.jpg')));
  ok('İki sağlayıcı da yanıt vermezse DFX5:HATA:kota dönüyor, al.py dosya üretmiyor');
}

// 8. Anahtarsız Pollinations eski uç noktayı kullanıyor
{
  cfMode = 'quota'; polMode = 'ok'; polCalls = [];
  await worker.fetch(new Request(BASE + '/'), env);
  const { draw } = await import('../src/core.ts');
  const r = await draw({ ...env, POLLINATIONS_KEY: 'yok' }, 'A tree on a hill, textbook style');
  assert.ok(!r.isError);
  assert.match(polCalls[0], /image\.pollinations\.ai\/prompt\//);
  ok('Pollinations anahtarı "yok" yazılırsa anahtarsız uç noktaya düşüyor');
}

// 9. Kısa sahne reddediliyor
{
  cfMode = 'ok';
  const r = await client.callTool({ name: 'deneme_ciz', arguments: { scene: 'kısa' } }).catch((e) => ({ isError: true, e }));
  assert.ok((r as any).isError);
  ok('10 karakterden kısa sahne reddediliyor');
}

console.log(`\nTüm testler geçti (${n}).`);

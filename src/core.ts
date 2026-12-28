// Deneme FLUX V5: Claude için görsel üretim bağlantısı (Cloudflare Worker).
// Önce Cloudflare Workers AI FLUX, kota bitince Pollinations FLUX yedeği.
// Eklentiyi (skill) de bağlantıyla birlikte sunar.
import { SkillsExtension, memorySkillFiles } from '@modelcontextprotocol/server/ext/skills';
import { SKILL_FILES } from './skillFiles.ts';

export interface Env {
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  ERISIM_ANAHTARI?: string;
  POLLINATIONS_KEY?: string;
  POLLINATIONS_MODEL?: string;
  CF_MODEL?: string;
}

export const VERSION = '5.0.0';
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
// claude.ai, ~150.000 karakteri aşan araç sonuçlarını çalışma alanına dosya olarak yazar.
// Görselin dosyaya düşmesi için sonucu bu sınırın üzerinde tutuyoruz.
const MIN_RESULT_CHARS = 160_000;

type Img = { bytes: Uint8Array; b64: string; mime: string; saglayici: 'cloudflare' | 'pollinations'; model: string };

export let skillsPromise: Promise<SkillsExtension> | undefined;
export function skills(): Promise<SkillsExtension> {
  skillsPromise ??= SkillsExtension.load(memorySkillFiles(SKILL_FILES), { strict: true });
  return skillsPromise;
}

export function set(v?: string): string | undefined {
  const t = (v ?? '').trim();
  return t.length >= 8 && t.toLowerCase() !== 'yok' ? t : undefined;
}

function b64ToBytes(b64: string): Uint8Array {
  const B = (globalThis as any).Buffer;
  if (B) return new Uint8Array(B.from(b64, 'base64'));
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  const B = (globalThis as any).Buffer;
  if (B) return B.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function sniff(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  return undefined;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('');
}

async function cloudflare(env: Env, prompt: string, seed: number): Promise<Img> {
  if (!env.AI) throw new Error('Workers AI bağlı değil');
  const model = env.CF_MODEL || CF_MODEL;
  const r = (await env.AI.run(model, { prompt, steps: 4, seed })) as { image?: string } | null;
  const b64 = typeof r?.image === 'string' ? r.image.replace(/^data:[^,]+,/, '') : '';
  const bytes = b64 ? b64ToBytes(b64) : new Uint8Array();
  const mime = sniff(bytes);
  if (bytes.length < 5000 || !mime) throw new Error('Cloudflare geçerli görsel döndürmedi');
  return { bytes, b64, mime, saglayici: 'cloudflare', model };
}

async function pollinations(env: Env, prompt: string, seed: number): Promise<Img> {
  const model = (env.POLLINATIONS_MODEL || 'flux').trim();
  const q = new URLSearchParams({ model, width: '1024', height: '1024', seed: String(seed), nologo: 'true', private: 'true', enhance: 'false', safe: 'true' });
  const key = set(env.POLLINATIONS_KEY);
  const url = key
    ? `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${q}`
    : `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q}`;
  const res = await fetch(url, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(100_000) });
  if (!res.ok) throw new Error(`Pollinations HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const mime = sniff(bytes);
  if (bytes.length < 5000 || !mime) throw new Error('Pollinations geçerli görsel döndürmedi');
  return { bytes, b64: bytesToB64(bytes), mime, saglayici: 'pollinations', model };
}

const QUOTA = /neuron|4006|quota|kota|allocation|429|402|rate.?limit|capacity|too many/i;

export async function draw(env: Env, scene: string): Promise<{ text: string; isError: boolean }> {
  const prompt = scene.trim();
  const seed = Math.floor(Math.random() * 2_000_000_000);
  const errors: string[] = [];
  let img: Img | undefined;
  for (const p of [cloudflare, pollinations]) {
    try {
      img = await p(env, prompt, seed);
      break;
    } catch (e) {
      errors.push(`${p.name}: ${(e as Error).message || String(e)}`.slice(0, 300));
    }
  }
  if (!img) {
    const kind = errors.every((m) => QUOTA.test(m)) ? 'kota' : 'hata';
    return { isError: true, text: `DFX5:HATA:${kind} • ${errors.join(' | ')}:HATA\nGörsel üretilemedi. Bekleyen soruları kaydet, hazır olanları tamamla.` };
  }
  const meta = { surum: VERSION, saglayici: img.saglayici, model: img.model, mime: img.mime, bayt: img.bytes.length, sha256: await sha256(img.bytes), not: errors.length ? errors.join(' | ') : undefined };
  let text =
    `Deneme FLUX V5 görseli hazır • ${img.saglayici} / ${img.model}. ` +
    `Bu sonuç dosyaya yazılır; görseli python scripts/al.py <sonuç dosyası> qNN_ham.jpg ile çıkar.\n` +
    `DFX5:META:${JSON.stringify(meta)}:META\nDFX5:START:${img.b64}:DFX5:END\n`;
  if (text.length < MIN_RESULT_CHARS) text += 'DOLGU:' + '.'.repeat(MIN_RESULT_CHARS - text.length) + '\n';
  return { isError: false, text };
}

export function status(env: Env, skillCount: number): string {
  const lines = [
    `Deneme FLUX V5 bağlantısı çalışıyor • sürüm ${VERSION}`,
    `Cloudflare FLUX: ${env.AI ? 'bağlı' : 'BAĞLI DEĞİL'} (${env.CF_MODEL || CF_MODEL}, günlük ücretsiz 10.000 Neuron ≈ 57 görsel)`,
    `Pollinations yedeği: ${set(env.POLLINATIONS_KEY) ? 'anahtarlı (' : 'anahtarsız, yavaş olabilir ('}${env.POLLINATIONS_MODEL || 'flux'})`,
    `Eklenti: ${skillCount} adet (deneme-flux-v5)`,
  ];
  return lines.join('\n');
}


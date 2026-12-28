// Deneme FLUX V5: Claude için görsel üretim bağlantısı (Cloudflare Worker).
// Cloudflare ana dosyada yalnız varsayılan dışa aktarıma izin verir; mantık core.ts içinde.
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import type { SkillsExtension } from '@modelcontextprotocol/server/ext/skills';
import { z } from 'zod';
import { SKILL_FILES } from './skillFiles.ts';
import { type Env, VERSION, draw, status, skills, set } from './core.ts';

function buildServer(env: Env, ext: SkillsExtension): McpServer {
  const server = new McpServer(
    { name: 'deneme-flux-v5', version: VERSION },
    { extensions: [ext], instructions: 'Türkçe matematik denemelerine görsel üretmek için deneme-flux-v5 eklentisini kullan. deneme_ciz sonucu büyüktür, çalışma alanına dosya olarak yazılır.' },
  );
  server.registerTool(
    'deneme_ciz',
    {
      title: 'Deneme görseli çiz',
      description:
        'Create one wordless textbook illustration (1024x1024). Anonymous English scene only. Never send names, PDF, exam text or student data. ' +
        'The result is large (base64 image) and is saved to the code sandbox as a file; extract it with scripts/al.py from the deneme-flux-v5 skill. ' +
        'Tries Cloudflare FLUX first, then the Pollinations FLUX fallback automatically.',
      inputSchema: z.object({ scene: z.string().min(10).max(1200).describe('Anonymous English scene description') }),
      annotations: { readOnlyHint: false, openWorldHint: true, idempotentHint: false },
    },
    async ({ scene }) => {
      const r = await draw(env, scene);
      return { content: [{ type: 'text', text: r.text }], isError: r.isError };
    },
  );
  server.registerTool(
    'deneme_durum',
    {
      title: 'Kurulumu kontrol et',
      description: 'Shows whether Cloudflare FLUX and the Pollinations fallback are configured. Generates nothing and uses no quota.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => ({ content: [{ type: 'text', text: status(env, Object.keys(SKILL_FILES).filter((k) => k.endsWith('SKILL.md')).length) }] }),
  );
  return server;
}

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const PAGE = (host: string) => `<!doctype html><meta charset="utf-8"><title>Deneme FLUX V5</title>
<body style="font-family:system-ui;max-width:640px;margin:40px auto;line-height:1.6">
<h1>Deneme FLUX V5 bağlantısı çalışıyor ✅</h1>
<p>Claude'a eklenecek adres şudur (sondaki kelimeyi kurulumda yazdığınız gizli kelimeyle değiştirin):</p>
<pre style="background:#f3f3f3;padding:12px;border-radius:8px">https://${host}/mcp/GIZLI-KELIMENIZ</pre>
<p>Claude › Plugins (Eklentiler) › Add › Add custom connector bölümüne yapıştırın.</p></body>`;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length === 0) return new Response(PAGE(url.host), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parts[0] !== 'mcp') return new Response('Bulunamadı', { status: 404 });
    const key = set(env.ERISIM_ANAHTARI);
    if (!key || key.length < 12) return new Response('Kurulum eksik: ERISIM_ANAHTARI en az 12 karakter olmalı.', { status: 503 });
    if (parts.length !== 2 || !same(parts[1], key)) return new Response('Bulunamadı', { status: 404 });
    const ext = await skills();
    const handler = createMcpHandler(() => buildServer(env, ext));
    return handler.fetch(request);
  },
};

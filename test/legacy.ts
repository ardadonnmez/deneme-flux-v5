import worker from '../src/index.ts';
import { type Env, draw } from '../src/core.ts';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const BIG = readFileSync(new URL('./fixture.jpg', import.meta.url));
const env: Env = { ERISIM_ANAHTARI: 'test-gizli-anahtar-123', AI: { async run() { return { image: BIG.toString('base64') }; } } };
const u = 'https://x.workers.dev/mcp/test-gizli-anahtar-123';
const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
for (const pv of ['2025-06-18', '2025-11-25']) {
  const post = async (body: any, extra: any = {}) => { const r = await worker.fetch(new Request(u, { method: 'POST', headers: { ...h, ...extra }, body: JSON.stringify(body) }), env); return [r.status, await r.text()] as const; };
  const [s1, b1] = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: pv, capabilities: {}, clientInfo: { name: 'claude-ai', version: '0.1' } } });
  const [s2, b2] = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, { 'mcp-protocol-version': pv });
  console.log(pv, 'initialize', s1, /deneme-flux-v5/.test(b1) ? 'OK' : b1.slice(0, 200), '| tools/list', s2, (b2.match(/"name":"deneme_\w+"/g) || []).join(','), '| skills ext:', /io.modelcontextprotocol\/skills/.test(b1));
}
// claude.ai sonucu JSON içinde saklarsa
const r = await draw(env, 'A tree on a hill, textbook style');
const wrapped = JSON.stringify({ content: [{ type: 'text', text: r.text }] }).replace(/\//g, '\\/');
const dir = mkdtempSync(join(tmpdir(), 'dfx5-')); writeFileSync(join(dir, 'tool_result.json'), wrapped);
console.log('JSON sarılı:', execFileSync('python3', [new URL('../skill/deneme-flux-v5/scripts/al.py', import.meta.url).pathname, 'tool_result.json', 'q09_ham.jpg'], { cwd: dir, encoding: 'utf8' }).trim());

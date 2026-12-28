// skill/ klasöründeki dosyaları src/skillFiles.ts içine gömer. Eklenti değişince: npm run skill
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const root = new URL('../skill/', import.meta.url).pathname;
const out = {};
(function walk(d) {
  for (const n of readdirSync(d).sort()) {
    if (n.startsWith('.') || n === '__pycache__') continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p); else out[relative(root, p)] = readFileSync(p, 'utf8');
  }
})(root);
writeFileSync(new URL('../src/skillFiles.ts', import.meta.url),
  '// Otomatik üretildi: npm run skill. Elle düzenleme.\nexport const SKILL_FILES: Record<string, string> = ' + JSON.stringify(out, null, 1) + ';\n');
console.log('Gömülen dosyalar:', Object.keys(out).join(', '));

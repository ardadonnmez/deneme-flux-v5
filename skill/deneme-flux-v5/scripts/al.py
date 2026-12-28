"""python al.py <deneme_ciz sonuç dosyası> q02_ham.jpg

deneme_ciz aracının sonucundan görseli çıkarır, doğrular ve kaydeder.
Sonuç Claude'un çalışma alanına dosya olarak yazılır. Bu betik o dosyadaki
DFX5 işaretleri arasındaki görseli okur. Hangi sağlayıcının çizdiğini
uretim.jsonl dosyasına ekler (atolye.py raporu bunu kullanır).
"""
import sys, re, json, base64, hashlib, io
from pathlib import Path
from datetime import datetime, timezone
from PIL import Image


def fail(msg):
    sys.exit('HATA: ' + msg)


def main(src, out):
    s = Path(src)
    o = Path(out)
    if not s.is_file():
        fail('Sonuç dosyası bulunamadı: ' + src)
    if o.exists():
        fail('Bu adla dosya var, benzersiz bir ad seç: ' + out)
    if not re.fullmatch(r'[A-Za-z0-9_-]+\.(jpg|jpeg|png)', o.name) or o.parent != Path('.'):
        fail('Çıkış adı q02_ham.jpg biçiminde ve iş klasöründe olmalı')
    text = s.read_text(encoding='utf-8', errors='replace')
    if 'DFX5:HATA:' in text and 'DFX5:START:' not in text:
        m = re.search(r'DFX5:HATA:(.*?):HATA', text, re.S)
        fail('Araç görsel üretemedi: ' + (m.group(1).strip() if m else 'bilinmeyen hata'))
    meta_m = re.search(r'DFX5:META:(.*?):META', text, re.S)
    data_m = re.search(r'DFX5:START:(.*?):DFX5:END', text, re.S)
    if not meta_m or not data_m:
        fail('Dosyada görsel verisi yok. Bu dosya deneme_ciz sonucu mu?')
    meta_raw = meta_m.group(1).replace('\\"', '"').replace('\\\\', '\\')
    try:
        meta = json.loads(meta_raw)
    except json.JSONDecodeError:
        fail('Görsel bilgisi okunamadı')
    b64 = re.sub(r'[^A-Za-z0-9+/=]', '', data_m.group(1))
    raw = base64.b64decode(b64)
    digest = hashlib.sha256(raw).hexdigest()
    if meta.get('sha256') and meta['sha256'] != digest:
        fail('Görsel eksik ya da bozuk geldi (özet uyuşmuyor). Aynı sonucu tekrar çağırma, durumu kaydet.')
    with Image.open(io.BytesIO(raw)) as im:
        im.load()
        fmt = im.format
        size = im.size
    want = 'PNG' if o.suffix.lower() == '.png' else 'JPEG'
    if fmt != want:
        o = o.with_suffix('.png' if fmt == 'PNG' else '.jpg')
        if o.exists():
            fail('Bu adla dosya var: ' + o.name)
    o.write_bytes(raw)
    rec = dict(utc=datetime.now(timezone.utc).isoformat(), dosya=o.name,
               saglayici=meta.get('saglayici', '?'), model=meta.get('model', '?'),
               boyut=list(size), sha256=digest)
    with open('uretim.jsonl', 'a', encoding='utf-8') as f:
        f.write(json.dumps(rec, ensure_ascii=False) + '\n')
    print(f"{o.name} kaydedildi • {size[0]}x{size[1]} {fmt} • {rec['saglayici']} / {rec['model']}")


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])

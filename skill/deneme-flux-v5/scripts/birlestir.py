"""python paketle.py takip.json teslim_v02.zip"""
import sys,json,zipfile,hashlib,re,io
from pathlib import Path
from PIL import Image,ImageOps

def require(value,msg):
    if not value: raise ValueError(msg)

def load(folder,name,formats):
    require(isinstance(name,str) and name and '/' not in name and '\\' not in name and ':' not in name,'Dosya adı eksik ya da geçersiz')
    p=folder/name
    require(p.is_file() and not p.is_symlink() and p.stat().st_size<80000000,'Dosya yok veya geçersiz')
    with Image.open(p) as im:
        require(im.format in formats and im.width*im.height<=25000000,'Görüntü biçimi veya boyutu geçersiz')
        im.load()
        return im.convert('RGBA')

def pack(src,dest):
    data=json.loads(src.read_text(encoding='utf-8-sig'))
    ids=data['secim']
    rows=data['isler']
    require(ids and len(set(ids))==len(ids) and all(re.fullmatch(r'[a-zA-Z0-9_-]+',i) for i in ids),'Seçim boş veya tekrarlı')
    used=[i for r in rows for i in r['sorular']]
    require(sorted(used)==sorted(ids) and all(r['sorular'] for r in rows),'Seçimde eksik, fazla veya tekrarlı soru')
    seen=set()
    for row in rows:
        if row['durum']!='hazir':continue
        try:
            require(row.get('arac')=='deneme_ciz' and row.get('kontrol') is True,'FLUX veya inceleme kaydı eksik')
            raw=load(src.parent,row.get('ham'),('JPEG','PNG'))
            require(raw.getchannel('A').getextrema()==(255,255),'Saydam ham görüntü')
            digest=hashlib.sha256(raw.tobytes()).hexdigest()
            require(digest not in seen,'Başka sorunun ham görseli tekrar kullanılmış')
            overlay=load(src.parent,row.get('katman'),('PNG',))
            require(overlay.width*raw.height==overlay.height*raw.width,'Katman oranı farklı')
            require(sum(overlay.getchannel('A').histogram()[:128])>=.20*overlay.width*overlay.height,'Katman sahneyi kapatıyor')
            require(overlay.getchannel('A').getbbox(),'Veri katmanı boş')
            merged=Image.alpha_composite(raw.resize(overlay.size,Image.Resampling.LANCZOS),overlay).convert('RGB')
            name='-'.join(row['sorular'])+'_flux.png'
            require(not (src.parent/name).is_symlink(),'Çıkış bağlantı olamaz')
            merged.save(src.parent/name)
            row.update(png=name,sha256=digest,png_sha256=hashlib.sha256((src.parent/name).read_bytes()).hexdigest())
            seen.add(digest)
        except (ValueError,OSError,Image.DecompressionBombError) as e:
            row.update(durum='kontrol',neden=str(e))
            row.pop('png',None)
    ready=[r for r in rows if r['durum']=='hazir']
    count=sum(len(r['sorular']) for r in ready)
    lines=[('DOSYALAR TAM' if count==len(ids) else 'KISMİ')+f' • {count}/{len(ids)} soru • {len(ready)}/{len(rows)} görsel']
    for r in rows:
        lines.append(', '.join(r['sorular'])+' — '+('FLUX + matematik katmanı • '+r['png'] if r['durum']=='hazir' else r['durum']+' • '+r.get('neden','Bekliyor')))
    report='\n'.join(lines)
    print(report)
    with zipfile.ZipFile(dest,'x',zipfile.ZIP_DEFLATED) as z:
        for r in ready:z.write(src.parent/r['png'],r['png'])
        z.writestr('Durum.txt',report.encode('utf-8-sig'))
        z.writestr('takip.json',json.dumps(data,ensure_ascii=False,indent=2))
    return count
if __name__=='__main__':
    if len(sys.argv)!=3:sys.exit(__doc__)
    pack(Path(sys.argv[1]),Path(sys.argv[2]))

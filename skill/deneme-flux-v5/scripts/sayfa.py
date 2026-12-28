"""python sayfa.py kaynak.pdf yerlesim.json prova.pdf"""
import sys,json,hashlib,math,re
from pathlib import Path
try:import pymupdf as fitz
except ImportError:import fitz
def check(x,msg):
    if not x:raise ValueError(msg)
def rect(values,area):
    check(len(values)==4 and all(math.isfinite(a) for a in values),'Geçersiz koordinat')
    r=fitz.Rect(*values)
    check(not r.is_empty and area.contains(r),'Kutu sayfa dışında')
    return r
def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def build(src,plan,out):
    check(not out.exists() and out.suffix=='.pdf','Yeni PDF adı seçin')
    job=json.loads(plan.read_text())
    track=json.loads(Path('takip.json').read_text())
    check(job['kaynak_sha256']==digest(src),'Kaynak PDF değişti')
    ready={'-'.join(r['sorular']):r for r in track['isler'] if r['durum']=='hazir'}
    check(ready and set(ready)=={m['id'] for m in job['alanlar']},'Hazır soru ve alan listesi farklı')
    d=fitz.open(src)
    check(d.is_pdf and not d.needs_pass,'PDF açılamadı')
    areas={}; imgs={}; files={}
    for m in job['alanlar']:
        i=m['sayfa']-1
        check(0<=i<len(d),'Sayfa bulunamadı')
        p=d[i];check(not p.rotation,'Dönen sayfa için önce koordinatları normalleştir')
        box=rect(m['kutu'],p.rect)
        check(all(not box.intersects(b) for b in areas.setdefault(i,[])),'Çakışan kutu')
        areas[i].append(box)
        for w in p.get_text('words'):
            if box.intersects(fitz.Rect(w[:4])):
                check(w[4] in m.get('eski_yazilar',[]),'Metinle kesişim '+str(i+1)+' '+w[4])
        fn=ready[m['id']]['png']
        check(fn==m['id']+'_flux.png' and re.fullmatch('[a-zA-Z0-9_-]+[.]png',fn) and not Path(fn).is_symlink(),'Dosya adını kontrol et')
        check(digest(Path(fn))==ready[m['id']]['png_sha256'],'Görsel onay sonrası değişti')
        crop=rect(m.get('kesit',[0,0,1,1]),fitz.Rect(0,0,1,1))
        k=min(box.width/crop.width,box.height/crop.height)
        if fn not in files:
            pix=fitz.Pixmap(fn)
            check(pix.width==pix.height and not pix.alpha,'Kare RGB çıktı gerekli')
            files[fn]=pix.tobytes('jpeg',jpg_quality=95)
        x=(box.x0+box.x1-k*(crop.x0+crop.x1))/2
        y=(box.y0+box.y1-k*(crop.y0+crop.y1))/2
        p.draw_rect(box,color=None,fill=(1,1,1))
        imgs[fn]=p.insert_image(fitz.Rect(x,y,x+k,y+k),stream=files[fn],xref=imgs.get(fn,0))
        ref=p.get_contents()[-1]
        b=box*~p.transformation_matrix
        d.update_stream(ref,('q %f %f %f %f re W n\n'%(b.x0,b.y0,b.width,b.height)).encode()+d.xref_stream(ref)+b'\nQ\n')
    d.save(out,garbage=3,deflate=True)
    proof=fitz.open(out)
    check(len(proof)==len(d),'Sayfa sayısı değişti')
    for i in areas:
        proof[i].get_pixmap(matrix=fitz.Matrix(1.6,1.6)).save(str(out.with_suffix(''))+f'_s{i+1:02}.png')
    print('PROVA • kontrol edilecek sayfalar',sorted(i+1 for i in areas))
if __name__=='__main__':build(*map(Path,sys.argv[1:]))

"""Run from a new project folder. See SKILL.md for file format."""
import sys,json,hashlib,zipfile,math,re
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image,ImageDraw
from birlestir import pack,require,load
P=Path('takip.json')
def save(d):
    tmp=P.with_suffix('.tmp')
    tmp.write_text(json.dumps(d,ensure_ascii=False,indent=2))
    tmp.replace(P)
def key(r):return '-'.join(r['sorular'])
def seal(d):
    return hashlib.sha256(json.dumps([d['secim'],[r['sorular'] for r in d['isler']]]).encode()).hexdigest()
def fingerprint(r):
    h=hashlib.sha256()
    for n in ['ham','katman']:
        load(Path('.'),r[n],('PNG','JPEG') if n=='ham' else ('PNG',))
        h.update(Path(r[n]).read_bytes())
    h.update(json.dumps([key(r),r['veri'],r['kisi']],ensure_ascii=False).encode())
    return h.hexdigest()
def report(d):
    log=d['kayit']
    now=datetime.now(timezone.utc).date().isoformat()
    today=[x for x in log if x['utc'][:10]==now]
    left=d['sinir']-len(log)
    prod=[]
    if Path('uretim.jsonl').exists():
        for ln in Path('uretim.jsonl').read_text(encoding='utf-8').splitlines():
            try:prod.append(json.loads(ln))
            except json.JSONDecodeError:pass
    cf=[x for x in prod if x.get('saglayici')=='cloudflare' and x['utc'][:10]==now]
    yed=[x for x in prod if x.get('saglayici')=='pollinations']
    lines=[f"Bu proje • {len(log)} çağrı kaydı • {sum(x['tur']=='tekrar' for x in log)} tekrar • {left} proje hakkı",
           f"Üretilen ham görsel • Cloudflare {sum(x.get('saglayici')=='cloudflare' for x in prod)} • Pollinations yedeği {len(yed)}",
           f"Bugün (UTC) Cloudflare'da yaklaşık {len(cf)*172.8:.1f} Neuron harcandı (günlük ücretsiz 10.000). Yedek Neuron harcamaz.",
           "Hesap kotası ve Claude token tüketimi bu araçtan okunamaz. Tahmin 1024 px, 4 adım ve ilk test ölçümüne dayanır."]
    if d.get('kalan') is not None:
        lines.append(f"Panel ölçümünden bu yana aynı gün için yaklaşık {capacity(d)} ek çağrı" if now==d['gun'] else 'Panel ölçümü eskidi.')
    for r in d['isler']:
        k=key(r)
        lines.append(f"{k} • {r['durum']} • {sum(x['id']==k for x in log)} çağrı • {r.get('neden','')}")
    return '\n'.join(lines)
def capacity(d):
    return max(0,int(d['kalan']/172.8)-(len(d['kayit'])-d['baz']))
def main(cmd,*args):
    now=datetime.now(timezone.utc).isoformat()
    if cmd=='baslat':
        require(not P.exists(),'Yeni klasör kullan')
        d=json.loads(Path('plan.json').read_text())
        ids=d['secim']
        allids=[s for r in d['isler'] for s in r['sorular']]
        require(ids and len(set(ids))==len(ids) and sorted(ids)==sorted(allids) and all(re.fullmatch('[A-Za-z0-9_]+',s) for s in ids),'Eksik veya tekrarlı soru')
        for r in d['isler']:
            require(r['sorular'] and r['veri'] and type(r['kisi'])==int and r['kisi']>=0,'Plan eksik')
            r.update(durum='bekliyor',kontrol=False)
        d.update(kayit=[],kilit=seal(d),sinir=2*len(d['isler']),kalan=None)
        save(d)
    d=json.loads(P.read_text())
    require(d['kilit']==seal(d),'Seçim değişti')
    rows={key(r):r for r in d['isler']}
    if cmd=='panel':
        n=float(args[0])
        require(0<=n<=10000,'Kalan Neuron 0–10000 olmalı')
        d.update(kalan=n,baz=len(d['kayit']),gun=now[:10])
    elif cmd=='sinir':
        n=int(args[0])
        require(n>=len(d['kayit']),'Kayıt sayısından az olamaz')
        d['sinir']=n
    elif cmd=='cagir':
        k=args[0]; r=rows[k]
        require(r['durum'] in ('bekliyor','tekrar'),'Önce durumu kontrol et')
        require(len(d['kayit'])<d['sinir'],'Proje çağrı sınırı')
        if d.get('kalan') is not None:require(now[:10]==d['gun'] and capacity(d)>0,'Paneli tekrar kontrol et')
        n=sum(x['id']==k for x in d['kayit'])
        require(n<r.get('izin',2),'Bu soru için tekrar sınırı')
        d['kayit'].append(dict(id=k,utc=now,tur='tekrar' if n else 'ilk'))
        r.update(durum='kontrol',kontrol=False,neden='Çağrı kaydedildi, sonucu doğrula')
    elif cmd=='durum':
        k,state,note=args
        require(state in ('bilgi','kontrol','kota','hata','tekrar','bekliyor') and note.strip(),'Geçersiz durum')
        rows[k].update(durum=state,neden=note,kontrol=False)
    elif cmd=='revize':
        r=rows[args[0]]
        r.update(durum='tekrar',izin=sum(x['id']==args[0] for x in d['kayit'])+1,kontrol=False,neden='Öğretmen revizyonu')
    elif cmd=='onizle':
        k,raw,layer=args
        r=rows[k]
        require(any(x['id']==k for x in d['kayit']),'Çağrı kaydı eksik')
        a=load(Path('.'),raw,('JPEG','PNG')); b=load(Path('.'),layer,('PNG',))
        require(a.width*b.height==a.height*b.width,'Oran farklı')
        Image.alpha_composite(a.resize(b.size,Image.Resampling.LANCZOS),b).convert('RGB').save(k+'_bak.png')
        r.update(ham=raw,katman=layer,kontrol=False,durum='kontrol',neden='Görsel inceleme bekliyor',arac='deneme_ciz')
        r['iz']=fingerprint(r)
    elif cmd=='onay':
        k,people,anatomy,mathnote,layout=args
        r=rows[k]
        require(r['durum']=='kontrol' and r.get('iz')==fingerprint(r),'Önizlemeyi yenile')
        require(int(people)==r['kisi'] and all(len(x.strip())>=10 for x in args[2:]),'Kişi sayısı veya inceleme notu eksik')
        require(not r['kisi'] or anatomy.startswith('TAM '),'Anatomi incelemesi eksik')
        r.update(kontrol=True,durum='hazir',inceleme=list(args[2:]),neden='')
    elif cmd=='paket':
        v=args[0]
        require(re.fullmatch('v[0-9]+',v),'Sürüm v01 biçiminde olmalı')
        dst=Path('teslim_'+v+'.zip'); src=Path('kaynak_'+v+'.zip')
        require(not dst.exists() and not src.exists(),'Yeni sürüm seç')
        for r in rows.values():
            if r['durum']=='hazir':
                try:require(r.get('inceleme') and fingerprint(r)==r['iz'],'Kaynak değişti')
                except (KeyError,OSError,ValueError):r.update(durum='kontrol',kontrol=False,neden='Önizlemeyi yenile')
        save(d)
        pack(P,dst)
        with zipfile.ZipFile(dst) as z:d=json.loads(z.read('takip.json'))
        save(d)
        ready=[r for r in d['isler'] if r['durum']=='hazir']
        note=report(d)
        with zipfile.ZipFile(dst,'a') as z:
            z.writestr('Kullanim.txt',note.encode('utf-8-sig'))
            for j in range(0,len(ready),12):
                page=Image.new('RGB',(1200,4*424),'white')
                for i,r in enumerate(ready[j:j+12]):
                    x=i%3*400;y=i//3*424
                    with Image.open(r['png']) as im:
                        im.thumbnail((386,380));page.paste(im,(x+200-im.width//2,y+380-im.height))
                    ImageDraw.Draw(page).text((x+14,y+385),key(r),fill='black',font_size=21)
                f=f'onizleme_{v}_{j//12+1}.jpg';page.save(f,quality=92);z.write(f)
        with zipfile.ZipFile(src,'x') as z:
            z.write(P)
            for name in sorted({r[n] for r in rows.values() for n in ('ham','katman') if r.get(n)}):
                try:load(Path('.'),name,('JPEG','PNG'))
                except (OSError,ValueError):continue
                z.write(name)
    elif cmd not in ('rapor','baslat'):raise ValueError('Komutu kontrol et')
    save(d)
    print(report(d) if cmd in ('rapor','paket','baslat') else cmd+' OK')
if __name__=='__main__':main(*sys.argv[1:])

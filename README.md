# Deneme FLUX V5

Türkçe matematik denemelerine Claude içinde özgün görsel üreten bağlantı ve eklenti.
Öğretmen PDF'yi Claude'a yükler, `/deneme-flux-v5` yazar ve isteğini söyler: tüm sorular ya da seçtiği soru numaraları için görsel üretme, yenileme veya düzeltme. Görseller PDF'ye yerleştirilmiş olarak geri gelir.

- **Görsel kalitesi:** FLUX.1 schnell, 1024×1024
- **Kota:** Önce sizin Cloudflare hesabınızın günlük ücretsiz 10.000 Neuron'u (yaklaşık 57 görsel). Bitince aynı FLUX modeliyle Pollinations yedeği devreye girer.
- **Ücret:** Yok. Ödeme bilgisi istenmez.
- **Eklenti:** Bağlantıyla birlikte gelir, ayrıca ZIP yüklenmez.

## Kurulum (yaklaşık 10 dakika, bir kez)

**Gerekenler:** Claude Pro (veya üstü), ücretsiz bir GitHub hesabı, ücretsiz bir Cloudflare hesabı.

### 1. Cloudflare'a tek tıkla kurun

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/ardadonnmez/deneme-flux-v5)

1. Düğmeye basın. Cloudflare hesabınızla girin (yoksa ücretsiz açın).
2. GitHub hesabınızı bağlayın. Cloudflare bu projenin bir kopyasını sizin GitHub hesabınıza koyar.
3. Formda iki değer istenir:
   - **ERISIM_ANAHTARI:** Kendiniz uydurun. En az 12 karakter, Türkçe harf ve boşluk olmadan. Örnek: `ayse-hoca-gorsel-2027`. Bu kelime bağlantı adresinizin şifresidir, kimseyle paylaşmayın.
   - **POLLINATIONS_KEY:** İsteğe bağlı yedek anahtarı (aşağıda). Şimdilik `yok` yazabilirsiniz.
4. **Deploy** düğmesine basın ve 1–2 dakika bekleyin.
5. Açılan sayfada `https://deneme-flux-v5.<hesabınız>.workers.dev` biçiminde bir adres görürsünüz. Bu adresi açtığınızda "bağlantısı çalışıyor ✅" yazısını görmelisiniz.

### 2. Claude'a bağlayın

1. claude.ai › soldaki **Plugins** (Eklentiler) › **Add** › **Add custom connector**.
2. Ad: `Deneme FLUX`
3. Adres: `https://deneme-flux-v5.<hesabınız>.workers.dev/mcp/<ERISIM_ANAHTARI>`
   (sondaki kısma 1. adımda uydurduğunuz kelimeyi yazın)
4. **Add** düğmesine basın. Bağlantının **Skills** bölümünde `deneme-flux-v5` görünür.
5. Settings › Capabilities bölümünde **Code execution and file creation** açık olmalı.

### 3. Deneyin

Yeni bir sohbet açın. Model seçicide **Auto** yerine Sonnet veya Opus seçin. Şunu yazın:

> /deneme-flux-v5 kurulumu test et

Claude, Cloudflare FLUX'un bağlı olduğunu ve eklentinin hazır olduğunu söylemeli. Bu test kota harcamaz.

## Kullanım

PDF'yi sohbete ekleyip yazın:

> /deneme-flux-v5 Matematik bölümündeki bütün sorulara görsel hazırla. Görseli olmayanlara da ekle. Yeni PDF'yi hazırla.

> /deneme-flux-v5 Sadece 5, 9 ve 14. soruların görsellerini yenile.

> /deneme-flux-v5 13. sorudaki çocuğun eli bozuk, yeniden çiz.

## İsteğe bağlı: Pollinations yedek anahtarı

Anahtarsız yedek de çalışır ama yavaştır. Anahtar ücretsizdir:

1. [enter.pollinations.ai](https://enter.pollinations.ai) adresine GitHub ile girin.
2. Yeni bir **secret key** oluşturup kopyalayın.
3. Cloudflare panelinde: Workers & Pages › `deneme-flux-v5` › Settings › Variables and Secrets › `POLLINATIONS_KEY` değerini bu anahtarla değiştirin.

## Sık sorulanlar

- **Kotam ne zaman yenilenir?** Cloudflare kotası her gün Türkiye saatiyle 03.00'te yenilenir.
- **Görsel üretilemedi diyor.** İki sağlayıcı da o an yanıt vermiyor demektir. Biraz sonra "devam" yazın; Claude yalnız bekleyen soruları üretir.
- **Eklenti görünmüyor.** Model **Auto** olmamalı. Bağlantının sohbetin + menüsünde açık olduğundan emin olun.
- **Gizlilik:** Bağlantıya yalnız anonim İngilizce sahne tarifi gider. PDF, isim ve öğrenci bilgisi gönderilmez.

## Geliştirici notları

- `src/core.ts`: üretim mantığı (Cloudflare → Pollinations), `src/index.ts`: MCP sunucusu ve eklenti sunumu.
- Eklenti dosyaları `skill/deneme-flux-v5/` içinde. Değiştirince `npm run skill` çalıştırın (`src/skillFiles.ts` yenilenir).
- Testler: `npm test`

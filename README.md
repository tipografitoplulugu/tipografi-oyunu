# Tipografi Sözlüğü · Mobil PWA

Türkçe tipografi terimlerini etkileşimli örneklerle öğreten, telefona kurulabilen ve çevrimdışı çalışan mobil öncelikli web uygulaması (PWA).

Görsel tasarım, çalışma klasöründeki değişmeden korunan `Referans.html` dosyasına sadık kalarak oluşturulmuştur; `Referans.html` üretim derlemesine eklenmez.

## Özellikler

- **Tek deste, iki çalışma biçimi:** Açılışta doğrudan **Uyumlama / Kerning** (`AV`) kartı görünür. **Keşfet** modunda etkileşimli örnek ve kısa tanım yer alır; **Hatırla** modunda tanım gizlenir, arka yüzde tam açıklama gösterilir.
- **Etkileşimli örnekler:** Uyumlama (`AV`), Harf Döşemesi (`ARALIK`), Satırlama, Değişken Yazıyüzü (`Geist Variable` gerçek `wght` 100–900 ekseni), Zemin ve x-Yüksekliği (gerçek font ölçülerinden hesaplanır), Harf Anatomisi (SVG sıcak bölgeleri) ve Hizalama.
- **Beş karttan sonra iki soru:** Her 5 farklı kart değerlendirmesinden sonra aynı kart çerçevesinde 1 kavram sorusu (4 seçenekli) ve 1 görsel karşılaştırma sorusu (`TAVAN` gibi) açılır.
- **Aralıklı tekrar ve yerel saklama:** Doğru yanıtlarda tekrar aralıkları cihazın yerel saatine göre **1, 3, 7, 14 ve 30 gün** olarak uzar; yanlış yanıtta sıfırlanıp tekrar sırasına alınır. Tüm ilerleme **IndexedDB** içinde saklanır.
- **Türkçe Sözlük ve Destem:** `I/ı` ve `İ/i` ayrımını koruyan arama, Türkçe alfabetik sıralama, kategori ve 29 harflik baş harf filtresi. Yer imi değerlendirmeden bağımsızdır.
- **Çevrimdışı PWA:** Sürümlü Service Worker, alt yol uyumlu `manifest.webmanifest`, yerel `Geist Variable` WOFF2 fontları (Latin + Latin Extended) ve özgün 192 / 512 / maskelenebilir / Apple ana ekran simgeleri.

## Yerel Kurulum ve Çalıştırma

```bash
cd app
npm install
npm run dev
```

Birim testleri:

```bash
cd app
npm test
```

PWA simgelerini yeniden üretmek için:

```bash
cd app
npm run icons
```

Kök dizinde üretim derlemesi:

```bash
cd app
npm run build
```

GitHub Pages alt yolunda (örnek: `/tipografi-oyunu/`) üretim derlemesi:

```bash
cd app
VITE_BASE_PATH=/tipografi-oyunu/ npm run build
```

## GitHub Pages Yayın Adımları

Yayın iş akışı [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) dosyasında hazırdır. İş akışı, depo adını `${GITHUB_REPOSITORY#*/}` üzerinden otomatik alır (`<kullanici>.github.io` depoları için `/`, diğer depolar için `/<depo-adi>/`) ve `VITE_BASE_PATH` olarak Vite derlemesine geçirir. Manifest, simgeler, fontlar ve Service Worker bu alt yolda çalışır.

İlk yayını başlatmak için:

1. Bu klasörü GitHub'daki deponuza gönderin (`main` dalı).
2. GitHub deposunda **Settings → Pages** bölümüne gidin.
3. **Build and deployment → Source** seçeneğini **GitHub Actions** yapın.
4. `main` dalına yeni bir gönderim yapın veya **Actions → GitHub Pages Yayın → Run workflow** düğmesiyle ilk yayını manuel başlatın.
5. İş akışı tamamlandığında yayın adresiniz `https://<kullanici>.github.io/<depo-adi>/` olarak hazır olur.

## Kendi Sözlüğünüzü Aktarma

Uygulamanın sözlük verisi doğrudan kök dizindeki [`sozluk.md`](sozluk.md) dosyasından **96 terim** olarak üretilir. `sozluk.md` güncellendiğinde veriyi yenilemek için:

```bash
cd app
npm run sync-sozluk
```

- Terimler (üretilen dosya): `app/src/data/terms.json`
- Sorular: `app/src/data/questions.json`
- Yükleme ve doğrulama giriş noktası: `app/src/data/contentLoader.ts`
- Logo ve PWA simgeleri: kök dizindeki `ttt-logo.png` dosyasından `npm run icons` ile `app/public/icons/` altına üretilir.

Yeni bir sözlük eklemek için ya bu iki JSON dosyasının içeriğini kendi verinizle değiştirin ya da kendi dosyalarınızı `app/src/data/` altına koyup `contentLoader.ts` üstündeki `import` satırlarını güncelleyin. Yükleme sırasında `validateContent` yinelenen terim kimliklerini, eksik `related` bağlantılarını ve geçersiz doğru cevaplı soruları otomatik denetleyip temizler.

### Terim kaydı şeması

```json
{
  "id": "uyumlama",
  "name": "Uyumlama",
  "en": "Kerning",
  "category": "Dizgi",
  "card": "Kısa kart metni.",
  "definition": "Tam sözlük tanımı.",
  "note": "Arka yüzde gösterilen kısa öğrenme notu.",
  "sample": "AV",
  "interaction": { "type": "kerning", "min": -24, "max": 4, "initial": -16 },
  "related": ["harf-dosemesi", "satirlama"]
}
```

Geçerli kategori değerleri: `"Dizgi"`, `"Anatomi"`, `"Yazı tasarımı"`, `"Noktalama"`.
Desteklenen etkileşim türleri: `kerning`, `tracking`, `leading`, `variable`, `metrics`, `anatomy`, `alignment`, `static`.

## Doğrulama Notları

Tüm tarayıcı kontrolleri fiziksel telefon yerine masaüstü tarayıcı mobil görünüm simülasyonunda yapılmıştır.

- **Birim testleri (`cd app && npm test`):** 4 dosya, 9/9 test geçti (`contentLoader`, Türkçe `I/ı`–`İ/i` arama ve sıralama, SRS `1/3/7/14/30` gün ve yerel tarih, quiz motoru).
- **Üretim ve alt yol derlemesi (`VITE_BASE_PATH=/tipografi-oyunu/ npm run build`):** Hatasız tamamlandı. `Referans.html` üretim paketine eklenmedi. `manifest.webmanifest`, `index.html`, 5 özgün simge, yerel `Geist Variable` (Latin + Latin Extended) WOFF2 fontları ve sürümlü `sw.js` (`tipografi-sozlugu-v9b6bd3fa75`) `/tipografi-oyunu/` alt yolunda doğrulandı.
- **Referans görsel karşılaştırma (`390×844`):** `Referans.html#on` ve `#arka` ile yan yana incelendi. İlk karşılaştırmada sürgünün tanımın üstünde kaldığı fark edilerek tüm etkileşim kontrolleri tanımın altına alındı; renkler, `AV` boyu ve `%22`/`%82` kılavuzları, başlık hizası, 5 eylem düğmesi, arka yüz ve alt gezinme eşleşti.
- **Çoklu ekran (`320×568`, `375×667`, `390×844`, `430×932`):** Yatay taşma oluşmadı, düğmeler alt menü arkasında kalmadı. `320×568` ekranında saptanan `Zemin ve x-Yüksekliği` (`Hpx`) ve `Harf Anatomisi` (`d` glifi ve 4 sıcak nokta) SVG taşma/kesilme sorunları giderildi ve ekran görüntüleriyle yeniden doğrulandı.
- **Çekirdek akışlar:** Sürgünün kartı çevirmediği/değerlendirmediği, `Değişken Yazıyüzü` (`wght` `100` ve `900`) gerçek değişken ekseni, `Harf Anatomisi` sıcak noktalarının kartı çevirmeden açıklamayı güncellediği, yer iminin değerlendirmeden bağımsız olduğu, **Tekrar et + Geri al** işleminin günlük sayaç ve XP'yi geri yüklediği, 5 farklı karttan sonra 2 soruluk **Kendini sına** akışının tek kez açıldığı, soru ortasında sayfa yenilemenin `2/2` sorusundan devam ettiği, 1 doğru + 1 yanlış sonrası **Yolculuğum** ayrımının (`5/5` günlük hedef, `5/16` değerlendirilen, `50` XP, `%50 (1/2)` test doğruluğu, `1` zamanı gelen tekrar, `3` Biliyorum beyanı, `1` testle doğrulanan, `2` tekrar listesi, `1` kayıtlı) güncellendiği, **Sözlük** Türkçe `I/ı` ve `İ/i` araması (`ızgara`=1, `izgara`=0, `iç`=12) ve **Destem → Bu desteyle çalış** akışının `Hatırla` modunda açıldığı doğrulandı.
- **Gerçek çevrimdışı yeniden açılış testi:** `http://127.0.0.1:4175/tipografi-oyunu/` üzerinden Service Worker ve tüm ön bellek varlıkları HTTP `200` ile alındıktan sonra HTTP sunucusu tamamen kapatıldı; aynı sekmede yeniden yükleme `200` (SW önbelleğinden), `0` konsol hatasıyla açıldı, `wght` sürgüsü çevrimdışı çalıştı ve IndexedDB ilerlemesi eksiksiz korundu.
- **Gerçek cihazda denenmeyenler:** iOS/Android ana ekranına kurulum, fiziksel dokunmatik ekran kaydırma hissi, çentikli ekran `env(safe-area-inset-*)` boşlukları ve VoiceOver/TalkBack okuyucuları gerçek cihazda test edilmedi.

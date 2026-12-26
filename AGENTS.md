# Tipografi Oyunu — Geliştirici ve Ajan Rehberi

Bu depo (`tipografitoplulugu/tipografi-oyunu`), 96 Türkçe tipografi terimini kaydırmalı bilgi kartları, mini testler ve aralıklı tekrarla öğreten çevrimdışı mobil PWA oyunudur (React 19, TypeScript, Vite, IndexedDB, GitHub Pages).

## Doğruluk Kaynağı

- Güncel ürün davranışının kaynağı **`README.md`** ve **kaynak koddur**.
- `ANTIGRAVITY.md` ilk sürüm için yazılmış tarihî bir tariftir ve bugünkü ürünle çelişir (ör. alt menüde “Sözlük” ve “Yolculuğum” yerine güncel yapı `Keşfet`, `Destem`, `Çetele` sekmeleridir). `ANTIGRAVITY.md` belgesine dayanarak mevcut davranışı geri alma.

## Çalışma ve Yayın Kuralları

1. **Dal ve commit disiplini:** `main` dalına doğrudan push etme (`main` üzerindeki her push siteyi otomatik yayınlar). Her faz için ayrı bir dal aç, küçük ve anlamlı commit'ler at, birleştirme kararını proje sahibine bırak.
2. **Üretilmiş dosyaları elle düzenleme:**
   - Üretilmiş (otomatik üzerine yazılan) dosyalar: `app/src/data/terms.json`, `app/src/data/generated-questions.json`, `app/public/specimens/`, `app/public/quiz/`.
   - İçerik değişikliklerini `sozluk.md`, `images-svg/` ve `app/scripts/import-sozluk.mjs` üzerinden yap, ardından `app` içinde `npm run sync-sozluk` çalıştır.
   - `sozluk.md` dosyasına yeni bir terim eklendiğinde, o terimi `app/scripts/import-sozluk.mjs` içindeki `CATEGORY_MAP`'e de ekle (tanımsız terimler `sync-sozluk` sırasında hata verir) ve testlerdeki sabit terim ve soru sayılarını güncelle.
   - `app/src/data/questions.json` ve `app/src/data/mask-overrides.json` elle yazılır ve düzenlenir.
3. **Veri ve geriye dönük uyumluluk:**
   - IndexedDB adını (`tipografi-sozlugu-db`) ve mağaza adlarını (`progress`, `meta`) değiştirme.
   - Yeni alanları isteğe bağlı (`?`) ekle.
   - Veri biçimi değişiyorsa geriye uyumlu geçiş (migration) yaz ve eski biçimdeki kayıtlarla test et.
4. **Görsel kimlik ve dil:**
   - Türkçe arayüz dilini ve mevcut görsel kimliği koru.
   - Görünümü etkileyen her değişiklik için önce ve sonra ekran görüntüsü sun.
5. **Önce test (TDD):**
   - Bir hatayı düzeltmeden önce onu yakalayan, başarısız olan bir test yaz.
   - Saf mantık için **Vitest**, etkileşim ve zaman/gün değişimi senaryoları için **Playwright** (`page.clock` dahil) kullan.
6. **Faz sonu doğrulaması:**
   - Her fazın sonunda `npm test` ve `npm run build` geçmelidir.
   - Değişiklikleri `320x568`, `375x667`, `390x844` ve `844x390` ekran boyutlarında tarayıcıda doğrula.
   - Ne değiştiğini, hangi testlerin eklendiğini ve nelerin doğrulanamadığını (ör. gerçek iOS/Android cihaz eksikliği) raporlayıp bir sonraki faza geçmeden onay bekle.
7. **Korunması gereken değişmezler:**
   - Çevrimdışı açılış (`sw.js` aynı sürüm HTML + varlık bütünlüğü).
   - “Güncelle” ile yeni sürüme geçerken IndexedDB ilerlemesinin korunması.
   - Yarım kalan mini testin sayfa yenileme ve sürüm geçişinde sürmesi.
   - Klavye kısayolları (ok tuşları ve Boşluk).
   - Dikey ekranlarda kart yüzlerinin taşmadan okunabilir kalması.

## Sık Kullanılan Komutlar

Tüm npm komutları `app/` klasöründe çalıştırılır:

```bash
cd app
npm ci                                        # temiz kurulum
npm test                                      # Vitest birim testleri
npm run build                                 # TypeScript + Vite üretim derlemesi
VITE_BASE_PATH=/tipografi-oyunu/ npm run build # GitHub Pages alt yol derlemesi
npm run sync-sozluk                           # sozluk.md + images-svg -> terms.json & SVG'ler
```

## Notlar

- `app/tsconfig.tsbuildinfo` dosyası `.gitignore` altındadır ve derleme sonrası izlenmez.
- Gerçek iOS/Android cihazlarda test edilmediyse doğrulama raporunda bunu açıkça belirt.

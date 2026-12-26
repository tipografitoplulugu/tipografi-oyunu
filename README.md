# Tipografi Oyunu

[![GitHub Pages](https://img.shields.io/badge/Canlı%20Site-GitHub%20Pages-success?style=flat&logo=github)](https://tipografitoplulugu.github.io/tipografi-oyunu/)

[Türkçe Tipografi Topluluğu](https://tipografi.substack.com/) tarafından hazırlanan, temel tipografi terimlerini etkileşimli bilgi kartları ve mini testlerle öğreten çevrimdışı mobil PWA oyunu.

👉 **Canlı Oyun:** [tipografitoplulugu.github.io/tipografi-oyunu](https://tipografitoplulugu.github.io/tipografi-oyunu/)

---

## Proje Hakkında

Bu proje; [Tipografi Sözlüğü](https://tipografitoplulugu.github.io/sozluk/) kapsamında derlenen **96** temel terimi, kaydırılabilir bilgi kartları, etkileşimli tipografik örnekler ve aralıklı tekrar akışıyla pekiştirmeye yönelik hazırlanmış bir öğrenme oyunudur.

Oyunun tüm metin içeriği [sozluk.md](sozluk.md) dosyasından, tipografik çizimleri ise [images-svg/](images-svg/) klasöründeki SVG varlıklarından üretilir. [Tipografi Sözlüğü](https://tipografitoplulugu.github.io/sozluk/), [Bülten Arşivi](https://tipografitoplulugu.github.io/bulten-arsivi/) ve [Yazı Tasarımcıları Dizini](https://tipografitoplulugu.github.io/turkish-type-index/) projeleriyle aynı topluluk ekosisteminin bir parçasıdır.

---

## Özellikler

* **Tek Deste, İki Mod:** **Keşfet** *(Terim → Tanım)* modunda ön yüzde etkileşimli örnek ve terim adı, arka yüzde tanım ve not yer alır. **Hatırla** *(Tanım → Terim)* modunda ön yüzde soru ve maskelenmiş tanım gösterilir, yanıt kartın arkasında açılır.
* **Etkileşimli Örnekler ve Çizimler:** Uyumlama (`AV`), Harf Döşemesi (`ARALIK`), Satırlama, Değişken Yazıtipi ve Ağırlık (`Geist Variable` `wght` ekseni), x-yüksekliği ve Taban Hattı (Zemin) etkileşimli olarak denenebilir; **59** terim topluluğun özgün vektör SVG çizimleriyle, diğer terimler ise çevrimdışı yerel yazıtipleriyle (`Arvo`, `EB Garamond`, `Bodoni Moda`, `UnifrakturMaguntia`, `Poppins`, `Sacramento`) sunulur.
* **Beş Karttan Sonra Mini Test:** Her 5 farklı kart değerlendirmesinden sonra aynı destede iki soru açılır. Oyun, çalışılan terimlerden bir kavram sorusu (4 seçenekli) ve bir görsel karşılaştırma sorusu seçmeye öncelik verir. Uygun görsel soru kalmadığında iki kavram sorusu gelebilir.
* **Destem, Çetele ve Aralıklı Tekrar:** Alt menüdeki **Keşfet**, **Destem** ve **Çetele** sekmeleriyle kayıtlı, tekrar edilecek ve bilinen terimler ayrı yönetilir. Doğru yanıtlarda tekrar aralıkları **1, 3, 7, 14 ve 30 gün** olarak uzar; tüm ilerleme cihazda **IndexedDB** içinde saklanır.
* **Çevrimdışı PWA ve Sözlük Bağlantısı:** Sürümlü Service Worker, alt yol uyumlu `manifest.webmanifest`, yerel fontlar ve SVG önbelleği sayesinde internet olmadan da çalışır. Sağ üstteki **Sözlük ↗** bağlantısı doğrudan [Tipografi Sözlüğü](https://tipografitoplulugu.github.io/sozluk/) sitesini açar.

---

## İçerik Güncelleme ve Yerel Çalıştırma

Sözlük içeriğinde veya SVG çizimlerinde güncelleme yapıldığında (`sozluk.md` ve `images-svg/`), uygulama verilerini ve SVG varlıklarını yenilemek için:

```bash
cd app
npm run sync-sozluk
```

> **Not:** `sozluk.md` dosyasına yeni bir terim eklendiğinde, o terimi `app/scripts/import-sozluk.mjs` içindeki `CATEGORY_MAP`'e de ekleyin (aksi hâlde `npm run sync-sozluk` hata verir) ve testlerdeki sabit terim ve soru sayılarını güncelleyin.

Uygulamayı yerelde çalıştırmak, test etmek ve üretim derlemesi almak için:

```bash
cd app
npm install
npm run dev
npm test
VITE_BASE_PATH=/tipografi-oyunu/ npm run build
```

Logo ve PWA simgeleri kök dizindeki `ttt-logo.png` dosyasından yenilenebilir:

```bash
cd app
npm run icons
```

`main` dalına yapılan her `push` işleminde [deploy.yml](.github/workflows/deploy.yml) iş akışı önce `npm test`, ardından `VITE_BASE_PATH=/<depo-adi>/ npm run build` komutunu çalıştırarak uygulamayı otomatik olarak GitHub Pages’e dağıtır.

---

## Topluluk & Bağlantılar

E-posta: [tipografitoplulugu@gmail.com](mailto:tipografitoplulugu@gmail.com)

Sözlük: [tipografitoplulugu.github.io/sozluk](https://tipografitoplulugu.github.io/sozluk/)

Tipografi Bülteni: [tipografi.substack.com](https://tipografi.substack.com/)

Bülten Arşivi: [tipografitoplulugu.github.io/bulten-arsivi](https://tipografitoplulugu.github.io/bulten-arsivi/)

Yazı Tasarımcıları Dizini: [tipografitoplulugu.github.io/turkish-type-index](https://tipografitoplulugu.github.io/turkish-type-index/)

Medium: [medium.com/tipografi](https://medium.com/tipografi)

X: [@tipografi](https://x.com/tipografi)

Instagram: [@tipografitoplulugu](https://www.instagram.com/tipografitoplulugu/)

YouTube: [@tipografi](https://www.youtube.com/@tipografi)

---

## Lisans

Tipografi Oyunu'nun özgün içerikleri, sözlük metinleri ve görselleri [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.tr) (Atıf-GayriTicari-Türetilemez 4.0 Uluslararası) ile lisanslanmıştır.

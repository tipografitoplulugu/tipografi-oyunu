> **Not:** Bu belge projenin ilk sürümü için yazılmış bir tariftir ve bugünkü ürün davranışıyla çelişir (örneğin alt menüde “Sözlük” ve “Yolculuğum” sekmeleri yerine güncel uygulamada `Keşfet`, `Destem` ve `Çetele` bulunur). Güncel doğruluk kaynağı için `README.md`, `AGENTS.md` ve kaynak koda bakın; bu belgeye dayanarak mevcut davranışı geri almayın.

# Tipografi Sözlüğü · Mobil PWA

Bu çalışma klasöründe, Türkçe tipografi terimlerini etkileşimli örneklerle öğreten, telefona kurulabilen ve çevrimdışı çalışan bir web uygulaması geliştir. Uygulamayı çalıştır, temel akışları test et, bulduğun sorunları gider ve çalışır halde teslim et. Planı kısa tut ve aynı oturumda uygulamaya geç. Arayüz, geri bildirimler ve teslim açıklaması Türkçe olsun.

## 1. Önce referansı incele

Görsel hedefim, verdiğim oyunun mobil kart ekranıyla birebir aynı görsel stil. Ana referans bu klasördeki `Referans.html`. Tarayıcıda 390 × 844 CSS pikselde aç. `Referans.html#on` ön yüzü, `Referans.html#arka` arka yüzü gösterir. Sayfaya dokununca iki görünüm arasında geçiş yapılır. Bu dosya, arşivlediğim oyunun iki yüzünü sabit halde karşılaştırmak için hazırlandı. İçindeki diğer düğmeler örnek görünümün parçasıdır.

Özgün bağlantı https://tipografi-oyun-alani.oocalan-4189.chatgpt.site/ adresinde. Erişilemiyorsa yerel referansla devam et. Yalnızca bu metin varsa aşağıdaki ölçüleri uygula. Klasörde bir Safari web arşivi de bulursan görsel karşılaştırma için kullanabilirsin. Stil sırası önce `style.css`, sonra `app-shell.css`. İkinci dosya tek sütunlu son görünümü belirliyor.

Referansı değişmeden sakla. Ekranı uygulama içinde çalışan, yeniden kullanılabilir bileşenlerle kur. Referans HTML dosyasını iframe olarak, ekran görüntüsünü arka plan olarak veya arşivdeki betikleri uygulama kodu olarak kullanma. Karşılaştırma dosyasını üretim paketine ekleme. Kendi logomu vermediysem sol üstte küçük bir “Aa” işareti kullan. Başka bir topluluğa ait logo, üyelik ifadesi ya da dış bağlantı ekleme.

## 2. Ürünün temel kararı

Uygulama açılır açılmaz ilk terim kartı görünsün. İlk deneyim bir harfi incelemek ve değiştirmek olsun. Tek bir deste, iki çalışma biçimi ve deste içinde beliren kısa sorular tasarla.

- **Keşfet** görünümünde terimi oku, tipografik örneği değiştir, kartı çevirerek öğrenme notunu gör.
- **Hatırla** görünümünde aynı kartın tanımını gizle. Önce düşün, kartı çevir, yanıtı gör ve kendini değerlendir.
- **Sına** adımı beş farklı kartın ardından aynı desteye giren iki sorudan oluşsun. Üçüncü mod düğmesi, ayrı oyun seçim ekranı veya yeni alt menü sekmesi ekleme.

Açılışa tanıtım sayfası, zorunlu üyelik, seviye seçimi, istatistik paneli ya da büyük bir başlık koyma. Uygulamanın en baskın görsel öğesi karttaki harf örneği olsun.

## 3. Mobil ekranın görsel tarifi

390 × 844 ekranı tasarım ölçüsü kabul et. Değerler CSS pikselidir. Referansla aynı görünümü farklı ekranlara orantılı uyarla.

| Öğe | Uygulama |
| --- | --- |
| Zemin ve metin | Mat açık gri-yeşil `#EEEFE9`, ana metin `#252620`, koyu yüzde yazı `#F5F4EF`. |
| Yazı karakteri | Geist Variable, ağırlık 100–900. Latin ve Latin Extended dosyalarını yerelde barındır. Türkçe karakterleri ve gerçek değişken ağırlığı doğrula. |
| Yerleşim | Tek sütun, ekran yüksekliği `100dvh`, en çok 620 px genişlik. Masaüstünde de ortalanmış tek deste. Üst ve alt güvenli alanları hesaba kat. |
| Üst çubuk | 58 px. Solda 31 px marka işareti, ortada 202 px genişliğinde açık gri-yeşil `#E0E3D8` kapsül içinde **Keşfet / Hatırla**, sağda büyüteç. Seçili düğme beyaz, metin 12 px. |
| Deste satırı | 24 px yükseklik. Solda “KEŞİF DESTESİ” veya “HATIRLAMA DESTESİ”, sağda “01 / 31” biçiminde gerçek sıra ve toplam. Yazı 9 px, harf aralığı 1,1 px. |
| Kart | Yanlarda yaklaşık 16 px boşluk, 25 px köşe yarıçapı. İç boşluk üstte 22, yanlarda 24, altta 18 px. Çok hafif gölge. Arkada 5 ve 9 px aşağı kaymış, hafifçe ters yönlere eğilmiş iki ince kart katmanı. |
| Kategori renkleri | Dizgi `#EAD2BD`, Anatomi `#DFE6C8`, Yazı tasarımı `#DEDBF0`, Noktalama ve imler `#EDDBB4`, Genel `#D3E3E0`. Renk tüm ön yüzü kaplasın. Arka yüz `#252620`. |
| Harf örneği | Merkezde canlı yazı. Başlangıç ölçüsü `clamp(100px, 25dvh, 225px)`, ağırlık 700, satır yüksekliği 0,95. Örnek alanının %22’sinde kesik, %82’sinde düz ince kılavuz. Alt çizginin solunda küçük daire. Uzun örneği taşmadan sığdır. |
| Terim | Sola yaslı. Türkçe ad `clamp(28px, 4.4dvh, 42px)`, ağırlık 720, harf aralığı −1,5 px. Altında 12 px İngilizce karşılık, sonra 13–16 px kısa tanım, satır yüksekliği 1,55. |
| Eylemler | Kart altında 106 px alan. Sırayla **Geri al**, **Tekrar et**, **Çevir**, **Biliyorum**, **Rastgele**. Daireler 38, 62, 50, 62, 38 px. İnce çizgili simgeler ve altlarında kısa etiketler. “Tekrar et” beyaz zemin üzerinde kiremit rengi çarpı, “Biliyorum” koyu zemin üzerinde `#D8F38C` onay işareti. |
| Alt gezinme | 62 px ve alt güvenli alan. İnce üst çizgi. Sırasıyla **Keşfet**, **Sözlük**, **Destem**, **Yolculuğum**. Üstte simge, altta ad. Aktif öğe koyu, diğerleri soluk. |

Kartın sol üstünde noktalı, ince çerçeveli kategori etiketi, sağ üstünde yer imi olsun. Örnekten sonra terim, İngilizcesi, tanım ve varsa ince bir sürgü gelsin. Dipte solda kaydırma ipucu, sağda “Çevir” yer alsın. Koyu arka yüzde başlığı, İngilizce karşılığı, “Aklında kalsın” notunu, ilişkili terim kapsüllerini ve ayrıntı bağlantısını göster. Ayrıntıları alttan açılan panelde sun.

730 px ve daha kısa ekranlarda üst çubuğu 50 px, eylem alanını 91 px yap. Önce örnek alanını ve boşlukları küçült. İçeriği kesme. Büyük yazı ayarında gerekirse kart metni dikey kayabilsin. Dekoratif gradyan, cam efekti, büyük gölge, maskot, emoji simgeler veya ek paneller kullanma.

## 4. Kartın hareketleri

- Kartın boş alanına dokunmak veya “Çevir” düğmesi Y ekseninde 180° dönüş başlatsın. Perspektif 1600 px, süre 650 ms, geçiş eğrisi `cubic-bezier(.22,1,.36,1)`. Görünmeyen yüz klavye ve ekran okuyucu odağı almasın.
- Sağa kaydırma “Biliyorum”, sola kaydırma “Tekrar et” anlamına gelsin. Kart parmağı izlesin, hafif dönsün ve yön etiketi kademeli belirsin. Eşik kart genişliğinin %23’ü, en çok 90 px. Kısa sürüklemede geri dönsün. Geçerli harekette 310 ms içinde çıksın. Sonraki kart aşağıdan hafif büyüyerek gelsin.
- Sürgü, yer imi, bağlantı, soru seçeneği ve harf üzerindeki etkin bölgeler kendi dokunuşlarını işlesin. Sürgüyü oynatmak kartı çevirmesin veya değerlendirmesin. Dikey metin kaydırma ile yatay kart hareketini ayır. Hızlı çift dokunma tek olay üretsin.
- “Geri al” son değerlendirmeyle değişen kartı, günlük sayacı, puanı ve tekrar durumunu birlikte geri yüklesin. “Rastgele” önce görülmemiş terimleri seçsin. Kartı yalnızca görüntülemek, çevirmek veya kaydetmek değerlendirme sayılmasın.
- Hareket azaltma tercihini uygula. Küçük görünen düğmelerin dokunma alanını en az 44 × 44 px yap. Klavyede sağ ve sol oklar değerlendirsin, boşluk kartı çevirsin, Escape açık paneli kapatsın. Form kontrolleri odaktayken kısayolları devre dışı bırak.

## 5. Her terim kendi örneğiyle öğretsin

İlk açılışta **Uyumlama / Kerning** kartı gelsin. Büyük “AV”, altında kısa tanım ve “Aralığı dene” sürgüsü görünsün. Başlangıç −16 px, aralık −24 ile +4 px. İki harfin arasındaki boşluğu canlı değiştir. Kullanıcı dokunduğunda örnek hareketi dursun ve kontrol kullanıcıda kalsın. Arkada uyumlama ile harf döşemesi arasındaki farkı bir cümlede açıkla.

Aşağıdaki etkileşimleri veriyle seçilebilen ayrı bileşenler olarak gerçekleştir. Hepsini aynı kart çerçevesinde sun.

| Terim | Kullanıcının yapacağı işlem |
| --- | --- |
| Uyumlama | “AV” çiftinin arasını değiştirsin. Daha uzun bir sözcükte yalnızca seçilen çift etkilensin. |
| Harf Döşemesi | “ARALIK” sözcüğündeki bütün harf aralıklarını birlikte değiştirsin. |
| Satırlama | Üç kısa satırın taban çizgileri arasındaki mesafeyi değiştirsin. Harf boyutu sabit kalsın. |
| Değişken yazıyüzü | Gerçek değişken fontun `wght` eksenini 100–900 arasında ayarlasın. |
| Zemin ve x-yüksekliği | “Hpx” örneğinde taban çizgisi ile küçük x’in üst çizgisini sırayla göstersin. Çizgileri kullanılan fontun ölçülerinden hesapla. |
| Harf anatomisi | Bir glifin işaretli bölümüne dokunarak adını ve kısa açıklamasını görsün. Etkin bölgeleri glifle aynı SVG koordinat sisteminde tut. |
| Hizalama | Aynı kısa paragrafta sola, sağa, ortaya ve iki yana hizalamayı karşılaştırsın. |

Bir terimde özel bir etkileşim anlamlı değilse sade ve iyi dizilmiş bir örnek göster. Çalışmayan kontroller koyma. Kullanıcı “Hatırla”ya geçtiğinde aynı kart yerinde kalsın. Tanımı ve yanıtı ele veren notları gizle. “Tanımı gör” ile arka yüzde tam açıklamayı aç.

## 6. Beş karttan sonra iki soru

1. Kullanıcı bir turda beş **farklı** terimi sağa veya sola kaydırarak değerlendirsin. Günlük hedef de beş farklı terim olsun. Aynı gün tekrarlanan kart günlük hedefi şişirmesin. Tur sayacı ile günlük sayacı ayrı tut.
2. Beşinci karttan sonra aynı alanda “Kendini sına · 1/2” kartı görünsün. Birinci soru dört seçenekli kavram sorusu, ikinci soru görsel bir karşılaştırma olsun. İki sorunun hedefi mümkünse farklı ve o turda görülen terimlerden seçilsin. Yanlış seçenekler yakın kavramlardan gelsin. Tek bir doğru yanıtı doğrulanamayan soruyu kullanma.
3. Örnek soru — “Bir sözcükte yalnızca A ile V arasındaki boşluğu değiştirdin. Hangi işlemi yaptın?” Seçenekler Uyumlama, Harf Döşemesi, Satırlama ve Hizalama. Doğru cevap Uyumlama. Seçeneklerin sırasını değiştir.
4. Görsel soru — Aynı “TAVAN” sözcüğünün başlangıç görünümünü ve iki düzenlenmiş sürümünü göster. Birinde yalnızca ilk A ile V arasındaki boşluk, diğerinde tüm harf aralıkları değişsin. “Hangisinde harf döşemesi değiştirildi?” diye sor. Başlangıç konumu, font, ağırlık ve punto sabit kalsın. Doğru seçeneğin yeri değişebilsin. Yanıt öncesinde renk, etiket veya açıklamayla sonucu belli etme.
5. Soru kartında normal kartın eylem düğmelerini gizle. Aynı pastel yüzeyi, köşeleri ve yazı hiyerarşisini koru. Yana kaydırarak puan kazanılamasın. Seçimden sonra doğru yanıtı ve gerekçeyi bir cümlede göster. Yanlışta ilgili farkı örnek üzerinde işaretle. “Devam” ile ilerle.
6. İki sorunun sonunda kısa bir sonuç ve varsa “Tekrar çalış” seçeneği göster. Sonraki karta aynı destede dön. Kullanıcı “Şimdilik geç” derse yanlış sayma. Küçük kişisel destelerde uygun soru kalmazsa oturumu doğal biçimde bitir. Sonsuz döngüye girme.

## 7. Öğrenme ve kişisel deste

- **Sözlük** Türkçe ve İngilizce ad, tanım ve not içinde arasın. Türkçe alfabetik sıralamayı, I/ı ve İ/i ayrımını, kategori ve baş harf filtrelerini destekle. Bir terimden detayına, ilişkili terimlere ve kartına gidilebilsin.
- **Destem** içinde “Kaydettiklerim”, “Tekrar edeceklerim” ve “Bildiklerim” listeleri olsun. Yer imi değerlendirmeden bağımsız kalsın. “Bu desteyle çalış” seçili listeyi Hatırla modunda açsın.
- **Yolculuğum** günlük hedefi, farklı değerlendirilen terimleri, test doğruluğunu ve bekleyen tekrarları ayrı göstersin. İlk değerlendirme terim başına 10 keşif XP kazandırsın. Sola kaydırma da keşif sayılır. Aynı karttan ikinci kez keşif puanı kazanılmasın.
- “Biliyorum” kullanıcının kendi beyanıdır. Doğru cevapla doğrulanmış bilgiyi ayrı kaydet. Yanlış yanıtlanan kartı tekrar sırasına al. Doğru yanıtlar için başlangıç tekrar aralıkları 1, 3, 7, 14 ve 30 gün olsun. Yanlışta aralığı başa al. Yeni oturumda zamanı gelmiş kartlara öncelik ver. Tarihi cihazın yerel saatine göre hesapla.

## 8. İçerik ve teknik teslim

Önce klasörde mevcut proje ve bana ait terim dosyası olup olmadığını kontrol et. Çalışan proje varsa yapısını koru. Boş klasörde React, TypeScript ve Vite kullanabilirsin. Yeni dosyaları `app/` altında oluştur. Harici sunucu, üyelik, ücretli servis veya çalışma anında yapay zekâ çağrısı gerektirme.

Terimlerimi arayüz kodundan ayrı tut. Kendi sözlüğüm varsa özgün terim ve tanımlarımı koru. Kısa kart metnini ayrı alanda tut. Dosya yoksa yukarıdaki örnekleri kapsayan en az 10 özgün Türkçe deneme terimiyle uygulamayı tamamla. Örnek içerik ile gerçek sözlüğü ayırt et. Gerçek terim sayısını veriden hesapla. Referanstaki 31 sayısını sabitleme.

Örnek kayıt biçimi

```json
{
  "id": "uyumlama",
  "name": "Uyumlama",
  "en": "Kerning",
  "category": "Dizgi",
  "card": "Belirli iki harf arasındaki boşluğu, biçimlerine göre ayarlama işlemi.",
  "definition": "Bir karakter çiftinin arasında kalan görsel boşluğun dengelenmesi için o çifte özel aralık ayarı yapılması.",
  "note": "Harf döşemesi seçili metnin tamamına uygulanır. Uyumlama tek bir çifti etkiler.",
  "sample": "AV",
  "interaction": { "type": "kerning", "min": -24, "max": 4, "initial": -16 },
  "related": ["harf-dosemesi", "satirlama", "zemin"]
}
```

Soru havuzunu ilgili terim kimlikleriyle eşleştir. İçerik yüklenirken yinelenen kimlikleri, eksik ilişkileri ve geçersiz doğru cevapları kontrol et. Doğrulanmış soru içeriği olmayan kartları yine çalışılabilir bırak.

PWA için manifest, bağımsız görünüm, özgün 192 ve 512 px simgeler, maskelenebilir simge, Apple ana ekran simgesi ve sürümlü service worker ekle. İlk başarılı çevrimiçi yüklemenin ardından uygulama kabuğu, terimler, sorular, fontlar ve örnekler çevrimdışı çalışsın. İlerlemeyi IndexedDB’de sakla. Önbellek güncellenirken kişisel veriler ve yarım kalan tur silinmesin. Güncellemeyi turu kesmeden uygula.

## 9. Tamamlamadan önce doğrula

- Referansı ve uygulamayı aynı tarayıcıda, fontlar yüklendikten sonra, hareketler durdurulmuşken karşılaştır. 390 × 844’te AV sürgüsünü −16’ya getir. Ön ve arka yüzün ekran görüntülerini al. Kart sınırlarını, harf boyunu, kılavuzları, başlık hizasını ve düğme merkezlerini yan yana kontrol et. Görsel farkları düzelt. Değişken içerik, kendi marka işaretimiz ve erişilebilirlik için gereken dokunma alanlarını ayrıca değerlendir.
- 320 × 568, 375 × 667, 390 × 844 ve 430 × 932 boyutlarında uzun Türkçe terim, koyu arka yüz, sürgü ve soru ekranını dene. Düğmelerin alt menü arkasında kalmadığını, harf örneğinin taşmadığını ve yatay sayfa kaydırması oluşmadığını kontrol et.
- Sürgüyü değiştir, kartı çevir, sola kaydır, geri al, kaydet, kişisel desteden çalış. Beş farklı değerlendirme sonunda iki sorunun yalnızca bir kez açıldığını test et. Bir doğru ve bir yanlış cevapla tekrar listesini ve puanları doğrula. Sayfayı soru ortasında yenile ve kaldığın yerden sürdür.
- Üretim derlemesini çalıştır. Çevrimdışı yeniden açılışı ve ilerlemenin korunduğunu test et. Gerçek cihazda çalıştırmadığın kontrolleri simülasyon olarak belirt. Sonuçları uydurma.
- Teslimde çalışan uygulamayı, açılış komutlarını, ön ve arka yüz karşılaştırmalarını, denenen akışları ve kendi sözlüğümü hangi dosyaya nasıl aktaracağımı kısa bir README ile sun. Dışarıya yayınlama.

# VizeLens

Türkçe, başvuru sahibinden yönetici incelemesine uzanan bir sınıf demosu. Başvuru sahibi dört adımda bilgilerini gönderir; yönetici tüm yanıtları ve yerel kontrolleri görür, isterse OpenAI ön değerlendirmesi oluşturur ve **simüle bir insan kararı** kaydeder.

## Çalıştırma

Node.js **22.13 veya üzeri** gerekir (`.nvmrc`: Node 22).

```sh
nvm use
npm ci
npm run dev
```

Üretim sürümü:

```sh
npm run build
npm start
```

## Demo akışı

1. Ana sayfada **Başvuruya başla** seçin. Üst sağdaki **Yönetici girişi** bağlantısı yönetici görünümünü açar; parola, gerçek kimlik doğrulama veya güvenlik sınırı yoktur.
2. Bir kurgusal örnek yükleyin veya uygulanabilir alanları doldurun. Dört adımda seyahat, profil/geçmiş, finansman/konaklama/beyanlar ve gönderim özeti bulunur.
3. Gönderilen yanıtların yönetici tarafından OpenAI üzerinden analiz edilebileceğini kabul edip **Başvuruyu gönder** seçin. Başvuru AI kullanılabilirliğinden bağımsız olarak kaydedilir.
4. **Yönetici girişi** ile başvuru listesine geçin. Referans araması, durum filtresi ve özet sayıları kullanın. Boş liste için **Kurgusal başvuruları yükle** üç gönderilmiş örnek oluşturur; AI sonucu uydurmaz.
5. **İncele** ile gönderilen tüm uygulanabilir yanıtları, yerel kontrolleri ve iç inceleme panelini açın. **AI değerlendirmesi oluştur** yalnızca seçilen başvuruyu analiz eder.
6. İç not ekleyin. **Onayla**, **Reddet** veya **Ek bilgi iste** seçin; red ve ek bilgi için kısa gerekçe gerekir. Kararı gözden geçirip ayrı düğmeyle onaylayın. AI hiçbir insan kararını seçmez veya uygulamaz.
7. Başvuru sahibi görünümüne dönün: güncel demo durumu görünür, iç notlar ve AI bulguları görünmez. Yönetici kaydedilen kararı açık bir düzenleme eylemiyle değiştirebilir.

Yönetici raporu panoya kopyalanabilir veya tarayıcıdan yazdırılabilir. Tam gönderilen yanıtlar, yerel ve AI bulgularını birleştiren başvuru incelemesi ve insan kararı ayrı bölümlerdir. PDF kaydı tarayıcının yazdırma seçeneğine bağlıdır.

## Oturum modeli

- Tek React reducer içinde paylaşılan başvurular; rol değişimi gönderimleri korur. Veriler yalnızca açık sayfanın belleğinde yaşar. **Yenileme tüm demo verilerini siler.** Farklı tarayıcı sekmeleri ortak veri paylaşmaz.
- Her gönderimde benzersiz dahili kimlik, taslak kimliği, zaman damgası, değiştirilemeyen doğrulanmış yanıt kopyası, gönderim onayı, yerel sonuç, AI durumu, iç not ve ayrı insan kararı tutulur.
- Tekrarlanan tıklamalar aynı taslağı iki kez göndermez. Aynı referansla yeni bir taslak gönderilirse önceki başvuru üzerine yazılmaz.
- Başvuru durumları: **İnceleme bekliyor**, **İnceleniyor**, **Ek bilgi gerekli**, **Onaylandı**, **Reddedildi**.
- AI durumları: başlatılmadı, hazırlanıyor, başarılı veya başarısız. İstek kimliği ve başvuru kimliği kontrol edilir; geç gelen sonuç başka başvuruda gösterilemez. Görünüm değişse de sonuç kendi gönderimine bağlanır.
- İç yönetici notları başvuru kopyasından ayrıdır ve AI’a gönderilmez. Eski `notes` ve `fictionalExcerpts` sözleşme alanları API uyumluluğu için boş değer kabul eder; yeni başvuru akışında sorulmaz, zorunlu değildir ve boş tutulur.
- `localStorage`, veritabanı, gerçek kullanıcı hesabı, ayrı backend hizmeti, arka plan işi veya kalıcı karar geçmişi yoktur.

## Form ve yerel kontroller

Mevcut React Hook Form ve Zod doğrulaması korunur. Devam yalnızca mevcut adımı, gönderim tüm etkin yanıtları doğrular. Hatalı alan görünür kılınır ve odaklanır. Evet/Hayır cevapları açıktır; koşullu ayrıntılar uygulanabilir olduklarında zorunludur. Gizlenen yanıtlar taslakta korunur ancak gönderilen kopyadan, AI kanıtlarından ve rapordan çıkarılır.

Yerel motor; seyahat gecelerini, seyahat içindeki birleşik konaklama kapsamını, eksik geceleri, örtüşen/dışarı taşan kayıtları ve bütçenin kullanıcının maliyet tahmininin altında kalmasını hesaplar. UTC tarih aritmetiği kullanılır; çıkış gecesi sayılmaz, aynı gece kapsamda iki kez sayılmaz. Aynı gün dönüşte konaklama kaydı gerekmez. Tüm beyanlar ve gecelemeli seyahatte en az bir konaklama gönderim öncesinde zorunludur.

Ülke seçimi ABD, Kanada, Türkiye ve Almanya; amaç turizm, iş veya aile/arkadaş ziyareti; para birimi EUR, USD veya TRY ile sınırlıdır. Kur dönüşümü veya resmî mali eşik uygulanmaz. Serbest açıklamalar ve profil cevapları deterministik bulguları değiştirmez.

## OpenAI yapılandırması

`.env.local` içinde yalnızca sunucu ortamına:

```dotenv
OPENAI_API_KEY=kendi_api_anahtariniz
OPENAI_MODEL=hesabinizin_erisebildigi_model_kimligi
```

Kod model adı varsaymaz veya değiştirmez. Yapılandırılan model Responses API ve Structured Outputs desteklemelidir. `.env.example` boş alanlar içerir; gerçek ortam dosyaları Git dışında tutulur. `NEXT_PUBLIC_` kullanmayın. Ortam değişikliğinden sonra sunucuyu yeniden başlatın; üretim için yeniden derleyin.

Yönetici isteği mevcut **`POST /api/analyze`** üzerinden sunucudaki OpenAI SDK’sını kullanır. Uygulanabilir gönderilmiş yanıtlar sunucuda doğrulanır; sağlayıcıya yalnızca inceleme kriterlerinin açık alan listesiyle seçilen cevaplar gönderilir. Yaş, medeni durum, doğum ülkesi, eğitim, dil, mülk ve akraba alanları; başvuru referansı ve eski not alanı model girdisine girmez. Bu bilgiler yönetici başvuru görünümünde korunur. Gönderim zamanı onayı gereklidir. Gerçek AI çağrısı sağlayıcı ücreti doğurabilir. Başvuru içeriği veya anahtar günlüğe yazılmaz.

## İnceleme sözleşmesi ve sunum

Tek yapılandırma: `src/lib/review-criteria.ts`, sürüm `dogukan-2`. Her kriterin sabit kimliği, izin verilen kanıt alanları, inceleme açıklaması ve ilgili yerel kuralları vardır. Bunlar vize şartları veya puan ağırlıkları değildir.

| Sabit kimlik | İncelenen konu |
| --- | --- |
| `employment_funding` | Çalışma geçmişi ile finansman açıklamasının tutarlılığı. |
| `refusal_explanation` | Beyan edilen önceki ret açıklaması ve başvuruyla ilişkisi; ret yoksa uygulanamaz. |
| `visa_history` | Beyan edilen geçerli vize/oturum ve seyahat bilgilerinin tutarlılığı. Geçmiş vizelerin tam listesi ve geçerlilik tarihleri toplanmaz; varsayılmaz. |
| `budget_funding` | Bütçe, başvuranın maliyet tahmini ve finansman açıklaması. |
| `travel_accommodation` | Amaç, seyahat ve konaklama planının tutarlılığı. |
| `travel_insurance` | İsteğe bağlı sigorta açıklamasındaki somut çelişkiler. |

Formun üçüncü adımında en fazla 2.000 karakterlik isteğe bağlı sigorta açıklaması bulunur. Eski isteklerde alanın olmaması boş değer olarak kabul edilir. Sigorta açıklaması yoksa kriter **Bilgi yetersiz** gösterir, dayanak üretmez ve genel kaygıyı artırmaz. Sigorta yokluğu da tek başına bulgu değildir. Kaynaklı ülke kriterleri hâlâ boştur; sigorta zorunluluğu veya teminat eşiği uygulanmaz.

AI yanıtında altı kriterin her biri tam bir kez bulunur: **Tutarlı / Açıklama gerekli / Bilgi yetersiz / Uygulanamaz**, gönderilen cevaptan dayanak, gerekçe ve gerektiğinde netleştirme sorusu. Ek AI bulguları bir `criterionId` taşır. Genel sonuca etki, doğrulanmış yerel/AI bulgularından veya esas açıklamanın yetersizliğinden hesaplanıp sonuç bölümünde gösterilir; model ayrıca bir puan vermez. Yerel bütçe/konaklama bulguları ilgili inceleme ayrıntılarına yansıtılır ve AI bulgusu olarak tekrar üretilmez.

Yönetici görünümü ve kopyalanan/yazdırılan rapor; **Başvuru inceleme riski**, kısa sonuç açıklaması, kanıtlı bulgular ve netleştirme sorularını içerir. Başlangıçta kapalı **İnceleme ayrıntıları**, mevcut sözleşmeyi beş sunum başlığında gruplar: finansman, seyahat amacı, konaklama, bilgi tutarlılığı ve destekleyici kanıtlar. Bu gruplama altı dahili kriteri veya hesaplamayı değiştirmez. Ayrıntılar yazdırılırken açılır, ardından önceki açık/kapalı durumuna döner. Tek kısa kapsam notu gösterilir. Eski öneri tablosu, +/− kuralları ve çerçeve sürümü hiçbir ürün görünümüne veya dışa aktarılan rapora eklenmez. Tüm gönderilen yanıtlar **Başvuru bilgileri** bölümünde korunur; demografik özellikler puanlanmaz.

Sunucu ve istemci; sürümü, eksik/tekrarlı kriterleri, uygulanabilirliği, kriterin izin verdiği alanları, alıntıların gerçek cevaplarla eşleşmesini, bulgu-kriter bağlantısını ve genel sonuç tutarlılığını doğrular. Kapsam dışı alanlar, başka kanıtlarla birlikte sunulsa da AI dayanağı olarak reddedilir. Yapısal doğrulama, modelin her yorumunun anlamsal doğruluğunu garanti etmez. Serbest metinde yeniden yazılan profil bilgileri otomatik olarak ayıklanmaz; modelin bunlardan avantaj/dezavantaj üretmesi talimatla yasaklanır ve insan incelemesi gerekir.

## Deneysel rubrik ve AI sözleşmesi

Son düzey **uygulama kodunda** (`src/lib/review-rubric.ts`) hesaplanır. Sağlayıcının şeması genel etiket, puan, sonuç özeti veya kabul/ret olasılığı içermez. Bu alanları ekleyen bir model yanıtı reddedilir. Sunucu `assessment` nesnesini hesaplar; istemci ve başvuru reducer’ı aynı hesaplamayı tekrar yapar, değiştirilmiş veya eski sonuca izin vermez.

Kurallar sırayla uygulanır:

| Düzey | Kodun uyguladığı koşul |
| --- | --- |
| **Yüksek** | En az bir doğrulanmış `major` bulgu. |
| **Orta** | Major yok; en az bir `moderate` bulgu. Bulgu sayısı yüksek düzeye çıkarmaz. |
| **Değerlendirilemiyor** | Bulgu yok; en az bir esas kriterin açıklaması anlamlı inceleme için yetersiz. |
| **Düşük** | Bulgu yok; esas kriterlerin açıklamaları dayanaklarıyla tutarlı. |

Esas kriterler çalışma/finansman, bütçe/finansman ve seyahat/konaklamadır. Bilgi yetersizliği bilinen bir sorunu gizlemez: major/moderate varken ilgili düzey korunur ve eksik açıklama ayrıca görünür. İsteğe bağlı sigorta bilgisinin olmaması genel sonucu değiştirmez. AI tamamlanmadan veya başarısız olduğunda nihai rubrik etiketi gösterilmez; yerel rapor korunur.

Bütçe farkı, konaklama kapsamı, eksik/örtüşen ve seyahat dışına taşan geceler mevcut deterministik motorda hesaplanır. Bütçe yalnızca kişinin maliyet tahminiyle karşılaştırılır. Bu sayısal bulgular `moderate` kabul edilir; açığın miktarı veya birden fazla kontrolün uyarı vermesi otomatik `major` üretmez. Resmî veya keyfî mali eşik yoktur.

AI yalnızca somut açıklama sorunlarını ve çelişkileri bulur. Her bulgu `issueId`, `criterionId`, `severity` (`moderate` / `major`), `kind`, gönderilen alan/değer kanıtları, kısa Türkçe açıklama ve netleştirme sorusu içerir. `major` için **açık çelişki**, iki farklı ve birebir eşleşen iddia (`conflictingEvidence`), açıklamada her iki iddianın açık alıntısı ve etkilenen ilgili cevaba bağlı somut sonuç (`materialImpact`) zorunludur. Belirsizlik veya eksik bilgi tek başına major olamaz. Yapısal kontroller alıntıların gerçekliğini ve dayanak bağlantısını sınar; iddiaların gerçekten çeliştiği ve etkinin esaslı olduğu yönündeki anlamsal yorum AI’a ve insan incelemesine bağlıdır.

Kanonik sorun kimlikleri aynı konunun farklı başlıklarla çoğalmasını önler. Çalışma ve finansman açıklamaları aynı `funding.explanation` kimliğini paylaşır. Aynı kimliğe veya aynı kanıt alanlarına dayanan bulgular muhafazakâr biçimde birleştirilir. İlgili konaklama hesapları `accommodation.dates` altında gösterilir. Mevcut yerel sorunların orta önem derecesindeki AI tekrarları yerel bulguyla birleştirilir; alan/değer kanıtları ve ilgili kriter bağlantıları korunur. Farklı sorunlar aynı alanlara dayanıyorsa fazla birleştirme olabilir; bu prototipte adet üzerinden puanlama yapılmaz.

Sağlayıcı yanıtı yalnızca `criteriaVersion`, altı `criterionAssessments` satırı, en fazla 12 ek bulgu, en fazla 8 tutarlı nokta ve sınırlamalar içerir. API’nin döndürdüğü `assessment` uygulama tarafından üretilen düzey, ana gerekçeler, birleştirilmiş yerel/AI bulguları ve yetersiz esas kriterleri içerir. Sunucu ve istemci uydurma kanıtları, kapsam dışı profil alanlarını, yanlış kriter bağlantılarını ve dayanağı olmayan major iddialarını reddeder.

Arayüzde **Başvuru inceleme riski** başlığının hemen altında düzey ve ana gerekçeler gösterilir. **İnceleme ayrıntıları** bölümü beş başlıktaki dayanak ve soruları gösterir. Deneysel rubriğin doğrulanmış vize ret olasılığı veya resmî uygunluk kararı olmadığı bir kez belirtilir. Nihai yönetici kararı ayrı kalır. Kopyalama/yazdırma aynı hesaplanmış sonucu içerir.

Başvuru metni güvenilmeyen veridir. Kaynaklı ülke kriterleri ve doğrulanmış belge listeleri boştur; AI resmî şart, sigorta zorunluluğu, onay yüzdesi veya mali eşik uyduramaz. Serbest metindeki yorumların doğruluğu yalnızca şema ile garanti edilemez.

## Hata ve veri sınırları

- Yerel rapor başvuru kaydında korunur; AI hatası gönderimi silmez. Türkçe hata ve elle yeniden deneme bulunur. Gerçek analiz yerine taklit sonuç gösterilmez.
- Sağlayıcı zaman aşımı 25 saniye, istemci sınırı 30 saniyedir. Otomatik tekrar yoktur. Aynı başvuruda eşzamanlı yinelenen istek engellenir.
- JSON/şema doğrulaması, akış sırasında 64 KiB gövde sınırı, uyumsuz Origin kontrolü ve temel tanımlayıcı kalıp taraması korunur. Bu tarama tam bir kişisel veri tespit sistemi değildir.
- Sunucu anahtarı tarayıcıya gönderilmez. SDK günlükleri kapalıdır, `store: false` ve `Cache-Control: no-store` kullanılır. Bunlar sağlayıcının tüm veri saklama koşullarını ortadan kaldırmaz.
- Reddedilen AI yanıtları için sunucu yalnızca `[VizeLens AI] rejected_response` ve sabit bir tanı kodu yazar. Örneğin `unsupported_major` esaslı bir çelişkinin yeterince desteklenmediğini, `unknown_or_inexact_evidence` dayanağın gönderilen değerle eşleşmediğini, `output_token_limit` yanıtın token sınırında kesildiğini belirtir. Başvuru değerleri, model metni, ham hata veya anahtar yazılmaz. Aynı örneği tekrar kullanmak engellenmez; her AI yanıtı ayrıca doğrulanır ve geçerli olmayan yanıt gösterilmez.
- Kaynak kontrolü, tarayıcının Origin değerini HTTP Host ve istek protokolüyle karşılaştırır. Böylece Next.js'in iç URL'si `localhost` olsa bile `127.0.0.1` üzerinden aynı kaynaktan gelen istekler çalışır; farklı kaynaklar ve sahte forwarded-host değerleri kabul edilmez.
- Demo kimlik doğrulaması veya üretim kota/harcama sınırlaması içermez. Yalnızca kurgusal başvurular kullanın.

## Doğrulama

```sh
nvm use
npm run lint
npm run typecheck
npm test
npm run build
npm run test:browser
```

Playwright kurulu Google Chrome'u kullanır, üretim sunucusunu başlatır; önce derleyin. Ayrı test portu:

```sh
PLAYWRIGHT_PORT=3126 npm run test:browser -- --project=desktop --project=mobile-375
```

Birim/entegrasyon testleri mevcut yerel motor, profil/adım doğrulaması ve SDK taklit taşıma katmanı testlerini; yeni değiştirilemeyen gönderim, rol koruma, yinelenen tıklama, tam yanıt görünümü, karar gerekçesi, durum güncellemesi, AI istek kimliği ve kaygı düzeyi kontrollerini kapsar.

Tarayıcı testleri örnek doldurma → gönderim → yönetici → AI → simüle karar → başvuru sahibi durumu akışını, filtreleri, dışlanan koşullu cevapları, iç notların görünmemesini, geç AI yanıtlarını, elle tekrar denemeyi, pano/yazdırmayı, odak davranışını, mobil düzeni ve yenilemeyle temizlemeyi kapsar. Otomatik testlerde **yalnızca taklit AI yanıtları** kullanılır; gerçek sağlayıcı çağrısı yapılmaz. Ekran görüntüleri ve başarısız test izleri `test-results/` altında oluşur.

### Rubriğin doğrulanması — 2 Aralık 2026

Node 22.21.0 ile lint, TypeScript kontrolü, **62 birim/entegrasyon testi** ve üretim derlemesi çalıştırıldı. Masaüstü ve 375 px mobil Chrome projelerinde **36 tarayıcı testi**; dört hesaplanmış düzeyi, bütçe/konaklama düzeltilince Orta → Düşük geçişini, eski gönderimin korunmasını, beş ayrıntı grubunu ve eski kapsam bölümünün tüm raporlardan kaldırılmasını, sigortayı, hata/yeniden denemeyi, kopyalama/yazdırmayı ve yönetici kararının ayrı kalmasını kapsar.

Değişmezlik testi hem tutarlı hem de yerel bulgulu başvurularda yaş, medeni durum, doğum ülkesi ve diğer kapsam dışı profil alanlarını değiştirir: sağlayıcıya giden **tüm istek aynı kalır**, aynı taklit sağlayıcı yanıtı aynı genel sonuçla doğrulanır. Bu test gerçek modelin bağımsız çağrılarda deterministik olduğunu iddia etmez. Bütçe açığı ve çelişkili seyahat açıklamasının kriter/genel sonuç bağlantısı; ret, kredi, kısa çalışma, kamu, nakit ve sigorta yokluğunun tek başına puan üretmemesi ayrıca sınanır. Gerçek sağlayıcı çağrısı yapılmadı; testler sentetik yanıt kullanır.

### Önceki kontroller — 11 Kasım 2026

AI hata incelemesinde Node **22.21.0** ile lint, TypeScript kontrolü, **49 birim/entegrasyon testi** ve üretim derlemesi geçti. Google Chrome üzerinde `desktop` ve `mobile-375` projelerinde AI hata/tekrar deneme, istek kimliği, ön inceleme düzeyleri, gönderilen alanlar ve gerçek HTTP kaynak kontrolünü kapsayan **10 tarayıcı testi** çalıştırıldı. Diğer tarayıcı senaryoları bu düzeltmede tekrar çalıştırılmadı.

Otomatik testlerden ayrı olarak, mevcut `OPENAI_MODEL` değiştirilmeden **iki gerçek sağlayıcı çağrısı** yapıldı. Kurgusal konaklama/bütçe uyuşmazlığı örneği `medium`, tutarlı örnek `low` sonucuyla sunucu doğrulamasından geçti. Bu sonuçlar her gelecek model yanıtının doğrulanacağını garanti etmez. Bildirilen önceki başarısız yanıt saklanmadığı için onun hangi kontrolde elendiği kesinleştirilemedi; sonraki hatalarda sabit tanı kodları kullanılabilir.

## Kapsam dışında

Gerçek giriş, kalıcı veri, resmî vize başvurusu, konsolosluk entegrasyonu, belge yükleme/OCR, ülke politikası araştırması, resmî uygunluk, çoklu kullanıcı oturumu ve tam karar denetim geçmişi yoktur. Simüle kararlar herhangi bir elçiliğe gönderilmez ve vize vermez.

`IMPLEMENTATION_AUDIT.md` ve `PRODUCT_CAPABILITIES_REPORT.md`, bu rol akışından önceki sürümün tarihli incelemeleridir; güncel davranış için bu README ve kaynak kod esas alınmalıdır.

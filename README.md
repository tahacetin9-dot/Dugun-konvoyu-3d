# 🚗 Düğün Konvoyu 3D — TikTok LIVE etkileşimli oyun

TikTok LIVE yayınlarında kullanılmak üzere, beğeni ve hediyelerle kontrol edilen, dikey (9:16) **3D düğün konvoyu** oyunu.
Three.js + React + TypeScript + Vite istemci, Node.js WebSocket sunucusu ve ayrı bir TikTok bağlantı adaptörü içerir.

> 📱 **Bilgisayarınız yoksa:** [IPHONE-KURULUM.md](IPHONE-KURULUM.md) — sadece iPhone ile GitHub Pages / Render üzerinden kurulum.
> Hızlı deneme: https://tahacetin9-dot.github.io/Dugun-konvoyu-3d/

![Ekran görüntüleri: konvoy, gül ile liderlik, donut dansı, roket çarpışması, havai fişek, genel görünüm](docs/ekran-goruntuleri.jpg)

---

## Hızlı başlangıç

Gerekenler: **Node.js 20+** (önerilen 22).

```bash
npm install
npm run dev
```

| Adres | Ne işe yarar |
|---|---|
| `http://localhost:5173/` | **Yayın ekranı** (9:16 konvoy) |
| `http://localhost:5173/?obs=1` | Yayın ekranı, yardımcı düğmeler gizli (OBS / TikTok LIVE Studio için) |
| `http://localhost:5173/#/admin` | **Yönetim paneli** |
| `http://<bilgisayar-ip>:5173/#/admin` | iPhone'dan panel (aynı Wi-Fi). Sunucu başlarken IP'leri konsola yazar. |

Üretim (tek port, derlenmiş):

```bash
npm run build
npm start            # http://localhost:8787  (PORT=xxxx ile değiştirilebilir)
```

**Panel şifresi:** sunucu internete açıksa `ADMIN_KEY=gizli-bir-deger npm start` ile başlatın. Panel ilk açılışta şifreyi sorar
(veya `#/admin?key=...`). Şifresiz sunucu yalnızca ev ağında kullanılmalıdır. Yayın ekranı şifre gerektirmez (sadece izler).

Diğer komutlar: `npm test` (kural motoru testleri), `npm run typecheck`.

### iPhone'dan kontrol
1. Bilgisayar ve iPhone aynı Wi-Fi'de olsun.
2. `npm run dev` çıktısındaki `iPhone (aynı Wi-Fi): http://192.168.x.x:...` adresini Safari'de açın
   (geliştirmede port **5173**, `npm start` ile **8787**).
3. Safari'de *Paylaş → Ana Ekrana Ekle* ile uygulama gibi açabilirsiniz.
4. Yayın ekranını iPhone'da açarsanız sesi başlatmak için bir kez **🔊 Sesi aç**'a dokunun (iOS kuralı).

### Yayına alma (TikTok LIVE Studio / OBS)
- *Tarayıcı kaynağı* ekleyin → URL: `http://localhost:8787/?obs=1` (veya dev'de 5173), boyut **1080 × 1920**.
- Ses için kaynağın "Sesi OBS üzerinden kontrol et" seçeneğini açabilirsiniz.

---

## Oyun kuralları (varsayılan — panelden değiştirilebilir)

| Etkileşim | Oyundaki karşılığı |
|---|---|
| ❤️ **Beğeni** | Kullanıcı başına **30 beğeni** birikince konvoyun sonuna araba eklenir. Tekil beğeniler araba üretmez. Aynı kullanıcı için 20 sn bekleme; araçlar kuyruktan en az 1,2 sn arayla eklenir. Arabası olan kullanıcı tekrar eşiğe ulaşırsa korna + selektör + kalp çıkar. |
| ➕ **Takip** | Mor inci boyalı, neon alt aydınlatmalı özel araç **liderin hemen arkasına** yerleşir. |
| 🌹 **Gül (Rose)** | Gönderenin aracı sollama şeridinden geçip **konvoyun en önüne** (lider) geçer. Gül emojileri + yaprak efekti, taç. |
| 🍩 **Donut** | Aracın 720° dönüşlü, zıplamalı **dans animasyonu**, etrafında renkli halka, lastik dumanı ve izleri. |
| 🚀 **Roket** | Roket düşer; gönderenin aracı öndekine **kontrollü çarpar**, kıvılcım + duman + kamera sarsıntısı, arkadaki araç da sarsılır; hepsi birkaç saniyede konvoya geri döner. |
| 🧴 Büyük hediye **S1** (ör. Perfume, ≥100 elmas) | Tüm konvoy korna melodisi + selektör, ışık şovu, konfeti. |
| 🌌 Büyük hediye **S2** (ör. Galaxy, ≥1000 elmas) | S1 + **havai fişek** + konvoy **geçici olarak hızlanır** (egzoz alevi, geniş kamera). |
| 🦁 Büyük hediye **S3** (ör. Lion/Universe, ≥10000 elmas) | S2 + **beyaz süslemeli gelin arabası** ışık patlamasıyla liderin yanında belirir, uzun havai fişek ve ışık şovu. |

Eşleştirme tablosunda olmayan hediyeler **toplam elmas** değerine göre S1/S2/S3 olur; daha düşük değerlilerde gönderen konvoya eklenir.
Seri (streak) hediyelerde yalnızca seri bittiğinde tek olay işlenir (adet = seri sayısı).

**Lider:** konvoyun en önünde, orta şeritte, altın etiketli, üstünde 👑 taç ve altın zemin ışığı ile gösterilir.
Başlangıçta lider "🤵 Damat" arabasıdır; ilk gül gönderen onun önüne geçer.

**Araç sınırı:** sınır aşılırsa en arkadaki sıradan araç yavaşlayıp konvoydan ayrılır (gelin ve damat arabaları korunur).

---

## Yönetim paneli

- Konvoyu **başlat / durdur**, hız, **sıfırla**, **maksimum araç** sayısı, kamera modu (otomatik / lider / kuyruk / genel)
- **Beğeni eşiği**, kullanıcı bekleme süresi, araç ekleme aralığı
- **Hediye eşleştirmeleri**: hediye adı → aksiyon (ekle/sil/düzenle) ve elmas seviyeleri
- **Efektler**: parçacık, havai fişek, gerçek gölgeler, kamera sarsıntısı, ses, etiketler, egzoz; **grafik kalitesi** (otomatik/düşük/orta/yüksek)
- **Test**: sahte beğeni (+1, eşik, beğeni yağmuru), takip, gül, donut, roket, S1/S2/S3, özel hediye adı/elmas/adet, **otomatik demo**
- **TikTok bağlantısı**: yayıncı kullanıcı adı ile bağlan / kes, canlı durum mesajı

Ayarlar sunucuda `server/data/config.json` içinde saklanır.

---

## TikTok LIVE bağlantısı — önemli açıklama

- TikTok, LIVE **hediye/beğeni/takip olaylarını üçüncü kişilere açan herkese açık resmi bir API sunmuyor**.
- Bu proje, topluluk tarafından geliştirilen **resmi olmayan** [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector) (MIT) kütüphanesini
  **ayrı bir adaptör** olarak kullanır: `server/adapters/TikTokLiveConnectorAdapter.ts`.
  Kütüphane TikTok web istemcisinin iç protokolünü taklit eder; TikTok değişiklik yaptığında **bozulabilir**,
  kullanımı TikTok kullanım koşullarına tabidir ve kendi sorumluluğunuzdadır.
- **Yalnızca yayıncının kullanıcı adı** gerekir. Uygulama **şifre, çerez veya oturum bilgisi istemez ve saklamaz**.
- Paket `optionalDependencies` içindedir; kurulamazsa veya bağlantı koparsa oyun **simülasyon modunda** çalışmaya devam eder
  (panelden test olayları + isteğe bağlı otomatik demo). Bağlantı koparsa adaptör artan aralıklarla yeniden dener.
- Farklı bir kaynak (ör. ileride resmi bir API veya başka bir servis) kullanmak için `server/adapters/LiveAdapter.ts`
  arayüzünü uygulayan yeni bir adaptör yazıp `server/index.ts` içinde değiştirmeniz yeterli. Oyun yalnızca
  `like / follow / gift / join` olaylarını (`shared/types.ts → LiveEvent`) bilir.

---

## Mimari

```
shared/           Ortak tipler, kural motoru (beğeni eşiği, bekleme, kuyruk, hediye eşleştirme) + testleri, simülatör
server/           Node HTTP + WebSocket (/ws) sunucusu, ayar kalıcılığı, otomatik demo
  adapters/       LiveAdapter arayüzü + TikTokLiveConnectorAdapter (üçüncü taraf, resmi değil)
src/game/         Three.js oyun motoru
  cars/           Prosedürel PBR araç modelleri (CarFactory), araç örneği (Car), tarz tanımları
  Convoy.ts       Sıralama, şerit düzeni, sollama, lider tacı
  World.ts        Gün batımı gökyüzü, çevre haritası, kayan yol, ağaç/lamba/balon/takı kapısı (instanced)
  effects/        Havuzlanmış parçacıklar, havai fişek, ışık şovu, lastik izleri, emoji efektleri
  Sfx.ts          Web Audio ile sentezlenen korna/çarpışma/havai fişek sesleri (ses dosyası yok)
  Game.ts         Döngü, kamera, kalite yönetimi, olay → aksiyon
src/net/EventBus  WebSocket istemcisi; sunucu yoksa BroadcastChannel ile çevrimdışı mod
src/ui/           Yayın ekranı HUD'u ve yönetim paneli (React)
```

Olay akışı: `TikTok adaptörü / panel / simülatör → sunucu (/ws) → yayın ekranı → kural motoru → 3D aksiyon`.
Yayın ekranı durumu (araç sayısı, lider, FPS) panele geri bildirilir.

### Araç modelleri
Araçlar **harici model dosyası kullanmadan, kodla (prosedürel) üretilir** — lisans sorunu yoktur ve **hiçbir marka logosu / amblemi yoktur**.
Gövde oranları şu tarzlardan ilham alır: *Golf GTI tarzı hatchback, BMW M3 tarzı sedan, BMW M4 tarzı coupe, Mercedes C tarzı sedan,
AMG GT tarzı, Audi RS Avant tarzı, özel modifiyeli spor araba, gelin arabası, damat arabası*. Her birinde jant, fren kaliperi, far/stop LED'i,
ızgara tipi, egzoz çıkışları, spoiler ve metalik/sedefli/mat boya (clearcoat) vardır. Beğeniyle gelen araçlarda Golf ve BMW tarzları daha sık seçilir.
Not: Bunlar oyun içi prosedürel modellerdir; fotogerçekçi lisanslı (ör. CC0/satın alınmış GLB) modeller, ileride `CarFactory` yerine yüklenebilir.

### Gerçekçi araçlar ve müzik (yeni)
- **Bilgisayarda** ("Yüksek" kalite, masaüstünde varsayılan) araçlar gerçek bir 3D modelden çizilir: `public/models/concept-car.glb`
  (CC-BY 4.0, logolar çıkarıldı — bkz. [CREDITS.md](CREDITS.md)). Model, `tools/prepare-car.mjs` ile hazırlanır.
  Telefonda ve düşük/orta kalitede hafif prosedürel modeller kullanılır; kalite değişince araçlar yerinde yenilenir.
- **Müzik:** özgün, telifsiz davul-zurna (Hicaz esintili, 2/4 halay ritmi), tarayıcıda sentezlenir. Büyük hediyelerde coşar.
  Panel → Efektler: aç/kapat ve ses seviyesi. Örnek: [docs/davul-zurna-ornek.wav](docs/davul-zurna-ornek.wav)

### Performans
- Geometriler araç tarzı başına **bir kez** üretilip paylaşılır; boya malzemeleri renk başına önbelleklenir.
- Çevre (ağaç, lamba, balon, tepe) **InstancedMesh**; yol "koşu bandı" gibi kayar → kayan nokta hatası olmadan saatlerce çalışır.
- Parçacıklar sabit kapasiteli havuzda, tek çizim çağrısıyla; kare başına bellek tahsisi yok.
- Kaldırılan araçların etiket dokuları/malzemeleri `dispose` edilir; sıfırlamada dokular başlangıç sayısına döner (testte doğrulandı).
- Araç sayısı sınırı + hız sınırlı ekleme kuyruğu.
- **Otomatik kalite**: FPS 40'ın altına düşerse yüksek → orta → düşük (piksel oranı, gölgeler, fiziksel boya, parçacık sınırı).
  iPhone'da varsayılan başlangıç "orta"dır.

---

## Durum: ne çalışıyor, ne bekliyor?

| Özellik | Durum |
|---|---|
| 3D konvoy sahnesi, 9 araç tarzı, ışık/gölge/yansıma, egzoz, lastik izleri | ✅ Çalışıyor (tarayıcıda test edildi) |
| Beğeni eşiği + bekleme + kuyruk, takip, gül, donut, roket, S1/S2/S3, gelin arabası | ✅ Çalışıyor (panelden ve otomatik testlerle) |
| Kullanıcı adı etiketleri, lider tacı, HUD (beğeni, araç sayısı, lider, son katılanlar, son hediyeler) | ✅ Çalışıyor |
| Yönetim paneli (iPhone düzeni), ayarların kalıcılığı, sıfırla/durdur/sınır/efektler | ✅ Çalışıyor |
| Sunucusuz çevrimdışı simülasyon modu | ✅ Çalışıyor |
| TikTok adaptörü (bağlanma, hata, yeniden deneme, olay dönüştürme) | ⚠️ Kod hazır ve bağlanma denemesi doğrulandı (canlı olmayan hesapta düzgün hata + yeniden deneme). **Gerçek bir canlı yayında hediye/beğeni alımı henüz test edilmedi** — sizin yayınınızla denenmesi gerekiyor. |
| iPhone Safari | ⚠️ iPhone ekran boyutlarında (Chromium emülasyonu) test edildi; **gerçek iPhone'da performans testi yapılmadı**. |

## Sorun giderme
- **Yayın ekranında "Çevrimdışı simülasyon" yazıyor:** sunucu çalışmıyor; `npm run dev` veya `npm start` ile başlatın.
- **iPhone panele bağlanamıyor:** aynı Wi-Fi'de olun, bilgisayar güvenlik duvarı 5173/8787 portlarına izin versin.
- **TikTok "Room ID alınamadı":** kullanıcı adı yanlış ya da hesap şu an canlı yayında değil. Yayın başladıktan sonra tekrar bağlanın.
- **Takılma:** panelden kaliteyi "Düşük" yapın, gölgeleri/egzozu kapatın, maksimum araç sayısını azaltın.

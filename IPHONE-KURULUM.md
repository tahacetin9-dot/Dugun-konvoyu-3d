# 📱 Sadece iPhone ile kurulum ve kullanım (bilgisayar gerekmez)

Projenin iki web sürümü var. İkisi de yalnızca **iPhone Safari + GitHub hesabı** ile kurulur.

| | **A) GitHub Pages** (hemen) | **B) Render** (tam sürüm) |
|---|---|---|
| Kurulum | Hazır / 1 ayar | ~10 dk, GitHub ile giriş |
| 3D konvoy, efektler, test butonları | ✅ | ✅ |
| Panel ve yayın ekranı **farklı cihazlarda** | ❌ (yalnızca aynı tarayıcıda) | ✅ |
| **TikTok LIVE hediyeleri/beğenileri** | ❌ (sunucu gerekir) | ✅ (üçüncü taraf, resmi olmayan bağlantı) |
| Panel şifresi | Gerekmez (herkesin kendi tarayıcısı) | ✅ otomatik üretilir |
| Ücret | Ücretsiz | Ücretsiz plan (boşta kalınca uyur, ilk açılış ~1 dk) |

---

## A) GitHub Pages — oyunu hemen açmak ve denemek

**Adres:** https://tahacetin9-dot.github.io/Dugun-konvoyu-3d/

1. Safari'de yukarıdaki adresi açın. Konvoy görünür.
   - Açılmıyorsa (404): GitHub uygulamasında değil, **Safari'de** https://github.com/tahacetin9-dot/Dugun-konvoyu-3d/settings/pages adresini açın →
     **Build and deployment → Source: "GitHub Actions"** seçin. Sonra
     https://github.com/tahacetin9-dot/Dugun-konvoyu-3d/actions sayfasında **"GitHub Pages'e yayınla"** işinin yeşil ✅ olmasını bekleyin (2–3 dk).
2. Alttaki **🔊 Sesi aç**'a bir kez dokunun.
3. **⚙️ Panel**'e dokunun → panel yeni sekmede açılır.
4. Panelde **🌹 Gül, 🍩 Donut, 🚀 Roket, 🦁 Büyük S3, 🌧 Beğeni yağmuru** butonlarına basın, sonra Safari'nin sekme düğmesinden yayın sekmesine dönün: etkiler oynar.
   (iPhone arka plandaki sekmeyi duraklatır; etkiler sekmeye döndüğünüzde görünür.)
5. İsterseniz panelde **Otomatik demo**'yu açın: sahte izleyiciler sürekli beğeni/hediye gönderir.
6. Paylaş (⬆️) → **Ana Ekrana Ekle** ile uygulama gibi açabilirsiniz.

---

## B) Render — TikTok LIVE bağlantılı tam sürüm

### 1. Sunucuyu kur (bir kez)
1. Safari'de **https://render.com** → **Get Started** → **GitHub** ile giriş yapın ve izin verin.
2. Panelde **New +** → **Blueprint**.
3. Depo listesinde **Dugun-konvoyu-3d** yoksa **Configure account / GitHub erişimi**'ne dokunun, bu depoya izin verin, geri dönün.
4. **Dugun-konvoyu-3d**'yi seçin. Render, depodaki `render.yaml` dosyasını okur.
5. `TIKTOK_SIGN_API_KEY` sorulursa **boş bırakın**. **Apply / Deploy Blueprint**'e dokunun.
6. Derleme 3–6 dk sürer. Servis sayfasında **Live** yazınca hazırdır.
   Adres şuna benzer: `https://dugun-konvoyu-3d-xxxx.onrender.com`

### 2. Panel şifresini al
1. Render'da servis → **Environment** sekmesi → **ADMIN_KEY** değerinin yanındaki göz simgesi → kopyalayın.
2. Safari'de şu adresi açın (kendi adresiniz ve şifrenizle):
   `https://dugun-konvoyu-3d-xxxx.onrender.com/#/admin?key=ŞİFRE`
   Şifre bu telefona kaydedilir ve adres çubuğundan silinir. Bir daha girmeniz gerekmez.
   (Ya da adresi şifresiz açıp çıkan **🔒 Panel şifresi** kutusuna yapıştırın.)
3. Paylaş → **Ana Ekrana Ekle** → adı "Konvoy Paneli".

> ⚠️ Şifreyi kimseyle paylaşmayın ve şifreli adresin ekran görüntüsünü yayında göstermeyin. Yayın ekranı adresi (`/#/admin` olmayan) şifresizdir ve sadece izlemeye yarar.

### 3. Yayın ekranı
`https://dugun-konvoyu-3d-xxxx.onrender.com/?obs=1` — butonsuz, temiz görünüm. Ana ekrana "Konvoy Yayını" adıyla ekleyin.

### 4. TikTok LIVE'a bağlanma
1. TikTok'ta canlı yayını **başlatın** (bağlantı ancak yayın açıkken kurulabilir).
2. **Konvoy Paneli** → **TikTok LIVE bağlantısı** → kendi kullanıcı adınızı yazın (`@` olmadan da olur) → **Bağlan**.
3. Durum **🟢 Bağlı** olmalı. İzleyicilerin beğenileri ve hediyeleri artık konvoyu yönetir.
4. **Sadece tek iPhone ile yayın:** TikTok hesabınızda **ekran paylaşımlı yayın** (ör. "Mobil oyun" LIVE) seçeneği varsa, bu modda yayını başlatıp Safari'de **Konvoy Yayını** sayfasını açık tutun; izleyiciler konvoyu görür.
   Bu seçenek hesaba/bölgeye göre değişir; yoksa yayın ekranını ikinci bir cihazda (ör. tablet, başka bir telefon) açıp kamerayla göstermeniz ya da TikTok LIVE Studio kullanan biriyle çalışmanız gerekir.
   Ekran paylaşırken paneli açarsanız izleyiciler de görür; ayarları yayından önce yapın.

### 5. Önemli notlar
- **Resmi değil:** TikTok, LIVE hediye/beğeni olayları için herkese açık resmi bir API sunmuyor. Bağlantı, topluluk kütüphanesi `tiktok-live-connector` ile yapılır; TikTok değişiklik yaparsa çalışmayabilir. Yalnızca kullanıcı adı istenir, **şifre/oturum bilgisi asla istenmez**.
- **Bulut sunucudan bağlantı:** TikTok bazen veri merkezi IP'lerini kısıtlar. "Bağlanılamadı" görürseniz önce yayının açık olduğundan emin olun.
  Devam ederse kütüphanenin önerdiği imza servisi (eulerstream.com) anahtarını Render → Environment → `TIKTOK_SIGN_API_KEY` alanına ekleyebilirsiniz (isteğe bağlı, bu servisin kendi koşulları vardır).
- **Ücretsiz plan uyur:** 15 dk kimse bağlanmazsa sunucu uyur; ilk açılış ~1 dk sürer. Yayından birkaç dakika önce yayın ekranını açın.
- **Ayarlar** (eşikler, hediye eşleştirmeleri) Render ücretsiz planında yeniden dağıtımda sıfırlanabilir; önemli ayarları not edin.
- **Güncellemeler:** depoya yeni kod gönderildiğinde Render ve GitHub Pages otomatik yeniden yayınlar.

---

## Sorun giderme (iPhone)
| Belirti | Çözüm |
|---|---|
| Ekran siyah / "3D başlatılamadı" | iOS'u güncelleyin; Ayarlar → Safari → Gelişmiş → **WebGL** kapalıysa açın. |
| Ses yok | Sessiz mod anahtarını kapatın, **🔊 Sesi aç**'a dokunun, panelde "Ses" açık mı bakın. |
| Takılma | Panel → **Grafik kalitesi: Düşük**, gölge ve egzozu kapatın, maksimum aracı 15–20 yapın. |
| Panelde "Çevrimdışı mod" (Render'da) | Sunucu uyanıyor olabilir, 1 dk bekleyip sayfayı yenileyin. |
| Panelde "🔒 Panel şifresi gerekli" | ADMIN_KEY değerini Render → Environment'tan tekrar kopyalayın. |

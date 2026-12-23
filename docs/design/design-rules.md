# 360° Değerlendirme — Design Rules (v4)

PO özetindeki seçimlerle (Tema kararı, Divizyon renkleri, köşeli bileşenler). Bu dosya v3'ün yerine geçer.

### v3 → v4 değişiklikleri

PO kararları (14 Aralık) ve Tech Lead kararları (15 Aralık) işlendi.

- **§1, §6 Anonimlik:** Formdaki anonimlik metni ilişki türüne göre yeniden yazıldı. Akrandaki "en az 3 değerlendirici" şartı PO kararıyla (22 Aralık) herkes için kaldırıldı (AGENTS.md §6).
- **§3, §9 Başlık ölçüleri:** h1, h2, h3 ve büyük sayı için token eklendi (`--font-size-h1` …).
- **§4 Boşluk:** `--p` ve `--g` adları kaldırıldı, yerine Tailwind sınıfları (`p-5`, `gap-5`) yazıldı.
- **§4 Köşe:** Yuvarlak istisnalarına rozet noktası ve radyo düğmesi eklendi.
- **§4 Yerleşim:** Koyu yan menü ve mobil alt menü onaylandı ("[öneri]" kaldırıldı). Menü rollere ve var olan sayfalara göre yeniden yazıldı; "Bugün" ve "Gösterge paneli" çıkarıldı.
- **§4 Logo:** Logonun SVG sürümü kullanılır.
- **§5 Buton:** İkincil buton hover'ı ("%10 açılır") ve basılı durumu ("%16 açılır") kodla uyumlu hale getirildi. Kaydetme kuralı (tek birincil buton / kart başına buton) ve dokunma hedefi kuralı eklendi.
- **§5 Form alanı:** `--input` token'ının yalnızca radyo ve onay kutusu kenarı için olduğu yazıldı.
- **§5 Radyo düğmesi ve onay kutusu:** Yeni bölüm.
- **§6 Görev durumları:** Teknik değer sütunu eklendi, arayüz adları PO kararına göre yazıldı.
- **§7 Grafik:** Mentor rengi (`--chart-mentor`) eklendi. Puan ekseni "0–5" olarak düzeltildi. "Yeterli yanıt yok" kartı kaldırıldı: değerlendirici sayısı şartı yok (PO, 22 Aralık).
- **§9 Token'lar:** `--chart-mentor` ve başlık ölçüleri eklendi. shadcn eşlemesinde `--card: var(--bg-surface)` yapıldı.
- **§10 Açık notlar:** Çözülen maddeler işaretlendi, yeni maddeler eklendi (#13–18).

| | |
|---|---|
| Tema | Divizyon (divizyon.org renkleri, renkler düzenlendi), açık tema |
| Yazı | Başlık Manrope 600, gövde Inter 16px |
| Bileşen kalıbı | buton **dolu** · orta boy · çip **köşeli** · rozet **köşeli** · alan **dolgulu** · tablo **satır çizgili** (bileşen stili: özel ayar) |
| Köşeler | kart 4px · alan 4px · buton 4px (köşeli) |
| Yoğunluk | normal (boşluk 20px, buton yüksekliği 46px) |
| Grafik renkleri | Temadan: öz `--type-self` · ekip `--type-peer` · mentor `--type-progress` · yürütücü #888f9c |
| Kaynak | Tema stüdyosu → Kod sekmesi ve PO özeti (CSS bloğu 9. bölümde). Canlı önizleme: https://claude.ai/artifact/BfBbgaXZFxSWPfhC54eHsZ |

> Bu dosyadaki değerler stüdyoda seçilenlerdir. Stüdyo çıktısında olmayan ve henüz onaylanmamış yerler **[öneri]** diye işaretlendi. PO onayı gerekir, 10. bölümde toplandı.

---

## 1. İlkeler

1. **Tek odak rengi.** Bir ekranda dikkat çekilecek tek şey turuncudur (birincil buton, seçili öğe). Turuncuyu süs için kullanma.
2. **Turuncu üstüne siyah yazı.** Turuncu zeminde beyaz yazı kullanılmaz (kontrast 1,9:1). Her zaman `--text-on-accent` (#111111).
3. **Turuncu yazı olarak kullanılmaz.** Turuncu (#fab758) açık zeminde okunmaz (1,7:1). Turuncu tonunda yazı gerekirse `--accent-text` (#83653a) kullan.
4. **Renk tek başına anlam taşımaz.** Durum, başarı, hata gibi bilgiler her zaman metin ya da ikonla da verilir.
5. **Anonimlik kuralı görünür olmalı.** Değerlendirme formunda, o ilişkinin anonim olup olmadığı ve sonucun ne zaman görüneceği yazılır (metinler 6. bölümde). Değerlendirici sayısı şartı yoktur; sonuç tek değerlendiriciyle de gösterilir (PO, 22 Aralık). Anonim ilişkilerde (akran, üye → mentor, üye → program yürütücüsü) değerlendiricinin kimliği hiçbir ekranda gösterilmez. Öz değerlendirme, mentor ve program yürütücüsü değerlendirmesi anonim değildir (AGENTS.md §6).
6. **Önce token, sonra renk kodu.** Koda hex yazma, aşağıdaki CSS değişkenlerini kullan.

---

## 2. Renkler

### Zemin ve yüzey

| Token | Hex | Kullanım |
|---|---|---|
| `--bg-page` | #ffffff | Sayfa arka planı (saf beyaz) |
| `--bg-surface` | #fffdf9 | Kart zemini, açılır pencere |
| `--bg-card` | #f8f0e2 | Form alanı (sayfa ve kart üstünde), soluk alanlar (kart zemini değil) |
| `--bg-muted` | #f5e4c8 | Soluk dolgu: sekme zemini, ilerleme çubuğu zemini, rozet dolgusu |
| `--bg-inverse` | #212121 | Koyu bloklar: özet kartı, seçili puan düğmesi, koyu yan menü |

### Metin

| Token | Hex | Kullanım |
|---|---|---|
| `--text-primary` | #12100e | Başlık ve gövde (Efe, 23 Ara: açık temada yazılar koyulaştı) |
| `--text-secondary` | #5e564b | Yardımcı metin, etiket, tarih |
| `--text-on-inverse` | #ffffff | Koyu zemin üstündeki yazı |
| `--text-on-accent` | #111111 | Turuncu zemin üstündeki yazı |
| `--accent-text` | #83653a | Turuncu tonunda yazı gerektiğinde (üst başlık etiketi) |

### Vurgu

| Token | Hex | Kullanım |
|---|---|---|
| `--accent-default` | #fab758 | Birincil buton zemini, seçili öğe çizgisi, odak halkası |
| `--accent-subtle` | #fff8ee | Seçili satır, vurgulu bilgi kutusu zemini (sayfa beyaz olduğu için çok hafif, solda turuncu çizgiyle desteklenir) |
| `--accent-on-inverse` | #fab758 | Koyu zemin üstünde vurgu (örn. "Yetkin" seviye etiketi) |

### Kenarlık

| Token | Hex | Kullanım |
|---|---|---|
| `--border-default` | #efe0c7 | Ayırıcı çizgiler, tablo satırları |
| `--border-card` | #d6c6a8 | Kart kenarı |
| `--border-strong` | #888f9c | Boş durum kenarı, radyo ve onay kutusu kenarı, hata dışındaki bilgi taşıyan kenarlar |

### Durum

| Token | Hex | Kullanım |
|---|---|---|
| `--status-success-fg` | #15803d | Başarılı, tamamlandı |
| `--status-warning-fg` | #b54708 | Uyarı, bekliyor, süre dolmak üzere |
| `--status-error-fg` | #b42318 | Hata, geciken, zorunlu alan |
| `--status-info-fg` | #175cd3 | Bilgi. Grafikte mentor rengi de budur (7. bölüm) |

Durum zeminleri (rozet dolgusu, mesaj kutusu) ilgili rengin sayfa rengiyle karışımından türetilir, ayrı hex kodu yoktur. Yazı rengi her zaman yukarıdaki `-fg` tokenıdır.

### Kontrast tablosu (WCAG AA)

Metin için en az **4,5:1**, kenar ve ikon gibi metin dışı öğeler için en az **3:1**.

| Çift | Oran | Sonuç |
|---|---|---|
| Metin / sayfa | 17,0:1 | Geçti |
| Metin / kart (`--bg-surface`) | 17,8:1 | Geçti |
| Metin / form alanı (`--bg-card`) | 16,2:1 | Geçti |
| Metin / soluk dolgu | 15,2:1 | Geçti |
| İkincil metin / sayfa | 6,5:1 | Geçti |
| İkincil metin / yüzey | 6,8:1 | Geçti |
| İkincil metin / kart (`--bg-surface`) | 6,8:1 | Geçti |
| İkincil metin / form alanı (`--bg-card`) | 6,2:1 | Geçti |
| İkincil metin / soluk dolgu | 5,8:1 | Geçti |
| Buton yazısı / turuncu | 10,8:1 | Geçti |
| Vurgu metni / sayfa | 5,4:1 | Geçti |
| Vurgu metni / kart (`--bg-surface`) | 5,3:1 | Geçti |
| Vurgu metni / vurgu zemini | 5,1:1 | Geçti |
| Turuncu / koyu zemin | 9,2:1 | Geçti |
| Beyaz / koyu zemin | 16,1:1 | Geçti |
| Güçlü kenar / sayfa | 3,3:1 | Geçti (metin dışı) |
| Güçlü kenar / kart (`--bg-surface`) | 3,2:1 | Geçti (metin dışı) |
| Durum rengi / sayfa | 5,0 – 6,6:1 | Geçti |
| Durum rengi / kart (`--bg-surface`) | 4,9 – 6,5:1 | Geçti (tüm durum renkleri ≥ 4,5:1) |
| Mentor grafik rengi (#175cd3) / sayfa · kart | 6,0:1 · 5,9:1 | Geçti |
| Turuncu / sayfa | 1,7:1 | Yazı için kullanılmaz |
| Varsayılan çizgi / sayfa | 1,3:1 | Sadece süs, bilgi taşımaz |

**Kurallar**
- İkincil metin soluk dolgu (`--bg-muted`) üstünde de AA'yı geçer (5,8:1); yine de rozet ve etikette `--text-primary` kullan.
- Başarı yeşili (`--status-success-fg`, `#15803d`) yeni kart zemini `--bg-surface` üstünde `4,9:1` ile WCAG AA'yı geçer; yine de durum bilgisinde metin yanında ikon kullanılır.
- Form alanının zemini hem sayfa (`--bg-page`) hem kart (`--bg-surface`) üstünde `--bg-card` olur; böylece kartla aynı renkte birleşmez. Alan kenarsız olduğu için kenar kontrastı sorun çıkarmaz, alanın zeminle ayrışması yeter.
- `--border-default` bilgi taşıyan kenar olarak kullanılmaz (3:1 sağlamaz).

---

## 3. Tipografi

| Alan | Değer |
|---|---|
| Başlık | Manrope, ağırlık 600, harf aralığı 0 |
| Gövde | Inter, ağırlık 400 (vurgu 600) |
| Taban boyut | 16px |
| Sayılar | `font-variant-numeric: tabular-nums` (puan, yüzde, tarih, tablo) |
| Yedek | `system-ui, sans-serif` |

Ölçek (taban 16px, stüdyo önizlemesindeki oranlar). Başlık ve büyük sayı ölçüleri 9. bölümde token olarak tanımlıdır; koda boyut yazma, token'ı kullan.

| Rol | Boyut | Token | Ağırlık | Satır yüksekliği | Font |
|---|---|---|---|---|---|
| Sayfa başlığı (h1) | 1,75rem = 28px | `--font-size-h1` | 600 | 1,1 | Manrope |
| Büyük sayı (puan, KPI) | 2,25rem = 36px | `--font-size-display` | 600 | 1 | Manrope |
| Bölüm başlığı (h2) | 1,5rem = 24px | `--font-size-h2` | 600 | 1,2 | Manrope |
| Kart başlığı (h3) | 1,125rem = 18px | `--font-size-h3` | 600 | 1,3 | Manrope |
| Gövde | 1rem = 16px | `--font-size-base` | 400 | 1,5 | Inter |
| Yardımcı metin | 0,875rem = 14px | — | 400 | 1,45 | Inter |
| Etiket, rozet, çip | 0,75 – 0,8rem ≈ 12–13px | — | 600 | 1,3 | Inter |
| Üst başlık etiketi (overline) | 0,75rem ≈ 12px, büyük harf, `letter-spacing: .02em` | — | 600 | 1,3 | Inter, renk `--accent-text` |

**Kurallar**
- **Ölçek (Efe, 23 Ara):** yalnız 11 (sayaç ve avatar harfi), 12, 14, 16, 18, 24, 28 ve 36px; ağırlık yalnız 400, 500, 600 (800 yalnız logo yazısı). Ara boyut (13px, 15px…) ve `font-bold` yazılmaz.
- Gövde metni 16px'in altına inmez. 12–14px sadece yardımcı metin, etiket ve rozet içindir.
- Satır uzunluğu 45–75 karakter arasında kalır (`max-width: 65ch`).
- Türkçe karakterler (ı, İ, ş, ğ) iki fontta da tam desteklidir. Büyük harfe çevirirken `text-transform: uppercase` kullan, JS ile `toUpperCase()` yapma (İ/I sorunu).
- Başlıkta harf aralığı daraltılmaz (Figma'daki −%4 bu temada uygulanmıyor).

---

## 4. Boşluk, köşe ve yerleşim

### Boşluk (normal yoğunluk)

| Değer | Kullanım |
|---|---|
| 20px (`p-5`) | Kart iç boşluğu |
| 20px (`gap-5`) | Bloklar arası boşluk, grid aralığı |
| 8 / 12px | Buton grupları, çip grupları, ikon-yazı arası |
| 32 / 36px | Sayfa içi dış boşluk (masaüstü) |
| 16px | Sayfa içi dış boşluk (mobil) |
| 46px | Buton ve alan yüksekliği (`--button-height`) |

Boşluk için ayrı CSS değişkeni yoktur; Tailwind'in boşluk sınıfları (`p-5`, `gap-5`, `gap-2`, `gap-3`) kullanılır. Yoğunluk ayarı (sıkı / ferah) kullanılmaz, tüm ekranlar normal yoğunluktadır.

### Köşe

| Eleman | Yarıçap |
|---|---|
| Kart, büyük panel | 4px (`--radius-card`) |
| Form alanı | 4px (`--radius-field`) |
| Buton | 4px (`--radius-button`) |
| Çip, rozet, onay kutusu | 4px (köşeli) |
| Küçük öğeler (ilerleme çubuğu ucu, grafik sütunu, menü rozeti) | 4px |
| İstisnalar: avatar, rozet noktası, radyo düğmesi | daire |

Bu temada hap/yuvarlak biçim yoktur; yukarıdaki üç istisna dışında her yuvarlak köşe 4px'tir, yeni bileşen eklerken de aynı kalır. Radyo düğmesinin yuvarlak olması "tek seçim" anlamını taşır, onay kutusundan (kare, "çoklu seçim") ayırt edilmesini sağlar.

### Yerleşim

- **Masaüstü:** solda sabit yan menü (236px), sağda içerik. İçerik en fazla 1200px genişlikte, ortalanmaz, sola yaslı.
- **Mobil:** yan menü yerine üstte logo ve sayfa adı, altta sabit alt menü (rol başına en fazla 5 sekme, aşağıdaki tablo). Dokunma hedefi en az 44px.
- **Yan menü rengi:** koyu (`--bg-inverse`), PO onaylı (14 Aralık). Seçili öğenin solunda 3px turuncu çizgi. Menü yazısı `--text-on-inverse`, ikincil yazı %70 beyaz.
- **Menü içeriği:** Menüde yalnızca var olan sayfalar yer alır ve her rol kendi menüsünü görür (kaynak: `src/features/login/nav-items.ts`). Menü yalnızca gezinmeyi düzenler; yetki kontrolü sayfada ve Server Action'da yapılır.

| Rol | Yan menü (grup başlığı: öğeler) | Mobil alt menü |
|---|---|---|
| Katılımcı | BENİM: Genel bakış, Değerlendirmelerim, Sonuçlarım, Karşılaştırma (23 Aralık) | Genel bakış · Değerlendirmelerim · Sonuçlarım · Karşılaştırma |
| Mentor | DEĞERLENDİRME: Değerlendirmelerim · SONUÇLAR: Sonuçlarım, Ekip sonuçları, Geri bildirimlerim | Değerlendirmelerim · Sonuçlarım · Ekip sonuçları · Geri bildirimlerim |
| Program ekibi | DÖNEM: Dönemler, Soru havuzu · İZLEME: İlerleme · SONUÇLAR: Sonuçlar, Envanter sonuçları, Karşılaştırma · BENİM: Geri bildirimlerim · YÖNETİM: Hesap yetkisi (adres /akran-inceleme-yetkisi) | Dönemler · İlerleme · Sonuçlar · Diğer |
| Direktör | Grup başlığı yok: Sonuçlar | Alt menü yok; üst çubukta logo ve sayfa adı |

- **Aktarım (Efe, 22 Ara):** Menüde yer almaz. Program ekibi aktarım sayfalarına (/aktarim/*) Sonuçlar araç çubuğundaki "İşlemler" menüsünden gider ("Program seviyesi belirleme" de oradadır; Efe, 23 Ara); direktörde menü yoktur. Aktarım sayfalarının üstünde "← Sonuçlara dön" bağlantısı vardır.
- **"Diğer" sekmesi:** Yeni bir sayfa değildir. Alt menüye sığmayan öğeleri (Soru havuzu, Envanter sonuçları, Karşılaştırma, Geri bildirimlerim) aşağıdan açılan bir panelde listeler.
- **Menü rozeti:** Bekleyen değerlendirme sayısını gösterir, "Değerlendirmelerim" öğesinde durur (örn. Değerlendirmelerim 3). Zemin `--bg-muted`, yazı `--text-primary`.
- **Logo:** Divizyon logosunun SVG sürümü kullanılır; açık zeminde koyu yazılı, koyu zeminde beyaz yazılı sürüm. Logonun çevresinde logo yüksekliği kadar boşluk bırakılır. Ürün adı ("360° Değerlendirme") logonun altında 12px, `--text-secondary` ya da koyu zeminde %70 beyaz.

### Duyarlı kırılımlar

| Genişlik | Düzen |
|---|---|
| ≥ 1024px | Yan menü + çok sütunlu içerik |
| 640–1023px | Yan menü daralır (sadece ikon) ya da üstte menü, içerik 2 sütun |
| < 640px | Alt menü, tek sütun, tablolar yatay kaydırılır |

---

## 5. Bileşenler

### Buton · dolu · orta boy

| Özellik | Değer |
|---|---|
| Yükseklik | 46px |
| İç boşluk (yatay) | 20px |
| Köşe | 4px |
| Yazı | Inter 600, 16px, normal harf (büyük harf yok) |
| İkon | yok (isteğe bağlı sadece ok ya da artı, yazının yanında) |

| Tür | Zemin | Yazı | Kenar | Ne zaman |
|---|---|---|---|---|
| Birincil | `--accent-default` | `--text-on-accent` | yok | Ekranın tek ana eylemi (Gönder, Kaydet, Başla) |
| İkincil | `--bg-inverse` | `--text-on-inverse` | yok | İkinci önemli eylem (Devam et) |
| Hayalet | `--bg-muted` | `--text-primary` | yok | Vazgeç, geri, filtre |
| Tehlikeli | `--status-error-fg` | `#ffffff` | yok | Silme, sıfırlama (onay penceresiyle) |

Küçük boy (`sm`, 36px) sadece tablo satırı ve kart içi eylemde kullanılır. Küçük butonda yazı 14px.

**Durumlar [öneri]**

| Durum | Görünüm |
|---|---|
| Hover | Birincil: zemin %8 koyulaşır. İkincil (koyu zemin): zemin %10 açılır. Diğerleri: zemin %6 koyulaşır |
| Odak (klavye) | 2px `--accent-default` halka + 2px boşluk (`outline-offset: 2px`). Turuncu halka açık zeminde 1,7:1 verdiği için halkanın dışına 1px `--text-primary` çizgi eklenir |
| Basılı | İkincil (koyu zemin): zemin %16 açılır. Diğerleri: zemin %12 koyulaşır |
| Devre dışı | Yazı ve zemin %45 saydamlık, imleç `not-allowed`, `aria-disabled="true"` |
| Yükleniyor | Yazı yerine "Gönderiliyor…", buton genişliği sabit kalır, tekrar tıklanamaz |

**Kurallar**
- Bir bölümde en fazla **bir** birincil buton olur.
- Kartları birbirinden bağımsız kaydedilen listelerde (ör. veri aktarımı) her kartta bir birincil buton olabilir. Birlikte doğrulanması gereken alanlar (ör. puanlama ağırlıkları) tek birincil butonla kaydedilir: puanlama ekranında sayfanın altında tek "Tümünü kaydet" butonu olur (PO kararı, 14 Aralık).
- **Yazı-link değil buton** (Efe, 23 Ara): eylem yapan ya da başka sayfaya / görünüme götüren öğe altı çizili ya da renkli yazı olmaz. İkincil eylem küçük outline buton (`LinkButton`, `src/components/ui-kit/link-button.tsx`; geçişte sağ ok), geri dönüş `BackLink`, açılır içerik outline buton + aşağı ok (`ChevronDown`), birincil eylem dolu sarı. Yalnız cümlenin ortasındaki metin linki yazı kalır; satırın ya da kartın adı `RowLink`'tir.
- Buton yazısı eylemi söyler: "Gönder", "Değerlendirmeyi tamamla". "Tamam", "Evet" tek başına kullanılmaz.
- Butonlar sağa hizalanır (diyalog, form altı). Mobilde tam genişlik, birincil üstte.
- **Dokunma hedefi:** Küçük buton (`sm`, 36px) ve çip (34px) görünür yüksekliğini korur, tıklanabilir alan en az 44px olur. `min-h-11` butonun ya da çipin kendisine verilmez (görünür boy da 44px olur); alan görünmez bir `::after` katmanıyla büyütülür: `relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2`. Aynı yöntem `src/components/ui/radio-group.tsx`'te kullanılır.

### Çip · köşeli

| Özellik | Değer |
|---|---|
| Yükseklik | 34px (tıklanabilir alan en az 44px, Buton → Dokunma hedefi) |
| Köşe | 4px |
| Zemin | `--bg-muted` (seçili değil) |
| Kenar | yok |
| Yazı | Inter 600, 14px, `--text-primary` |
| Seçili | Zemin `--bg-inverse`, yazı `--text-on-inverse` |
| Hover | Zemin %6 koyulaşır |

Kullanım: dönem seçici, filtre, tür seçici. Çipler seçim yapar (tıklanır), bilgi vermez. Bilgi için rozet kullan. Seçili durum yalnızca renkle değil dolgu değişimiyle verilir, ekran okuyucu için `aria-pressed="true"` eklenir.

### Rozet · köşeli

| Özellik | Değer |
|---|---|
| Yükseklik | 24px |
| Köşe | 4px |
| Zemin | Durum renginin sayfa rengiyle karışımı (soluk dolgu). Nötr rozet: `--bg-muted` |
| Kenar | yok |
| Yazı | Inter 600, 12px, durum rengi (`-fg` token) |
| İçerik | Nokta (8px, kare değil yuvarlak; 4. bölümdeki istisna) + metin, her zaman metin içerir |

Rozet renkleri durum tokenlarıdır: başarılı, uyarı, hata, bilgi, nötr (zemin `--bg-muted`, yazı `--text-primary`). "Kapandı" durumu için soluk gri tonu kullanılır (zemin: `--text-secondary`'nin sayfa rengiyle %12 karışımı, yazı `--text-secondary`, kontrast ~4,7:1). Rozet tıklanmaz. Soluk zemin üstünde yazı kontrastı 4,5:1'in altına düşmemeli.

### Form alanı · dolgulu

| Özellik | Değer |
|---|---|
| Yükseklik | 46px (çok satırlı alanda min. 112px) |
| Köşe | 4px |
| Zemin | `--bg-card` (hem sayfa hem kart üstünde) |
| Kenar | yok (dolgulu kalıp), odakta 2px `--accent-default` |
| Yazı | Inter 400, 16px, `--text-primary` |
| Yer tutucu | `--text-secondary`, yer tutucu etiketin yerine geçmez |
| Etiket | Alanın üstünde, 14px, 600, `--text-primary` |

**Durumlar**

| Durum | Görünüm |
|---|---|
| Odak | 2px turuncu halka |
| Hata | 2px `--status-error-fg` kenar + alanın altında hata metni (ikonlu) |
| Devre dışı | %45 saydamlık, düzenlenemez |
| Salt okunur | Zemin `--bg-muted`, kenar yok |

Sayfa (`--bg-page`) beyaz, kart (`--bg-surface`) beyazımsı olduğu için `--bg-card` zeminli form alanı her ikisinin üstünde de net ayrışır.

Form alanı (input, textarea, select) `border-input` kullanmaz; ortak `Input` bileşenindeki gibi kenarsızdır. shadcn'in `--input` token'ı (`var(--border-strong)`) yalnızca radyo düğmesi ve onay kutusu kenarı içindir.

### Radyo düğmesi ve onay kutusu

| Özellik | Değer |
|---|---|
| Görünür boyut | 20 × 20px |
| Tıklanabilir alan | Etiketle birlikte en az 44px yükseklik; etiketin tamamı tıklanır. Etiketli satıra (`label`) `min-h-11` verilir, kutunun kendisi 20px kalır |
| Biçim | Radyo daire (4. bölümdeki istisna), onay kutusu 4px köşeli |
| Kenar | 2px `--border-strong` (`--input`), kontrast 3,3:1 |
| Seçilmemiş zemin | `--bg-page` |
| Seçili | Zemin `--bg-inverse`, işaret (nokta ya da ✓) `--text-on-inverse` |
| Odak (klavye) | Butondaki halkayla aynı |
| Hata | Kenar `--status-error-fg` + grubun altında hata metni (ikonlu) |
| Devre dışı | %45 saydamlık, imleç `not-allowed` |
| Etiket | Kutunun sağında, Inter 400, 16px, `--text-primary`, aralık 8px |

**Kurallar**
- Seçili durum turuncu olmaz: turuncu beyaz üstünde 1,7:1 verir, metin dışı öğe için gereken 3:1'i sağlamaz. Seçili renk puan ölçeği ve çipteki seçili durumla aynıdır (`--bg-inverse`).
- Radyo tek seçim, onay kutusu çoklu seçim içindir. İki seçenekli açık/kapalı ayarlarda da onay kutusu kullanılır.
- Birden çok radyo ya da ilişkili onay kutuları `fieldset` + `legend` içinde durur; radyo grubu ok tuşlarıyla gezilir.

### Puan ölçeği (1–5 seçici)

- 5 eşit düğme yan yana, aralık 10px, yükseklik en az 96px (mobilde 72px).
- Her düğmede büyük sayı (1,6em) ve altında kısa etiket (0,75em).
- Köşe 4px. Seçili düğme: zemin `--bg-inverse`, yazı `--text-on-inverse`. Seçilmemiş: zemin `--bg-card`.
- Etiketler: Hiç katılmıyorum · Katılmıyorum · Kararsızım · Katılıyorum · Tamamen katılıyorum.
- Klavye: ok tuşlarıyla geçiş, 1–5 tuşlarıyla seçim. `role="radiogroup"`.

### Tablo · satır çizgili

| Özellik | Değer |
|---|---|
| Başlık satırı | Zemin `--bg-muted`, yazı `--text-primary`, 14px, 600 |
| Satır | Altında 1px `--border-default` |
| Satır yüksekliği | 52px |
| Hücre boşluğu | 16px yatay |
| Zebra | yok |
| Sayılar | Sağa hizalı, tabular-nums |
| Hover | Satır zemini `--accent-subtle` |
| Seçili satır | Zemin `--accent-subtle`, solda 3px turuncu çizgi |
| Mobil | Tablo yatay kaydırılır, ilk sütun sabit kalır |

### Kart · beyazımsı, kenarlı

| Özellik | Değer |
|---|---|
| Zemin | `--bg-surface` (#fffdf9, krem değil beyazımsı) |
| Kenar | 1px `#d6c6a8` (`--border-card`, belirgin ama sert değil) |
| Köşe | 4px |
| İç boşluk | 20px |
| Gölge | yok |
| Başlık | h3 (18px, Manrope 600) |

Krem `--bg-card` (#f8f0e2) artık kart zemini olarak kullanılmaz. Form alanları ve soluk yüzeyler için kalır; sekme grubu ve seçili olmayan çip zemini `--bg-muted` kullanır.

**Kart zemini tek:** `--bg-surface`; renkli, koyu ya da gradyan zeminli kart olmaz, renk içerikte kullanılır (Efe, 23 Ara). Kart içinde kart olmaz. Tıklanabilir kartta hover: zemin `--bg-muted`, odak halkası butonla aynı.

### Diğer bileşenler

| Bileşen | Kural |
|---|---|
| İlerleme çubuğu | Yükseklik 12px, uç 4px, zemin `--bg-muted`, dolgu `--text-primary` (turuncu değil), yanında yüzde yazısı |
| Avatar | 40px daire, zemin `--bg-inverse`, baş harfler `--text-on-inverse` 600 |
| Sekmeler (segment) | Köşeli (4px) grup, zemin `--bg-muted`; seçili öğe `--accent-default` zemin, `--text-on-accent` yazı, kalın (Efe, 23 Ara; `segmentedButtonClass`, `SegmentTabs`) |
| Tarayıcı sekmeleri (`BrowserTabs`; Efe, 23 Ara) | Sayfanın ana bölümleri. Seçili sekme panelle aynı zemin ve kenarda, üst köşeleri ve panel köşeleri 11px (4px kuralının istisnası), altta panele dışa kavisle bağlanır; pasif sekmede hover zemini 8px |
| Tıklanabilir satır (`RowLink`; Efe, 23 Ara) | Satırın ya da kartın tamamı tek gerçek link (`RowLink`, ::after ile satırı kaplar; satır `ROW_LINK_ROW`). Satır sonunda ok, chevron, "Görüntüle", "Detay", "Takip et" gibi gezinme düğmesi olmaz. Satır içindeki gerçek işlemler (Hatırlat, Sil, Düzenle…) `ROW_ACTION` ile üstte kalır. Hover vurgusu ve `cursor-pointer`; klavye, ctrl+tık ve erişilebilir ad link gibi çalışır |
| Geri bağlantısı (`BackLink`; Efe, 23 Ara) | Sayfa başındaki "← …" geri bağlantıları ortak `BackLink`: küçük outline buton görünümünde gerçek link, sol ok + metin; ok üzerine gelince 2px sola kayar |
| Boş durum | Kesikli kenar (1.5px `--border-strong`), ortada ikon, başlık, 1 cümle açıklama, en fazla 1 eylem düğmesi |
| Onay penceresi | Merkezde, 4px köşe, arka plan %55 siyah, odak pencereye hapsolur, Esc kapatır, birincil eylem sağda |
| Toast | Sağ altta 4 sn, `--bg-inverse` zemin, `--text-on-inverse` yazı, kapatılabilir |

---

## 6. Durum etiketleri ve sistem mesajları

### Dönem durumları

| Durum | Rozet rengi | Metin |
|---|---|---|
| Taslak | nötr | Taslak |
| Açık | başarılı | Açık |
| Kapandı | soluk gri (`--text-secondary`) | Kapandı |
| Onaylandı | uyarı | Onaylandı |
| Yayımlandı | bilgi | Yayımlandı |

### Görev durumları (değerlendirici)

Arayüzdeki adlar PO kararıdır (14 Aralık). Teknik değerler (`deg360.assignments.status`) değişmez; eşleme AGENTS.md §6'dadır.

| Teknik değer | Rozet rengi | Arayüzde görünen ad |
|---|---|---|
| `pending` | nötr | Bekliyor |
| `draft` | uyarı | Devam ediyor (3/8 soru) |
| `completed` | başarılı | Tamamlandı |
| `not_completed` | hata | Süresi geçti |

Görev durumu dönem durumundan bağımsız değerlendirilir (PO kararı, 17 Aralık): dönemin bitiş zamanı (`periods.ends_at`) geçmiş ve görev tamamlanmamışsa (`pending` ya da `draft`) dönem hâlâ açık olsa bile arayüzde "Süresi geçti" (hata rozeti) gösterilir. Veritabanındaki değer değişmez; `not_completed` yine dönem kapanınca yazılır. Taslak (başlamamış) dönemin görevleri bu kurala girmez. Kural tek yerdedir: `visibleAssignmentStatus` (`src/lib/status-labels.ts`); değerlendirme formu da aynı anda kilitlenir. "Devam ediyor" rozetinde yanıtlanan ve toplam soru sayısı parantez içinde yazılır.

### Sistem mesajları

| Tür | Biçim | Örnek |
|---|---|---|
| Başarı | ✓ ikon + yeşil yazı | "Değerlendirmen gönderildi." |
| Bilgi | ⓘ ikon + mavi yazı | "Sonuçlar dönem yayımlanınca görünür." |
| Uyarı | ! ikon + turuncu-kahve yazı | "Süre 2 gün sonra doluyor." |
| Hata | ✕ ikon + kırmızı yazı | "Bu soruyu yanıtlamalısın." |

**Kurallar**
- Hata mesajı ne olduğunu ve ne yapılacağını söyler: "Puan seçilmedi. 1–5 arasında bir puan seç."
- Mesajlar suçlayıcı olmaz ("Hatalı giriş yaptın" yerine "Bu alanı kontrol et").
- Gönderim sonrası "Gönderildi" ekranı: başarı mesajı + sıradaki değerlendirmeye git butonu.

### Anonimlik metni (değerlendirme formu)

Değerlendirme formunun üstünde, ilişki türüne (`rater_type`) göre aşağıdaki metin bilgi mesajı olarak görünür ve form boyunca görünür kalır. Kural AGENTS.md §6 Anonimlik'tir; çelişkide AGENTS.md esastır.

| İlişki (`rater_type`) | Anonim mi | Metin |
|---|---|---|
| `self` (Öz) | Hayır | "Bu öz değerlendirmedir, anonim değildir. Puanların sonuçlarında öz değerlendirme olarak görünür." |
| `teammate` (Akran) | Evet | "Yanıtların akranına anonim gösterilir. Yetkili program ekibi kimliğini görebilir." |
| `mentor` (Mentor → Üye) | Hayır | "Bu değerlendirme anonim değildir. Katılımcı puanlarını ve yorumlarını adınla görür." |
| `program_team` (Program yürütücüsü → Üye) | Hayır | "Bu değerlendirme anonim değildir. Katılımcı puanlarını ve yorumlarını adınla görür." |
| `member_to_mentor` (Üye → Mentor) | Evet | "Yanıtların mentoruna anonim gösterilir. Sonuçlar dönem yayımlanınca görünür. Yetkili program ekibi kimliğini görebilir." |
| `member_to_program_team` (Üye → Program yürütücüsü) | Evet | "Yanıtların program ekibine anonim gösterilir. Sonuçlar dönem yayımlanınca görünür. Yetkili program ekibi kimliğini görebilir." |

---

## 7. Grafik ve tablo kuralları

### Sütun renkleri (kaynağa göre sabit)

| Kaynak | Token | Hex |
|---|---|---|
| Öz değerlendirme | `--chart-self` | `var(--type-self)`: açık #e58a5c, koyu #d98257 |
| Ekip arkadaşları | `--chart-peer` | `var(--type-peer)`: açık #4bb39a, koyu #3aa58c (Efe, 23 Ara: chart-peer = type-peer) |
| Mentor | `--chart-mentor` | `var(--type-progress)`: açık #5b8fd6, koyu #6595d8 |
| Program yürütücüleri | `--chart-lead` | #888f9c (kenar + saydam dolgu) |
| Tek seri (puan, ilerleme, eğilim) | `--chart-single` | `var(--type-lead)`: açık #e3a942, koyu #c39440 |

- **Tek kaynak `src/lib/ui-kit/chart-colors.ts`** (Efe, 23 Ara). Grafik rengi bileşende yazılmaz, buradan alınır: değerlendirme türü `RATER_COLORS` (tür ikonları ve ilerleme çubukları dahil); ekip, yetkinlik, sprint gibi sabit rengi olmayan kategoriler `SERIES_COLORS`; iki dönem/sprint/kişi karşılaştırması `COMPARE_COLORS`; artış ve düşüş `DELTA_COLORS`.
- **Tek ton ailesi** (Efe, 23 Ara): grafikler yumuşak tonda, hepsi aynı paletten; grafik başına ayrı karışım ve koyu temanın tonunu açık temada kullanma yok; her tema kendi `--type-*` değerini kullanır. Artış/düşüş dolguları `DELTA_FILLS`, yazıları `DELTA_COLORS`. Çizgi altı dolgu `AREA_OPACITY`, puan ısı rengi her yerde `heat-band.ts` (`--heat-1…7`).
- **Değişim işareti** (Efe, 23 Ara): puan değişimi her yerde ↑ / ↓ (ortak `Delta`, ya da lucide `ArrowUp` / `ArrowDown`) ve `DELTA_COLORS`; ▲ / ▼ yalnız sıralamada kazanılan ya da kaybedilen sıradır.
- **Yazı rengi:** seri ve tür renkleri yalnız şekillerde kullanılır; değer etiketleri `--text-primary` yazılır. Turuncu yazı rengi olmaz: uyarı rozetinde (`Badge` `warning`) yazı `--text-primary`, uyarı rengi nokta ve zemindedir (`globals.css`).
- **Izgara çizgisi** ince (1px) `--border-default` olur; `--border-card` açık temada yazı siyahıdır, grafikte kullanılmaz.
- Renkler türe göre **sabittir**, bir ekranda öz değerlendirme turuncu, ekip yeşil-turkuaz ise her ekranda öyledir.
- **Mentor rengi:** Mentor ve program yürütücüsü farklı renkte gösterilir, mentor tüm grafiklerde mavidir (PO kararı, 14 Aralık). Mavi, diğer türlerle aynı ton ailesinden `--type-progress` değeridir (Efe, 23 Ara; önce `--status-info-fg`).
- Yürütücü sütunu çizgili kenar gösterir ki yan yana duran sütunlar renksiz de ayırt edilsin (renk tek ayrım değil).
- Her grafikte legend (renk açıklaması) görünür, grafiğin üstünde yer alır.
- Her sütunun yanında sayısal değer yazılır, renk kontrastı yetmediği için değer okunur kalmalı.
- Sütun yüksekliği 12px, uç 4px, sütunlar arası 3px, grup arası 14px.
- Puan eksenleri 0–5 aralığındadır. Eksen kırpılmaz.
- Değerlendirici sayısı şartı yoktur (PO, 22 Aralık): akran dahil her ilişkinin sonucu tek değerlendiriciyle de gösterilir. Puanı olmayan ilişkide sütun çizilmez, değer yerine "—" yazılır (0 sayılmaz).

### Tablo

- Tablo başlığı sütunun içeriğini söyler, birim varsa başlıkta yazar ("Puan (1–5)").
- Karşılaştırma tablosunda fark sütunu işaretli gösterilir (+0,5 / −0,3) ve renk ek olarak ok ikonuyla desteklenir.
- Boş hücre "—" ile gösterilir, boş bırakılmaz.

---

## 8. Erişilebilirlik

- Metin kontrastı en az 4,5:1, metin dışı öğeler en az 3:1 (2. bölümdeki tablo).
- Tüm etkileşimli öğeler klavyeyle ulaşılır, odak halkası her zaman görünür.
- Dokunma hedefi en az 44×44px. Görünür boyu daha küçük öğelerde tıklanabilir alan büyütülür, görünür boy değişmez: küçük buton ve çipte görünmez `::after` katmanıyla (5. bölüm, Buton kuralları), radyo ve onay kutusunda etiketli satıra `min-h-11` vererek.
- Sayfa başına tek `h1`, başlık sırası atlanmaz.
- Form alanları `label` ile bağlıdır, hata mesajı `aria-describedby` ile alana bağlanır.
- Durum değişiklikleri (gönderildi, kaydedildi) `role="status"` ile ekran okuyucuya duyurulur, hatalar `role="alert"`.
- İkon tek başına kullanılırsa `aria-label` taşır.
- Hareket: geçişler en fazla 250ms, `prefers-reduced-motion` açıksa kapatılır.
- Yazı yakınlaştırma %200'e kadar düzenin bozulmaması gerekir.

---

## 9. Kod: token'lar

```css
/* Divizyon 360° tema · light · başlık Manrope 600 · gövde Inter 16px */
/* buton: dolu · orta · çip: kose · rozet: kose · alan: dolgu · tablo: cizgi */
:root {
  --bg-page: #ffffff;
  --bg-surface: #fffdf9;
  --bg-card: #f8f0e2;
  --bg-muted: #f5e4c8;
  --bg-inverse: #212121;
  --text-primary: #12100e;
  --text-secondary: #5e564b;
  --text-on-inverse: #ffffff;
  --text-on-accent: #111111;
  --accent-default: #fab758;
  --accent-subtle: #fff8ee;
  --accent-text: #83653a;
  --accent-on-inverse: #fab758;
  --border-default: #efe0c7;
  --border-strong: #888f9c;
  --border-card: #d6c6a8;
  --status-success-fg: #15803d;
  --status-warning-fg: #b54708;
  --status-error-fg: #b42318;
  --status-info-fg: #175cd3;
  --chart-self: var(--type-self);
  --chart-peer: var(--type-peer);
  --chart-mentor: var(--type-progress);
  --chart-lead: #888f9c;
  --chart-single: var(--type-lead);
  --radius-card: 4px;
  --radius-field: 4px;
  --radius-button: 4px;
  --font-heading: "Manrope", system-ui, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
  --font-heading-weight: 600;
  --font-heading-tracking: 0em;
  --font-size-base: 16px;
  --font-size-h1: 1.75rem;
  --font-size-h2: 1.5rem;
  --font-size-h3: 1.125rem;
  --font-size-display: 2.25rem; /* büyük sayı: puan, KPI */
  --button-height: 46px;
  --button-weight: 600;
}
```

### shadcn/ui eşlemesi (`globals.css`)

shadcn token'ları yukarıdaki değişkenlere bağlanır. Renk kodunu iki yerde tutma, shadcn'in değişkenleri bizim token'ları gösterir.

```css
:root {
  --background: var(--bg-page);
  --foreground: var(--text-primary);
  --card: var(--bg-surface);
  --card-foreground: var(--text-primary);
  --popover: var(--bg-surface);
  --popover-foreground: var(--text-primary);
  --primary: var(--accent-default);
  --primary-foreground: var(--text-on-accent);
  --secondary: var(--bg-inverse);
  --secondary-foreground: var(--text-on-inverse);
  --muted: var(--bg-muted);
  --muted-foreground: var(--text-secondary);
  --accent: var(--accent-subtle);
  --accent-foreground: var(--accent-text);
  --destructive: var(--status-error-fg);
  --border: var(--border-default);
  --input: var(--border-strong); /* yalnızca radyo ve onay kutusu kenarı; form alanı kenarsız */
  --ring: var(--accent-default);
  --radius: var(--radius-button);
  --sidebar: var(--bg-inverse);
  --sidebar-foreground: var(--text-on-inverse);
}
body { font-family: var(--font-body); font-size: var(--font-size-base); color: var(--text-primary); background: var(--bg-page); }
h1, h2, h3 { font-family: var(--font-heading); font-weight: var(--font-heading-weight); letter-spacing: var(--font-heading-tracking); }
```

Fontlar: Manrope (600) ve Inter (400, 600) `next/font` ile yüklenir, `font-display: swap`, Latin ve Latin-ext alt kümeleri (Türkçe karakterler için `latin-ext` şart).

---

## 10. Açık notlar (PO / ekip kararı gerekir)

| # | Konu | Durum | Öneri |
|---|---|---|---|
| 1 | İkincil metin soluk dolgu üstünde 4,4:1 idi | Çözüldü: açık temada yazı koyulaştı, 5,8:1 (Efe, 23 Ara) | — |
| 2 | Başarı yeşili (`#15803d`) kart üstünde | Çözüldü (4,9:1, WCAG AA geçti) | Kart zemini `--bg-surface` olunca kontrast `4,9:1`'e çıktı; ek koyulaştırma gerekmiyor |
| 3 | Kart stili | PO krem zemini beğenmedi | Beyazımsı (#fffdf9) zemin + 1px #d6c6a8 kenar, 4px köşe |
| 4 | Yan menü rengi | Çözüldü (14 Aralık, PO: koyu yan menü ve mobil alt menü onaylandı; menü rollere ve var olan sayfalara göre düzenlenir) | 4. bölüm, Yerleşim |
| 5 | Hover, odak, basılı, devre dışı durumları | Çıktıda yok | 5. bölümdeki değerler öneridir |
| 6 | Koyu tema | Seçilen temada yok | v1'de sadece açık tema, koyu tema ayrı iş |
| 7 | Sayfa zemini artık #ffffff | v2'de krem (#fef8ee) idi | Sıcak his azaldı. Kartlar beyazımsı (`--bg-surface`), form alanları ve soluk yüzeyler krem (`--bg-card` / `--bg-muted`) kalarak dengeler, onay gerekir |
| 8 | Çip (seçili değil) zemini | Çıktıda yok, `--bg-muted` önerildi | PO onayı |
| 9 | Marka rengi birliği | Marketplace altın (#D4AF37), site #FAB758, Figma v2 #FF6B00 | Divizyon genelinde tek turuncu için Ahmet / Sueda ile netleşmeli |
| 10 | Logo | Karar verildi (14 Aralık, PO): Divizyon logosu SVG olarak Yusuf'tan alınacak. Dosya gelene kadar açık | SVG gelince açık ve koyu zemin sürümleri eklenir |
| 11 | Yazı tipi | Diğer takımın demosu sitenin Plus Jakarta Sans kullandığını söylüyor (doğrulanmadı), bu tema Manrope + Inter | Sitedeki font ile uyum istenirse PO'ya sorulmalı |
| 12 | Onaylandı rozet rengi | Çıktıda yok, `warning` önerildi | PO onayı |
| 13 | Görev durum adları | Çözüldü (14 Aralık, PO): Bekliyor · Devam ediyor (3/8 soru) · Tamamlandı · Süresi geçti; teknik değerler değişmez. 17 Aralık, PO: son tarihi geçen tamamlanmamış görev dönem açıkken de "Süresi geçti" görünür | 6. bölüm |
| 14 | Kaydetme düğmesi | Çözüldü (14 Aralık, PO): puanlama ekranında tek "Tümünü kaydet", veri aktarımında kart başına "Kaydet" | 5. bölüm, Buton kuralları |
| 15 | Mentor grafik rengi | Çözüldü (14 Aralık PO: mentor ve yürütücü farklı renk, mentor mavi; 15 Aralık Tech Lead: `--chart-mentor: var(--status-info-fg)`, yeni hex yok) | 7. bölüm |
| 16 | Radyo düğmesi biçimi | Çözüldü (15 Aralık, Tech Lead): radyo yuvarlak (istisna), onay kutusu 4px köşeli | 4. ve 5. bölüm |
| 17 | Program yürütücüsünün adı katılımcıya gösteriliyor mu | Çözüldü (15 Aralık, Tech Lead): evet, kod adı gösteriyor (`src/features/results/rater-identity.ts`); form metni "adınla görür" der | 6. bölüm, Anonimlik metni |
| 18 | Anonim ilişkilerde kimliği kim görebilir | Açık. Anonim metinlerde "Yanıtların … anonim gösterilir" ile "Yetkili program ekibi kimliğini görebilir" yan yana çelişkili okunuyor; en belirgin örnek `member_to_program_team`. AGENTS.md §1 (kimlik hiçbir ekranda anlaşılmaz) ile §6 (yetkili program ekibi kimliği görebilir) de çelişiyor | Tech Lead kararı: kimliği tam olarak kim görebilir. Karar gelene kadar 6. bölümdeki metinler değişmez |

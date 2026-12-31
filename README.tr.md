[English](README.md) | **Türkçe** | [Deutsch](README.de.md)

# FIDE Satranç Turnuva Simülatörü

Tarayıcıda çalışan satranç antrenman uygulaması. Bilgisayara karşı oynamak ve analiz için sunucu gerekmez; aynı ağdaki iki kişi de küçük bir yerel sunucuyla karşılıklı oynayabilir. Derleme adımı yoktur.

**Çevrimiçi oynayın:** https://xfilen.github.io/Chess-Simulator/

## Dil

Arayüz İngilizce (varsayılan), Almanca ve Türkçe kullanılabilir. Dili sağ üstteki menüden seçin; seçim tarayıcıda saklanır ve maç sürerken de değiştirilebilir. İki kişilik maçta her oyuncu farklı bir dil kullanabilir. Açılış adları her dilde İngilizcedir, hamleler uluslararası gösterimle (K, Q, R, B, N) yazılır.

## GitHub Pages'te yayınlama

1. Bu klasörün tüm içeriğini (`lib` ve `pieces` dahil) bir GitHub deposunun kök dizinine yükleyin.
2. Depoda **Settings → Pages → Build and deployment** bölümünde **Deploy from a branch**, dal olarak `main` ve klasör olarak `/ (root)` seçin.
3. Birkaç dakika sonra uygulama `https://KULLANICI.github.io/DEPO/` adresinde açılır.

## Bilgisayarda çalıştırma

`Baslat.bat` dosyasına çift tıklayın (bilgisayarda [Python](https://www.python.org/downloads/) kurulu olmalı). Oyun tarayıcıda `http://localhost:8000` adresinde açılır. Elle başlatmak için:

```powershell
python sunucu.py
```

`index.html` dosyasına çift tıklamak yetmez: tarayıcılar `file://` sayfalarında Web Worker'a izin vermez.

## Aynı ağda iki kişilik maç

1. Bir bilgisayarda `Baslat.bat` dosyasını açın. Windows güvenlik duvarı sorarsa **Özel ağlar** için izin verin.
2. Üstteki **2 Kişilik** düğmesinden saati ve rengi seçip **Maç Kur** deyin.
3. Aynı Wi-Fi ağındaki diğer telefon ya da bilgisayarda, ekranda yazan adresi (örneğin `http://192.168.1.5:8000`) açıp **Katıl** deyin.

- Aynı bilgisayarda denemek için ikinci bir tarayıcı sekmesinde `http://localhost:8000` adresini açmak yeterlidir.
- Ön hamle, saat, canlı analiz, "Maçlarım" kaydı ve PGN iki kişilik maçta da çalışır. Maçı kuran kişi canlı analizi iki taraf için birden kapatabilir; o zaman analiz maç bitince açılır.
- Hamle geri alma, beraberlik ve rövanş karşı tarafın onayına bağlıdır.
- Sayfa yenilenirse ya da bağlantı koparsa maça kaldığı yerden dönülür; saat bu sırada işlemeye devam eder.
- Bu mod GitHub Pages adresinde çalışmaz, çünkü orada iki oyuncuyu buluşturacak bir sunucu yoktur. Sunucuyu yalnız güvendiğiniz ağlarda açın: ağdaki herkes sayfayı açıp bekleyen maça katılabilir.

## Kısayollar

| Tuş | İşlev |
| --- | --- |
| ← / → | Önceki / sonraki hamle |
| Home / End | Başlangıç / son konum |
| Sağ tuşla sürükle | Ok çiz (Shift yeşil, Ctrl kırmızı, Alt mavi); tek kareye sağ tık daire çizer, sol tık hepsini siler |
| Esc veya sağ tık | Seçimi ve ön hamleyi iptal et |

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Uygulama |
| `lang.js` | Arayüz metinleri: İngilizce, Almanca, Türkçe |
| `ag.js`, `sunucu.py`, `Baslat.bat` | İki kişilik ağ maçı: tarayıcı tarafı, yerel sunucu ve başlatıcı |
| `lib/stockfish.js`, `lib/stockfish.wasm` | Stockfish 19 lite, tek iş parçacıklı (SharedArrayBuffer gerekmez) |
| `lib/chess.js` | chess.js 1.4.0, kural denetimi |
| `lib/eco.js` | 3.864 konumluk ECO açılış tablosu |
| `pieces/` | SVG taş setleri |

## Nasıl çalışır

- **Oyun motoru** seçilen seviyenin `Skill Level` ve `UCI_Elo` değerleriyle, `go wtime … btime … winc … binc …` komutuyla oynar. Stockfish'te `UCI_Elo` etkinken gücü o belirler. Elo sınırlı motorda uzun düşünmek gücü artırmadığı için hamle süresine `kalan süre / 75 + eklemenin yarısı` (en çok 15 sn) sınırı konmuştur.
- **Koç motoru** Skill 9 / 2650 Elo ayarında her konumu 700 ms inceler. Hamle notları, zayıflatılmış son seçimden değil, tamamlanan son derinliğin satırlarından üretilir.
- **Hamle notları** kazanma olasılığındaki kayba göre verilir: %5'in altı İyi, %5-10 Şüpheli, %10-20 Hata, %20 ve üzeri Büyük Hata. En İyi, motorun ilk tercihidir. Harika, ikinci en iyi hamleden en az %10 iyi olan tek hamledir; Parlak, konumu bozmayan bir taş fedasıdır.
- **Tahmini Elo**, hamle başına ortalama santipiyon kaybından (`ACPL`) `3100 × e^(-0,01 × ACPL)` ile hesaplanır ve en az 10 hamle ister. Bilinen güçteki Stockfish seviyeleriyle denendi: ortalamalar güçle birlikte artıyor, ama tek maçta 300-400 puan, bazen daha fazla sapabiliyor.
- **Maçlarım**: biten maçlar tarayıcının `localStorage` alanına kaydedilir. PGN yapıştırarak başka yerde oynanan maçlar da analiz edilebilir.
- **Ağ maçında** kuralları iki tarayıcı da denetler; hamle sırası, saat ve maçın bitişi için sunucunun durumu geçerlidir.
- **Saat** ilk hamle yapılınca işlemeye başlar.
- **Çeviriler** `lang.js` içindeki tablodadır; her satırda İngilizce metin ile Almanca ve Türkçe karşılığı bulunur. Satırı olmayan metin İngilizce gösterilir.

## Lisanslar

- Stockfish.js: GPLv3 (`lib/stockfish-LICENSE.txt`), kaynak: https://github.com/nmrugg/stockfish.js
- chess.js: BSD-2-Clause (`lib/chess-LICENSE.txt`)
- Açılış tablosu: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0
- Klasik Staunton taşları: Colin M.L. Burnett, GPLv2+
- Merida taşları: Armando Hernandez Marroquin, GPLv2+
- Neo taşları: Alexis Luengas'ın Chessnut seti, Apache 2.0 (Chess.com'un "Neo" seti telifli olduğu için kullanılmamıştır)
- Alpha taşları: Eric Bentzen, **yalnızca kişisel ve ticari olmayan kullanım**. Uygulamayı ticari amaçla yayınlayacaksanız `pieces/alpha` klasörünü ve `app.js` içindeki `alpha` seçeneğini kaldırın.

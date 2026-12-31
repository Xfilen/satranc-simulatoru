'use strict';
/* Arayüz dili: İngilizce (varsayılan), Almanca, Türkçe. Diğer betiklerden önce yüklenir.
 * Anahtar İngilizce metnin kendisidir; tabloda satırı yoksa İngilizcesi gösterilir.
 * index.html'deki metinler ve title/aria-label/placeholder nitelikleri kendiliğinden çevrilir. */
const { T, textKey, setLang, langInfo } = (() => {
  const KEY = 'fide-sim-lang';
  const LANGS = { en: { locale: 'en-GB', comma: false }, de: { locale: 'de-DE', comma: true }, tr: { locale: 'tr-TR', comma: true } };
  const TEXT = {              // İngilizce: [Almanca, Türkçe]
    // Sayfa
    "FIDE Chess Tournament Simulator": ["FIDE-Schachturnier-Simulator", "FIDE Satranç Turnuva Simülatörü"],
    "A chess tournament simulator with FIDE rules that runs in the browser: 9 Stockfish levels, tournament clocks and live move analysis.": ["Ein Schachturnier-Simulator mit FIDE-Regeln im Browser: 9 Stockfish-Stufen, Turnieruhren und Live-Zuganalyse.", "Tarayıcıda çalışan FIDE kurallı satranç turnuva simülatörü: 9 seviye Stockfish, turnuva saatleri ve canlı hamle analizi."],
    "Language": ["Sprache", "Dil"],
    "Two Players": ["Zu zweit", "2 Kişilik"],
    "My Games": ["Meine Partien", "Maçlarım"],
    "Full Screen": ["Vollbild", "Tam Ekran Yap"],
    "Exit Full Screen": ["Vollbild beenden", "Tam Ekrandan Çık"],
    "Game settings": ["Partieeinstellungen", "Oyun ayarları"],
    "Level": ["Stufe", "Seviye"],
    "Stockfish level": ["Stockfish-Stufe", "Stockfish seviyesi"],
    "Your colour": ["Ihre Farbe", "Renginiz"],
    "The colour you play": ["Die Farbe, die Sie spielen", "Oynayacağınız renk"],
    "White": ["Weiß", "Beyaz"],
    "Black": ["Schwarz", "Siyah"],
    "Tournament clock": ["Turnieruhr", "Turnuva saati"],
    "Time control": ["Bedenkzeit", "Saat modu"],
    "Custom": ["Eigene", "Özel"],
    "min": ["min", "dk"],
    "s": ["s", "sn"],
    "Start New Game": ["Neue Partie starten", "Yeni Oyunu Başlat"],
    "Your choices take effect in the next game.": ["Ihre Auswahl gilt ab der nächsten Partie.", "Seçimleriniz yeni oyunda geçerli olur."],
    "Opening": ["Eröffnung", "Açılış"],
    "Starting position": ["Grundstellung", "Başlangıç konumu"],
    "Custom position": ["Eigene Stellung", "Özel konum"],
    "FEN position": ["FEN-Stellung", "FEN pozisyonu"],
    "Paste a FEN string here": ["FEN-Zeichenfolge hier einfügen", "FEN dizisini buraya yapıştırın"],
    "Load FEN": ["FEN laden", "FEN Yükle"],
    "Copy FEN": ["FEN kopieren", "FEN Kopyala"],
    "Chessboard": ["Schachbrett", "Satranç tahtası"],
    "Pawn promotion": ["Bauernumwandlung", "Piyon terfisi"],
    "Evaluation": ["Bewertung", "Değerlendirme"],
    "Clock, moves and analysis": ["Uhr, Züge und Analyse", "Saat, hamleler ve analiz"],
    "Board colour": ["Brettfarbe", "Tahta rengi"],
    "Piece set": ["Figurensatz", "Taş seti"],
    "Moves": ["Züge", "Hamleler"],
    "Move list": ["Zugliste", "Hamle listesi"],
    "Go to start": ["Zum Anfang", "Başa git"],
    "Go to start (Home)": ["Zum Anfang (Pos1)", "Başa git (Home)"],
    "Previous move": ["Vorheriger Zug", "Önceki hamle"],
    "Previous move (←)": ["Vorheriger Zug (←)", "Önceki hamle (←)"],
    "Next move": ["Nächster Zug", "Sonraki hamle"],
    "Next move (→)": ["Nächster Zug (→)", "Sonraki hamle (→)"],
    "Last move": ["Letzter Zug", "Son hamle"],
    "Last move (End)": ["Letzter Zug (Ende)", "Son hamle (End)"],
    "Flip the board": ["Brett drehen", "Tahtayı çevir"],
    "Flip": ["Drehen", "Çevir"],
    "Continue From This Position": ["Ab dieser Stellung weiterspielen", "Bu Pozisyondan Devam Et"],
    "Take Back Move": ["Zug zurücknehmen", "Hamleyi Geri Al"],
    "Move Now": ["Sofort ziehen", "Hemen Oynat"],
    "The engine stops thinking and plays at once": ["Die Engine bricht ab und zieht sofort", "Motor düşünmeyi keser ve hemen oynar"],
    "Offer Draw": ["Remis anbieten", "Beraberlik Öner"],
    "Resign": ["Aufgeben", "Terk Et"],
    "Game Summary": ["Partieübersicht", "Maç Özeti"],
    "Download PGN": ["PGN laden", "PGN İndir"],
    "Copy PGN": ["PGN kopieren", "PGN Kopyala"],
    "Save Game": ["Speichern", "Maçı Kaydet"],
    "Analysis": ["Analyse", "Analiz"],
    "Accuracy": ["Genauigkeit", "Doğruluk"],
    "Your move is rated here.": ["Hier wird Ihr Zug bewertet.", "Hamleniz burada değerlendirilir."],
    "Show Best Move (Green Arrow)": ["Besten Zug zeigen (grüner Pfeil)", "En İyi Hamleyi Göster (Yeşil Ok)"],
    "Show Threat (Red Arrow)": ["Drohung zeigen (roter Pfeil)", "Tehdit Okunu Göster (Kırmızı Ok)"],
    "Your accuracy": ["Ihre Genauigkeit", "Sizin doğruluğunuz"],
    "Elo is a rough estimate based on move quality; for a single game it can be off by 300-400 points.": ["Die Elo-Zahl ist eine grobe Schätzung aus der Zugqualität; bei einer einzelnen Partie kann sie um 300-400 Punkte abweichen.", "Elo, hamle kalitesinden hesaplanan kaba bir tahmindir; tek maçta 300-400 puan yanılabilir."],
    "New Game, Same Settings": ["Neue Partie, gleiche Einstellungen", "Aynı Ayarlarla Yeni Oyun"],
    "New Game, Switch Colours": ["Neue Partie, Farben tauschen", "Renk Değiştirip Yeni Oyun"],
    "Review the Board": ["Brett ansehen", "Tahtayı İncele"],
    "Close": ["Schließen", "Kapat"],
    "Add a game you played elsewhere (PGN)": ["Anderswo gespielte Partie hinzufügen (PGN)", "Başka yerde oynadığınız maçı ekleyin (PGN)"],
    "PGN text": ["PGN-Text", "PGN metni"],
    "Paste the PGN you got from Chess.com or Lichess": ["PGN von Chess.com oder Lichess einfügen", "Chess.com veya Lichess'ten aldığınız PGN'i yapıştırın"],
    "Your colour:": ["Ihre Farbe:", "Renginiz:"],
    "Choose File": ["Datei wählen", "Dosya Seç"],
    "Add and Analyse": ["Hinzufügen und analysieren", "Ekle ve Analiz Et"],
    "Games are stored only in this browser. Clearing the site data deletes them too; download important games as PGN.": ["Partien werden nur in diesem Browser gespeichert. Beim Löschen der Websitedaten gehen sie verloren; laden Sie wichtige Partien als PGN herunter.", "Maçlar yalnızca bu tarayıcıda saklanır. Site verilerini silerseniz onlar da silinir; önemli maçları PGN olarak indirin."],

    // İki kişilik maç
    "Two-player game": ["Partie zu zweit", "İki kişilik maç"],
    "Two devices on the same Wi-Fi network can play each other. For this, the game has to run on a computer:": ["Zwei Geräte im selben WLAN können gegeneinander spielen. Dazu muss das Spiel auf einem Computer laufen:", "Aynı Wi-Fi ağındaki iki cihazla karşılıklı oynayabilirsiniz. Bunun için oyunun bir bilgisayarda çalışması gerekir:"],
    "Download the project": ["Laden Sie das Projekt herunter", "Projeyi indirin"],
    "and unzip it.": ["und entpacken Sie die ZIP-Datei.", "ve zip dosyasını açın."],
    "Double-click this file:": ["Doppelklicken Sie auf diese Datei:", "Şu dosyaya çift tıklayın:"],
    "(requires": ["(benötigt", "(gereken program:"],
    "On the other phone or computer, open the address shown in the window that appears.": ["Öffnen Sie auf dem anderen Smartphone oder Computer die Adresse, die im neuen Fenster steht.", "Diğer telefon ya da bilgisayarda, açılan pencerede yazan adrese girin."],
    "Your name": ["Ihr Name", "Adınız"],
    "Player": ["Spieler", "Oyuncu"],
    "Waiting games": ["Wartende Partien", "Bekleyen maçlar"],
    "New game": ["Neue Partie", "Yeni maç"],
    "Clock": ["Uhr", "Saat"],
    "Random": ["Zufällig", "Rastgele"],
    "Create Game": ["Partie erstellen", "Maç Kur"],
    "Analysis on during the game (for both players)": ["Analyse während der Partie an (für beide)", "Maç sırasında analiz açık (iki oyuncu için de)"],
    "Waiting for an opponent. On the other device, connected to the same Wi-Fi, open this address in the browser:": ["Warten auf Gegner. Öffnen Sie auf dem anderen Gerät im selben WLAN diese Adresse im Browser:", "Rakip bekleniyor. Diğer cihaz aynı Wi-Fi ağındayken tarayıcısında bu adresi açsın:"],
    "Copy": ["Kopieren", "Kopyala"],
    "If Windows Firewall asks, allow access for private networks.": ["Falls die Windows-Firewall nachfragt, erlauben Sie private Netzwerke.", "Windows güvenlik duvarı sorarsa özel ağlar için izin verin."],
    "Cancel": ["Abbrechen", "Vazgeç"],
    "Leave Game": ["Partie verlassen", "Maçtan Ayrıl"],
    "Accept": ["Annehmen", "Kabul Et"],
    "Decline": ["Ablehnen", "Reddet"],
    "{name} offers a draw.": ["{name} bietet Remis an.", "{name} beraberlik öneriyor."],
    "{name} wants to take back the last move.": ["{name} möchte den letzten Zug zurücknehmen.", "{name} son hamlesini geri almak istiyor."],
    "{name} wants a rematch.": ["{name} möchte eine Revanche.", "{name} rövanş istiyor."],
    "Finish the network game first, or leave it in the \"Two Players\" window.": ["Beenden Sie zuerst die Netzwerkpartie oder verlassen Sie sie im Fenster „Zu zweit“.", "Önce ağ maçını bitirin ya da \"2 Kişilik\" penceresinden ayrılın."],
    "Connection to the server lost, retrying. Check the computer running the server and the Wi-Fi connection.": ["Verbindung zum Server verloren, neuer Versuch läuft. Prüfen Sie den Computer mit dem Server und die WLAN-Verbindung.", "Sunucuyla bağlantı koptu, yeniden deneniyor. Sunucunun açık olduğu bilgisayarı ve Wi-Fi bağlantısını kontrol edin."],
    "You are back in the game.": ["Sie sind zurück in der Partie.", "Maça geri döndünüz."],
    "The game has started.": ["Die Partie hat begonnen.", "Maç başladı."],
    "The rematch has started.": ["Die Revanche hat begonnen.", "Rövanş başladı."],
    "You play White.": ["Sie spielen Weiß.", "Beyaz taşlar sizde."],
    "You play Black.": ["Sie spielen Schwarz.", "Siyah taşlar sizde."],
    "Your opponent declined the offer.": ["Ihr Gegner hat abgelehnt.", "Rakip teklifinizi kabul etmedi."],
    "The move was taken back.": ["Der Zug wurde zurückgenommen.", "Hamle geri alındı."],
    "Could not send the offer.": ["Das Angebot konnte nicht gesendet werden.", "Teklif gönderilemedi."],
    "Request Sent": ["Anfrage gesendet", "İstek Gönderildi"],
    "Ask to Take Back": ["Rücknahme anfragen", "Geri Alma İste"],
    "Offer Sent": ["Angebot gesendet", "Teklif Gönderildi"],
    "Claim Win": ["Sieg beanspruchen", "Galibiyeti Al"],
    "Your opponent has been offline for a minute. You can wait or claim the win": ["Ihr Gegner ist seit einer Minute offline. Sie können warten oder den Sieg beanspruchen", "Rakip bir dakikadır bağlı değil. Bekleyebilir ya da galibiyeti alabilirsiniz"],
    "Your opponent lost the connection, waiting for them to return": ["Die Verbindung Ihres Gegners ist abgebrochen, warten auf Rückkehr", "Rakibin bağlantısı koptu, dönmesi bekleniyor"],
    "Your opponent is to move, you can premove": ["Ihr Gegner ist am Zug, Premove möglich", "Sıra rakipte, ön hamle yapabilirsiniz"],
    "Opponent left": ["Gegner hat verlassen", "Rakip ayrıldı"],
    "Rematch requested, waiting": ["Revanche angefragt, warten", "Rövanş istendi, bekleniyor"],
    "Accept Rematch": ["Revanche annehmen", "Rövanşı Kabul Et"],
    "Ask for Rematch (Colours Switch)": ["Revanche anfragen (Farbwechsel)", "Rövanş İste (Renkler Değişir)"],
    "If it does not open: {list}": ["Falls sie sich nicht öffnet: {list}", "Açılmazsa: {list}"],
    "Resign and Leave": ["Aufgeben und verlassen", "Terk Et ve Ayrıl"],
    "you play White": ["Sie spielen Weiß", "siz Beyaz"],
    "you play Black": ["Sie spielen Schwarz", "siz Siyah"],
    "live analysis on": ["Live-Analyse an", "canlı analiz açık"],
    "analysis after the game": ["Analyse nach der Partie", "analiz maçtan sonra"],
    "Join": ["Beitreten", "Katıl"],
    "No waiting games. Create one below, then join it here from the other device.": ["Keine wartenden Partien. Erstellen Sie unten eine und treten Sie hier mit dem anderen Gerät bei.", "Bekleyen maç yok. Aşağıdan bir maç kurun, diğer cihaz burada görüp katılsın."],
    "Could not connect.": ["Verbindung fehlgeschlagen.", "Bağlanılamadı."],
    "Address copied.": ["Adresse kopiert.", "Adres kopyalandı."],

    // Sunucu yanıtları (sunucu.py)
    "Could not reach the server.": ["Der Server ist nicht erreichbar.", "Sunucuya ulaşılamadı."],
    "This game no longer exists.": ["Diese Partie gibt es nicht mehr.", "Bu maç artık yok."],
    "There are too many open games.": ["Es gibt zu viele offene Partien.", "Çok fazla açık maç var."],
    "Invalid time control.": ["Ungültige Bedenkzeit.", "Saat ayarı geçersiz."],
    "This game can no longer be joined.": ["Dieser Partie kann man nicht mehr beitreten.", "Bu maça artık katılınamıyor."],
    "This player is connected in another tab.": ["Diese Person ist in einem anderen Tab verbunden.", "Bu oyuncu başka bir sekmede bağlı."],
    "The move was not accepted.": ["Der Zug wurde nicht angenommen.", "Hamle kabul edilmedi."],
    "This offer is not possible right now.": ["Dieses Angebot ist gerade nicht möglich.", "Bu teklif şu an yapılamaz."],
    "The offer was withdrawn.": ["Das Angebot wurde zurückgezogen.", "Teklif geri çekilmiş."],
    "Invalid request.": ["Ungültige Anfrage.", "Geçersiz istek."],
    "Unknown request.": ["Unbekannte Anfrage.", "Bilinmeyen istek."],

    // Seviye, saat ve temalar
    "Super GM": ["Super-GM", "Süper GM"],
    "Classical": ["Klassisch", "Klasik"],
    "Tournament Green": ["Turniergrün", "Turnuva Yeşili"],
    "Classic Wood": ["Klassisches Holz", "Klasik Ahşap"],
    "Tournament Blue": ["Turnierblau", "Turnuva Mavisi"],
    "Dark Grey": ["Dunkelgrau", "Koyu Gri"],
    "Classic Staunton": ["Klassisch Staunton", "Klasik Staunton"],
    "Board: {name}": ["Brett: {name}", "Tahta: {name}"],
    "Piece set: {name}": ["Figurensatz: {name}", "Taş seti: {name}"],
    "Queen": ["Dame", "Vezir"],
    "Rook": ["Turm", "Kale"],
    "Bishop": ["Läufer", "Fil"],
    "Knight": ["Springer", "At"],

    // Hamle notları
    "Brilliant": ["Brillant", "Parlak"],
    "Great": ["Großartig", "Harika"],
    "Best": ["Bester Zug", "En İyi"],
    "Good": ["Gut", "İyi"],
    "Inaccuracy": ["Ungenau", "Şüpheli"],
    "Mistake": ["Fehler", "Hata"],
    "Blunder": ["Patzer", "Büyük Hata"],

    // Maçın bitişi
    "Time ran out": ["Zeit abgelaufen", "Süre bitti"],
    "Time ran out, but the opponent has no mating material": ["Zeit abgelaufen, aber der Gegner hat kein Mattmaterial", "Süre bitti, ancak rakibin mat edecek materyali yok"],
    "Checkmate": ["Schachmatt", "Şah mat"],
    "Stalemate": ["Patt", "Pat"],
    "Insufficient material": ["Ungenügendes Material", "Yetersiz materyal"],
    "Threefold repetition": ["Dreifache Stellungswiederholung", "Üç kez konum tekrarı"],
    "Fifty-move rule": ["50-Züge-Regel", "50 hamle kuralı"],
    "Resignation": ["Aufgabe", "Terk"],
    "Draw by agreement": ["Remis durch Vereinbarung", "Anlaşmalı beraberlik"],
    "You resigned": ["Sie haben aufgegeben", "Terk ettiniz"],
    "Your opponent resigned": ["Ihr Gegner hat aufgegeben", "Rakip terk etti"],
    "You lost the connection": ["Ihre Verbindung ist abgebrochen", "Bağlantınız koptuğu için"],
    "Your opponent did not return": ["Ihr Gegner ist nicht zurückgekehrt", "Rakip geri dönmedi"],
    "The server closed, the game was not finished": ["Server beendet, Partie nicht zu Ende gespielt", "Sunucu kapandı, maç yarıda kaldı"],
    "Unfinished game": ["Nicht beendete Partie", "Yarıda kalan maç"],
    "Game added from PGN": ["Aus PGN hinzugefügte Partie", "PGN ile eklenen maç"],
    "Draw": ["Remis", "Berabere"],
    "You won": ["Sie haben gewonnen", "Kazandınız"],
    "You lost": ["Sie haben verloren", "Kaybettiniz"],
    "Unfinished": ["Nicht beendet", "Yarıda"],
    "Game summary": ["Partieübersicht", "Maç özeti"],

    // Durum ve analiz
    "You": ["Sie", "Siz"],
    "Captured pieces": ["Geschlagene Figuren", "Alınan taşlar"],
    "{color} clock {time}": ["Uhr {color} {time}", "{color} saat {time}"],
    "{n} s": ["{n} s", "{n} sn"],
    "No moves yet. The clock starts with the first move.": ["Noch keine Züge. Die Uhr startet mit dem ersten Zug.", "Henüz hamle yok. Saat ilk hamleyle başlar."],
    "Analysing {done}/{all}": ["Analyse läuft {done}/{all}", "Analiz ediliyor {done}/{all}"],
    "You are viewing an earlier position": ["Sie sehen eine frühere Stellung", "Geçmiş konumu inceliyorsunuz"],
    "Check! Your move": ["Schach! Sie sind am Zug", "Şah! Sıra sizde"],
    "Your move": ["Sie sind am Zug", "Sıra sizde"],
    "Premove set, your opponent is thinking": ["Premove bereit, Ihr Gegner denkt nach", "Ön hamle hazır, rakip düşünüyor"],
    "Your opponent is thinking, you can premove": ["Ihr Gegner denkt nach, Premove möglich", "Rakip düşünüyor, ön hamle yapabilirsiniz"],
    "Evaluation (from White's side): {score}": ["Bewertung (aus Sicht von Weiß): {score}", "Değerlendirme (Beyaz açısından): {score}"],
    "{n} centipawns, depth {depth}": ["{n} Centipawns, Tiefe {depth}", "{n} santipiyon, derinlik {depth}"],
    "{score} · depth {depth}": ["{score} · Tiefe {depth}", "{score} · derinlik {depth}"],
    "Analysis opens when the game ends.": ["Die Analyse öffnet sich nach Partieende.", "Analiz maç bitince açılır."],
    "Rating {move}": ["{move} wird bewertet", "{move} değerlendiriliyor"],
    "You played the best move.": ["Sie haben den besten Zug gespielt.", "En iyi hamleyi oynadınız."],
    "Your opponent played the best move.": ["Ihr Gegner hat den besten Zug gespielt.", "Rakip en iyi hamleyi oynadı."],
    "Best line: {line}": ["Beste Fortsetzung: {line}", "En iyi devam: {line}"],
    "Elo needs at least {n} moves": ["Elo erfordert mindestens {n} Züge", "Elo için en az {n} hamle gerekir"],
    "Calculating Elo ({done}/{all})": ["Elo wird berechnet ({done}/{all})", "Elo hesaplanıyor ({done}/{all})"],
    "About {n} Elo": ["Etwa {n} Elo", "Yaklaşık {n} Elo"],
    "You are at an earlier position. Go to the last move or continue from here.": ["Sie sehen eine frühere Stellung. Gehen Sie zum letzten Zug oder spielen Sie ab hier weiter.", "Geçmiş konumdasınız. Son hamleye dönün veya bu pozisyondan devam edin."],

    // Bildirimler ve hatalar
    "Stockfish cannot run on a page opened by double-clicking the file. Open the app on GitHub Pages or through a local server (see the README).": ["Stockfish läuft nicht auf einer per Doppelklick geöffneten Seite. Öffnen Sie die Anwendung über GitHub Pages oder einen lokalen Server (siehe README).", "Stockfish, dosyaya çift tıklayarak açılan sayfada çalışamaz. Uygulamayı GitHub Pages üzerinden veya yerel bir sunucuyla açın (README dosyasına bakın)."],
    "The Stockfish engine could not be loaded. Check that lib/stockfish.js and lib/stockfish.wasm are available, then reload the page.": ["Die Stockfish-Engine konnte nicht geladen werden. Prüfen Sie, ob lib/stockfish.js und lib/stockfish.wasm verfügbar sind, und laden Sie die Seite neu.", "Stockfish motoru yüklenemedi. lib/stockfish.js ve lib/stockfish.wasm dosyalarının yayında olduğunu kontrol edip sayfayı yenileyin."],
    "Could not copy. The browser blocked clipboard access.": ["Kopieren fehlgeschlagen. Der Browser hat den Zugriff auf die Zwischenablage blockiert.", "Kopyalanamadı. Tarayıcı pano iznini engelledi."],
    "FEN copied.": ["FEN kopiert.", "FEN kopyalandı."],
    "PGN copied.": ["PGN kopiert.", "PGN kopyalandı."],
    "Invalid FEN: it needs 6 fields and a correct 8-row layout.": ["Ungültiges FEN: Es braucht 6 Felder und eine korrekte Aufstellung mit 8 Reihen.", "Geçersiz FEN: dizide 6 alan ve 8 satırlık doğru bir dizilim olmalı."],
    "Invalid FEN.": ["Ungültiges FEN.", "Geçersiz FEN."],
    "Illegal position: the side not to move is in check.": ["Regelwidrige Stellung: Die Seite, die nicht am Zug ist, steht im Schach.", "Kural dışı konum: sırası olmayan taraf şah altında."],
    "Illegal position: one side has too many pieces.": ["Regelwidrige Stellung: Eine Seite hat zu viele Figuren.", "Kural dışı konum: bir tarafın taş sayısı fazla."],
    "The game is already over in this position.": ["In dieser Stellung ist die Partie bereits beendet.", "Bu konumda oyun zaten bitmiş."],
    "Paste a FEN string first.": ["Fügen Sie zuerst eine FEN-Zeichenfolge ein.", "Önce bir FEN dizisi yapıştırın."],
    "Position loaded.": ["Stellung geladen.", "Konum yüklendi."],
    "Could not save the game. Browser storage is full or turned off.": ["Die Partie konnte nicht gespeichert werden. Der Browserspeicher ist voll oder deaktiviert.", "Maç kaydedilemedi. Tarayıcı depolaması dolu ya da kapalı."],
    "Paste a PGN or choose a file first.": ["Fügen Sie zuerst ein PGN ein oder wählen Sie eine Datei.", "Önce bir PGN yapıştırın veya dosya seçin."],
    "Could not read the PGN. Make sure you copied the whole text.": ["Das PGN konnte nicht gelesen werden. Prüfen Sie, ob Sie den ganzen Text kopiert haben.", "PGN okunamadı. Metnin tamamını kopyaladığınızdan emin olun."],
    "This PGN contains no moves.": ["Dieses PGN enthält keine Züge.", "Bu PGN içinde hamle yok."],
    "The PGN starts from an illegal position.": ["Das PGN beginnt mit einer regelwidrigen Stellung.", "PGN kural dışı bir konumdan başlıyor."],
    "Game added, analysing.": ["Partie hinzugefügt, Analyse läuft.", "Maç eklendi, analiz ediliyor."],
    "Game saved. You can open it under \"My Games\".": ["Partie gespeichert. Sie finden sie unter „Meine Partien“.", "Maç kaydedildi. \"Maçlarım\" bölümünden açabilirsiniz."],
    "moves: {n}": ["Züge: {n}", "{n} hamle"],
    "Analyse": ["Analysieren", "Analiz Et"],
    "Delete": ["Löschen", "Sil"],
    "Delete for good?": ["Endgültig löschen?", "Kalıcı sil?"],
    "No saved games yet. Finished games are saved here automatically.": ["Noch keine gespeicherten Partien. Beendete Partien werden hier automatisch gespeichert.", "Henüz kayıtlı maç yok. Biten maçlar buraya kendiliğinden kaydedilir."],
    "The browser did not allow full screen.": ["Der Browser hat den Vollbildmodus nicht erlaubt.", "Tarayıcı tam ekrana izin vermedi."],
  };
  let lang = 'en';
  try { const l = localStorage.getItem(KEY); if (Object.hasOwn(LANGS, l)) lang = l; } catch { /* depolama kapalı */ }

  /** Metni seçili dilde verir; {ad} biçimindeki yerlere values içindeki değerler konur. */
  function T(key, values) {
    const text = (lang !== 'en' && Object.hasOwn(TEXT, key) && TEXT[key][lang === 'de' ? 0 : 1]) || key;
    return values ? text.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all) : text;
  }
  /** Dil seçeneği gelmeden önce Türkçe kaydedilmiş metnin anahtarını bulur. */
  const textKey = text => Object.keys(TEXT).find(k => TEXT[k][1] === text) || text;

  // Sayfadaki sabit metinlerin İngilizce asılları, betikler onları değiştirmeden önce toplanır
  const fixed = [];
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode, [, a, key, b] = /^(\s*)([^]*?)(\s*)$/.exec(n.data);
    if (Object.hasOwn(TEXT, key)) fixed.push(() => { n.data = a + T(key) + b; });
  }
  for (const name of ['title', 'aria-label', 'placeholder', 'content']) {
    for (const el of document.querySelectorAll(`[${name}]`)) {
      const key = el.getAttribute(name);
      if (Object.hasOwn(TEXT, key)) fixed.push(() => el.setAttribute(name, T(key)));
    }
  }
  function setLang(code) {
    if (Object.hasOwn(LANGS, code)) lang = code;
    try { localStorage.setItem(KEY, lang); } catch { /* önemsiz */ }
    apply();
  }
  function apply() { document.documentElement.lang = lang; fixed.forEach(f => f()); }
  apply();
  return { T, textKey, setLang, langInfo: () => ({ code: lang, ...LANGS[lang] }) };
})();

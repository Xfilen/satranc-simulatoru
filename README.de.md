[English](README.md) | [Türkçe](README.tr.md) | **Deutsch**

# FIDE-Schachturnier-Simulator

Eine Schach-Trainingsanwendung, die im Browser läuft. Für Partien gegen den Computer und für die Analyse ist kein Server nötig; zwei Personen im selben Netzwerk können über einen kleinen lokalen Server auch gegeneinander spielen. Es gibt keinen Build-Schritt.

**Online spielen:** https://xfilen.github.io/Chess-Simulator/

## Sprache

Die Oberfläche gibt es auf Englisch (Standard), Deutsch und Türkisch. Wählen Sie die Sprache im Menü oben rechts; die Auswahl wird im Browser gespeichert und lässt sich auch während einer Partie ändern. In Partien zu zweit kann jede Seite eine andere Sprache verwenden. Eröffnungsnamen erscheinen immer auf Englisch, Züge in internationaler Notation (K, Q, R, B, N).

## Veröffentlichung auf GitHub Pages

1. Laden Sie den gesamten Inhalt dieses Ordners (einschließlich `lib` und `pieces`) in das Stammverzeichnis eines GitHub-Repositorys hoch.
2. Wählen Sie im Repository unter **Settings → Pages → Build and deployment** die Option **Deploy from a branch**, als Branch `main` und als Ordner `/ (root)`.
3. Nach einigen Minuten ist die Anwendung unter `https://BENUTZERNAME.github.io/REPOSITORY/` erreichbar.

## Auf dem eigenen Computer ausführen

Doppelklicken Sie auf `Baslat.bat` ([Python](https://www.python.org/downloads/) muss installiert sein). Das Spiel öffnet sich im Browser unter `http://localhost:8000`. Manueller Start:

```powershell
python sunucu.py
```

Ein Doppelklick auf `index.html` genügt nicht: Browser erlauben auf `file://`-Seiten keine Web Worker.

## Partien zu zweit im selben Netzwerk

1. Öffnen Sie auf einem Computer `Baslat.bat`. Falls die Windows-Firewall nachfragt, erlauben Sie den Zugriff für **Private Netzwerke**.
2. Klicken Sie oben auf **Zu zweit**, wählen Sie Bedenkzeit und Farbe und klicken Sie auf **Partie erstellen**.
3. Öffnen Sie auf einem anderen Smartphone oder Computer im selben WLAN die angezeigte Adresse (zum Beispiel `http://192.168.1.5:8000`) und wählen Sie **Beitreten**.

- Zum Ausprobieren auf nur einem Computer genügt es, `http://localhost:8000` in einem zweiten Browser-Tab zu öffnen.
- Premoves, Schachuhr, Live-Analyse, das Speichern unter „Meine Partien“ und PGN funktionieren auch in Partien zu zweit. Wer die Partie erstellt, kann die Live-Analyse für beide Seiten abschalten; sie wird dann nach Partieende verfügbar.
- Zugrücknahme, Remis und Revanche erfordern die Zustimmung des Gegenübers.
- Wird die Seite neu geladen oder bricht die Verbindung ab, geht die Partie an derselben Stelle weiter; die Uhr läuft in der Zwischenzeit weiter.
- Dieser Modus funktioniert nicht unter der GitHub-Pages-Adresse, weil es dort keinen Server gibt, der die beiden Spieler verbindet. Starten Sie den Server nur in Netzwerken, denen Sie vertrauen: Alle im Netzwerk können die Seite öffnen und einer wartenden Partie beitreten.

## Tastenkürzel

| Taste | Funktion |
| --- | --- |
| ← / → | Vorheriger / nächster Zug |
| Pos1 / Ende | Anfangsstellung / letzte Stellung |
| Mit rechter Maustaste ziehen | Pfeil zeichnen (Umschalt grün, Strg rot, Alt blau); ein Rechtsklick auf ein einzelnes Feld zeichnet einen Kreis, ein Linksklick löscht alles |
| Esc oder Rechtsklick | Auswahl und Premove abbrechen |

## Dateien

| Datei | Inhalt |
| --- | --- |
| `index.html`, `style.css`, `app.js` | Die Anwendung |
| `lang.js` | Texte der Oberfläche auf Englisch, Deutsch und Türkisch |
| `ag.js`, `sunucu.py`, `Baslat.bat` | Netzwerkpartien zu zweit: Browserseite, lokaler Server und Starter |
| `lib/stockfish.js`, `lib/stockfish.wasm` | Stockfish 19 lite, mit einem Thread (kein SharedArrayBuffer nötig) |
| `lib/chess.js` | chess.js 1.4.0, Regelprüfung |
| `lib/eco.js` | ECO-Eröffnungstabelle mit 3.864 Stellungen |
| `pieces/` | SVG-Figurensätze |

## Funktionsweise

- **Die Spiel-Engine** spielt mit den Werten `Skill Level` und `UCI_Elo` der gewählten Stufe über den Befehl `go wtime … btime … winc … binc …`. Ist `UCI_Elo` in Stockfish aktiv, bestimmt dieser Wert die Spielstärke. Da längeres Nachdenken eine Elo-begrenzte Engine nicht stärker macht, ist die Zugzeit auf `Restzeit / 75 + halbes Inkrement` (höchstens 15 s) begrenzt.
- **Die Trainer-Engine** untersucht jede Stellung 700 ms lang mit Skill 9 / 2650 Elo. Die Zugbewertungen stammen aus den Varianten der letzten vollständig berechneten Tiefe, nicht aus der abgeschwächten endgültigen Auswahl.
- **Zugbewertungen** richten sich nach dem Verlust an Gewinnwahrscheinlichkeit: unter 5 % Gut, 5-10 % Ungenau, 10-20 % Fehler, ab 20 % Patzer. Bester Zug ist die erste Wahl der Engine. Großartig ist ein einziger Zug, der mindestens 10 % besser ist als der zweitbeste; Brillant ist ein Figurenopfer, das die Stellung nicht verschlechtert.
- **Die geschätzte Elo-Zahl** wird aus dem durchschnittlichen Centipawn-Verlust pro Zug (`ACPL`) mit `3100 × e^(-0,01 × ACPL)` berechnet und erfordert mindestens 10 Züge. Sie wurde mit Stockfish-Stufen bekannter Stärke getestet: Die Durchschnittswerte steigen mit der Spielstärke, bei einer einzelnen Partie sind aber Abweichungen von 300-400 Punkten möglich, manchmal auch mehr.
- **Meine Partien**: Beendete Partien werden im `localStorage` des Browsers gespeichert. Auch anderswo gespielte Partien lassen sich analysieren, indem man ihre PGN einfügt.
- **In Netzwerkpartien** prüfen beide Browser die Regeln; für Zugreihenfolge, Uhr und Partieende ist der Stand des Servers maßgeblich.
- **Die Uhr** beginnt zu laufen, sobald der erste Zug gemacht wurde.
- **Übersetzungen** stehen in der Tabelle in `lang.js`; jede Zeile enthält den englischen Text mit der deutschen und der türkischen Fassung. Text ohne Zeile erscheint auf Englisch.

## Lizenzen

- Stockfish.js: GPLv3 (`lib/stockfish-LICENSE.txt`), Quelle: https://github.com/nmrugg/stockfish.js
- chess.js: BSD-2-Clause (`lib/chess-LICENSE.txt`)
- Eröffnungstabelle: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0
- Klassische Staunton-Figuren: Colin M.L. Burnett, GPLv2+
- Merida-Figuren: Armando Hernandez Marroquin, GPLv2+
- Neo-Figuren: der Chessnut-Satz von Alexis Luengas, Apache 2.0 (der „Neo“-Satz von Chess.com wird nicht verwendet, weil er urheberrechtlich geschützt ist)
- Alpha-Figuren: Eric Bentzen, **nur für den persönlichen, nicht kommerziellen Gebrauch**. Wenn Sie die Anwendung kommerziell veröffentlichen möchten, entfernen Sie den Ordner `pieces/alpha` und die Option `alpha` in `app.js`.

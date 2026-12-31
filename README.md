**English** | [Türkçe](README.tr.md) | [Deutsch](README.de.md)

# FIDE Chess Tournament Simulator

A chess training app that runs in the browser. Playing against the computer and analysing games need no server; two people on the same network can also play each other using a small local server. There is no build step.

**Play online:** https://xfilen.github.io/Chess-Simulator/

## Language

The interface is available in English (default), German and Turkish. Choose the language from the menu at the top right; the choice is remembered in the browser and can be changed in the middle of a game. In two-player games each player can use a different language. Opening names are always shown in English, and moves use the international notation (K, Q, R, B, N).

## Publishing on GitHub Pages

1. Upload the entire contents of this folder (including `lib` and `pieces`) to the root of a GitHub repository.
2. In the repository, go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, then select `main` as the branch and `/ (root)` as the folder.
3. After a few minutes the app is available at `https://USERNAME.github.io/REPOSITORY/`.

## Running on your computer

Double-click `Baslat.bat` ([Python](https://www.python.org/downloads/) must be installed). The game opens in your browser at `http://localhost:8000`. To start it manually:

```powershell
python sunucu.py
```

Double-clicking `index.html` is not enough: browsers do not allow Web Workers on `file://` pages.

## Two-player games on the same network

1. Open `Baslat.bat` on one computer. If Windows Firewall asks, allow access for **Private networks**.
2. Click **Two Players** at the top, choose the clock and colour, then click **Create Game**.
3. On another phone or computer on the same Wi-Fi network, open the address shown on screen (for example `http://192.168.1.5:8000`) and choose **Join**.

- To try it on a single computer, just open `http://localhost:8000` in a second browser tab.
- Premoves, the clock, live analysis, saving to "My Games" and PGN also work in two-player games. The person who creates the game can turn live analysis off for both sides; it then becomes available when the game ends.
- Takebacks, draws and rematches require the opponent's consent.
- If the page is reloaded or the connection drops, you return to the game where it left off; the clock keeps running in the meantime.
- This mode does not work on the GitHub Pages address, because there is no server there to connect the two players. Only run the server on networks you trust: anyone on the network can open the page and join a waiting game.

## Shortcuts

| Key | Action |
| --- | --- |
| ← / → | Previous / next move |
| Home / End | Starting / final position |
| Right-click and drag | Draw an arrow (Shift green, Ctrl red, Alt blue); right-clicking a single square draws a circle, left-clicking clears them all |
| Esc or right-click | Cancel the selection and premove |

## Files

| File | Contents |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The app |
| `lang.js` | Interface texts in English, German and Turkish |
| `ag.js`, `sunucu.py`, `Baslat.bat` | Two-player network games: browser side, local server and launcher |
| `lib/stockfish.js`, `lib/stockfish.wasm` | Stockfish 19 lite, single-threaded (no SharedArrayBuffer needed) |
| `lib/chess.js` | chess.js 1.4.0, rules checking |
| `lib/eco.js` | ECO opening table with 3,864 positions |
| `pieces/` | SVG piece sets |

## How it works

- **The game engine** plays with the `Skill Level` and `UCI_Elo` values of the chosen level, using the command `go wtime … btime … winc … binc …`. When `UCI_Elo` is active in Stockfish, it determines the strength. Because longer thinking does not make an Elo-limited engine stronger, move time is capped at `remaining time / 75 + half the increment` (15 s at most).
- **The coach engine** examines each position for 700 ms at Skill 9 / 2650 Elo. Move ratings are derived from the lines of the last completed depth, not from the weakened final choice.
- **Move ratings** are based on the loss in winning probability: under 5% is Good, 5-10% Inaccuracy, 10-20% Mistake, and 20% or more Blunder. Best is the engine's first choice. Great is an only move that is at least 10% better than the second-best move; Brilliant is a piece sacrifice that does not damage the position.
- **Estimated Elo** is calculated from the average centipawn loss per move (`ACPL`) as `3100 × e^(-0.01 × ACPL)` and requires at least 10 moves. It was tested with Stockfish levels of known strength: the averages rise with strength, but a single game can be off by 300-400 points, sometimes more.
- **My Games**: finished games are saved in the browser's `localStorage`. Games played elsewhere can also be analysed by pasting their PGN.
- **In network games** both browsers check the rules; the server's state is authoritative for whose turn it is, the clock and the end of the game.
- **The clock** starts running once the first move is made.
- **Translations** are in the table in `lang.js`; each row holds the English text with its German and Turkish versions. Text without a row is shown in English.

## Licences

- Stockfish.js: GPLv3 (`lib/stockfish-LICENSE.txt`), source: https://github.com/nmrugg/stockfish.js
- chess.js: BSD-2-Clause (`lib/chess-LICENSE.txt`)
- Opening table: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0
- Classic Staunton pieces: Colin M.L. Burnett, GPLv2+
- Merida pieces: Armando Hernandez Marroquin, GPLv2+
- Neo pieces: the Chessnut set by Alexis Luengas, Apache 2.0 (Chess.com's "Neo" set is not used because it is copyrighted)
- Alpha pieces: Eric Bentzen, **personal and non-commercial use only**. If you plan to publish the app commercially, remove the `pieces/alpha` folder and the `alpha` option in `app.js`.

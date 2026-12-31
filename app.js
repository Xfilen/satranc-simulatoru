'use strict';
/* FIDE Satranç Turnuva Simülatörü
 * Bağımlılıklar: lang.js (arayüz dili), lib/chess.js (kurallar), lib/eco.js (açılışlar), lib/stockfish.js (Web Worker), ag.js (iki kişilik ağ maçı) */

// ============================================================ Sabitler
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';

const LEVELS = [
  { skill: 0, elo: 1350 }, { skill: 2, elo: 1550 }, { skill: 3, elo: 1750 },
  { skill: 4, elo: 2000 }, { skill: 5, elo: 2150 }, { skill: 6, elo: 2300 },
  { skill: 7, elo: 2420 }, { skill: 8, elo: 2550, title: 'GM' }, { skill: 9, elo: 2650, title: 'Super GM' },
];
const TIME_GROUPS = [
  ['Bullet', ['1+0', '2+1']],
  ['Blitz', ['3+0', '3+2', '5+0']],
  ['Rapid', ['10+0', '10+5', '15+10']],
  ['Classical', ['30+0', '90+30']],
];
const BOARDS = [
  ['green', 'Tournament Green', '#eeeed2', '#769656'], ['wood', 'Classic Wood', '#f0d9b5', '#b58863'],
  ['blue', 'Tournament Blue', '#dee3e6', '#8ca2ad'], ['gray', 'Dark Grey', '#d9d9d9', '#595959'],
];
const PIECE_SETS = [['staunton', 'Classic Staunton'], ['neo', 'Neo'], ['alpha', 'Alpha'], ['merida', 'Merida']];

const CLASSES = {
  brilliant:  { label: 'Brilliant',     color: '#1baca6', text: '!!', nag: 3 },
  great:      { label: 'Great',     color: '#3f86d6', text: '!',  nag: 1 },
  best:       { label: 'Best',     color: '#4f9a3a', icon: 'star' },
  good:       { label: 'Good',        color: '#8cbf5f', icon: 'check' },
  inaccuracy: { label: 'Inaccuracy',    color: '#e8b321', text: '?!', nag: 6 },
  mistake:    { label: 'Mistake',       color: '#e8812a', text: '?',  nag: 2 },
  blunder:    { label: 'Blunder', color: '#d1342b', text: '??', nag: 4 },
};
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ANALYSIS_MS = 700;
const THREAT_MS = 300;

const $ = id => document.getElementById(id);
const other = c => (c === 'w' ? 'b' : 'w');
const turnOf = fen => fen.split(' ')[1];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const splitUci = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

// ============================================================ Ayarlar
const settings = { level: 3, color: 'w', tc: '10+0', custom: false, board: 'green', pieces: 'staunton', threat: false, bestArrow: true };
try {
  const saved = JSON.parse(localStorage.getItem('fide-sim') || '{}');
  if (LEVELS[saved.level]) settings.level = saved.level;
  if (/^\d{1,3}\+\d{1,2}$/.test(saved.tc)) { settings.tc = saved.tc; settings.custom = !!saved.custom; }
  if (BOARDS.some(b => b[0] === saved.board)) settings.board = saved.board;
  if (PIECE_SETS.some(p => p[0] === saved.pieces)) settings.pieces = saved.pieces;
  settings.threat = !!saved.threat;
  settings.bestArrow = saved.bestArrow !== false;
} catch { /* depolama kapalıysa varsayılanlarla devam */ }
function saveSettings() {
  try { localStorage.setItem('fide-sim', JSON.stringify({ ...settings, color: undefined })); } catch { /* önemsiz */ }
}

// ============================================================ Stockfish worker sarmalayıcısı
/** Aynı anda tek arama yürütür. Yeni arama eskisini iptal eder; iptal edilen arama null döner. */
class Engine {
  constructor(options) {
    this.options = options;
    this.crashes = 0;
    this.current = null;
    this.next = null;
    this.boot();
  }
  boot() {
    this.ready = false;
    try {
      this.worker = new Worker('lib/stockfish.js');
    } catch (e) { engineFailed(); return; }
    this.worker.onmessage = e => String(e.data).split('\n').forEach(l => this.onLine(l.trim()));
    this.worker.onerror = e => { e.preventDefault?.(); this.onCrash(); };
    this.send('uci');
  }
  send(cmd) { this.worker?.postMessage(cmd); }
  /** Üst üste çökme yüzünden kapanan motoru yeni oyunda yeniden dener. */
  revive() { if (this.dead) { this.dead = false; this.crashes = 0; $('banner').hidden = true; this.boot(); } }
  onCrash() {
    this.worker.terminate();
    if (++this.crashes > 3) { this.dead = true; this.current = this.next = null; engineFailed(); return; }
    // Çöken aramayı yeni worker'da baştan başlat
    const job = this.current;
    this.current = null;
    if (job) { if (job.cancelled) job.resolve(null); else if (!this.next) this.next = job; else job.resolve(null); }
    this.boot();
  }
  onLine(line) {
    if (line === 'uciok') {
      for (const [k, v] of Object.entries(this.options)) this.send(`setoption name ${k} value ${v}`);
      this.send('isready');
    } else if (line === 'readyok') {
      if (!this.ready) { this.ready = true; this.runNext(); }
    } else if (line.startsWith('info ') && this.current && !this.current.cancelled) {
      const info = parseInfo(line);
      if (info) {
        const { blocks, onInfo } = this.current;
        if (info.multipv === 1 || !blocks.length) {
          if (blocks.length) onInfo?.(blocks.at(-1));     // önceki derinlik tamamlandı
          blocks.push([]);
        }
        blocks.at(-1).push(info);
      }
    } else if (line.startsWith('bestmove')) {
      const job = this.current;
      this.current = null;
      this.crashes = 0;
      if (job) job.resolve(job.cancelled ? null : { bestmove: line.split(/\s+/)[1], lines: job.blocks.at(-2) || job.blocks[0] || [] });
      this.runNext();
    }
  }
  runNext() {
    if (!this.ready || this.current || !this.next) return;
    const job = this.current = this.next;
    this.next = null;
    job.blocks = [];           // her derinliğin MultiPV satırları ayrı bir blok
    if (job.newGame) this.send('ucinewgame');
    for (const [k, v] of Object.entries(job.options || {})) this.send(`setoption name ${k} value ${v}`);
    this.send(job.position);
    // "go" metni son anda üretilir: motor yüklenirken saat değişmiş olabilir
    this.send(typeof job.go === 'function' ? job.go() : job.go);
    if (job.limit) setTimeout(() => { if (this.current === job) this.hurry(); }, job.limit());
  }
  search(job) {
    this.cancel();
    return new Promise(resolve => { this.next = { ...job, resolve }; this.runNext(); });
  }
  cancel() {
    if (this.next) { this.next.resolve(null); this.next = null; }
    if (this.current && !this.current.cancelled) { this.current.cancelled = true; this.send('stop'); }
  }
  /** Aramayı kes ama sonucu kullan. */
  hurry() { if (this.current && !this.current.cancelled) this.send('stop'); }
}

function parseInfo(line) {
  const score = line.match(/ score (cp|mate) (-?\d+)( lowerbound| upperbound)?/);
  const pv = line.match(/ pv (.+)$/);
  if (!score || !pv || score[3]) return null;
  return {
    depth: +(line.match(/ depth (\d+)/)?.[1] || 0),
    multipv: +(line.match(/ multipv (\d+)/)?.[1] || 1),
    [score[1]]: +score[2],
    pv: pv[1].trim().split(/\s+/),
  };
}

function engineFailed() {
  showBanner(location.protocol === 'file:'
    ? 'Stockfish cannot run on a page opened by double-clicking the file. Open the app on GitHub Pages or through a local server (see the README).'
    : 'The Stockfish engine could not be loaded. Check that lib/stockfish.js and lib/stockfish.wasm are available, then reload the page.');
}
let bannerKey = '';
function showBanner(key) { bannerKey = key; $('banner').textContent = T(key); $('banner').hidden = false; }

const gameEngine = new Engine({ Hash: 16, 'Move Overhead': 100 });
// Koç motoru sabit Skill 9 / 2650 Elo ayarındadır. Skill sınırı aramayı değil, yalnızca en sonda seçilen
// hamleyi zayıflatır: Stockfish arama bitince bu hamleyi 1. sıraya koyup satırları yeniden basar (puanı 0 çıkabilir).
// Bu yüzden "bestmove" ve son blok yerine, ondan önce tamamlanan derinliğin satırları kullanılır (blocks.at(-2)).
const coachEngine = new Engine({ Hash: 32, MultiPV: 3, 'Skill Level': 9, UCI_LimitStrength: true, UCI_Elo: 2650 });

// ============================================================ Oyun durumu
let G = null;               // etkin oyun
let flipped = false;
let selected = null;        // seçili kare
let premove = null;         // {from,to,promotion}
let promo = null;           // terfi penceresi açıkken {from,to,color}
let drag = null;
let marks = new Map();      // sağ tık işaretleri: "e2e4" (ok) ya da "e4" (kare) -> renk
let marksPos = null;        // işaretlerin çizildiği konum
let markDrag = null;        // sağ tuş basılıyken {from,to,color,id}

function newGame({ level = settings.level, color = settings.color, tc = settings.tc, fen = START_FEN, idle = false, net = false } = {}) {
  if (!net && G?.net) Net.detach();
  for (const e of [gameEngine, coachEngine]) { e.cancel(); e.revive(); }
  const [min, inc] = tc.split('+').map(Number);
  const chess = new Chess(fen);
  G = {
    level, user: color, tc, base: min * 60000, inc: inc * 1000,
    startFen: chess.fen(), chess, date: new Date(),
    pos: [{ fen: chess.fen(), ev: null }],
    moves: [], view: 0, over: null, fresh: true,
    clocks: { w: min * 60000, b: min * 60000 },
    clockOn: false, lastTick: performance.now(), turnStart: performance.now(),
    id: null, names: null, summaryWhenDone: false,
    net: null,               // ağ maçında {analysis}
  };
  flipped = color === 'b';
  selected = premove = null;
  closePromo();
  cancelDrag();
  if ($('gameOver').open) $('gameOver').close();
  if (idle) return;          // çağıran, konumu kendisi dolduracak
  analyse();
  render(false);
  engineTurn();
}

const live = () => G.view === G.moves.length;
const sideToMove = () => G.chess.turn();
const engineName = () => G.names?.[other(G.user)] || `Stockfish ${LEVELS[G.level].elo}`;
const escHtml = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uciList = n => G.moves.slice(0, n).map(m => m.uci).join(' ');
function positionCmd(n) {
  const list = uciList(n);
  return `position fen ${G.startFen}${list ? ' moves ' + list : ''}`;
}

// ------------------------------------------------------------ Saat
function tick() {
  const now = performance.now();
  if (G.clockOn && !G.over) {
    const side = sideToMove();
    G.clocks[side] = Math.max(0, G.clocks[side] - (now - G.lastTick));
    if (G.clocks[side] === 0 && !G.net) { G.lastTick = now; flagFall(side); return; }     // ağ maçında süreyi sunucu bitirir
  }
  G.lastTick = now;
  renderClocks();
}

function flagFall(side) {
  // FIDE 6.9: rakibin mat etme olanağı yoksa süre bitimi beraberedir
  const winner = other(side);
  if (canMate(winner)) finish(winner === 'w' ? '1-0' : '0-1', 'Time ran out', 'time forfeit');
  else finish('1/2-1/2', 'Time ran out, but the opponent has no mating material', 'time forfeit');
}

function canMate(color) {
  const own = [], opp = [];
  for (const p of G.chess.board().flat()) if (p && p.type !== 'k') (p.color === color ? own : opp).push(p);
  if (!own.length) return false;
  if (own.length === 1 && own[0].type === 'n') return opp.some(p => p.type !== 'q');
  if (own.every(p => p.type === 'b')) {
    const shade = p => G.chess.squareColor(p.square);
    const s = shade(own[0]);
    if (own.every(p => shade(p) === s)) return opp.some(p => p.type === 'p' || p.type === 'n' || (p.type === 'b' && shade(p) !== s));
  }
  return true;
}

// ------------------------------------------------------------ Hamle uygulama
function applyMove({ from, to, promotion }, animate = true) {
  tick();
  if (G.over) return false;
  const color = sideToMove();
  let m;
  try { m = G.chess.move({ from, to, promotion }); } catch { return false; }

  const now = performance.now();
  const spent = now - G.turnStart;
  if (G.clockOn) G.clocks[color] += G.inc;
  G.clockOn = true;          // saat ilk hamleden sonra işlemeye başlar
  G.turnStart = G.lastTick = now;
  G.moves.push({
    san: m.san, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to,
    color, piece: m.piece, captured: m.captured, promotion: m.promotion,
    spent, clocks: { ...G.clocks }, cls: null, loss: null, best: null,
  });
  G.pos.push({ fen: G.chess.fen(), ev: null });
  G.view = G.moves.length;
  if (color === G.user) selected = null;

  checkEnd();
  if (G.net && color === G.user) Net.sendMove();
  render(animate);
  analyse();
  if (!G.over) {
    if (sideToMove() === G.user) tryPremove(); else engineTurn();
  }
  return true;
}

function checkEnd() {
  const c = G.chess;
  if (c.isCheckmate()) finish(c.turn() === 'w' ? '0-1' : '1-0', 'Checkmate');
  else if (c.isStalemate()) finish('1/2-1/2', 'Stalemate');
  else if (c.isInsufficientMaterial()) finish('1/2-1/2', 'Insufficient material');
  else if (c.isThreefoldRepetition()) finish('1/2-1/2', 'Threefold repetition');
  else if (c.isDrawByFiftyMoves()) finish('1/2-1/2', 'Fifty-move rule');
}

function finish(result, reason, termination = 'normal') {
  if (G.over) return;
  G.over = { result, reason, termination };
  G.clockOn = false;
  gameEngine.cancel();
  premove = selected = null;
  closePromo();
  cancelDrag();
  render(true);
  if (G.moves.length > 1) saveGame();
  const game = G;
  setTimeout(() => { if (G === game && G.over && !document.querySelector('dialog[open]')) openGameOver(); }, 700);
}

async function engineTurn() {
  if (G.net || G.over || sideToMove() === G.user) return;
  const game = G, ply = G.moves.length, lv = LEVELS[G.level], began = performance.now();
  const fresh = G.fresh;
  G.fresh = false;
  renderStatus();
  const res = await gameEngine.search({
    newGame: fresh,
    options: { 'Skill Level': lv.skill, UCI_LimitStrength: true, UCI_Elo: lv.elo },
    position: positionCmd(ply),
    go: () => {
      tick();
      const ms = c => Math.max(1, Math.round(game.clocks[c]));
      return `go wtime ${ms('w')} btime ${ms('b')} winc ${game.inc} binc ${game.inc}`;
    },
    // Elo sınırlı Stockfish hamlesini düşük derinlikte seçer; daha uzun düşünmek gücünü artırmaz,
    // yalnızca oyuncuyu bekletir. Bu yüzden saate göre bir üst sınır konur.
    limit: () => Math.min(15000, game.clocks[other(game.user)] / 75 + game.inc / 2),
  });
  const stale = () => G !== game || game.over || game.moves.length !== ply || sideToMove() === game.user;
  if (!res || stale()) return;
  // Hamlenin gözle izlenebilmesi için çok kısa bir alt sınır (zaman sıkışmasında uygulanmaz)
  const wait = 250 - (performance.now() - began);
  if (wait > 0 && game.clocks[sideToMove()] > 5000) {
    await new Promise(r => setTimeout(r, wait));
    if (stale()) return;
  }
  applyMove(splitUci(res.bestmove));
}

function tryPremove() {
  if (!premove) return;
  const p = premove;
  premove = null;
  if (!applyMove(p)) render(false);
}

/** Oyunu k. yarım hamleye geri sarar ve oradan sürdürür. */
function truncate(k) {
  if (G.net) Net.detach();
  gameEngine.cancel();
  while (G.moves.length > k) { G.chess.undo(); G.moves.pop(); G.pos.pop(); }
  // Biten ya da kayıttan açılan maçtan devam edilirse eski kayıt korunur, yeni maç ayrı kaydedilir
  if (G.over) { G.id = G.netId = null; G.date = new Date(); G.names = null; G.summaryWhenDone = G.savedDone = false; }
  G.over = null;
  G.fresh = true;
  G.clocks = k ? { ...G.moves[k - 1].clocks } : { w: G.base, b: G.base };
  G.clockOn = k > 0;
  G.lastTick = G.turnStart = performance.now();
  G.view = k;
  premove = selected = null;
  closePromo();
  cancelDrag();
  if ($('gameOver').open) $('gameOver').close();
  analyse();
  render(true);
  engineTurn();
}

function undoTarget() {
  for (let j = G.moves.length - 1; j >= 0; j--) if (turnOf(G.pos[j].fen) === G.user) return j;
  return -1;
}

// ============================================================ Analiz (koç)
let coachTask = null;

/** Eksik değerlendirmeleri sırayla tamamlar; hepsi bitince istenirse tehdidi hesaplar. */
function analyse() {
  if (Net.hidden()) return;
  // Biten oyunun son konumu hesap gerektirmez; sıra beklemeden gösterilir
  const end = G.pos.length - 1;
  if (G.over && !G.pos[end].ev?.done) { const t = terminalEval(end); if (t) { G.pos[end].ev = t; classify(end - 1); } }
  if (coachTask) {
    if (G.pos.includes(coachTask.pos)) {
      if (!coachTask.threat || !G.pos.some(p => !p.ev?.done)) return;
    }
    coachEngine.cancel();   // artık var olmayan konum ya da bekleyen asıl iş
  }
  for (let i = 0; i < G.pos.length; i++) {
    const pos = G.pos[i];
    if (pos.ev?.done) continue;
    pos.ev = terminalEval(i);
    if (pos.ev) { classifyAround(i); continue; }
    runCoach(pos, i);
    renderStatus();
    return;
  }
  if (G.over && G.id && !G.savedDone) { G.savedDone = true; saveGame(); }
  if (G.summaryWhenDone) { G.summaryWhenDone = false; render(false); if (!document.querySelector('dialog[open]')) openGameOver(); }
  renderStatus();
  runThreat();
}

function terminalEval(i) {
  const c = new Chess(G.pos[i].fen);
  if (c.isCheckmate()) return { mate: 0, winner: other(c.turn()), done: true, lines: [], depth: 0 };
  if (c.isDraw() || c.isStalemate() || (G.over && i === G.moves.length && G.over.reason === 'Threefold repetition')) {
    return { cp: 0, draw: true, done: true, lines: [], depth: 0 };
  }
  return null;
}

/** Motor çıktısını Beyaz'ın bakış açısına çevirir. */
function toEval(lines, turn, done) {
  const sign = turn === 'w' ? 1 : -1;
  const conv = l => ({ ...(l.mate !== undefined ? { mate: l.mate * sign } : { cp: l.cp * sign }), pv: l.pv, depth: l.depth });
  const out = lines.map(conv);
  return { ...out[0], best: out[0].pv[0], lines: out, done };
}

async function runCoach(pos, i) {
  const task = coachTask = { pos };
  const turn = turnOf(pos.fen);
  const res = await coachEngine.search({
    position: positionCmd(i), go: `go movetime ${ANALYSIS_MS}`,
    onInfo: lines => { pos.ev = toEval(lines, turn, false); if (G.pos[G.view] === pos) renderEval(); },
  });
  if (coachTask !== task) return;
  coachTask = null;
  if (res?.lines.length && G.pos[i] === pos) {
    pos.ev = toEval(res.lines, turn, true);
    classifyAround(i);
    renderAnalysis();
    if ($('gameOver').open) fillGameOver();
  }
  analyse();
}

async function runThreat() {
  const pos = G.pos[G.view];
  if (!settings.threat || pos.threat !== undefined || terminalEval(G.view)) return;
  const opp = other(G.user);
  if (turnOf(pos.fen) === opp) { pos.threat = pos.ev?.best || null; renderOverlay(); return; }
  // Sıra oyuncudayken: "pas geçilseydi rakip ne oynardı?"
  const f = pos.fen.split(' ');
  f[1] = opp; f[3] = '-';
  const c = new Chess(pos.fen);
  if (c.inCheck()) { pos.threat = null; renderOverlay(); return; }
  if (!new Chess(f.join(' '), { skipValidation: true }).moves().length) { pos.threat = null; return; }
  const task = coachTask = { pos, threat: true };
  const res = await coachEngine.search({ position: `position fen ${f.join(' ')}`, go: `go movetime ${THREAT_MS}` });
  if (coachTask !== task) return;
  coachTask = null;
  if (res?.lines.length) { pos.threat = res.lines[0].pv[0]; renderOverlay(); }
  analyse();
}

/** Beyaz'ın kazanma beklentisi (0-100). */
function winPct(ev) {
  if (ev.winner) return ev.winner === 'w' ? 100 : 0;
  if (ev.mate !== undefined) return ev.mate > 0 ? 100 : 0;
  return 100 / (1 + Math.exp(-0.00368208 * ev.cp));
}
const winFor = (ev, color) => (color === 'w' ? winPct(ev) : 100 - winPct(ev));

/** Santipiyon puanı; mat ve ezici üstünlük ±1000'de sınırlanır. */
function cpFor(ev, color) {
  const w = ev.winner ? (ev.winner === 'w' ? 1000 : -1000) : ev.mate !== undefined ? Math.sign(ev.mate) * 1000 : clamp(ev.cp, -1000, 1000);
  return color === 'w' ? w : -w;
}

function classifyAround(i) { classify(i - 1); classify(i); }

function classify(k) {
  const m = G.moves[k], a = G.pos[k]?.ev, b = G.pos[k + 1]?.ev;
  if (!m || m.cls || !a?.done || !b?.done || !a.best) return;
  const before = winFor(a, m.color), after = winFor(b, m.color);
  const isBest = m.uci === a.best || (b.winner === m.color);
  m.best = a.best;
  m.loss = isBest ? 0 : Math.max(0, before - after);
  m.cpl = isBest ? 0 : Math.max(0, cpFor(a, m.color) - cpFor(b, m.color));

  const second = a.lines[1] ? winFor(a.lines[1], m.color) : null;
  const prev = G.moves[k - 1];
  const recapture = prev?.captured && prev.to === m.to;
  if (m.loss < 2 && after >= 50 && (second === null || second < 97) && isSacrifice(m, G.pos[k + 1].fen)) m.cls = 'brilliant';
  else if (isBest && second !== null && before - second >= 10 && after >= 40 && !recapture) m.cls = 'great';
  else if (isBest) m.cls = 'best';
  else if (m.loss < 5) m.cls = 'good';
  else if (m.loss < 10) m.cls = 'inaccuracy';
  else if (m.loss < 20) m.cls = 'mistake';
  else m.cls = 'blunder';
}

/** Hamle sonrasında rakip, net en az 2 puanlık taş (piyon hariç) kazanabiliyor mu? */
function isSacrifice(m, fenAfter) {
  const c = new Chess(fenAfter);
  const gained = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
  let given = 0;
  for (const p of c.board().flat()) {
    if (p && p.color === m.color && 'nbrq'.includes(p.type)) given = Math.max(given, exchange(c, p.square));
  }
  return given - gained >= 2;
}
function exchange(c, sq) {
  const caps = c.moves({ verbose: true }).filter(x => x.to === sq && x.captured);
  if (!caps.length) return 0;
  const cost = x => (x.piece === 'k' ? 99 : VALUE[x.piece]);
  const m = caps.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  c.move({ from: m.from, to: m.to, promotion: m.promotion });
  const gain = VALUE[m.captured] - exchange(c, sq);
  c.undo();
  return Math.max(0, gain);
}

function accuracy(color) {
  const acc = G.moves.filter(m => m.color === color && m.loss !== null)
    .map(m => clamp(103.1668 * Math.exp(-0.04354 * m.loss) - 3.1669, 0, 100));
  if (!acc.length) return null;
  const mean = acc.reduce((s, x) => s + x, 0) / acc.length;
  const harmonic = acc.length / acc.reduce((s, x) => s + 1 / Math.max(x, 1), 0);
  return (mean + harmonic) / 2;
}
/** Maçtaki oyun gücü tahmini: hamle başına ortalama santipiyon kaybından. {elo} ya da {why} döner. */
const MIN_ELO_MOVES = 10;
function performanceElo(color) {
  const mine = G.moves.filter(m => m.color === color);
  if (mine.length < MIN_ELO_MOVES) return { why: T('Elo needs at least {n} moves', { n: MIN_ELO_MOVES }) };
  const rated = mine.filter(m => m.cls);
  if (rated.length < mine.length) return { why: T('Calculating Elo ({done}/{all})', { done: rated.length, all: mine.length }) };
  const acpl = rated.reduce((s, m) => s + m.cpl, 0) / rated.length;
  return { elo: Math.round(clamp(3100 * Math.exp(-0.01 * acpl), 400, 3000) / 50) * 50 };
}
const eloText = p => (p.elo ? T('About {n} Elo', { n: p.elo }) : p.why);

const num = v => (langInfo().comma ? v.toFixed(1).replace('.', ',') : v.toFixed(1));
const pct = v => (v === null ? '–' : { en: `${num(v)}%`, de: `${num(v)}\u00a0%`, tr: `%${num(v)}` }[langInfo().code]);

function evalText(ev) {
  if (ev.winner) return ev.winner === 'w' ? '1-0' : '0-1';
  if (ev.draw) return '½';
  if (ev.mate !== undefined) return `${ev.mate < 0 ? '-' : ''}M${Math.abs(ev.mate)}`;
  return (ev.cp > 0 ? '+' : ev.cp < 0 ? '-' : '') + (Math.abs(ev.cp) / 100).toFixed(2);
}
function pvToSan(fen, pv, max = 6) {
  const c = new Chess(fen), out = [];
  for (const u of pv.slice(0, max)) {
    const no = c.moveNumber(), w = c.turn() === 'w';
    try { out.push((w ? `${no}. ` : out.length ? '' : `${no}... `) + c.move(splitUci(u)).san); } catch { break; }
  }
  return out.join(' ');
}

// ============================================================ Tahta çizimi
const pieceEls = new Map();      // kare -> {el, code}
const sqEls = {};
const xy = sq => {
  const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
  return flipped ? [7 - f, r] : [f, 7 - r];
};
const place = (el, sq) => { const [x, y] = xy(sq); el.style.transform = `translate(${x * 100}%, ${y * 100}%)`; };
const pieceSrc = (code, set = settings.pieces) => `pieces/${set}/${code}.svg`;

function buildSquares() {
  const box = $('squares');
  box.textContent = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const f = flipped ? 7 - x : x, r = flipped ? y : 7 - y;
    const d = document.createElement('div');
    if (x === 0) d.insertAdjacentHTML('beforeend', `<i class="rank">${r + 1}</i>`);
    if (y === 7) d.insertAdjacentHTML('beforeend', `<i class="file">${FILES[f]}</i>`);
    d.dataset.base = 'sq' + ((f + r) % 2 ? ' l' : '');
    sqEls[FILES[f] + (r + 1)] = d;
    box.append(d);
  }
  box.dataset.flipped = flipped;
}

function boardMap(fen) {
  const map = new Map();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch;
      else { map.set(FILES[f] + (8 - i), (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase()); f++; }
    }
  });
  return map;
}

function renderPieces(animate) {
  const target = boardMap(G.pos[G.view].fen);
  const spare = [];
  for (const [sq, p] of [...pieceEls]) if (target.get(sq) !== p.code) { spare.push([sq, p]); pieceEls.delete(sq); }
  const dist = (a, b) => Math.hypot(FILES.indexOf(a[0]) - FILES.indexOf(b[0]), a[1] - b[1]);
  for (const [sq, code] of target) {
    let p = pieceEls.get(sq);
    if (!p) {
      const cand = spare.filter(([, s]) => s.code === code).sort((a, b) => dist(a[0], sq) - dist(b[0], sq))[0];
      if (cand) {
        spare.splice(spare.indexOf(cand), 1);
        p = cand[1];
        p.el.classList.toggle('instant', !animate);
      } else {
        const el = new Image();
        el.className = 'piece instant';
        el.alt = '';
        el.draggable = false;
        el.src = pieceSrc(code);
        $('pieces').append(el);
        p = { el, code };
      }
      pieceEls.set(sq, p);
    }
    if (drag?.el !== p.el) place(p.el, sq);
  }
  for (const [, p] of spare) { if (drag?.el === p.el) cancelDrag(); p.el.remove(); }
}

function kingInCheck(fen) {
  const c = new Chess(fen);
  return c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : null;
}

function renderSquares() {
  if ($('squares').dataset.flipped !== String(flipped)) buildSquares();
  const last = G.moves[G.view - 1];
  const check = kingInCheck(G.pos[G.view].fen);
  const occupied = boardMap(G.pos[G.view].fen);
  const dots = selected && live() ? targets(selected) : new Set();
  for (const [sq, el] of Object.entries(sqEls)) {
    let c = el.dataset.base;
    if (premove && live() && (sq === premove.from || sq === premove.to)) c += ' pre';
    else if (sq === selected) c += ' sel';
    else if (sq === check) c += ' check';
    else if (last && (sq === last.from || sq === last.to)) c += ' last';
    if (dots.has(sq)) c += occupied.has(sq) ? ' ring' : ' dot';
    if (drag?.over === sq && dots.has(sq)) c += ' hover';
    if (el.className !== c) el.className = c;
  }
  $('board').classList.toggle('can-grab', live() && !G.over);
}

// ------------------------------------------------------------ Oklar ve rozetler
function arrow(uci, color) {
  const [x1, y1] = xy(uci.slice(0, 2)).map(v => v + .5), [x2, y2] = xy(uci.slice(2, 4)).map(v => v + .5);
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const at = (d, s) => `${(x1 + ux * d - uy * s).toFixed(3)},${(y1 + uy * d + ux * s).toFixed(3)}`;
  const tip = len - .12, neck = tip - .42, w = .1, h = .27;
  return `<polygon points="${[at(.3, w), at(neck, w), at(neck, h), at(tip, 0), at(neck, -h), at(neck, -w), at(.3, -w)].join(' ')}" fill="${color}" opacity=".85"/>`;
}
/** Kullanıcının çizdiği ok; at hamlelerinde L biçimindedir. */
function markArrow(key, color) {
  const a = xy(key.slice(0, 2)), b = xy(key.slice(2)), dx = b[0] - a[0], dy = b[1] - a[1];
  if (Math.abs(dx * dy) !== 2) return arrow(key, color);
  const p = ([x, y]) => [x + .5, y + .5];
  const [sx, sy] = p(a), [ex, ey] = p(b), corner = Math.abs(dx) > Math.abs(dy) ? [ex, sy] : [sx, ey];
  const u = Math.sign(corner[0] - sx), v = Math.sign(corner[1] - sy);      // ilk kolun yönü
  const i = Math.sign(ex - corner[0]), j = Math.sign(ey - corner[1]);      // ikinci kolun yönü
  const tip = [ex - i * .12, ey - j * .12], neck = [tip[0] - i * .42, tip[1] - j * .42];
  return `<g opacity=".85" fill="${color}"><path d="M${sx + u * .3} ${sy + v * .3}L${corner}L${neck}" fill="none" stroke="${color}" stroke-width=".2" stroke-linejoin="miter"/>`
    + `<polygon points="${neck[0] - j * .27},${neck[1] + i * .27} ${tip} ${neck[0] + j * .27},${neck[1] - i * .27}"/></g>`;
}
/** 20x20'lik bir alanda rozet çizer. */
function badgeShape(cls) {
  const c = CLASSES[cls];
  let inner;
  if (c.icon === 'star') inner = '<path fill="#fff" d="M10 3.6l1.9 4.1 4.5.5-3.3 3 .9 4.4L10 13.4l-4 2.2.9-4.4-3.3-3 4.5-.5z"/>';
  else if (c.icon === 'check') inner = '<path fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M5.6 10.4l3 3 5.8-6.6"/>';
  else inner = `<text x="10" y="14.6" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="800" font-size="13" fill="#fff">${c.text}</text>`;
  return `<circle cx="10" cy="10" r="9.6" fill="${c.color}"/>${inner}`;
}
const badgeIcon = cls => `<svg viewBox="0 0 20 20" role="img" aria-label="${T(CLASSES[cls].label)}">${badgeShape(cls)}</svg>`;

/** Görüntülenen konumda işaretlenecek hamle: oyuncunun son hamlesi (incelemede son oynanan hamle). */
function annotatedMove() {
  const last = G.moves[G.view - 1];
  if (!last) return null;
  if (last.color === G.user || (G.over && !live())) return last;
  const mine = G.moves[G.view - 2];
  return mine || null;
}

function renderOverlay() {
  let html = '';
  const m = annotatedMove();
  // Eşdeğer bir hamle oynandıysa (kayıp %1'in altında) kaçırılan bir şey yoktur, ok çizilmez
  if (settings.bestArrow && m?.cls && m.best && m.uci !== m.best && m.loss >= 1) html += arrow(m.best, '#22c52e');
  const threat = G.pos[G.view].threat;
  if (settings.threat && threat) html += arrow(threat, '#e3261b');
  const last = G.moves[G.view - 1];
  if (m?.cls && (m === last || last.to !== m.to)) {
    const [x, y] = xy(m.to);
    html += `<g data-badge="${m.cls}" transform="translate(${clamp(x + .68, 0, 7.6)} ${Math.max(y - .16, -.06)}) scale(.024)"><circle cx="10" cy="11" r="10" opacity=".28"/>${badgeShape(m.cls)}</g>`;
  }
  const all = new Map(marks);
  if (markDrag?.to && markDrag.to !== markDrag.from) all.set(markDrag.from + markDrag.to, markDrag.color);
  for (const [key, color] of all) {
    if (key.length === 4) { html += markArrow(key, color); continue; }
    const [x, y] = xy(key);
    html += `<circle cx="${x + .5}" cy="${y + .5}" r=".45" fill="none" stroke="${color}" stroke-width=".07" opacity=".9"/>`;
  }
  const el = $('overlay');
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}

// ============================================================ Panel çizimi
function render(animate) {
  if (marksPos !== G.pos[G.view]) { marks.clear(); markDrag = null; marksPos = G.pos[G.view]; }
  renderPieces(animate);
  renderSquares();
  renderStrips();
  renderMoves();
  renderOpening();
  renderControls();
  renderStatus();
  renderClocks();
  renderAnalysis(false);
}

function renderStrips() {
  const caps = { w: [], b: [] };          // renk -> o rengin ALDIĞI taşlar
  for (const m of G.moves.slice(0, G.view)) if (m.captured) caps[m.color].push(m.captured);
  let diff = 0;
  for (const code of boardMap(G.pos[G.view].fen).values()) diff += VALUE[code[1].toLowerCase()] * (code[0] === 'w' ? 1 : -1);
  const strip = (el, color) => {
    const enemy = other(color);
    let prev = '';
    const imgs = caps[color].sort((a, b) => 'pnbrq'.indexOf(a) - 'pnbrq'.indexOf(b)).map(t => {
      const gap = prev && prev !== t ? ' class="gap"' : '';
      prev = t;
      return `<img${gap} data-c="${enemy}" src="${pieceSrc(enemy + t.toUpperCase())}" alt="">`;
    }).join('');
    const adv = color === 'w' ? diff : -diff;
    const html = `<span class="who">${color === G.user ? T('You') : escHtml(engineName())}</span><span class="caps" aria-label="${T('Captured pieces')}">${imgs}</span>${adv > 0 ? `<span class="diff">+${adv}</span>` : ''}`;
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  };
  strip($('stripTop'), flipped ? 'w' : 'b');
  strip($('stripBottom'), flipped ? 'b' : 'w');
}

// Yedi parçalı LCD rakamları
const SEG = ['M2 1h8l-1.6 2H3.6z', 'M11 2v8l-1 1-1-1.4V3.6z', 'M11 12v8l-2-1.6v-5.4l1-1.4z', 'M2 21h8l-1.6-2H3.6z',
  'M1 12v8l2-1.6v-5.4l-1-1.4z', 'M1 2v8l1 1 1-1.4V3.6z', 'M3 10h6l1 1-1 1H3l-1-1z'];
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
function lcdSvg(text) {
  let x = 0, out = '';
  for (const ch of text) {
    if (ch === ':') { out += `<path transform="translate(${x})" d="M1 6h2.4v2.6H1zM1 14h2.4v2.6H1z"/>`; x += 5; }
    else if (ch === '.') { out += `<path transform="translate(${x})" d="M.6 18.6H3V21H.6z"/>`; x += 4; }
    else {
      const on = DIGITS[+ch];
      out += `<g transform="translate(${x})">` + SEG.map((d, i) => `<path d="${d}"${on.includes('abcdefg'[i]) ? '' : ' class="off"'}/>`).join('') + '</g>';
      x += 13.5;
    }
  }
  return `<svg viewBox="0 0 ${x} 22" aria-hidden="true">${out}</svg>`;
}
function clockText(ms) {
  const two = n => String(n).padStart(2, '0');
  if (ms < 20000) return `00:${two(Math.floor(ms / 1000))}.${Math.floor(ms / 100) % 10}`;
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}
function renderClocks() {
  for (const c of ['w', 'b']) {
    const el = $(c === 'w' ? 'clockW' : 'clockB');
    const past = !live();
    const ms = past ? (G.view ? G.moves[G.view - 1].clocks[c] : G.base) : G.clocks[c];
    const text = clockText(ms), lcd = el.lastElementChild;
    if (lcd.dataset.t !== text) { lcd.innerHTML = lcdSvg(text); lcd.dataset.t = text; el.setAttribute('aria-label', T('{color} clock {time}', { color: c === 'w' ? T('White') : T('Black'), time: text })); }
    const name = `${c === 'w' ? T('White') : T('Black')} · ${c === G.user ? T('You') : engineName()}`;
    if (el.firstElementChild.textContent !== name) el.firstElementChild.textContent = name;
    el.classList.toggle('active', !G.over && sideToMove() === c);
    el.classList.toggle('low', ms < 30000);
  }
}

const spentText = ms => (ms === null ? '' : ms < 60000 ? T('{n} s', { n: num(ms / 1000) }) : `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`);

function renderMoves() {
  const box = $('moves');
  if (!G.moves.length) { box.innerHTML = `<p class="empty">${T('No moves yet. The clock starts with the first move.')}</p>`; return; }
  const cell = i => {
    const m = G.moves[i];
    return `<button type="button" class="mv${i + 1 === G.view ? ' current' : ''}" data-ply="${i + 1}"><b>${m.san}</b>${m.cls ? badgeIcon(m.cls) : ''}<small>${spentText(m.spent)}</small></button>`;
  };
  const startNo = +G.startFen.split(' ')[5], blackFirst = turnOf(G.startFen) === 'b';
  let html = '', i = 0, no = startNo;
  if (blackFirst) { html += `<div class="mv-row"><span>${no++}.</span><button type="button" class="mv" disabled>…</button>${cell(0)}</div>`; i = 1; }
  for (; i < G.moves.length; i += 2) html += `<div class="mv-row"><span>${no++}.</span>${cell(i)}${G.moves[i + 1] ? cell(i + 1) : ''}</div>`;
  const hadFocus = box.contains(document.activeElement);
  box.innerHTML = html;
  const cur = box.querySelector('.current');
  if (hadFocus) (cur || box).focus({ preventScroll: true });
  if (cur) {
    const r = cur.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.bottom > b.bottom - 4) box.scrollTop += r.bottom - b.bottom + 6;
    else if (r.top < b.top + 4) box.scrollTop -= b.top - r.top + 6;
  } else box.scrollTop = 0;
}

function openingAt(ply) {
  for (let i = ply; i >= 0; i--) {
    const hit = window.ECO?.[G.pos[i].fen.split(' ').slice(0, 2).join(' ')];
    if (hit) return { code: hit.slice(0, 3), name: hit.slice(4) };
  }
  return null;
}
function renderOpening() {
  const o = openingAt(G.view);
  $('ecoCode').textContent = o ? o.code : '–';
  $('ecoName').textContent = o ? o.name : G.startFen === START_FEN ? T('Starting position') : T('Custom position');
}

function renderControls() {
  const n = G.moves.length;
  $('navFirst').disabled = $('navPrev').disabled = G.view === 0;
  $('navNext').disabled = $('navLast').disabled = live();
  $('btnContinue').disabled = live() && G.over?.result !== '*';
  $('btnUndo').disabled = undoTarget() < 0;
  $('btnForce').disabled = !!G.over || sideToMove() === G.user;
  $('btnResign').disabled = n === 0;
  $('btnForce').hidden = $('btnResign').hidden = !!G.over;
  $('btnSummary').hidden = !G.over;
  $('btnSave').disabled = n < 2;
  $('btnPgnSave').disabled = $('btnPgnCopy').disabled = n === 0;
  renderSettings();
  Net.render();
}

const resultText = r => (r === '*' ? '' : `${r.replace('1/2-1/2', '½-½')} · `);
function renderStatus() {
  let t;
  if (G.over) {
    const done = G.pos.filter(p => p.ev?.done).length;
    t = `${resultText(G.over.result)}${T(G.over.reason)}${done < G.pos.length ? ` · ${T('Analysing {done}/{all}', { done, all: G.pos.length })}` : ''}`;
  }
  else if (!live()) t = T('You are viewing an earlier position');
  else if (Net.statusText()) t = Net.statusText();
  else if (sideToMove() === G.user) t = G.chess.inCheck() ? T('Check! Your move') : T('Your move');
  else t = premove ? T('Premove set, your opponent is thinking') : T('Your opponent is thinking, you can premove');
  if ($('status').textContent !== t) $('status').textContent = t;
}

function renderEval() {
  let ev = null;
  for (let i = G.view; i >= 0 && !ev; i--) ev = G.pos[i].ev;
  const w = ev ? winPct(ev) : 50;
  $('evalFill').style.transform = `scaleX(${(ev?.winner || ev?.mate !== undefined ? w : clamp(w, 3, 97)) / 100})`;
  const text = ev ? evalText(ev) : '0.00';
  const whiteSide = w >= 50;
  $('evalWhite').textContent = whiteSide ? text : '';
  $('evalBlack').textContent = whiteSide ? '' : text;
  $('evalbar').setAttribute('aria-label', T("Evaluation (from White's side): {score}", { score: text }));
  $('evalbar').title = ev?.cp !== undefined ? T('{n} centipawns, depth {depth}', { n: ev.cp, depth: ev.depth }) : text;
  $('anDepth').textContent = ev?.depth ? T('{score} · depth {depth}', { score: text, depth: ev.depth }) : '';
}

function renderAnalysis(moves = true) {
  if (moves) renderMoves();
  renderEval();
  renderOverlay();
  $('accuracy').textContent = pct(accuracy(G.user));
  $('anElo').textContent = G.over ? eloText(performanceElo(G.user)) : '';
  const m = annotatedMove();
  const best = $('anBest');
  if (Net.hidden()) { $('anMove').textContent = T('Analysis opens when the game ends.'); best.textContent = ''; return; }
  if (!m) { $('anMove').textContent = T('Your move is rated here.'); best.textContent = ''; return; }
  const k = G.moves.indexOf(m), before = G.pos[k];
  if (!m.cls) { $('anMove').textContent = T('Rating {move}', { move: m.san }); best.textContent = ''; return; }
  $('anMove').innerHTML = `<span style="color:${CLASSES[m.cls].color}">${T(CLASSES[m.cls].label)}</span> ${m.san}`;
  best.textContent = m.uci === m.best || m.cls === 'best'
    ? (m.color === G.user ? T('You played the best move.') : T('Your opponent played the best move.'))
    : before.ev.lines[0] ? T('Best line: {line}', { line: pvToSan(before.fen, before.ev.lines[0].pv) }) : '';
}

function renderSettings() {
  document.querySelectorAll('.level').forEach((b, i) => b.setAttribute('aria-checked', i === settings.level));
  const lv = LEVELS[settings.level];
  $('levelInfo').textContent = `Skill ${lv.skill} · ${lv.elo} Elo${lv.title ? ' · ' + T(lv.title) : ''}`;
  document.querySelectorAll('#colors button').forEach(b => b.setAttribute('aria-checked', b.dataset.color === settings.color));
  document.querySelectorAll('#times .chip').forEach(b => b.setAttribute('aria-checked', !settings.custom && b.dataset.tc === settings.tc));
  $('btnCustom').setAttribute('aria-checked', settings.custom);
  document.querySelectorAll('#boardThemes .swatch').forEach(b => b.setAttribute('aria-checked', b.dataset.v === settings.board));
  document.querySelectorAll('#pieceThemes .swatch').forEach(b => b.setAttribute('aria-checked', b.dataset.v === settings.pieces));
  document.body.dataset.board = settings.board;
  const pending = settings.level !== G.level || settings.tc !== G.tc || settings.color !== G.user;
  $('pendingNote').hidden = !pending;
  $('btnNew').classList.toggle('attention', pending);
}

let toastTimer;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

// ============================================================ Tahta girdisi
const canPremove = () => live() && !G.over && sideToMove() !== G.user;
const canMove = () => live() && !G.over && sideToMove() === G.user;

function targets(from) {
  if (canMove()) return new Set(G.chess.moves({ square: from, verbose: true }).map(m => m.to));
  return canPremove() ? premoveTargets(from) : new Set();
}

/** Ön hamlede konum değişeceği için yalnızca taşın hareket geometrisine bakılır. */
function premoveTargets(from) {
  const p = G.chess.get(from), out = new Set();
  if (!p) return out;
  const f = FILES.indexOf(from[0]), r = +from[1];
  for (let tf = 0; tf < 8; tf++) for (let tr = 1; tr <= 8; tr++) {
    const dx = Math.abs(tf - f), dy = Math.abs(tr - r);
    if (!dx && !dy) continue;
    const line = !dx || !dy, diag = dx === dy;
    const fwd = (tr - r) * (p.color === 'w' ? 1 : -1), home = p.color === 'w' ? 2 : 7;
    const backRank = p.color === 'w' ? 1 : 8;
    const ok = {
      n: dx * dy === 2, b: diag, r: line, q: line || diag,
      k: Math.max(dx, dy) === 1 || (r === backRank && f === 4 && !dy && dx === 2),
      p: (fwd === 1 && dx <= 1) || (fwd === 2 && !dx && r === home),
    }[p.type];
    if (ok) out.add(FILES[tf] + tr);
  }
  return out;
}

function squareAt(e) {
  const b = $('board').getBoundingClientRect();
  const x = Math.floor((e.clientX - b.left) / b.width * 8), y = Math.floor((e.clientY - b.top) / b.height * 8);
  if (x < 0 || y < 0 || x > 7 || y > 7) return null;
  return flipped ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);
}

/** Oyuncunun hamle isteği: sırası geldiyse oynar, değilse ön hamle olarak saklar. */
function requestMove(from, to, promotion, animate = true) {
  const p = G.chess.get(from);
  const lastRank = p?.type === 'p' && (to[1] === '8' || to[1] === '1');
  if (lastRank && !promotion) { openPromo(from, to, p.color); return; }
  selected = null;
  if (canMove()) { premove = null; if (!applyMove({ from, to, promotion }, animate)) render(false); }
  else if (canPremove()) { premove = { from, to, promotion }; render(false); }
}

function onPointerDown(e) {
  if (promo || e.target.closest('.promo')) return;
  const sq = squareAt(e);
  if (e.button === 2) {
    if (!sq || drag) return;
    markDrag = { from: sq, to: sq, id: e.pointerId, color: e.shiftKey ? '#2faa3f' : e.ctrlKey ? '#dc3a2e' : e.altKey ? '#3b8fe0' : '#f59e1b' };
    try { $('board').setPointerCapture(e.pointerId); } catch { /* sentetik olaylar */ }
    return;
  }
  if (e.button !== 0) return;
  if (marks.size) { marks.clear(); renderOverlay(); }
  if (!sq || G.over) return;
  if (!live()) { toast(T('You are at an earlier position. Go to the last move or continue from here.')); return; }
  e.preventDefault();
  if (selected && selected !== sq && targets(selected).has(sq)) {
    // Ön hamlede kendi taşının üstüne tıklamak yeniden seçim sayılır
    const own = G.chess.get(sq)?.color === G.user;
    if (!(own && canPremove())) { requestMove(selected, sq); return; }
  }
  premove = null;
  const piece = G.chess.get(sq);
  if (piece?.color !== G.user) { selected = null; renderSquares(); renderStatus(); return; }
  const wasSelected = selected === sq;
  selected = sq;
  drag = { sq, el: pieceEls.get(sq).el, x: e.clientX, y: e.clientY, moved: false, wasSelected, over: null, id: e.pointerId };
  try { $('board').setPointerCapture(e.pointerId); } catch { /* sentetik olaylar */ }
  renderSquares();
  renderStatus();
}

function onPointerMove(e) {
  if (markDrag && e.pointerId === markDrag.id) {
    const to = squareAt(e);
    if (to !== markDrag.to) { markDrag.to = to; renderOverlay(); }
    return;
  }
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
  if (!drag.moved) { drag.moved = true; drag.el.classList.add('drag'); $('board').classList.add('grabbing'); }
  const b = $('board').getBoundingClientRect(), s = b.width / 8;
  drag.el.style.transform = `translate(${e.clientX - b.left - s / 2}px, ${e.clientY - b.top - s / 2}px)`;
  const over = squareAt(e);
  if (over !== drag.over) { drag.over = over; renderSquares(); }
}

function onPointerUp(e) {
  if (markDrag && e.pointerId === markDrag.id) {
    const { from, color } = markDrag, to = squareAt(e);
    markDrag = null;
    if (to === from && (premove || selected)) { premove = selected = null; render(false); return; }
    if (to) {
      // Aynı işareti aynı renkle yeniden çizmek siler
      const key = to === from ? from : from + to;
      if (marks.get(key) === color) marks.delete(key); else marks.set(key, color);
    }
    renderOverlay();
    return;
  }
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag, to = squareAt(e);
  cancelDrag(false);
  if (d.moved && to && to !== d.sq && targets(d.sq).has(to)) {
    requestMove(d.sq, to, undefined, false);
    if (canPremove() || promo) place(d.el, d.sq);      // ön hamlede taş yerinde bekler
    return;
  }
  place(d.el, d.sq);
  if (!d.moved && d.wasSelected) selected = null;
  renderSquares();
}

function cancelDrag(restore = true) {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.el.classList.remove('drag');
  d.el.classList.add('instant');
  $('board').classList.remove('grabbing');
  if (restore) place(d.el, d.sq);
}

// ------------------------------------------------------------ Piyon terfisi
function openPromo(from, to, color) {
  promo = { from, to, color };
  const [x, y] = xy(to), dir = y === 0 ? 1 : -1;
  $('promo').innerHTML = [['q', T('Queen')], ['r', T('Rook')], ['b', T('Bishop')], ['n', T('Knight')]].map(([t, name], i) =>
    `<button type="button" data-p="${t}" aria-label="${name}" title="${name}" style="left:${x * 12.5}%;top:${(y + dir * i) * 12.5}%"><img src="${pieceSrc(color + t.toUpperCase())}" alt=""></button>`).join('');
  $('promo').hidden = false;
  $('promo').querySelector('button').focus({ preventScroll: true });
}
function closePromo() { promo = null; $('promo').hidden = true; }

// ============================================================ Gezinme
function goTo(ply) {
  ply = clamp(ply, 0, G.moves.length);
  if (ply === G.view) return;
  G.view = ply;
  selected = null;
  closePromo();
  cancelDrag();
  render(true);
  analyse();
}

// ============================================================ PGN
function pgnClock(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function buildPgn() {
  const d = G.date, two = n => String(n).padStart(2, '0');
  const lv = LEVELS[G.level], o = openingAt(G.moves.length), result = G.over?.result || '*';
  const engine = `Stockfish Level ${G.level + 1}`, nm = c => G.names?.[c] || (c === G.user ? 'Player' : engine);
  const tags = [
    ['Event', 'FIDE Tournament Simulator'], ['Site', location.protocol === 'file:' ? '?' : location.origin + location.pathname],
    ['Date', `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}`], ['Round', '-'],
    ['White', nm('w')], ['Black', nm('b')], ['Result', result],
    ...(G.names ? [] : [[G.user === 'w' ? 'BlackElo' : 'WhiteElo', lv.elo]]),
    ['TimeControl', G.inc ? `${G.base / 1000}+${G.inc / 1000}` : `${G.base / 1000}`],
  ];
  if (o) tags.push(['ECO', o.code], ['Opening', o.name]);
  else tags.push(['ECO', '?']);
  if (G.startFen !== START_FEN) tags.push(['SetUp', '1'], ['FEN', G.startFen]);
  tags.push(['Termination', G.over ? G.over.termination : 'unterminated']);

  const tokens = [];
  let no = +G.startFen.split(' ')[5];
  G.moves.forEach((m, i) => {
    if (m.color === 'w') tokens.push(`${no}.`);
    else tokens.push(`${no}...`);
    if (m.color === 'b') no++;
    tokens.push(m.san);
    if (m.cls && CLASSES[m.cls].nag) tokens.push(`$${CLASSES[m.cls].nag}`);
    const parts = [], ev = G.pos[i + 1].ev;
    if (ev?.done && !ev.winner) parts.push(`[%eval ${ev.mate !== undefined ? '#' + ev.mate : (ev.cp / 100).toFixed(2)}]`);
    if (m.spent !== null) parts.push(`[%clk ${pgnClock(m.clocks[m.color])}]`, `[%emt ${pgnClock(Math.round(m.spent / 1000) * 1000)}]`);
    if (['inaccuracy', 'mistake', 'blunder'].includes(m.cls) && m.best) {
      parts.push(`Best: ${new Chess(G.pos[i].fen).move(splitUci(m.best)).san}`);
    }
    if (parts.length) tokens.push(`{${parts.join(' ')}}`);
  });
  tokens.push(result);

  let text = '', line = '';
  for (const t of tokens) {
    if (line && line.length + t.length + 1 > 80) { text += line + '\n'; line = t; } else line += (line ? ' ' : '') + t;
  }
  const esc = v => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return tags.map(([k, v]) => `[${k} "${esc(v)}"]`).join('\n') + '\n\n' + text + line + '\n';
}

async function copyText(text, message) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    if (!ok) { toast(T('Could not copy. The browser blocked clipboard access.')); return; }
  }
  toast(message);
}

// ============================================================ FEN
function fenProblem(fen) {
  const v = validateFen(fen);
  if (!v.ok) return T('Invalid FEN: it needs 6 fields and a correct 8-row layout.');
  let c;
  try { c = new Chess(fen); } catch { return T('Invalid FEN.'); }
  const turn = c.turn(), enemyKing = c.findPiece({ type: 'k', color: other(turn) })[0];
  if (c.isAttacked(enemyKing, turn)) return T('Illegal position: the side not to move is in check.');
  for (const col of ['w', 'b']) {
    const n = c.board().flat().filter(p => p?.color === col);
    if (n.length > 16 || n.filter(p => p.type === 'p').length > 8) return T('Illegal position: one side has too many pieces.');
  }
  if (c.isCheckmate() || c.isStalemate() || c.isDraw()) return T('The game is already over in this position.');
  return null;
}
function loadFen() {
  if (Net.blocks()) return;
  let fen = $('fenInput').value.trim().replace(/\s+/g, ' ');
  // Sık yapılan eksiklik: hamle sayaçları olmadan yapıştırılan FEN
  const parts = fen.split(' ');
  if (parts.length >= 1 && parts.length < 6 && parts[0].includes('/')) fen = [...parts, ...['w', '-', '-', '0', '1'].slice(parts.length - 1)].join(' ');
  const problem = fen ? fenProblem(fen) : T('Paste a FEN string first.');
  $('fenError').hidden = !problem;
  $('fenError').textContent = problem || '';
  if (problem) return;
  newGame({ fen });
  toast(T('Position loaded.'));
}

// ============================================================ Oyun sonu penceresi
function openGameOver() { fillGameOver(); $('gameOver').showModal(); }
function fillGameOver() {
  if (!G.over) return;
  const { result, reason } = G.over;
  const draw = result === '1/2-1/2', userWon = result === (G.user === 'w' ? '1-0' : '0-1');
  $('goTitle').textContent = result === '*' ? T('Game summary') : draw ? T('Draw') : userWon ? T('You won') : T('You lost');
  $('goReason').textContent = resultText(result) + T(reason);
  $('goEloUser').textContent = eloText(performanceElo(G.user));
  $('goEloEngine').textContent = eloText(performanceElo(other(G.user)));
  $('goAccUser').textContent = pct(accuracy(G.user));
  $('goAccEngine').textContent = pct(accuracy(other(G.user)));
  $('goEngineName').textContent = engineName();
  Net.fillRematch();
  const mine = G.moves.filter(m => m.color === G.user);
  $('goCounts').innerHTML = Object.keys(CLASSES).map(k =>
    `<li>${badgeIcon(k)}${T(CLASSES[k].label)}<b>${mine.filter(m => m.cls === k).length}</b></li>`).join('');
}

// ============================================================ Kayıtlı maçlar (tarayıcıda saklanır)
const GAMES_KEY = 'fide-sim-games';
function readGames() {
  try { const l = JSON.parse(localStorage.getItem(GAMES_KEY)); return Array.isArray(l) ? l : []; } catch { return []; }
}
function writeGames(list) {
  try { localStorage.setItem(GAMES_KEY, JSON.stringify(list)); return true; }
  catch { toast(T('Could not save the game. Browser storage is full or turned off.')); return false; }
}
/** Değerlendirmenin saklanacak özeti; ilk satırın devam yolu dışındakiler atılır. */
function packEval(ev) {
  if (!ev?.done) return null;
  return { ...ev, pv: undefined, lines: ev.lines.slice(0, 2).map((l, i) => ({ ...l, pv: i ? undefined : l.pv.slice(0, 6) })) };
}
function saveGame() {
  G.id ??= G.netId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const rec = {
    id: G.id, date: G.date.getTime(), user: G.user, level: G.level, tc: G.tc, startFen: G.startFen,
    names: G.names, over: G.over, clocks: G.clocks, opponent: engineName(),
    acc: accuracy(G.user), elo: performanceElo(G.user).elo || null,
    moves: G.moves.map(m => [m.uci, m.spent === null ? null : Math.round(m.spent), Math.round(m.clocks.w), Math.round(m.clocks.b)]),
    evals: G.pos.map(p => packEval(p.ev)),
  };
  const list = readGames(), i = list.findIndex(g => g.id === rec.id);
  if (i >= 0) list[i] = rec; else list.unshift(rec);
  return writeGames(list);
}

/** Kayıttan ya da PGN'den gelen maçı inceleme için açar; eksik analiz arka planda tamamlanır. */
function openRecord(rec) {
  if (Net.blocks()) return;
  if (!G.over && G.moves.length > 1) saveGame();       // süren maç kaybolmasın
  $('games').close();
  newGame({ level: LEVELS[rec.level] ? rec.level : settings.level, color: rec.user, tc: rec.tc, fen: rec.startFen, idle: true });
  rec.moves.forEach(([uci, spent, w, b], i) => {
    const m = G.chess.move(splitUci(uci));
    G.moves.push({
      san: m.san, uci, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured, promotion: m.promotion,
      spent, clocks: { w, b }, cls: null, loss: null, best: null,
    });
    G.pos.push({ fen: G.chess.fen(), ev: rec.evals?.[i + 1] || null });
  });
  G.pos[0].ev = rec.evals?.[0] || null;
  Object.assign(G, {
    id: rec.id, date: new Date(rec.date), names: rec.names, clocks: { ...rec.clocks }, view: G.moves.length,
    over: rec.over ? { ...rec.over, reason: textKey(rec.over.reason) } : { result: '*', reason: 'Unfinished game', termination: 'unterminated' }, summaryWhenDone: true,
  });
  G.moves.forEach((_, i) => classify(i));
  render(false);
  analyse();
}

function importPgn() {
  const fail = t => { $('pgnError').textContent = t; $('pgnError').hidden = !t; };
  if (Net.blocks()) return;
  const text = $('pgnInput').value.trim().split(/\n(?=\[Event )/)[0];
  if (!text) return fail(T('Paste a PGN or choose a file first.'));
  const c = new Chess();
  try { c.loadPgn(text); } catch { return fail(T('Could not read the PGN. Make sure you copied the whole text.')); }
  const hist = c.history({ verbose: true }), h = c.getHeaders();
  if (!hist.length) return fail(T('This PGN contains no moves.'));
  const startFen = hist[0].before;
  if (startFen !== START_FEN && fenProblem(startFen)) return fail(T('The PGN starts from an illegal position.'));
  fail('');

  const t = /^(\d+)(?:\+(\d+))?$/.exec(h.TimeControl || '');
  const known = t && +t[1] >= 60 && +t[1] % 60 === 0;
  const tc = known ? `${t[1] / 60}+${t[2] || 0}` : settings.tc;
  const [base, inc] = [tc.split('+')[0] * 60000, tc.split('+')[1] * 1000];
  const notes = new Map(c.getComments().map(x => [x.fen, x.comment || '']));
  const clocks = { w: base, b: base };
  const moves = hist.map(m => {
    const k = /\[%clk\s+(\d+):(\d+):([\d.]+)\]/.exec(notes.get(m.after) || '');
    let spent = null;
    if (k && known) {
      const left = (k[1] * 3600 + k[2] * 60 + +k[3]) * 1000;
      spent = Math.max(0, clocks[m.color] + inc - left);
      clocks[m.color] = left;
    }
    return [m.from + m.to + (m.promotion || ''), spent, clocks.w, clocks.b];
  });
  const result = ['1-0', '0-1', '1/2-1/2'].includes(h.Result) ? h.Result : '*';
  const name = v => (v && v !== '?' ? v : null);
  const d = /^(\d{4})\.(\d\d)\.(\d\d)$/.exec(h.Date || '');
  openRecord({
    id: null, date: d ? new Date(+d[1], d[2] - 1, +d[3]).getTime() : Date.now(),
    user: document.querySelector('input[name="pgnColor"]:checked').value, level: settings.level, tc, startFen, moves, clocks,
    names: { w: name(h.White) || T('White'), b: name(h.Black) || T('Black') },
    over: { result, reason: 'Game added from PGN', termination: 'normal' },
  });
  saveGame();
  $('pgnInput').value = '';
  toast(T('Game added, analysing.'));
}

function renderGames() {
  const list = readGames();
  $('gamesList').innerHTML = list.length ? list.map(g => {
    const r = g.over?.result, won = r === (g.user === 'w' ? '1-0' : '0-1');
    const res = !r || r === '*' ? T('Unfinished') : r === '1/2-1/2' ? T('Draw') : won ? T('You won') : T('You lost');
    const date = new Date(g.date).toLocaleDateString(langInfo().locale, { day: 'numeric', month: 'short', year: 'numeric' });
    return `<li data-id="${escHtml(g.id)}"><div class="g-main"><b>${res}</b> <span>${escHtml(g.opponent)}</span>
      <small>${date} · ${g.user === 'w' ? T('White') : T('Black')} · ${T('moves: {n}', { n: Math.ceil(g.moves.length / 2) })}</small></div>
      <div class="g-score"><b>${g.elo ? `~${g.elo} Elo` : '–'}</b><small>${pct(g.acc ?? null)}</small></div>
      <button class="btn" type="button" data-act="open">${T('Analyse')}</button>
      <button class="btn danger" type="button" data-act="del">${T('Delete')}</button></li>`;
  }).join('') : `<li class="empty">${T('No saved games yet. Finished games are saved here automatically.')}</li>`;
}

// ============================================================ Kurulum
function changeSetup(patch) {
  Object.assign(settings, patch);
  saveSettings();
  // Hamle yapılmadıysa seviye ve saat hemen uygulanır; başlamış oyun bozulmaz
  if (!G.net && !G.moves.length && sideToMove() === G.user && settings.color === G.user) newGame({ fen: G.startFen });
  else renderSettings();
}
function customTime() {
  const read = (id, lo, hi) => { const v = clamp(Math.round(+$(id).value) || lo, lo, hi); $(id).value = v; return v; };
  changeSetup({ custom: true, tc: `${read('customMin', 1, 180)}+${read('customInc', 0, 60)}` });
}

/** Metin içeren düğme listeleri; dil değişince yeniden kurulur. */
function buildLists() {
  $('levels').innerHTML = LEVELS.map((l, i) =>
    `<button type="button" class="level" role="radio" data-i="${i}" title="Skill ${l.skill} · ${l.elo} Elo${l.title ? ' · ' + T(l.title) : ''}"><b>${i + 1}</b><span>${l.elo}</span></button>`).join('');
  $('times').innerHTML = TIME_GROUPS.map(([name, list]) =>
    `<div class="time-row"><span>${T(name)}</span>${list.map(t => `<button type="button" role="radio" class="chip" data-tc="${t}">${t}</button>`).join('')}</div>`).join('');
  $('boardThemes').innerHTML = BOARDS.map(([v, name, l, d]) =>
    `<button type="button" role="radio" class="swatch" data-v="${v}" title="${T(name)}" aria-label="${T('Board: {name}', { name: T(name) })}" style="background:conic-gradient(${d} 25%,${l} 0 50%,${d} 0 75%,${l} 0)"></button>`).join('');
  $('pieceThemes').innerHTML = PIECE_SETS.map(([v, name]) =>
    `<button type="button" role="radio" class="swatch" data-v="${v}" title="${T(name)}" aria-label="${T('Piece set: {name}', { name: T(name) })}"><img src="${pieceSrc('wN', v)}" alt=""></button>`).join('');
}
const fullscreenText = () => { $('btnFullscreen').textContent = document.fullscreenElement ? T('Exit Full Screen') : T('Full Screen'); };
function changeLang(code) {
  setLang(code);
  buildLists();
  Net.buildTimes();
  fullscreenText();
  if (!$('banner').hidden) showBanner(bannerKey);
  if (promo) openPromo(promo.from, promo.to, promo.color);
  document.querySelectorAll('.lcd').forEach(el => { delete el.dataset.t; });
  $('fenError').hidden = true;
  render(false);
}

function init() {
  buildLists();
  if (settings.custom) [$('customMin').value, $('customInc').value] = settings.tc.split('+');
  $('threatToggle').checked = settings.threat;
  $('bestToggle').checked = settings.bestArrow;

  const on = (id, fn, ev = 'click') => $(id).addEventListener(ev, fn);
  const pick = (id, sel, fn) => on(id, e => { const b = e.target.closest(sel); if (b) fn(b); });
  pick('levels', '.level', b => changeSetup({ level: +b.dataset.i }));
  pick('colors', 'button', b => changeSetup({ color: b.dataset.color }));
  pick('times', '.chip', b => changeSetup({ tc: b.dataset.tc, custom: false }));
  on('btnCustom', customTime);
  on('customMin', customTime, 'change');
  on('customInc', customTime, 'change');
  pick('boardThemes', '.swatch', b => { settings.board = b.dataset.v; saveSettings(); renderSettings(); });
  pick('pieceThemes', '.swatch', b => {
    settings.pieces = b.dataset.v;
    saveSettings();
    for (const p of pieceEls.values()) p.el.src = pieceSrc(p.code);
    if (promo) openPromo(promo.from, promo.to, promo.color);
    renderStrips();
    renderSettings();
  });
  $('langSelect').value = langInfo().code;
  on('langSelect', e => changeLang(e.target.value), 'change');
  on('btnNew', () => { if (!Net.blocks()) newGame(); });
  on('btnFenLoad', loadFen);
  on('btnFenCopy', () => copyText(G.pos[G.view].fen, T('FEN copied.')));

  on('navFirst', () => goTo(0));
  on('navPrev', () => goTo(G.view - 1));
  on('navNext', () => goTo(G.view + 1));
  on('navLast', () => goTo(G.moves.length));
  on('btnFlip', () => { flipped = !flipped; cancelDrag(); closePromo(); render(false); for (const [sq, p] of pieceEls) { p.el.classList.add('instant'); place(p.el, sq); } });
  pick('moves', '.mv[data-ply]', b => goTo(+b.dataset.ply));
  on('btnContinue', () => { if (!$('btnContinue').disabled) truncate(G.view); });
  on('btnUndo', () => { if (G.net) { Net.undo(); return; } const k = undoTarget(); if (k >= 0) truncate(k); });
  on('btnForce', () => gameEngine.hurry());
  on('btnResign', () => { if (G.net) Net.resign(); else if (!G.over && G.moves.length) finish(G.user === 'w' ? '0-1' : '1-0', 'Resignation'); });
  on('btnPgnCopy', () => copyText(buildPgn(), T('PGN copied.')));
  on('btnPgnSave', () => {
    const url = URL.createObjectURL(new Blob([buildPgn()], { type: 'application/x-chess-pgn' }));
    const a = document.createElement('a'), d = G.date, two = n => String(n).padStart(2, '0');
    a.href = url;
    a.download = `chess-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.pgn`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
  on('bestToggle', e => { settings.bestArrow = e.target.checked; saveSettings(); renderOverlay(); }, 'change');
  on('threatToggle', e => { settings.threat = e.target.checked; saveSettings(); renderOverlay(); analyse(); }, 'change');

  // Oyun sonu: "aynı ayarlar" biten oyunun ayarlarıdır
  const rematch = color => {
    Object.assign(settings, { level: G.level, tc: G.tc, color });
    settings.custom = !TIME_GROUPS.some(g => g[1].includes(G.tc));
    saveSettings();
    newGame({ fen: G.startFen });
  };
  on('goSame', () => { if (G.net) Net.rematch(); else rematch(G.user); });
  on('goSwap', () => rematch(other(G.user)));
  on('btnSummary', openGameOver);
  on('btnSave', () => { if (saveGame()) toast(T('Game saved. You can open it under "My Games".')); });
  on('btnGames', () => { renderGames(); $('games').showModal(); });
  on('gamesClose', () => $('games').close());
  on('pgnImport', importPgn);
  on('pgnFile', async e => { const f = e.target.files[0]; if (f) $('pgnInput').value = await f.text(); e.target.value = ''; }, 'change');
  pick('gamesList', 'button', b => {
    const id = b.closest('li').dataset.id;
    if (b.dataset.act === 'open') { const rec = readGames().find(g => g.id === id); if (rec) openRecord(rec); return; }
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = T('Delete for good?'); return; }
    if (G.id === id) G.id = null;
    writeGames(readGames().filter(g => g.id !== id));
    renderGames();
  });
  on('goReview', () => $('gameOver').close());

  const board = $('board');
  board.addEventListener('pointerdown', onPointerDown);
  board.addEventListener('pointermove', onPointerMove);
  board.addEventListener('pointerup', onPointerUp);
  board.addEventListener('pointercancel', () => { cancelDrag(); markDrag = null; renderSquares(); renderOverlay(); });
  board.addEventListener('contextmenu', e => e.preventDefault());
  $('promo').addEventListener('click', e => {
    const b = e.target.closest('button'), p = promo;
    closePromo();
    if (b && p) requestMove(p.from, p.to, b.dataset.p); else { selected = null; renderSquares(); }
  });

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]') || e.target.matches('input[type="number"], textarea')) return;
    const act = { ArrowLeft: () => goTo(G.view - 1), ArrowRight: () => goTo(G.view + 1), Home: () => goTo(0), End: () => goTo(G.moves.length) }[e.key];
    if (act) { e.preventDefault(); act(); }
    else if (e.key === 'Escape' && (promo || selected || premove)) { closePromo(); selected = premove = null; render(false); }
  });

  const fs = $('btnFullscreen');
  fs.addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { toast(T('The browser did not allow full screen.')); }
  });
  document.addEventListener('fullscreenchange', fullscreenText);

  newGame();
  setInterval(tick, 100);
  if (location.protocol === 'file:') engineFailed();
  Net.init();
}

init();

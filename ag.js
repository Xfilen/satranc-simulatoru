'use strict';
/* Aynı ağda iki kişilik maç. Sunucu tarafı: sunucu.py
 * app.js'ten önce yüklenir; app.js içindeki G, $, newGame, applyMove gibi adları çalışırken kullanır.
 * Saatin ve hamle sırasının doğrusu sunucudadır: sync() yerel oyunu sunucunun durumuna eşitler. */
const Net = (() => {
  const KEY = 'fide-sim-ag';
  const OFFERS = { berabere: '{name} offers a draw.', geri: '{name} wants to take back the last move.', rovans: '{name} wants a rematch.' };
  let server = null;        // sunucunun son bilgisi; sunucu.py ile açılmadıysa null
  let room = null;          // {kod, token, v, tur, state, sending}
  let lobbyTimer = 0, listHtml = '', bannerOn = false;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function api(path, body = {}) {
    let res, data;
    try {
      res = await fetch(`api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      data = await res.json();
    } catch { throw { status: 0, text: T('Could not reach the server.') }; }
    if (!res.ok) throw { status: res.status, text: T(data.hata), state: data.durum };
    return data;
  }
  const auth = extra => ({ kod: room.kod, token: room.token, tur: room.tur, ...extra });

  // Oturum deposu yenilemeyi, yerel depo kapatılıp yeniden açılan sekmeyi kurtarır
  const STORES = ['sessionStorage', 'localStorage'];
  function recall(s) { try { return JSON.parse(window[s].getItem(KEY) || '{}'); } catch { return {}; } }
  function remember(entry) {
    for (const s of STORES) try { window[s].setItem(KEY, JSON.stringify({ ...recall(s), ...entry })); } catch { /* depolama kapalı */ }
  }

  const live = () => !!G?.net && !G.over;
  /** Maçı kuran kişi canlı analizi kapattıysa değerlendirme maç bitince açılır. */
  const hidden = () => live() && !G.net.analysis;
  /** Süren ağ maçı yanlışlıkla silinmesin. */
  function blocks() {
    if (live()) toast(T('Finish the network game first, or leave it in the "Two Players" window.'));
    return live();
  }

  // ---------------------------------------------------------- Bağlantı
  function enter(token, state) {
    room = { kod: state.kod, token, v: -1, tur: 0, state: null, sending: null };
    remember({ kod: room.kod, token });
    sync(state);
    pollLoop(room);
  }

  async function pollLoop(r) {
    let fails = 0;
    while (room === r) {
      if (r.sending) await r.sending;
      if (room !== r) return;
      const s = r.state;
      try {
        const { durum } = await api('oda', auth({ v: s.v, rakip: s.rakip, rakipYok: s.rakipYok }));
        fails = 0;
        setBanner(false);
        if (room === r && !r.sending) sync(durum);
      } catch (e) {
        if (room !== r) return;
        if (e.status === 404) { roomGone(); return; }
        if (++fails > 1) setBanner(true);
        await sleep(Math.min(3000, 400 * fails));
      }
    }
  }
  function setBanner(on) {
    if (on === bannerOn) return;
    bannerOn = on;
    if (on) showBanner('Connection to the server lost, retrying. Check the computer running the server and the Wi-Fi connection.');
    else $('banner').hidden = true;
  }

  function forget() {
    // Başka sekmedeki oyuncunun kaydına dokunulmaz
    for (const s of STORES) if (recall(s).token === room.token) try { window[s].setItem(KEY, JSON.stringify({ ad: recall(s).ad })); } catch { /* önemsiz */ }
    room = null;
    setBanner(false);
    if (G) G.net = null;
    renderDialog();
  }
  function roomGone() {
    const wasLive = live();
    forget();
    if (wasLive) finish('*', 'The server closed, the game was not finished', 'abandoned');
    else if (G) render(false);
    analyse();
  }
  /** Odadan çıkar; süren maçta terk sayılır. Tahtadaki oyun incelemek için kalır. */
  function detach() {
    if (!room) return;
    const body = auth();
    forget();
    api('ayril', body).catch(() => {});
  }
  function leave() {
    if (live()) endGame(room.state.rakipYok ? { tip: 'yok', taraf: other(G.user) } : { tip: 'terk', taraf: G.user });
    detach();
    render(false);
    analyse();
  }

  // ---------------------------------------------------------- Eşitleme
  function startRound(s) {
    if (!G.net && !G.over && G.moves.length > 1) saveGame();      // bilgisayara karşı süren maç kaybolmasın
    newGame({ color: s.renk, tc: s.tc, idle: true, net: true });
    G.net = { analysis: s.analiz };
    G.names = s.adlar;
    G.date = new Date(s.baslangic);
    G.netId = `ag-${s.kod}-${s.tur}-${s.baslangic}-${s.renk}`;
    room.tur = s.tur;
    if ($('net').open) $('net').close();
    render(false);
  }

  function pushMove([uci, spent, w, b]) {
    const m = G.chess.move(splitUci(uci));
    G.moves.push({
      san: m.san, uci, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured, promotion: m.promotion,
      spent, clocks: { w, b }, cls: null, loss: null, best: null,
    });
    G.pos.push({ fen: G.chess.fen(), ev: null });
  }

  function sync(s) {
    if (!room || s.v < room.v) return;
    const before = room.state;
    room.v = s.v;
    room.state = s;
    if (s.durum === 'bekliyor') { renderDialog(); return; }
    if (s.tur !== room.tur || !G.net) startRound(s);
    notify(before, s);

    const list = s.hamleler;
    let same = 0;
    while (same < list.length && same < G.moves.length && G.moves[same].uci === list[same][0]) same++;
    if (same === G.moves.length && list.length === same + 1 && !G.over && sideToMove() !== G.user) {
      applyMove(splitUci(list[same][0]));                         // rakibin yeni hamlesi
    } else if (same < G.moves.length || same < list.length) {      // geri alma, reddedilen hamle ya da yeniden bağlanma
      while (G.moves.length > same) { G.chess.undo(); G.moves.pop(); G.pos.pop(); }
      list.slice(same).forEach(pushMove);
      G.over = null;
      G.view = G.moves.length;
      premove = selected = null;
      closePromo();
      cancelDrag();
      if ($('gameOver').open) $('gameOver').close();
      if (s.son?.tip === 'tahta') checkEnd();
      render(true);
    }

    const now = performance.now();
    list.forEach(([, spent, w, b], i) => { if (G.moves[i]) Object.assign(G.moves[i], { spent, clocks: { w, b } }); });
    if (G.moves.length === list.length) {                          // ön hamle az önce oynandıysa saati onun yanıtı düzeltir
      G.clocks = { ...s.saat };
      G.clockOn = s.isliyor && !G.over;
      G.lastTick = now;
    }
    if (s.son && !G.over) endGame(s.son);
    renderMoves();
    renderClocks();
    renderControls();
    renderStatus();
    if ($('gameOver').open) fillRematch();
    analyse();
  }

  function endGame({ tip, taraf }) {
    const loses = taraf === 'w' ? '0-1' : '1-0', mine = taraf === G.user;
    if (tip === 'sure') flagFall(taraf);
    else if (tip === 'anlasma') finish('1/2-1/2', 'Draw by agreement');
    else if (tip === 'terk') finish(loses, mine ? 'You resigned' : 'Your opponent resigned');
    else if (tip === 'yok') finish(loses, mine ? 'You lost the connection' : 'Your opponent did not return', 'abandoned');
    else checkEnd();
  }

  function notify(before, s) {
    const mineText = s.renk === 'w' ? T('You play White.') : T('You play Black.');
    if (!before && s.hamleler.length) { if (!s.son) toast(T('You are back in the game.')); return; }
    if (!before || before.durum === 'bekliyor') { toast(`${T('The game has started.')} ${mineText}`); return; }
    if (s.olay && s.olay.no !== before.olay?.no && s.olay.kim !== s.renk) toast(T('Your opponent declined the offer.'));
    if (s.tur !== before.tur) toast(`${T('The rematch has started.')} ${mineText}`);
    else if (s.hamleler.length < before.hamleler.length) toast(T('The move was taken back.'));
  }

  /** Yerelde oynanan hamleyi sunucuya iletir; bağlantı koparsa ulaşana kadar dener. */
  function sendMove() {
    const r = room, ply = G.moves.length - 1;
    const body = auth({ ply, uci: G.moves[ply].uci, bitti: !!G.over });
    const job = r.sending = (async () => {
      for (let fails = 1; room === r; fails++) {
        try { return (await api('hamle', body)).durum; }
        catch (e) {
          if (e.state) return e.state;                              // reddedildi: sunucunun durumuna dönülür
          if (e.status === 404) return null;                        // pollLoop odanın kapandığını bildirir
          if (fails > 1) setBanner(true);
          await sleep(Math.min(3000, 400 * fails));
        }
      }
      return null;
    })();
    job.then(state => { if (r.sending === job) r.sending = null; if (state && room === r) { setBanner(false); sync(state); } });
  }

  async function offer(tip, cevap) {
    if (!room) return;
    try { sync((await api('teklif', auth({ tip, cevap }))).durum); }
    catch (e) { if (e.state) sync(e.state); toast(e.text || T('Could not send the offer.')); }
  }
  async function resign() {
    try { sync((await api('terk', auth())).durum); } catch (e) { toast(e.text); }
  }

  // ---------------------------------------------------------- Ekran
  const offerOf = mine => { const t = room?.state?.teklif; return t && (t.kim === room.state.renk) === mine ? t.tip : null; };

  function renderNet() {
    const on = live(), theirs = G.net ? offerOf(false) : null, mine = G.net ? offerOf(true) : null;
    $('btnNet').classList.toggle('attention', !!G.net);
    $('btnUndo').textContent = on ? (mine === 'geri' ? T('Request Sent') : T('Ask to Take Back')) : T('Take Back Move');
    $('btnDraw').hidden = !on;
    $('btnDraw').textContent = mine === 'berabere' ? T('Offer Sent') : T('Offer Draw');
    $('btnResign').textContent = on && room.state.rakipYok ? T('Claim Win') : T('Resign');
    if (G.net) {
      $('btnUndo').disabled ||= !on || !!mine;
      $('btnDraw').disabled = !G.moves.length || !!mine;
      $('btnForce').hidden = true;
      if (on) $('btnContinue').disabled = true;
      $('pendingNote').hidden = true;
      $('btnNew').classList.remove('attention');
    }
    $('offerBar').hidden = !theirs;
    if (theirs) $('offerText').textContent = T(OFFERS[theirs], { name: engineName() });
  }

  function statusText() {
    if (!live()) return null;
    if (room.state.rakipYok) return T('Your opponent has been offline for a minute. You can wait or claim the win');
    if (!room.state.rakip) return T('Your opponent lost the connection, waiting for them to return');
    if (sideToMove() !== G.user && !premove) return T('Your opponent is to move, you can premove');
    return null;
  }

  function fillRematch() {
    $('goSwap').hidden = !!G.net;
    $('goSame').disabled = false;
    if (!G.net) { $('goSame').textContent = T('New Game, Same Settings'); return; }
    const s = room.state;
    $('goSame').disabled = s.ayrildi || offerOf(true) === 'rovans';
    $('goSame').textContent = s.ayrildi ? T('Opponent left') : offerOf(true) ? T('Rematch requested, waiting')
      : offerOf(false) ? T('Accept Rematch') : T('Ask for Rematch (Colours Switch)');
  }

  function renderDialog() {
    if (!$('net').open) return;
    const s = room?.state, view = !server ? 'none' : !room ? 'lobby' : s.durum === 'bekliyor' ? 'wait' : 'match';
    for (const v of ['none', 'lobby', 'wait', 'match']) $(`net-${v}`).hidden = v !== view;
    if (view === 'wait') {
      const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
      const urls = [...new Set([...(local ? [] : [location.origin]), ...server.adresler.map(a => `http://${a}:${server.port}`)])];
      $('netUrl').textContent = urls[0] || location.origin;
      $('netUrlAlt').textContent = urls.length > 1 ? T('If it does not open: {list}', { list: urls.slice(1).join(', ') }) : '';
    }
    if (view === 'match') {
      $('netMatch').textContent = `${s.adlar.w} (${T('White')}) – ${s.adlar.b} (${T('Black')}) · ${s.tc}`;
      $('netLeave').textContent = live() ? T('Resign and Leave') : T('Leave Game');
    }
    if (view === 'lobby') {
      const html = server.odalar.map(o => `<li><div class="g-main"><b>${escHtml(o.ad)}</b>
        <small>${o.tc} · ${o.renk === 'w' ? T('you play White') : T('you play Black')} · ${o.analiz ? T('live analysis on') : T('analysis after the game')}</small></div>
        <button class="btn primary" type="button" data-kod="${o.kod}">${T('Join')}</button></li>`).join('')
        || `<li class="empty">${T('No waiting games. Create one below, then join it here from the other device.')}</li>`;
      if (html !== listHtml) { $('netRooms').innerHTML = html; listHtml = html; }
    }
  }

  async function refresh() {
    if (location.protocol === 'file:' || location.hostname.endsWith('.github.io')) return;
    try { const info = await api('durum'); server = info.satranc ? info : null; }
    catch (e) { if (e.status || !server) server = null; }
  }
  async function open() {
    if (!$('net').open) $('net').showModal();
    renderDialog();
    clearInterval(lobbyTimer);
    lobbyTimer = setInterval(async () => {
      if (!$('net').open) { clearInterval(lobbyTimer); return; }
      if (!room) { await refresh(); renderDialog(); }
    }, 1500);
    if (!room) { await refresh(); renderDialog(); }
  }

  async function begin(path, body) {
    const ad = $('netName').value.trim();
    remember({ ad });
    try {
      const { token, durum } = await api(path, { ad: ad || T('Player'), ...body });
      if (room) detach();
      enter(token, durum);
      renderDialog();
    } catch (e) { toast(e.text || T('Could not connect.')); await refresh(); renderDialog(); }
  }

  /** Saat seçenekleri; dil değişince seçim korunarak yeniden kurulur. */
  function buildTimes() {
    const el = $('netTime'), old = el.value || settings.tc;
    el.innerHTML = TIME_GROUPS.map(([name, list]) =>
      `<optgroup label="${T(name)}">${list.map(t => `<option>${t}</option>`).join('')}</optgroup>`).join('');
    if (settings.custom) el.insertAdjacentHTML('beforeend', `<optgroup label="${T('Custom')}"><option>${settings.tc}</option></optgroup>`);
    el.value = old;
    if (!el.value) el.value = '10+0';
  }

  async function init() {
    const on = (id, fn) => $(id).addEventListener('click', fn);
    buildTimes();
    $('netName').value = recall('localStorage').ad || '';

    on('btnNet', open);
    on('netClose', () => $('net').close());
    on('netCreate', () => begin('kur', { tc: $('netTime').value, renk: $('netColor').value, analiz: $('netAnalysis').checked }));
    on('netRooms', e => { const b = e.target.closest('button'); if (b) begin('katil', { kod: b.dataset.kod }); });
    on('netCopy', () => copyText($('netUrl').textContent, T('Address copied.')));
    on('netCancel', () => detach());
    on('netLeave', () => { $('net').close(); leave(); });
    on('btnDraw', () => offer('berabere'));
    on('offerYes', () => offer(offerOf(false), true));
    on('offerNo', () => offer(offerOf(false), false));

    await refresh();
    if (!server) return;
    await resume(recall('sessionStorage'), false);                 // sayfa yenilendi
    if (room ? room.state.durum === 'bekliyor' : server.odalar.length) open();
    // Kapatılıp yeniden açılan sekme: sunucu eski bağlantının koptuğunu birkaç saniyede anlar
    for (let i = 0; i < 8 && !room && recall('localStorage').kod; i++) {
      if (!await resume(recall('localStorage'), true)) break;
      await sleep(2000);
    }
  }
  /** Yarım kalan maça döner. Oyuncu hâlâ başka sekmede bağlı görünüyorsa true (yeniden dene). */
  async function resume({ kod, token }, don) {
    if (!kod) return false;
    try {
      const { durum } = await api('oda', { kod, token, don });
      if (!room && (!don || durum.durum !== 'bitti')) enter(token, durum);
    } catch (e) { return e.status === 409; }
    return false;
  }

  return { init, buildTimes, live, hidden, blocks, detach, sendMove, resign, statusText, render: renderNet, fillRematch,
    undo: () => offer('geri'), rematch: () => offer('rovans', offerOf(false) ? true : undefined) };
})();

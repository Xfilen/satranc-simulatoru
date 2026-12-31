"""Satranç simülatörünün yerel ağ sunucusu (yalnız Python standart kütüphanesi).

Uygulamanın dosyalarını dağıtır ve aynı ağdaki iki oyuncunun hamlelerini, saatini ve tekliflerini taşır.
Kural denetimi oyuncuların tarayıcısındadır (chess.js); sunucu sırayı, saati ve maçın bitişini yönetir.

    python sunucu.py                 aynı ağdaki cihazlara açık
    python sunucu.py --yerel         yalnız bu bilgisayar
"""
import argparse
import json
import locale
import os
import random
import re
import secrets
import socket
import sys
import threading
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC_FILES = {'index.html', 'app.js', 'ag.js', 'lang.js', 'style.css'}
PUBLIC_DIRS = {'lib', 'pieces'}          # .git gibi klasörler ağa açılmaz

POLL_SECONDS = 8          # yeni bir şey yoksa bekleyen istek bu kadar tutulur
ONLINE_GRACE = 4          # iki istek arasında "bağlı" sayılma süresi
GONE_AFTER = 60           # bu kadar süre yoksa rakip galibiyeti alabilir
ROOM_TTL = 3 * 3600
MAX_ROOMS = 50

lock = threading.Condition()
rooms = {}
now = time.monotonic
other = {'w': 'b', 'b': 'w'}.get


class ApiError(Exception):
    def __init__(self, status, text, state=None):
        super().__init__(text)
        self.status, self.text, self.state = status, text, state


class Player:
    def __init__(self, name):
        self.name, self.token = name, secrets.token_urlsafe(16)
        self.seen, self.polls, self.left = now(), 0, False

    def online(self):
        return not self.left and (self.polls > 0 or now() - self.seen < ONLINE_GRACE)

    def gone(self):
        return self.left or (not self.polls and now() - self.seen >= GONE_AFTER)


class Room:
    def __init__(self, code, name, tc, color, analysis):
        self.code, self.tc, self.analysis = code, tc, analysis
        minutes, inc = map(int, tc.split('+'))
        self.base, self.inc = minutes * 60000, inc * 1000
        self.players = {color: Player(name)}
        self.v, self.round, self.event = 0, 0, None
        self.reset()

    def reset(self):
        self.round += 1
        self.started = int(time.time() * 1000)
        self.moves = []                       # [uci, harcanan ms, beyaz saat, siyah saat]
        self.clocks = {'w': self.base, 'b': self.base}
        self.turn_start = None                # saat ilk hamleden sonra işler
        self.end = self.offer = None
        self.v += 1

    @property
    def turn(self):
        return 'wb'[len(self.moves) % 2]

    def playing(self):
        return len(self.players) == 2 and not self.end

    def elapsed(self):
        return (now() - self.turn_start) * 1000 if self.turn_start is not None and self.playing() else 0

    def color_of(self, token):
        for color, p in self.players.items():
            if secrets.compare_digest(p.token, str(token)):
                return color
        raise ApiError(404, 'This game no longer exists.')

    def finish(self, kind, side=None):
        spent = self.elapsed()
        self.clocks[self.turn] = max(0, self.clocks[self.turn] - spent)
        self.turn_start = None
        self.end, self.offer = {'tip': kind, 'taraf': side}, None
        self.v += 1
        lock.notify_all()

    def check_flag(self):
        if self.playing() and self.elapsed() >= self.clocks[self.turn]:
            self.finish('sure', self.turn)

    def undo_target(self, color):
        """İsteyenin son hamlesinden önceki konum."""
        k = len(self.moves) - 1
        while k >= 0 and 'wb'[k % 2] != color:
            k -= 1
        return k

    def undo(self, k):
        del self.moves[k:]
        self.clocks = {'w': self.moves[-1][2], 'b': self.moves[-1][3]} if k else {'w': self.base, 'b': self.base}
        self.turn_start = now() if k else None

    def state(self, color):
        clocks = dict(self.clocks)
        clocks[self.turn] = max(0, clocks[self.turn] - self.elapsed())
        opp = self.players.get(other(color))
        return {
            'v': self.v, 'kod': self.code, 'tur': self.round, 'baslangic': self.started, 'tc': self.tc,
            'analiz': self.analysis, 'renk': color, 'adlar': {c: p.name for c, p in self.players.items()},
            'durum': 'bekliyor' if len(self.players) < 2 else 'bitti' if self.end else 'oynuyor',
            'hamleler': self.moves, 'saat': clocks, 'isliyor': self.turn_start is not None,
            'son': self.end, 'teklif': self.offer, 'olay': self.event,
            'rakip': bool(opp and opp.online()), 'rakipYok': bool(opp and opp.gone()), 'ayrildi': bool(opp and opp.left),
        }


# ------------------------------------------------------------ İstekler
def clean_name(value):
    name = re.sub(r'[\x00-\x1f\x7f]', '', str(value or '')).strip()[:20]
    return name or 'Player'


def sweep():
    for code, r in list(rooms.items()):
        idle = min((0 if p.polls else now() - p.seen) for p in r.players.values())
        if all(p.left for p in r.players.values()) or idle > (600 if len(r.players) < 2 else ROOM_TTL):
            del rooms[code]


def find(data):
    room = rooms.get(str(data.get('kod')))
    if not room:
        raise ApiError(404, 'This game no longer exists.')
    color = room.color_of(data.get('token', ''))
    room.players[color].seen = now()
    room.check_flag()
    return room, color


def api_info(data):
    sweep()
    waiting = [{'kod': r.code, 'ad': p.name, 'tc': r.tc, 'renk': other(c), 'analiz': r.analysis}
               for r in rooms.values() if len(r.players) == 1 for c, p in r.players.items() if p.online()]
    return {'satranc': True, 'adresler': addresses, 'port': port, 'odalar': waiting}


def api_create(data):
    sweep()
    if len(rooms) >= MAX_ROOMS:
        raise ApiError(429, 'There are too many open games.')
    tc = str(data.get('tc'))
    if not re.fullmatch(r'\d{1,3}\+\d{1,2}', tc) or not 1 <= int(tc.split('+')[0]) <= 180 or int(tc.split('+')[1]) > 60:
        raise ApiError(400, 'Invalid time control.')
    color = data.get('renk') if data.get('renk') in ('w', 'b') else random.choice('wb')
    code = next(c for c in iter(lambda: str(random.randint(1000, 9999)), None) if c not in rooms)
    room = rooms[code] = Room(code, clean_name(data.get('ad')), tc, color, bool(data.get('analiz')))
    return {'token': room.players[color].token, 'durum': room.state(color)}


def api_join(data):
    room = rooms.get(str(data.get('kod')))
    if not room or len(room.players) != 1:
        raise ApiError(404, 'This game can no longer be joined.')
    color = other(next(iter(room.players)))
    room.players[color] = Player(clean_name(data.get('ad')))
    room.started = int(time.time() * 1000)
    room.v += 1
    lock.notify_all()
    return {'token': room.players[color].token, 'durum': room.state(color)}


def api_poll(data):
    """Değişiklik olana kadar bekler (long polling)."""
    if data.get('don'):                    # kapanan sekmeden dönüş: aynı oyuncu başka sekmede açıksa verilmez
        held = rooms.get(str(data.get('kod')))
        if held and held.players[held.color_of(data.get('token', ''))].online():
            raise ApiError(409, 'This player is connected in another tab.')
    room, color = find(data)
    me, deadline = room.players[color], now() + POLL_SECONDS
    known = (data.get('v'), data.get('rakip'), data.get('rakipYok'))
    me.polls += 1
    try:
        while True:
            room.check_flag()
            color = room.color_of(me.token)        # rövanşta renkler beklerken değişebilir
            s = room.state(color)
            left = deadline - now()
            if (s['v'], s['rakip'], s['rakipYok']) != known or left <= 0 or me.left:
                return {'durum': s}
            wait = min(1, left)
            if room.turn_start is not None and room.playing():
                wait = min(wait, max(.005, (room.clocks[room.turn] - room.elapsed()) / 1000))
            lock.wait(wait)
    finally:
        me.polls -= 1
        me.seen = now()


def api_move(data):
    room, color = find(data)
    ply, uci = data.get('ply'), str(data.get('uci'))
    if data.get('tur') == room.round and isinstance(ply, int):
        if 0 <= ply < len(room.moves) and 'wb'[ply % 2] == color and room.moves[ply][0] == uci:
            return {'durum': room.state(color)}            # yanıtı kaybolmuş isteğin tekrarı
        if room.playing() and ply == len(room.moves) and room.turn == color and re.fullmatch(r'([a-h][1-8]){2}[qrbn]?', uci):
            spent = room.elapsed()
            if room.turn_start is not None:
                room.clocks[color] += room.inc - spent
            room.moves.append([uci, round(spent), round(room.clocks['w']), round(room.clocks['b'])])
            room.turn_start = now()
            if room.offer and (room.offer['tip'] != 'berabere' or room.offer['kim'] != color):
                room.offer = None                          # hamle yapmak teklifi geri çevirir
            room.v += 1
            if data.get('bitti'):
                room.finish('tahta')
            lock.notify_all()
            return {'durum': room.state(color)}
    raise ApiError(409, 'The move was not accepted.', room.state(color))


def api_offer(data):
    room, color = find(data)
    kind, answer, offer = data.get('tip'), data.get('cevap'), room.offer
    opp = room.players.get(other(color))
    allowed = opp and ((kind == 'rovans' and room.end and not opp.left)
                       or (kind == 'berabere' and room.playing() and room.moves)
                       or (kind == 'geri' and room.playing() and room.undo_target(color if answer is None else other(color)) >= 0))
    if not allowed or data.get('tur') != room.round:
        raise ApiError(409, 'This offer is not possible right now.', room.state(color))
    theirs = offer and offer['tip'] == kind and offer['kim'] != color
    if answer is False:
        if theirs:
            room.offer = None
            room.event = {'no': room.v + 1, 'tip': kind, 'kim': color}      # reddedildi
    elif theirs:                                                             # kabul (ya da karşılıklı teklif)
        if kind == 'berabere':
            room.finish('anlasma')
        elif kind == 'geri':
            room.undo(room.undo_target(other(color)))
            room.offer = None
        else:
            room.players = {other(c): p for c, p in room.players.items()}
            room.reset()
            color = other(color)
    elif answer is None:
        room.offer = {'tip': kind, 'kim': color}
    else:
        raise ApiError(409, 'The offer was withdrawn.', room.state(color))
    room.v += 1
    lock.notify_all()
    return {'durum': room.state(color)}


def api_resign(data):
    room, color = find(data)
    if room.playing():
        if room.players[other(color)].gone():
            room.finish('yok', other(color))
        else:
            room.finish('terk', color)
    return {'durum': room.state(color)}


def api_leave(data):
    room, color = find(data)
    if len(room.players) < 2:
        del rooms[room.code]
    else:
        api_resign(data)
        room.players[color].left = True
        room.offer = None
        room.v += 1
        sweep()
    lock.notify_all()
    return {}


API = {'durum': api_info, 'kur': api_create, 'katil': api_join, 'oda': api_poll, 'hamle': api_move,
       'teklif': api_offer, 'terk': api_resign, 'ayril': api_leave}


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 60
    # Windows kayıt defteri .js türünü bozabildiği için türler burada sabitlenir
    extensions_map = {'': 'application/octet-stream', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
                      '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        if self.path.split('?')[0] == '/':
            self.path = '/index.html'
        parts = os.path.relpath(self.translate_path(self.path), ROOT).split(os.sep)
        ok = parts[0] in PUBLIC_FILES if len(parts) == 1 else parts[0] in PUBLIC_DIRS
        if not ok or not os.path.isfile(os.path.join(ROOT, *parts)):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def do_POST(self):
        length = int(self.headers.get('Content-Length') or 0)
        # JSON şartı, başka sitelerin bu sunucuya gizlice istek göndermesini engeller
        if not 0 < length <= 4096 or 'application/json' not in self.headers.get('Content-Type', ''):
            self.close_connection = True
            return self.reply(400, {'hata': 'Invalid request.'})
        try:
            data = json.loads(self.rfile.read(length))
            action = API.get(self.path.removeprefix('/api/'))
            if not action or not isinstance(data, dict):
                return self.reply(404, {'hata': 'Unknown request.'})
            with lock:
                body = action(data)
            self.reply(200, body)
        except ApiError as e:
            self.reply(e.status, {'hata': e.text, 'durum': e.state})
        except ValueError:
            self.reply(400, {'hata': 'Invalid request.'})

    def reply(self, status, body):
        raw = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # Windows'ta bu seçenek iki programın aynı kapıyı paylaşmasına yol açar
    allow_reuse_address = os.name != 'nt'

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def lan_addresses():
    """Bu bilgisayarın yerel ağ adresleri; internete çıkan bağlantınınki başta."""
    found = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('192.0.2.1', 9))          # paket gönderilmez, yalnız yol seçilir
            found.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        found += socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        pass
    private = re.compile(r'(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.')
    return [a for a in dict.fromkeys(found) if private.match(a)]


def main():
    global addresses, port
    ap = argparse.ArgumentParser(description='Satranç simülatörü yerel ağ sunucusu')
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--yerel', action='store_true', help='yalnız bu bilgisayardan erişilsin')
    ap.add_argument('--tarayicisiz', action='store_true', help='tarayıcıyı kendiliğinden açma')
    args = ap.parse_args()
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')

    server = None
    for port in range(args.port, args.port + 10):
        try:
            server = Server(('127.0.0.1' if args.yerel else '0.0.0.0', port), Handler)
            break
        except OSError:
            continue
    if not server:
        sys.exit(say('busy').format(args.port, port))
    addresses = [] if args.yerel else lan_addresses()

    print(f'\n  {say("running")}\n')
    print(f'  {say("here"):<25}http://localhost:{port}')
    if addresses:
        print(f'  {say("there"):<25}http://{addresses[0]}:{port}')
        for a in addresses[1:]:
            print(f'  {say("else"):<25}http://{a}:{port}')
        print(f'\n  {say("wifi")}')
        print(f'  {say("firewall")}')
    print(f'\n  {say("close")}\n', flush=True)
    if not args.tarayicisiz:
        threading.Timer(.5, webbrowser.open, [f'http://localhost:{port}']).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


# Pencere metinleri bilgisayarın dilindedir: İngilizce, Almanca, Türkçe
CONSOLE = {
    'running': ('Chess server is running.', 'Der Schachserver läuft.', 'Satranç sunucusu çalışıyor.'),
    'here': ('On this computer:', 'Auf diesem Computer:', 'Bu bilgisayarda:'),
    'there': ('On the other device:', 'Auf dem anderen Gerät:', 'Diğer cihazda:'),
    'else': ('if it does not open:', 'falls nicht erreichbar:', 'açılmazsa:'),
    'wifi': ('The other phone or computer must be on the same Wi-Fi network.',
             'Das andere Smartphone oder der andere Computer muss im selben WLAN sein.',
             'Diğer telefon ya da bilgisayar aynı Wi-Fi ağında olmalı.'),
    'firewall': ('If Windows Firewall asks, allow access for "Private networks".',
                 'Falls die Windows-Firewall nachfragt, erlauben Sie „Private Netzwerke“.',
                 'Windows güvenlik duvarı sorarsa "Özel ağlar" için izin verin.'),
    'close': ('Close this window to stop the server.', 'Zum Beenden dieses Fenster schließen.', 'Kapatmak için bu pencereyi kapatın.'),
    'busy': ('All ports from {}-{} are in use.', 'Alle Ports von {}-{} sind belegt.', '{}-{} arasındaki kapıların hepsi dolu.'),
}


def say(key):
    code = (locale.getlocale()[0] or os.environ.get('LANG') or '')[:2].lower()      # tr_TR, Turkish_Türkiye, de_DE, German_Germany
    return CONSOLE[key][{'de': 1, 'ge': 1, 'tr': 2, 'tu': 2}.get(code, 0)]


addresses, port = [], 8000
if __name__ == '__main__':
    main()

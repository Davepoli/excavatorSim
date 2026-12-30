"""Serve Blackpine Creek and its per-user SQLite saves on the loopback interface."""

import argparse
from base64 import b64decode
from contextlib import closing
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time


ROOT = Path(__file__).resolve().parent
LIMIT = 32 * 1024 * 1024
MARKER = b'<meta name="blackpine-storage" content="sqlite">'


def default_database():
    if sys.platform == 'darwin':
        folder = Path.home() / 'Library' / 'Application Support' / 'Blackpine Creek'
    elif os.name == 'nt':
        base = os.environ.get('LOCALAPPDATA') or Path.home() / 'AppData' / 'Local'
        folder = Path(base) / 'Blackpine Creek'
    else:
        base = os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share'
        folder = Path(base) / 'blackpine-creek'
    return folder / 'saves.sqlite'


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def snapshot(raw):
    payload = json.loads(raw.decode('utf-8'))
    if not isinstance(payload, dict):
        raise ValueError
    meta, data = payload.get('meta'), payload.get('data')
    if not isinstance(meta, dict) or not isinstance(data, dict):
        raise ValueError
    name = meta.get('name')
    if not isinstance(name, str) or not name.strip():
        raise ValueError
    version, arrays = data.get('version', 1), data.get('arrays')
    if (type(version) is not int or version < 1
            or not isinstance(arrays, list) or len(arrays) != 7
            or not all(isinstance(a, dict) for a in arrays)
            or not isinstance(data.get('machine'), dict)
            or not isinstance(data.get('eco'), dict)):
        raise ValueError
    # Validate the seven terrain grids before replacing a working save.
    # Older maps use 181 samples across instead of 209.
    size = None
    for grid in arrays:
        encoded = grid.get('base64')
        if grid.get('$array') != 'Float32Array' or not isinstance(encoded, str):
            raise ValueError
        length = len(b64decode(encoded, validate=True))
        if length not in (4 * 181**2, 4 * 209**2) or (size and length != size):
            raise ValueError
        size = length
    meta.pop('id', None)
    catalogue = encode(meta)
    if len(catalogue.encode('utf-8')) > 512 * 1024:
        raise ValueError
    return catalogue, encode(data)


def game_page():
    # Version transitive imports as well as the entry point. Reloading game.js
    # alone can leave a cached woodTools.js with an incompatible save API.
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    before, tag, tail = html.partition('<script type="importmap">')
    config, end, after = tail.partition('</script>')
    imports = json.loads(config)
    for path in ROOT.glob('*.js'):
        if re.fullmatch(r'[A-Za-z0-9_-]+[.]js', path.name):
            name = './' + path.name
            imports['imports'][name] = f'{name}?v={path.stat().st_mtime_ns}'
    entry = imports['imports']['./game.js']
    css = (ROOT / 'style.css').stat().st_mtime_ns
    before = before.replace('href="style.css"', f'href="style.css?v={css}"')
    after = after.replace('src="game.js"', f'src="{entry}"')
    return (before + tag + encode(imports) + end + after).encode('utf-8')


class Handler(SimpleHTTPRequestHandler):
    timeout = 30

    def send_head(self):
        target = Path(self.translate_path(self.path)).resolve()
        db = self.server.database
        # A custom database may live inside the web root. Exclude its
        # journals and aliases as well, including on case-insensitive disks.
        if target.is_dir():
            for name in ('index.html', 'index.htm'):
                if (target / name).is_file():
                    target = (target / name).resolve()
                    break
        if ((target != ROOT and ROOT not in target.parents)
                or str(target).casefold().startswith(str(db).casefold() + '-')
                or (target.is_file() and target.samefile(db))):
            self.send_error(404)
            return None
        if self.path.partition('?')[0] in ('/', '/index.html'):
            html = game_page().replace(b'<head>', b'<head>\n' + MARKER, 1)
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(html)))
            self.end_headers()
            return io.BytesIO(html)
        return super().send_head()

    def reply(self, status, value):
        # A stored valley is already JSON. Do not parse its simulation grids.
        raw = (value if isinstance(value, str) else encode(value)).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(raw)

    def route(self):
        port = self.server.server_port
        host = self.headers.get('Host')
        if (host not in (f'127.0.0.1:{port}', f'localhost:{port}')
                or len(self.headers.get_all('Host')) != 1
                or self.headers.get_all('Origin') not in (None, ['http://' + host])):
            return self.reply(403, {'error': 'Local requests only'})
        path = self.path.partition('?')[0]
        if not path.startswith('/api/'):
            if self.command == 'GET':
                return super().do_GET()
            if self.command == 'HEAD':
                return super().do_HEAD()
            return self.send_error(405)
        if self.headers.get_all('X-Blackpine') != ['1']:
            return self.reply(403, {'error': 'Missing game header'})
        match = re.fullmatch(r'/api/saves(?:/([1-9][0-9]{0,18}))?', path)
        if not match or int(match[1] or 0) > 2**63 - 1:
            return self.reply(404, {'error': 'Unknown endpoint'})
        try:
            with closing(sqlite3.connect(self.server.database)) as db:
                self.saves(db, match[1])
        except (ValueError, RecursionError):
            self.reply(400, {'error': 'Invalid save'})
        except sqlite3.Error:
            self.reply(500, {'error': 'Could not access local saves'})

    do_GET = do_HEAD = do_POST = do_DELETE = do_OPTIONS = do_PUT = do_PATCH = route

    def saves(self, db, key):
        if self.command == 'GET':
            if key is None:
                rows = db.execute('SELECT id, meta FROM saves ORDER BY updated DESC, id DESC')
                return self.reply(200, [dict(json.loads(meta), id=f'db:{i}') for i, meta in rows])
            row = db.execute('SELECT data FROM saves WHERE id = ?', (key,)).fetchone()
            if row:
                return self.reply(200, row[0])
        elif (self.command == 'POST' and key is None) or (self.command == 'PUT' and key):
            lengths = self.headers.get_all('Content-Length', [])
            if len(lengths) != 1 or not lengths[0].isdigit() or 'Transfer-Encoding' in self.headers:
                return self.reply(400, {'error': 'Expected a content length'})
            length = int(lengths[0])
            if length > LIMIT:
                return self.reply(413, {'error': 'Save exceeds 32 MiB'})
            if self.headers.get_content_type() != 'application/json':
                return self.reply(415, {'error': 'Expected JSON'})
            raw = self.rfile.read(length)
            if len(raw) != length:
                return self.reply(400, {'error': 'Incomplete save'})
            values = (*snapshot(raw), time.time_ns())
            if key is None:
                with db:
                    key = db.execute('INSERT INTO saves (meta, data, updated) VALUES (?, ?, ?)',
                                     values).lastrowid
                return self.reply(201, {'id': f'db:{key}'})
            with db:
                changed = db.execute('UPDATE saves SET meta=?, data=?, updated=? WHERE id=?',
                                     (*values, key)).rowcount
            if changed:
                return self.reply(200, {'id': f'db:{key}'})
        elif self.command == 'DELETE' and key:
            with db:
                removed = db.execute('DELETE FROM saves WHERE id = ?', (key,)).rowcount
            if removed:
                return self.reply(200, {'ok': True})
        else:
            return self.reply(405, {'error': 'Method not allowed'})
        self.reply(404, {'error': 'Save not found'})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8173)
    parser.add_argument('--database', type=Path, default=default_database())
    args = parser.parse_args()
    if not args.database.is_absolute():
        parser.error('--database must be an absolute path')
    path = args.database.resolve()
    os.umask(0o077)
    path.parent.mkdir(mode=0o700, exist_ok=True, parents=True)
    with closing(sqlite3.connect(path)) as db:
        db.execute('CREATE TABLE IF NOT EXISTS saves ('
                   'id INTEGER PRIMARY KEY AUTOINCREMENT, updated INTEGER NOT NULL, '
                   'meta TEXT NOT NULL, data TEXT NOT NULL)')
        if not any(row[1] == 'updated' for row in db.execute('PRAGMA table_info(saves)')):
            db.execute('ALTER TABLE saves ADD COLUMN updated INTEGER NOT NULL DEFAULT 0')
        db.execute('CREATE INDEX IF NOT EXISTS saves_newest ON saves(updated DESC, id DESC)')
    path.chmod(0o600)
    handler = partial(Handler, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
        server.database = path
        print(f'http://127.0.0.1:{server.server_port}/', flush=True)
        print(path, flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()

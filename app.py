"""The Mile private document portal. WSGI; standard-library application."""
import base64
import csv
import io
import ipaddress
from PIL import Image, ImageOps, UnidentifiedImageError
import zipfile
import hashlib
import gzip
from collections import OrderedDict, deque
from threading import Lock
import hmac
import json
import logging
import mimetypes
import os
import re
import secrets
import sqlite3
import microcycles_v2
import consult_app_link_v2
import chef_accounts_v2
import staff_accounts_v2
import staff_2fa_v2
import chef_collaboration_v2
import chat_admin_api_v2
import athlete_care_team_v2
import appointments_catalog_v2
import appointments_availability_v2
import appointments_bookings_v2
import admin_work_v2
import appointments_google_v2
import appointments_checkout_v2
import appointments_rules_v2
import appointments_shopify_bridge_v2
import appointments_shopify_registration_v2
import appointments_launch_readiness_v2
import appointments_shopify_smoke_v2
import appointments_shopify_paid_booking_smoke_v2
import appointments_storefront_preview_v2
import consult_clients_v2
import consult_sessions_v2
import consult_history_v2
import consult_forms_v2
import athlete_ficha_v2
import plan_publication_log_v2
import consumption_records_v2
import recipe_library_v2
import recipe_pdf_import_v2
import calendar_v2
import dashboard_v2
import admin_players_v2
import player_language_defaults_v2
import events_v2
import day_colors_v2
import peri_v2
import supplements_v2
import assessments_v2
import team_reports_v2
import team_hydration_v2
import team_meals_v2
import team_orders_v2
import team_orders_email_v2
import team_supply_v2
import monitoring_v2
import prescription_effective_v2
import effective_nutrition_v2
import body_assessments_v2
import plan_import_v2
import food_library_v2
import equivalents_v2
import visual_portions_v2
import visual_portion_matching_v2
import food_plan_drafts_v2
import food_plan_pdf_export_v2
import food_plan_publications_v2
import food_plan_calendar_bridge_v2
import meal_option_selection_v2
import food_plan_migration_v2
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlparse, unquote

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:
    psycopg = None
    dict_row = None


def shift_native_splash_down(png, shift=68):
    """Move the existing monochrome iOS launch artwork down without changing its size."""
    import struct
    import zlib
    import binascii

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', binascii.crc32(tag + data) & 0xffffffff)

    if png[:8] != b'\x89PNG\r\n\x1a\n':
        return png
    pos = 8
    header = None
    compressed = bytearray()
    while pos + 12 <= len(png):
        length = struct.unpack_from('>I', png, pos)[0]
        tag = png[pos + 4:pos + 8]
        data = png[pos + 8:pos + 8 + length]
        pos += 12 + length
        if tag == b'IHDR':
            header = data
        elif tag == b'IDAT':
            compressed.extend(data)
        elif tag == b'IEND':
            break
    if header is None:
        return png
    width, height, depth, colour, compression, filtering, interlace = struct.unpack('>IIBBBBB', header)
    if colour != 0 or depth != 1 or interlace != 0:
        return png
    stride = (width + 7) // 8
    raw = zlib.decompress(bytes(compressed))
    rows = []
    previous = bytearray(stride)
    offset = 0
    for _ in range(height):
        kind = raw[offset]
        scan = bytearray(raw[offset + 1:offset + 1 + stride])
        offset += stride + 1
        for j in range(stride):
            left = scan[j - 1] if j else 0
            up = previous[j]
            upper_left = previous[j - 1] if j else 0
            if kind == 1:
                predictor = left
            elif kind == 2:
                predictor = up
            elif kind == 3:
                predictor = (left + up) // 2
            elif kind == 4:
                p = left + up - upper_left
                da, db, dc = abs(p - left), abs(p - up), abs(p - upper_left)
                predictor = left if da <= db and da <= dc else up if db <= dc else upper_left
            elif kind == 0:
                predictor = 0
            else:
                return png
            scan[j] = (scan[j] + predictor) & 255
        rows.append(bytes(scan))
        previous = scan
    shift = min(max(shift, 0), height)
    black = bytes(stride)
    output = b''.join(b'\x00' + row for row in ([black] * shift + rows[:height - shift]))
    return png[:8] + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(output, 9)) + chunk(b'IEND', b'')


ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('MILE_DATA_DIR', ROOT / 'data')).resolve()
DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
BASE_URL = os.environ.get('MILE_BASE_URL', 'http://localhost:8000').strip().rstrip('/')
ALLOWED_ORIGINS = {BASE_URL, 'https://the-mile-app.onrender.com'}
ALLOWED_ORIGIN_HOSTS = {h for h in (urlparse(x).hostname for x in ALLOWED_ORIGINS) if h}
ALLOWED_ORIGIN_HOSTS.update({'app.themile.pt', 'admin.themile.pt', 'the-mile-app.onrender.com'})
SITE_ROLE = os.environ.get('MILE_SITE_ROLE', 'both').strip().lower()
if SITE_ROLE not in ('both', 'admin', 'player'):
    raise RuntimeError('Invalid MILE_SITE_ROLE')
SECURE = BASE_URL.startswith('https://')
MAX_PDF = 20 * 1024 * 1024
MAX_JSON = 5 * 1024 * 1024
MAX_PHOTO = 3 * 1024 * 1024
FOLDERS = ('nutrition', 'menus', 'other', 'anthropometry', 'weekly')
ADMINS = (('Filipe Sousa', 'filipesousa@themile.pt'), ('Raquel Gomes', 'raquelgomes@themile.pt'))
WEIGHT_FORM_M = os.environ.get('MILE_WEIGHT_FORM_M', 'https://forms.gle/iRhSJ8zkqgUy2eye7').strip()
WEIGHT_FORM_F = os.environ.get('MILE_WEIGHT_FORM_F', 'https://forms.gle/AAc9xFmZE4vrYLbw9').strip()
GAME_FORM = os.environ.get('MILE_GAME_FORM', 'https://forms.gle/NFmz3rLNJmC44VGC8').strip()
USERNAME_RE = re.compile(r'^[a-z]+$')


class ClosingSQLiteConnection(sqlite3.Connection):
    """Commit/rollback and close SQLite connections on context exit."""

    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


def connect():
    if DATABASE_URL:
        if psycopg is None:
            raise RuntimeError('DATABASE_URL is set but psycopg is not installed')
        # Uma transação esquecida aberta não pode bloquear a base de dados para sempre.
        return PgConnection(psycopg.connect(DATABASE_URL, row_factory=dict_row,
                                            options='-c idle_in_transaction_session_timeout=600000'))
    c = sqlite3.connect(DATA / 'mile.sqlite3', timeout=20, factory=ClosingSQLiteConnection)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA foreign_keys = ON')
    return c


class PgCursor:
    def __init__(self, cursor):
        self.cursor = cursor

    @property
    def rowcount(self):
        return self.cursor.rowcount

    def fetchone(self):
        return self.cursor.fetchone()

    def fetchall(self):
        return self.cursor.fetchall()


class PgConnection:
    def __init__(self, conn):
        self.conn = conn

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type:
            self.conn.rollback()
        else:
            self.conn.commit()
        self.conn.close()

    def execute(self, sql, params=()):
        sql = sql.replace('?', '%s')
        if sql.startswith('INSERT OR IGNORE INTO users'):
            sql = sql.replace('INSERT OR IGNORE INTO users', 'INSERT INTO users', 1) + ' ON CONFLICT (email) DO NOTHING'
        elif sql.startswith('INSERT OR REPLACE INTO attempts'):
            sql = 'INSERT INTO attempts(key,count,until_time) VALUES(%s,%s,%s) ON CONFLICT (key) DO UPDATE SET count=EXCLUDED.count, until_time=EXCLUDED.until_time'
        return PgCursor(self.conn.execute(sql, params))

    def executescript(self, script):
        self.conn.execute(script)

    def commit(self):
        self.conn.commit()

    def rollback(self):
        self.conn.rollback()

    def close(self):
        self.conn.close()


def _release_stale_transactions():
    """Antes de preparar as tabelas, termina transações deste utilizador paradas há mais de 2 min.

    Ligações esquecidas abertas seguravam bloqueios e impediam o arranque de uma nova versão
    (e, em fila, todos os pedidos). Nenhum pedido normal fica 2 minutos parado numa transação.
    """
    if not DATABASE_URL:
        return
    try:
        with connect() as c:
            c.execute("""SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                WHERE datname=current_database() AND usename=current_user AND pid<>pg_backend_pid()
                  AND state IN ('idle in transaction','idle in transaction (aborted)')
                  AND state_change < now() - interval '2 minutes'""").fetchall()
    except Exception:
        pass


def initialize():
    DATA.mkdir(parents=True, exist_ok=True, mode=0o700)
    _release_stale_transactions()
    with connect() as c:
        c.execute('CREATE TABLE IF NOT EXISTS v2_shared_images (image_key TEXT PRIMARY KEY, image_data ' + ('BYTEA' if DATABASE_URL else 'BLOB') + ' NOT NULL)')
        c.execute("CREATE TABLE IF NOT EXISTS v2_admin_preview_tickets (token TEXT PRIMARY KEY, admin_id TEXT NOT NULL, player_id TEXT NOT NULL, expires BIGINT NOT NULL)")
        c.execute("CREATE TABLE IF NOT EXISTS v2_admin_preview_sessions (token TEXT PRIMARY KEY, admin_id TEXT NOT NULL, player_id TEXT NOT NULL, expires BIGINT NOT NULL)")
        if DATABASE_URL:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','player','chef','nutritionist')), password TEXT, active INTEGER NOT NULL DEFAULT 1);
            CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires BIGINT NOT NULL);
            CREATE TABLE IF NOT EXISTS activations(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires BIGINT NOT NULL);
            CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), folder TEXT NOT NULL, title TEXT NOT NULL, size BIGINT NOT NULL, updated BIGINT NOT NULL, uploaded_by TEXT NOT NULL REFERENCES users(id), data BYTEA NOT NULL);
            CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY, count INTEGER NOT NULL, until_time BIGINT NOT NULL);
            CREATE TABLE IF NOT EXISTS push_subscriptions(endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), p256dh TEXT NOT NULL, auth TEXT NOT NULL, created BIGINT NOT NULL);
            CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, message TEXT NOT NULL, category TEXT NOT NULL, document_id TEXT, folder TEXT, created BIGINT NOT NULL, read_at BIGINT, document_opened_at BIGINT, created_by TEXT REFERENCES users(id));
            CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications(user_id,created DESC);

            ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS sex TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS height DOUBLE PRECISION;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS weight DOUBLE PRECISION;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS menus_enabled INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS anthropometry_enabled INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS photo BYTEA;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_mime TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_name TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS renewal_date TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_status TEXT NOT NULL DEFAULT 'waiting';
            ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_next_activate_at BIGINT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS current_weekly_document_id TEXT;
            ALTER TABLE users ADD COLUMN IF NOT EXISTS access_until TEXT;
            CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users(username) WHERE username IS NOT NULL;
            ''')
        else:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','player','chef','nutritionist')), password TEXT, active INTEGER NOT NULL DEFAULT 1);
            CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS activations(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), folder TEXT NOT NULL, title TEXT NOT NULL, size INTEGER NOT NULL, updated INTEGER NOT NULL, uploaded_by TEXT NOT NULL REFERENCES users(id), data BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY, count INTEGER NOT NULL, until_time INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS push_subscriptions(endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, message TEXT NOT NULL, category TEXT NOT NULL, document_id TEXT, folder TEXT, created INTEGER NOT NULL, read_at INTEGER, document_opened_at INTEGER, created_by TEXT REFERENCES users(id));
            CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications(user_id,created DESC);

            ''')
            existing = {r['name'] for r in c.execute('PRAGMA table_info(users)').fetchall()}
            additions = {
                'username': 'TEXT',
                'birth_date': 'TEXT',
                'sex': 'TEXT',
                'height': 'REAL',
                'weight': 'REAL',
                'menus_enabled': 'INTEGER NOT NULL DEFAULT 0',
                'anthropometry_enabled': 'INTEGER NOT NULL DEFAULT 0',
                'photo': 'BLOB',
                'photo_mime': 'TEXT',
                'plan_name': 'TEXT',
                'renewal_date': 'TEXT',
                'weekly_status': "TEXT NOT NULL DEFAULT 'waiting'",
                'weekly_next_activate_at': 'INTEGER',
                'current_weekly_document_id': 'TEXT',
                'access_until': 'TEXT',
            }
            for column, spec in additions.items():
                if column not in existing:
                    c.execute(f'ALTER TABLE users ADD COLUMN {column} {spec}')
            c.execute('CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users(username) WHERE username IS NOT NULL')
        chef_accounts_v2.enable_role(c)
        # Contas de nutricionista (18/12/2026): papel próprio, recusado por todas as rotas de administrador.
        staff_accounts_v2.enable_role(c)
        staff_accounts_v2.initialize(c)
        staff_2fa_v2.initialize(c)
        consumption_records_v2.initialize(c)
        microcycles_v2.initialize(c)
        if SITE_ROLE != 'player':
            player_language_defaults_v2.initialize(c)
            # Notificações em espanhol (piloto ES, 01/01/2027): alarga o CHECK de idioma.
            import notification_store_v2
            notification_store_v2.allow_spanish(c)
        chef_accounts_v2.initialize(c)
        chef_collaboration_v2.initialize(c)
        appointments_catalog_v2.initialize(c)
        appointments_availability_v2.initialize(c)
        appointments_bookings_v2.initialize(c)
        if SITE_ROLE != 'player':
            admin_work_v2.initialize(c)
            athlete_care_team_v2.initialize(c)
        appointments_google_v2.initialize(c)
        appointments_checkout_v2.initialize(c)
        appointments_rules_v2.initialize(c)
        appointments_shopify_bridge_v2.initialize(c)
        if SITE_ROLE != 'player':
            consult_clients_v2.initialize(c)
            consult_sessions_v2.initialize(c)
            consult_history_v2.initialize(c)
            consult_forms_v2.initialize(c)
            athlete_ficha_v2.initialize(c)
            consult_app_link_v2.initialize(c)
            consult_app_link_v2.backfill_profiles(c)
        meal_option_selection_v2.initialize(c)
        recipe_library_v2.initialize(c)
        plan_import_v2.initialize(c)
        food_library_v2.initialize(c)
        visual_portions_v2.initialize(c)
        food_plan_drafts_v2.initialize(c)
        if SITE_ROLE != 'player':
            # Equivalentes de hidratos (02/01/2027): biblioteca, hidratos dos pratos e base por cliente.
            equivalents_v2.initialize(c)
        if SITE_ROLE == 'admin':
            transition = food_plan_publications_v2.initialize(c)
            plan_publication_log_v2.initialize(c)
            logging.warning('Planos publication transition counts: %s', transition)
            try:
                approved = food_plan_publications_v2.approve_initial_roster_for_players(c)
                logging.warning('Planos initial approval for players: %s', approved)
            except Exception:
                logging.exception('Planos initial approval for players failed; no partial approval applied')
        try:
            restored = food_library_v2.restore_approved_average_foods(c)
            logging.info('Approved average foods restoration: %s', restored)
        except Exception:
            logging.exception('Approved average foods restoration failed')
        # The legacy publication-to-draft migration has already run.
        # Do NOT repeat it at startup: deleted editor drafts would be resurrected
        # on every redeploy, with new creation timestamps. Publications are untouched.
        # Retained source/migration module only for historical analysis.
        try:
            egg_stats = food_library_v2.unify_egg_variants(c)
            logging.info('Editor egg consolidation: %s', egg_stats)
        except Exception:
            logging.exception('Editor egg consolidation failed')
        try:
            link_stats = food_library_v2.repair_imported_plan_food_links(c)
            logging.info('Imported food links repair: %s', link_stats)
        except Exception:
            logging.exception('Imported food links repair failed')
        try:
            source_stats = food_library_v2.reconcile_original_snapshot_quantities(c)
            logging.info('Source snapshot food reconciliation: %s', source_stats)
        except Exception:
            logging.exception('Source snapshot food reconciliation failed')
        try:
            audit_stats = food_library_v2.audit_unlinked_plan_foods(c)
            logging.info('Food plan coverage counts: %s', audit_stats['counts'])
        except Exception:
            logging.exception('Food plan coverage audit failed')
        try:
            draft_audit = food_plan_calendar_bridge_v2.audit_all_drafts(c)
            logging.warning('Read-only live Planos nutrition audit counts: %s', draft_audit)
            parity_audit = food_plan_calendar_bridge_v2.audit_real_option_parity(c)
            logging.warning('Real draft option nutrition parity audit: %s', parity_audit)
        except Exception:
            logging.exception('Read-only live Planos nutrition audit failed')
        if SITE_ROLE == 'admin':
            try:
                import unittest
                validation_output = io.StringIO()
                suite = unittest.defaultTestLoader.discover(
                    str(ROOT / 'tests'), pattern='test_food_plan_calendar_bridge_v2.py')
                results = unittest.TextTestRunner(stream=validation_output, verbosity=0).run(suite)
                logging.warning('Planos nutrition regression checks: %s tests, %s failures, %s errors',
                                results.testsRun, len(results.failures), len(results.errors))
                if results.failures or results.errors:
                    logging.error('Planos nutrition regression details: %s', validation_output.getvalue()[:1200])
            except Exception:
                logging.exception('Planos nutrition regression checks could not run')
        events_v2.initialize(c)
        day_colors_v2.initialize(c)
        calendar_v2.initialize(c)
        peri_v2.initialize(c)
        if SITE_ROLE == 'admin':
            try:
                reference_day = datetime.now(ZoneInfo('Europe/Lisbon')).date()
                first_check=(reference_day-timedelta(days=14)).isoformat()
                last_check=(reference_day+timedelta(days=45)).isoformat()
                associations = food_plan_calendar_bridge_v2.audit_event_links(
                    c, first_check, last_check)
                logging.warning('Read-only live peri event association audit: %s', associations)
                weekly_coverage = food_plan_calendar_bridge_v2.audit_effective_color_planning(
                    c, (reference_day-timedelta(days=7)).isoformat(),
                    (reference_day+timedelta(days=21)).isoformat())
                logging.warning('Live microcycle-to-Planos calendar coverage audit: %s', weekly_coverage)
            except Exception:
                logging.exception('Read-only live peri event association audit failed')
        supplements_v2.initialize(c)
        assessments_v2.initialize(c)
        if SITE_ROLE != 'player':
            body_assessments_v2.initialize(c)
            team_reports_v2.initialize(c)
            team_hydration_v2.initialize(c)
            team_meals_v2.initialize(c)
            team_orders_v2.initialize(c)
            team_supply_v2.initialize(c)
            # Fichas juntadas antes de 18/12/2026: registos, avaliações e formulário passam para a ficha que ficou.
            try:
                repaired = consult_clients_v2.repair_merged(c)
                if repaired:
                    logging.warning('Consult merge repair: %s merged profiles had consultation records moved', repaired)
            except Exception:
                logging.exception('Consult merge repair failed')
        monitoring_v2.initialize(c)
        c.execute("UPDATE documents SET folder='weekly' WHERE folder='weekly_next'")
        # Preserve scheduled weekly activation timestamps across application restarts.
        c.execute("""UPDATE users SET current_weekly_document_id=(SELECT d.id FROM documents d WHERE d.user_id=users.id AND d.folder='weekly' ORDER BY d.updated DESC LIMIT 1) WHERE role='player' AND weekly_status='available' AND current_weekly_document_id IS NULL""")
        for name, email in ADMINS:
            c.execute('INSERT OR IGNORE INTO users(id,name,email,role) VALUES(?,?,?,?)', (secrets.token_hex(16), name, email, 'admin'))


def store_dish_image(c, filename, image_data):
    """Keep dish photos in the same database both production services use."""
    c.execute('DELETE FROM v2_shared_images WHERE image_key=?', (filename,))
    c.execute('INSERT INTO v2_shared_images(image_key,image_data) VALUES(?,?)', (filename, image_data))


_admin_thumbnail_cache = OrderedDict()
_admin_thumbnail_lock = Lock()


def admin_library_thumbnail(image_data, size=240):
    """Small catalogue/avatar WebP; retain only compressed derivatives in memory."""
    key = (size, hashlib.sha256(image_data).digest())
    with _admin_thumbnail_lock:
        cached = _admin_thumbnail_cache.get(key)
        if cached is not None:
            _admin_thumbnail_cache.move_to_end(key)
            return cached
    with Image.open(io.BytesIO(image_data)) as source:
        source = ImageOps.exif_transpose(source)
        source.thumbnail((size, size))
        output = io.BytesIO()
        source.convert('RGB').save(output, format='WEBP', quality=65, method=4)
        compressed = output.getvalue()
    with _admin_thumbnail_lock:
        _admin_thumbnail_cache[key] = compressed
        _admin_thumbnail_cache.move_to_end(key)
        while len(_admin_thumbnail_cache) > 128:
            _admin_thumbnail_cache.popitem(last=False)
    return compressed


def admin_menu_thumbnail(image_data, size=240):
    """Admin-only light transparent WebP for the weekly menu overview.

    Keep the original images untouched for players. Only remove connected
    near-black *outer backdrop* pixels when a bright central dish exists;
    never crop or erase regions within the plate.
    """
    key=("menus-alpha",size,hashlib.sha256(image_data).digest())
    with _admin_thumbnail_lock:
        cached=_admin_thumbnail_cache.get(key)
        if cached is not None:
            _admin_thumbnail_cache.move_to_end(key)
            return cached
    with Image.open(io.BytesIO(image_data)) as original:
        image=ImageOps.exif_transpose(original).convert("RGBA")
        image.thumbnail((size,size))
        width,height=image.size
        pixels=image.load()
        center=[pixels[x,y] for y in range(height//3,2*height//3,max(1,height//12))
                for x in range(width//3,2*width//3,max(1,width//12))]
        # Skip dark dishes/photos where it is unsafe to distinguish background.
        bright=sum(1 for rgb in center if max(rgb[:3])>100)
        if bright >= max(2,len(center)//6):
            visited=set()
            queue=deque()
            def dark(x,y):
                r,g,b,a=pixels[x,y]
                return a>0 and max(r,g,b)<=32
            for x in range(width):
                if dark(x,0): queue.append((x,0))
                if dark(x,height-1): queue.append((x,height-1))
            for y in range(height):
                if dark(0,y): queue.append((0,y))
                if dark(width-1,y): queue.append((width-1,y))
            while queue:
                x,y=queue.popleft()
                if (x,y) in visited or not dark(x,y):
                    continue
                visited.add((x,y))
                if x>0: queue.append((x-1,y))
                if x+1<width: queue.append((x+1,y))
                if y>0: queue.append((x,y-1))
                if y+1<height: queue.append((x,y+1))
            if len(visited) >= width*height//12:
                for x,y in visited:
                    r,g,b,_=pixels[x,y]
                    pixels[x,y]=(r,g,b,0)
        out=io.BytesIO()
        image.save(out,format="WEBP",quality=72,method=4)
        thumbnail=out.getvalue()
    with _admin_thumbnail_lock:
        _admin_thumbnail_cache[key]=thumbnail
        _admin_thumbnail_cache.move_to_end(key)
        while len(_admin_thumbnail_cache)>128:
            _admin_thumbnail_cache.popitem(last=False)
    return thumbnail


def read_dish_image(c, filename):
    row = c.execute('SELECT image_data FROM v2_shared_images WHERE image_key=?', (filename,)).fetchone()
    if row:
        return bytes(row['image_data'])
    # Compatibility with existing test images; migrate explicitly before production.
    file = DATA / 'v2_dish_images' / filename
    return file.read_bytes() if file.is_file() else None


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(value):
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(value.encode(), salt=salt, n=16384, r=8, p=1)
    return salt.hex() + ':' + key.hex()


def password_valid(value, stored):
    if not stored:
        hashlib.scrypt(value.encode(), salt=b'\0' * 16, n=16384, r=8, p=1)
        return False
    salt, key = stored.split(':')
    actual = hashlib.scrypt(value.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()
    return hmac.compare_digest(actual, key)


def activation(c, user_id):
    token = secrets.token_urlsafe(32)
    c.execute('DELETE FROM activations WHERE user_id=?', (user_id,))
    c.execute('INSERT INTO activations VALUES(?,?,?)', (digest(token), user_id, int(time.time()) + 86400))
    return BASE_URL + '/?activate=' + quote(token)


def _consult_fallback(c, athlete_id, linked):
    """Sem login, o nascimento e o sexo vivem na ficha de Consulta ligada."""
    if linked:
        return {}
    row = consult_app_link_v2.consult_for_athlete(c, athlete_id)
    if not row:
        return {}
    return {'birth_date': row['birth_date'], 'sex': row['sex'] or None}


def parse_photo(value):
    if not isinstance(value, str) or not value.startswith('data:image/'):
        raise Problem(400, 'photo')
    try:
        header, encoded = value.split(',', 1)
        mime = header.split(';', 1)[0][5:]
        if mime not in ('image/jpeg', 'image/png', 'image/webp'):
            raise ValueError
        blob = base64.b64decode(encoded, validate=True)
    except Exception:
        raise Problem(400, 'photo')
    if not blob or len(blob) > MAX_PHOTO:
        raise Problem(400, 'photo')
    return blob, mime

def prepare_admin_photo(value):
    """Validate, orient and re-encode a private profile photo without metadata."""
    blob, mime = parse_photo(value)
    formats = {'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WEBP'}
    try:
        with Image.open(io.BytesIO(blob)) as source:
            if source.format != formats[mime] or source.width * source.height > 16_000_000:
                raise ValueError('invalid image type or dimensions')
            image = ImageOps.exif_transpose(source)
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            transparent = image.mode == 'RGBA' or 'transparency' in image.info
            image = image.convert('RGBA' if transparent else 'RGB')
            output = io.BytesIO()
            image.save(output, format='WEBP', quality=85)
            sanitized = output.getvalue()
        if not sanitized or len(sanitized) > MAX_PHOTO:
            raise ValueError('invalid processed image')
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise Problem(400, 'photo') from exc
    return sanitized, 'image/webp'


def clean_player_payload(body, require_password=False, require_photo=False):
    name = str(body.get('name', '')).strip()
    username = str(body.get('username', '')).strip().lower()
    password = body.get('password', '')
    birth_date = str(body.get('birth_date', '')).strip()
    sex = str(body.get('sex', '')).strip().upper()
    plan_name = str(body.get('plan_name', '')).strip()
    renewal_date = str(body.get('renewal_date', '')).strip()
    try:
        height = float(body.get('height'))
        weight = float(body.get('weight'))
    except (TypeError, ValueError):
        raise Problem(400, 'user_fields')
    if not name or len(name) > 120 or not USERNAME_RE.fullmatch(username):
        raise Problem(400, 'user_fields')
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', birth_date) or sex not in ('M', 'F'):
        raise Problem(400, 'user_fields')
    if not plan_name or len(plan_name) > 80 or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', renewal_date):
        raise Problem(400, 'user_fields')
    if not (50 <= height <= 250) or not (20 <= weight <= 300):
        raise Problem(400, 'user_fields')
    if require_password and (not isinstance(password, str) or len(password) < 8 or len(password) > 256):
        raise Problem(400, 'password_length')
    if password and (not isinstance(password, str) or len(password) < 8 or len(password) > 256):
        raise Problem(400, 'password_length')
    menus_enabled = body.get('menus_enabled')
    anthropometry_enabled = body.get('anthropometry_enabled')
    if not isinstance(menus_enabled, bool) or not isinstance(anthropometry_enabled, bool):
        raise Problem(400, 'user_fields')
    photo = None
    photo_mime = None
    if body.get('photo'):
        photo, photo_mime = parse_photo(body.get('photo'))
    elif require_photo:
        raise Problem(400, 'photo')
    return {
        'name': name, 'username': username, 'password': password, 'birth_date': birth_date,
        'sex': sex, 'height': height, 'weight': weight, 'plan_name': plan_name, 'renewal_date': renewal_date,
        'menus_enabled': int(menus_enabled), 'anthropometry_enabled': int(anthropometry_enabled),
        'photo': photo, 'photo_mime': photo_mime,
    }



def send_player_push(c, user_id, title, message, notification_id):
    """Deliver a push to each subscribed device without affecting in-app storage."""
    private = os.environ.get('MILE_VAPID_PRIVATE_KEY_B64', '')
    if not private:
        return
    try:
        from pywebpush import webpush, WebPushException
        from cryptography.hazmat.primitives import serialization
        key = serialization.load_pem_private_key(base64.b64decode(private), password=None)
        der = key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
        private_key = base64.urlsafe_b64encode(der).rstrip(b'=').decode('ascii')
        subscriptions = c.execute(
            "SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?", (user_id,)).fetchall()
        logging.warning('Push attempt: subscribed devices=%d', len(subscriptions))
        for sub in subscriptions:
            try:
                response = webpush(
                    subscription_info={'endpoint':sub['endpoint'],'keys':{'p256dh':sub['p256dh'],'auth':sub['auth']}},
                    data=json.dumps({'title':title,'body':message,'id':notification_id},ensure_ascii=False),
                    vapid_private_key=private_key,
                    vapid_claims={'sub':'mailto:themile.sn@gmail.com'},
                    timeout=8)
                logging.warning('Push gateway response status=%s', getattr(response, 'status_code', None))
            except WebPushException as exc:
                status = getattr(getattr(exc,'response',None),'status_code',None)
                if status in (404,410):
                    c.execute("DELETE FROM push_subscriptions WHERE endpoint=?",(sub['endpoint'],))
                else:
                    logging.warning('Push delivery failed (status %s)',status)
            except Exception:
                logging.exception('Push delivery failure')
        c.commit()
    except Exception:
        logging.exception('Push dispatch unavailable')


def create_due_renewal_notifications(c, today=None):
    """Compatibility no-op: renewal dates are informational, never notifications."""
    return 0


def start_renewal_notification_scheduler():
    """Intentionally disabled: no automatic renewal checks or push messages."""
    return None


def user_is_staff(user):
    """Pedido de nutricionista a passar por uma rota de administrador (já filtrado pelos guardas)."""
    return bool(hasattr(user, 'get') and user.get('staff_role') == 'nutritionist')


def access_valid(row):
    """Legacy compatibility: date fields never expire an account.

    The session lookup enforces users.active; administrators can still block
    accounts manually and revoke their sessions immediately.
    """
    return True


def player_dict(row, include_private=True):
    data = {
        'id': row['id'], 'name': row['name'], 'username': row['username'], 'role': row['role'],
        'active': bool(row['active']), 'access_expired': False, 'menus_enabled': bool(row['menus_enabled']),
        'anthropometry_enabled': bool(row['anthropometry_enabled']),
        'has_photo': bool(row['photo_mime']),
    }
    if include_private:
        data.update({
            'birth_date': row['birth_date'], 'sex': row['sex'], 'height': row['height'], 'weight': row['weight'],
            'plan_name': row['plan_name'], 'renewal_date': row['renewal_date'], 'access_until': row['access_until'], 'weekly_status': row['weekly_status'],
            'weekly_next_activate_at': row['weekly_next_activate_at'], 'current_weekly_document_id': row['current_weekly_document_id'],
        })
    return data



def folder_allowed(player, folder):
    if folder in ('nutrition', 'other', 'weekly'):
        return True
    if folder == 'menus':
        return bool(player['menus_enabled'])
    if folder == 'anthropometry':
        return bool(player['anthropometry_enabled'])
    return False


class Problem(Exception):
    def __init__(self, status, code):
        self.status, self.code = status, code


def _start_translation_watcher():
    """Arranca a verificação de traduções novas logo após cada arranque do servidor.

    Antes só arrancava quando alguém abria Traduções ou Definições. Não envia nada
    sem a chave e sem idiomas ativos; quando não há textos novos, não faz pedidos.
    """
    if os.environ.get('MILE_BACKOFFICE_TRANSLATIONS_ENABLED', '0') != '1':
        return
    try:
        import app_translation_auto_v2 as translation_auto
        if translation_auto.key_configured():
            translation_auto.ensure_watcher(connect)
    except Exception:
        pass


def application(env, start_response):
    _start_translation_watcher()
    headers = [('Cache-Control', 'no-store'), ('X-Content-Type-Options', 'nosniff'), ('X-Frame-Options', 'DENY'), ('Referrer-Policy', 'no-referrer'), ('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")]
    if SECURE:
        headers.append(('Strict-Transport-Security', 'max-age=31536000'))

    def respond(status, data, mime='application/json; charset=utf-8'):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        # Compress JSON responses only; leave the logical payload unchanged.
        if status == 200 and mime.startswith('application/json') and len(data) >= 2048:
            accepted = env.get('HTTP_ACCEPT_ENCODING', '').lower()
            supports_gzip = any(
                part.strip().split(';')[0].strip() == 'gzip'
                and not any(option.strip() in ('q=0', 'q=0.0', 'q=0.00')
                            for option in part.split(';')[1:])
                for part in accepted.split(',')
            )
            if supports_gzip:
                compressed = gzip.compress(data, compresslevel=5, mtime=0)
                if len(compressed) + 100 < len(data):
                    data = compressed
                    headers.append(('Content-Encoding', 'gzip'))
                    headers.append(('Vary', 'Accept-Encoding'))
        if status == 200 and mime == 'image/webp' and parse_qs(env.get('QUERY_STRING', '')).get('thumb') == ['1'] and (path.startswith('/api/v2/recipes/image/') or path.startswith('/api/v2/dishes/image/')):
            headers[:] = [(key, val) for key, val in headers if key.lower() != 'cache-control']
            headers.extend([('Cache-Control', 'private, max-age=3600'), ('Vary', 'Cookie')])
        headers.extend([('Content-Type', mime), ('Content-Length', str(len(data)))])
        start_response(f'{status} ' + {200:'OK', 201:'Created', 303:'See Other', 400:'Bad Request', 401:'Unauthorized', 403:'Forbidden', 404:'Not Found', 409:'Conflict', 413:'Payload Too Large', 429:'Too Many Requests', 500:'Internal Server Error', 503:'Service Unavailable'}.get(status, 'Error'), headers)
        return [data]

    try:
        method = env.get('REQUEST_METHOD', 'GET')
        path = env.get('PATH_INFO', '/')
        # Deployment-level separation. The test environment defaults to both.
        # Role authorization remains mandatory on all protected API endpoints.
        if SITE_ROLE == 'player':
            if (path in ('/admin-chat-v2.js', '/admin-chat-v2.css', '/admin-translations-shortcuts.js', '/admin-translations-shortcuts.css', '/admin-appointments', '/admin-appointments.js', '/admin-appointments-schedule.js', '/admin-pro-colors.js', '/admin-appointments-bookings.js', '/admin-appointments-google.js', '/admin-appointments.css', '/admin-work.js', '/admin-work.css', '/admin-microcycles', '/admin-microcycles.js', '/admin-microcycles.css', '/admin-surface-palette.css', '/admin-plans-native.css', '/create-plan-editor.css', '/supplements-v2.css', '/plan-view-v2.css', '/admin-dashboard.js', '/admin-nav-shell.js', '/admin-mobile-nav.js', '/admin-light-theme.css', '/admin-recipes.js', '/admin-recipes.css', '/admin-chefs.js', '/admin-chefs.css', '/admin-clients.js', '/admin-clients.css', '/admin-consult-clients.js', '/admin-consult-clients.css', '/admin-consultas', '/admin-avaliacoes', '/admin-consultations.js', '/admin-assessments.js', '/admin-assessments.css', '/admin-body-figures.js', '/admin-body-figures.css', '/admin-consultations.css', '/admin-plan-consult-notes.js', '/admin-plan-consult-notes.css', '/admin-ficha.js', '/admin-ficha.css', '/admin-profile.js', '/admin-profile.css', '/admin-equivalents.js', '/admin-equivalents.css', '/visual-portions.js', '/visual-portions.css')
                    or path == '/api/v2/athletes'
                    or path.startswith('/api/v2/athletes/')
                    or path.startswith('/api/v2/food-library')
                    or path.startswith('/api/v2/visual-portions')
                    or path.startswith('/api/v2/supplement-library')
                    or path.startswith('/api/v2/equivalents')
                    or path.startswith('/api/v2/dishes/edit')
                    or path.startswith('/api/v2/dishes/recipe-link')
                    or path.startswith('/api/v2/dishes/photo')
                    or path.startswith('/api/v2/dishes/import')
                    or path.startswith('/api/v2/recipes')
                    or path.startswith('/api/players')
                    or path.startswith('/api/admins')
                    or path.startswith('/api/v2/admin/appointments/')
                    or path.startswith('/api/v2/admin/consult-clients')
                    or path.startswith('/api/v2/admin/consultations')
                    or path.startswith('/api/v2/admin/work/')):
                raise Problem(404, 'not_found')
        elif SITE_ROLE == 'admin':
            if (path in ('/chef', '/chef.js', '/chef.css', '/jogador-v2', '/jogador-v2.js', '/jogador-v2.css')
                    or path.startswith('/api/v2/player/')
                    or path.startswith('/api/push/')):
                raise Problem(404, 'not_found')
        # Admin-only translation workspace assets are never publicly cached.
        translation_admin_assets = {
            '/admin-translations': ('admin-translations.html','text/html; charset=utf-8'),
            '/admin-translations.js': ('admin-translations.js','text/javascript; charset=utf-8'),
            '/admin-translations-import.js': ('admin-translations-import.js','text/javascript; charset=utf-8'),
            '/admin-translations-plans.js': ('admin-translations-plans.js','text/javascript; charset=utf-8'),
            '/admin-translations.css': ('admin-translations.css','text/css; charset=utf-8'),
            '/admin-translations-embedded.css': ('admin-translations-embedded.css','text/css; charset=utf-8'),
            # 30/12/2026: idiomas ativos e tradução automática (Traduções e Definições).
            '/admin-i18n-auto.js': ('admin-i18n-auto.js','text/javascript; charset=utf-8'),
            '/admin-i18n-auto.css': ('admin-i18n-auto.css','text/css; charset=utf-8'),
        }
        static_files = {
            '/admin-team-reports.js': 'admin-team-reports.js', '/admin-team-hydration.js': 'admin-team-hydration.js', '/admin-team-meals.js': 'admin-team-meals.js', '/admin-team-orders.js': 'admin-team-orders.js', '/admin-team-supply.js': 'admin-team-supply.js', '/admin-supplement-package.js': 'admin-supplement-package.js', '/admin-team-reports.css': 'admin-team-reports.css',
            '/': 'admin-microcycles.html' if SITE_ROLE == 'admin' and not env.get('QUERY_STRING','').startswith('activate=') else 'index.html', '/app.js': 'app.js', '/style.css': 'style.css', '/logo.png': 'logo.png',
            '/manifest.webmanifest': 'manifest.webmanifest', '/admin-manifest.webmanifest': 'admin-manifest.webmanifest', '/admin-apple-touch-icon.png': 'admin-apple-touch-icon.png', '/admin-icon-192.png': 'admin-icon-192.png', '/admin-icon-512.png': 'admin-icon-512.png', '/sw.js': 'sw.js', '/icon-192.png': 'icon-192.png',
            '/icon-512.png': 'icon-512.png', '/apple-touch-icon.png': 'apple-touch-icon.png', '/pdf-open.html': 'pdf-open.html',
            '/pdf-open.css': 'pdf-open.css', '/pdf-open.js': 'pdf-open.js',
            '/admin-consumption.js': 'admin-consumption.js', '/admin-consumption.css': 'admin-consumption.css', '/admin-microcycles': 'admin-microcycles.html', '/admin-microcycles.js': 'admin-microcycles.js', '/tm-staff-2fa.js': 'tm-staff-2fa.js', '/tm-staff-2fa.css': 'tm-staff-2fa.css', '/admin-microcycles.css': 'admin-microcycles.css', '/admin-surface-palette.css': 'admin-surface-palette.css', '/admin-plans-native.css': 'admin-plans-native.css',
            '/admin-appointments': 'admin-appointments.html', '/admin-appointments.js': 'admin-appointments.js', '/admin-appointments-schedule.js': 'admin-appointments-schedule.js', '/admin-appointments-bookings.js': 'admin-appointments-bookings.js', '/admin-appointments-google.js': 'admin-appointments-google.js', '/admin-appointments.css': 'admin-appointments.css', '/admin-work.js': 'admin-work.js', '/admin-work.css': 'admin-work.css',
            '/admin-chat-v2.js': 'admin-chat-v2.js', '/admin-notifications-preview.js': 'admin-notifications-preview.js', '/notification-local-translation-v2.js': 'notification-local-translation-v2.js', '/admin-notifications-preview.css': 'admin-notifications-preview.css', '/admin-chat-v2.css': 'admin-chat-v2.css', '/admin-translations-shortcuts.js': 'admin-translations-shortcuts.js', '/admin-translations-shortcuts.css': 'admin-translations-shortcuts.css', '/admin-dashboard.js': 'admin-dashboard.js', '/admin-nav-shell.js': 'admin-nav-shell.js', '/admin-mobile-nav.js': 'admin-mobile-nav.js', '/admin-light-theme.css': 'admin-light-theme.css', '/admin-recipes.js': 'admin-recipes.js', '/admin-recipes.css': 'admin-recipes.css', '/admin-chefs.js': 'admin-chefs.js', '/admin-chefs.css': 'admin-chefs.css', '/admin-clients.js': 'admin-clients.js', '/admin-clients.css': 'admin-clients.css', '/admin-consult-clients.js': 'admin-consult-clients.js', '/admin-consult-clients.css': 'admin-consult-clients.css', '/admin-consultas': 'admin-consultations.html', '/admin-avaliacoes': 'admin-assessments.html', '/admin-consultations.js': 'admin-consultations.js', '/admin-consultations.css': 'admin-consultations.css', '/admin-plan-consult-notes.js': 'admin-plan-consult-notes.js', '/admin-plan-consult-notes.css': 'admin-plan-consult-notes.css', '/admin-ficha.js': 'admin-ficha.js', '/admin-ficha.css': 'admin-ficha.css', '/admin-profile.js': 'admin-profile.js', '/admin-profile.css': 'admin-profile.css', '/admin-equivalents.js': 'admin-equivalents.js', '/admin-equivalents.css': 'admin-equivalents.css', '/tm-design-system.css': 'tm-design-system.css', '/tm-nested-corners.js': 'tm-nested-corners.js', '/tm-search.js': 'tm-search.js', '/tm-pickers.js': 'tm-pickers.js', '/tm-pickers.css': 'tm-pickers.css', '/tm-suggest.js': 'tm-suggest.js', '/tm-suggest.css': 'tm-suggest.css', '/tm-buttons.js': 'tm-buttons.js', '/tm-icon-buttons.js': 'tm-icon-buttons.js', '/tm-nav.js': 'tm-nav.js', '/tm-symbols.js': 'tm-symbols.js', '/tm-chevron-left.svg': 'tm-chevron-left.svg', '/tm-x.svg': 'tm-x.svg', '/tm-chevron-down.svg': 'tm-chevron-down.svg', '/tm-img/1f20334ed3.svg': 'tm-img/1f20334ed3.svg', '/tm-img/38e95c02fb.svg': 'tm-img/38e95c02fb.svg', '/tm-img/3dad6b6f40.svg': 'tm-img/3dad6b6f40.svg', '/tm-img/9119e0d124.svg': 'tm-img/9119e0d124.svg', '/tm-img/99601fcec1.svg': 'tm-img/99601fcec1.svg', '/tm-img/c195fff247.svg': 'tm-img/c195fff247.svg', '/tm-img/c758406cb5.svg': 'tm-img/c758406cb5.svg', '/tm-img/d71bfc69c4.svg': 'tm-img/d71bfc69c4.svg', '/tm-img/e5ba46fe68.svg': 'tm-img/e5ba46fe68.svg', '/tm-img/f7d2e5e0da.svg': 'tm-img/f7d2e5e0da.svg', '/tm-row-menu.js': 'tm-row-menu.js', '/tm-row-menu.css': 'tm-row-menu.css', '/tm-symbols.css': 'tm-symbols.css', '/tm-type.css': 'tm-type.css', '/fonts/inter-tight-latin.woff2': 'fonts/inter-tight-latin.woff2', '/fonts/inter-tight-latin-ext.woff2': 'fonts/inter-tight-latin-ext.woff2', '/tm-nav.css': 'tm-nav.css', '/tm-buttons.css': 'tm-buttons.css', '/admin-assessments.js': 'admin-assessments.js', '/admin-body-figures.js': 'admin-body-figures.js', '/admin-assessments.css': 'admin-assessments.css', '/admin-body-figures.css': 'admin-body-figures.css', '/tm-search.css': 'tm-search.css', '/create-plan-editor.css': 'create-plan-editor.css', '/plan-view-v2.css': 'plan-view-v2.css', '/supplements-v2.css': 'supplements-v2.css',
            # Cores das profissionais (09/12/2026).
            '/admin-pro-colors.js': 'admin-pro-colors.js',
            '/plan-draft-import.js': 'plan-draft-import.js', '/food-library': 'food-library.html', '/create-plan': 'create-plan.html', '/create-plan.js': 'create-plan.js', '/create-plan.css': 'create-plan.css', '/nutrition-nav.css': 'nutrition-nav.css', '/nutrition-theme.css': 'nutrition-theme.css', '/nutrition-theme.js': 'nutrition-theme.js', '/food-library.js': 'food-library.js', '/food-library.css': 'food-library.css', '/visual-portions.js': 'visual-portions.js', '/visual-portions.css': 'visual-portions.css',
            '/chef': 'chef.html', '/chef.js': 'chef.js', '/chef.css': 'chef.css',
            # Listas do sistema no backoffice (08/12/2026): estava ligado no HTML mas nunca registado.
            '/tm-select.js': 'tm-select.js',
            # Barra de navegação em baixo no telemóvel (09/12/2026).
            '/admin-mobile-tabbar.js': 'admin-mobile-tabbar.js', '/admin-mobile-tabbar.css': 'admin-mobile-tabbar.css',
            '/jogador-v2': 'jogador-v2.html', '/jogador-v2.js': 'jogador-v2.js', '/jogador-v2.css': 'jogador-v2.css',
        }
        if method == 'GET' and path == '/ios-launch-1320x2868.png':
            return respond(200, shift_native_splash_down(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAABSgAAAs0AQAAAACjwb+YAAAFX0lEQVR42u3aP27bZhwG4JeyEKtAgGjokCFohZ6gY4cCUW/iI3Tslq83yBFyFHbrmCOoQIeOSpHBKWSzA21HIh07kGhTQZ5nUGRGoV5+//j7GCcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwGN72Vw5z6vNbR/4vtncvDtv3zTrQ75x8jAXcn3axbCneyDLJHl1fqQpq4fpmqGVnT+OvMePvC2Xg3b8192Wi0HP/rBtOT2GlHesg/PRr/aPKmku7v6Xs63XL2P2/D471pTTQfv9616JJkOWRA/dls1Rp6yrrfvkEbdlSZJyeTQpX9ZJkpNm9fHY9dvOhuPl5SErxiFO64skyc/5rlsUdUuikzqrxTht+VNOkqSqU9U3B9fb99DrHVpeJC9G6vG6HYNPkvy4dYdf3HLys7RX9PgpT9pvz/MkT3t/u7O/rUp7USOknF7dCM92TrbJvD/oJ3sv9AennG2tPFXZPT7LavujT3PV5o+fct4m6qzilx8HbafmnI6SctF+c+e+3dyMhO4uYzJKymV7kmlSlX6lVnY/+m6237by4JTlr2k7DN/l9VZtXib9mVIy/7Dfg4RDU1Z5c9GOubd5f19JdLFv/XFoyklTUqp2olxsTY26SrK83L2gTfJ2r5wH9/hlO5EXTbnq5q0hWTpf9c/1TenRU26uCqDL3XVndVtJtOodeayU5227LZNkVW3dGpfd6TxtL2Y+Rsr1ViW5vuexQr3vFuPglKs2XDnv5ltkshu7XabKbIyU9U60cuczmLL3SjLMxqS6ZVJlultsjLnvKZ9aoGbdp0Tzfv3xePueK8+aW7a29S23oosR2rL55PFp5kM9/P/KnxOlTLJojiXl5edP+2Nsy7pbEh1lylVK2Qx1ssFWonefUUVUo7fluvfzL91iozm+Hh90Pg2Wct4r2n7oV3JH15abIU/2gD3+backWo+esun9N9llZr36p3wJs2f8Hi/TpH08uLXslM58WqZ9GjteW06S5PXd3btI8s2YKesqycnsrlW8ffI6L6OOy5JMpzvlRq/YmCU5W46YcpWz5Pnk7iLvSVKVxYgp13menFU7uTfd1aoqeTLOs42bCXya03LfmPg1v41buSXN7nxZ936to86zZr9b0FBt+V9vf3Hey7Paeh0nZduK7z+jBK1HTNku4uud5XHVG7tJmlHXyzc3L3ePir12bMPuKMrO8tjt26bcOygeOuW/ST7sjtRyW3u/HjVlU5I/7/nM33sOywGdNvdvIl41dQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACO0/8MV9LumUcAZAAAAABJRU5ErkJggg==')), 'image/png')
        if method == 'GET' and path in static_files:
            file = ROOT / 'static' / static_files[path]
            mime = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
            if file.name.endswith('.webmanifest'):
                mime = 'application/manifest+json'
            # Only explicitly versioned JS/CSS can be stored in shared browser caches.
            # HTML, JSON, session endpoints and unversioned assets remain no-store.
            query=parse_qs(env.get('QUERY_STRING',''))
            if file.suffix in ('.js','.css') and query.get('v') and query['v'][0]:
                headers[:] = [(k,v) for k,v in headers if k.lower() != 'cache-control']
                headers.append(('Cache-Control','public, max-age=2592000, immutable'))
            return respond(200, file.read_bytes(), mime)
        if not path.startswith('/api/') and path not in translation_admin_assets:
            raise Problem(404, 'not_found')

        # The Mile's FUTURE custom Shopify app — not the ChatGPT connector.
        # Disabled by default; no checkout orders can be confirmed unless the
        # app's own secret, domain and explicit feature flag are configured.
        shopify_webhook_topics = {
            '/api/v2/shopify/webhooks/orders-paid': 'orders/paid',
            '/api/v2/shopify/webhooks/orders-cancelled': 'orders/cancelled',
            '/api/v2/shopify/webhooks/refunds-create': 'refunds/create',
        }
        if path in shopify_webhook_topics and method == 'POST':
            if SITE_ROLE == 'player' or not appointments_shopify_bridge_v2.webhook_enabled():
                raise Problem(404, 'not_found')
            try:
                size = int(env.get('CONTENT_LENGTH') or '-1')
            except ValueError:
                raise Problem(400, 'invalid_content_length')
            if not 0 < size <= appointments_shopify_bridge_v2.MAX_WEBHOOK:
                raise Problem(400, 'invalid_webhook_body')
            raw = env['wsgi.input'].read(size)
            if len(raw) != size:
                raise Problem(400, 'invalid_webhook_body')
            webhook_headers = {
                'X-Shopify-Hmac-Sha256': env.get('HTTP_X_SHOPIFY_HMAC_SHA256',''),
                'X-Shopify-Webhook-Id': env.get('HTTP_X_SHOPIFY_WEBHOOK_ID',''),
                'X-Shopify-Shop-Domain': env.get('HTTP_X_SHOPIFY_SHOP_DOMAIN',''),
                'X-Shopify-Topic': env.get('HTTP_X_SHOPIFY_TOPIC',''),
            }
            try:
                with connect() as shop_c:
                    result=appointments_shopify_bridge_v2.handle_webhook(
                        shop_c, raw, webhook_headers,
                        shopify_webhook_topics[path])
            except appointments_shopify_bridge_v2.ShopifyBridgeError as exc:
                raise Problem(403 if str(exc) in (
                    'invalid_webhook_signature','invalid_webhook_shop',
                    'invalid_webhook_delivery') else 400,str(exc))
            return respond(200,{'ok':True,'result':result})

        if path == '/api/v2/shopify/app-proxy/ping' and method == 'GET':
            # Signed, read-only probe for the Shopify Dev Dashboard app proxy.
            # Never changes checkout flags, creates holds or charges customers.
            if SITE_ROLE == 'player':
                raise Problem(404,'not_found')
            try:
                appointments_shopify_bridge_v2.verify_proxy_signature(
                    env.get('QUERY_STRING',''))
            except appointments_shopify_bridge_v2.ShopifyBridgeError:
                raise Problem(403,'invalid_shopify_proxy')
            return respond(200,{'ok':True,'app_proxy_verified':True,
                                'checkout_enabled':appointments_shopify_bridge_v2.checkout_enabled()})

        if path.startswith('/api/v2/shopify/app-proxy/formulario'):
            # Formulário pré-consulta, servido em themile.pt através do app proxy
            # Shopify (assinado). Nunca no admin nem na app dos jogadores.
            if SITE_ROLE == 'player':
                raise Problem(404, 'not_found')
            sub = path[len('/api/v2/shopify/app-proxy/formulario'):]
            assets = {'.js': ('consult-form.js', 'text/javascript; charset=utf-8'),
                      '.css': ('consult-form.css', 'text/css; charset=utf-8')}
            if method == 'GET' and sub in assets:
                name, mime = assets[sub]
                return respond(200, (ROOT / 'static' / name).read_bytes(), mime)
            try:
                appointments_shopify_bridge_v2.verify_proxy_signature(env.get('QUERY_STRING', ''))
            except appointments_shopify_bridge_v2.ShopifyBridgeError:
                raise Problem(403, 'invalid_shopify_proxy')
            if method == 'GET' and sub == '':
                headers.append(('X-Robots-Tag', 'noindex, nofollow'))
                return respond(200, (ROOT / 'static' / 'consult-form.html').read_bytes(), 'text/html; charset=utf-8')
            if method == 'GET' and sub == '/encomenda':
                # Botão do email de confirmação: ?o=<id da encomenda>&s=<hmac_sha256 do Liquid>.
                qs = parse_qs(env.get('QUERY_STRING', ''))
                order_id = (qs.get('o') or [''])[0]
                signature = (qs.get('s') or [''])[0]
                try:
                    tries = max(0, min(int((qs.get('n') or ['0'])[0]), 99))
                except ValueError:
                    tries = 0
                try:
                    with connect() as form_c:
                        state, link = consult_forms_v2.for_order(form_c, order_id, signature)
                except LookupError:
                    state, link = 'invalid', None
                headers.append(('X-Robots-Tag', 'noindex, nofollow'))
                if state == 'ready':
                    headers.append(('Location', link))
                    return respond(303, b'', 'text/plain; charset=utf-8')
                refresh = ''
                if state == 'waiting' and tries < 24:
                    title = 'A preparar o teu formulário…'
                    text = 'Estamos a confirmar a tua marcação. A página abre o formulário sozinha daqui a uns segundos.'
                    refresh = ('<meta http-equiv="refresh" content="5;url=encomenda?o=%s&amp;s=%s&amp;n=%d">'
                               % (order_id, signature, tries + 1))
                elif state == 'waiting':
                    title = 'O formulário ainda não está disponível.'
                    text = ('Assim que o pagamento da marcação ficar confirmado, este botão do email abre o teu '
                            'formulário. Se já pagaste, responde ao email e enviamos-te o link.')
                elif state == 'team':
                    title = 'Vamos enviar-te o link.'
                    text = 'Não conseguimos abrir o formulário a partir deste email. A equipa vai enviar-te o link em breve.'
                else:
                    title = 'Este link não está disponível.'
                    text = 'Responde ao email da tua encomenda e enviamos-te o link do formulário.'
                page = ('<!doctype html><html lang="pt-PT"><head><meta charset="utf-8">'
                        '<meta name="viewport" content="width=device-width, initial-scale=1">'
                        '<meta name="robots" content="noindex, nofollow">' + refresh +
                        '<title>Formulário The Mile</title>'
                        '<link rel="stylesheet" href="../formulario.css?v=17"></head>'
                        '<body class="tmf"><div class="tmf-wrap"><section class="tmf-hero">'
                        '<h1>' + title + '</h1><p>' + text + '</p></section></div></body></html>')
                return respond(200, page.encode('utf-8'), 'text/html; charset=utf-8')
            token = (parse_qs(env.get('QUERY_STRING', '')).get('t') or [''])[0]
            try:
                with connect() as form_c:
                    if method == 'GET' and sub == '/dados':
                        today = datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat()
                        return respond(200, consult_forms_v2.public_view(form_c, token, today=today))
                    if method == 'GET' and sub == '/porcao':
                        image_id = (parse_qs(env.get('QUERY_STRING', '')).get('id') or [''])[0]
                        headers[:] = [(k, v) for k, v in headers if k.lower() != 'cache-control']
                        headers.append(('Cache-Control', 'private, max-age=86400'))
                        return respond(200, consult_forms_v2.portion_image(form_c, token, image_id), 'image/webp')
                    if method == 'POST' and sub == '/guardar':
                        return respond(200, consult_forms_v2.save(form_c, token, read_json(env)))
                    if method == 'POST' and sub == '/enviar':
                        return respond(200, consult_forms_v2.submit(form_c, token, read_json(env)))
            except LookupError:
                raise Problem(404, 'form_not_found')
            except ValueError as exc:
                raise Problem(400, str(exc)[:200])
            raise Problem(404, 'not_found')

        if path.startswith('/api/v2/shopify/app-proxy/pedido'):
            # Equipas · Pedidos (28/12/2026): formulário de escolha de refeições, por link de acesso
            # livre em themile.pt (app proxy Shopify, assinado). Não devolve a lista de nomes.
            if SITE_ROLE == 'player':
                raise Problem(404, 'not_found')
            sub = path[len('/api/v2/shopify/app-proxy/pedido'):]
            assets = {'.js': ('team-order.js', 'text/javascript; charset=utf-8'),
                      '.css': ('team-order.css', 'text/css; charset=utf-8'),
                      '.woff2': ('fonts/inter-tight-latin.woff2', 'font/woff2')}
            if method == 'GET' and sub in assets:
                name, mime = assets[sub]
                return respond(200, (ROOT / 'static' / name).read_bytes(), mime)
            try:
                appointments_shopify_bridge_v2.verify_proxy_signature(env.get('QUERY_STRING', ''))
            except (appointments_shopify_bridge_v2.ShopifyBridgeError, ValueError):
                raise Problem(403, 'invalid_shopify_proxy')
            headers.append(('X-Robots-Tag', 'noindex, nofollow'))
            if method == 'GET' and sub == '':
                return respond(200, (ROOT / 'static' / 'team-order.html').read_bytes(), 'text/html; charset=utf-8')
            q = parse_qs(env.get('QUERY_STRING', ''))
            token = (q.get('t') or [''])[0]
            try:
                with connect() as order_c:
                    if method == 'GET' and sub == '/dados':
                        return respond(200, team_orders_v2.public_view(order_c, token))
                    if method == 'GET' and sub == '/nomes':
                        return respond(200, team_orders_v2.public_names(order_c, token, (q.get('q') or [''])[0]))
                    if method == 'GET' and sub == '/emblema':
                        raw = team_orders_v2.public_emblem(order_c, token)
                        headers[:] = [(k, v) for k, v in headers if k.lower() != 'cache-control']
                        headers.append(('Cache-Control', 'private, max-age=3600'))
                        return respond(200, raw, 'image/png')
                    if method == 'GET' and sub == '/foto':
                        dish_id, raw = team_orders_v2.public_photo(order_c, token, (q.get('id') or [''])[0])
                        if dish_id:
                            dish = order_c.execute('SELECT image_filename FROM v2_dish_library WHERE id=?', (dish_id,)).fetchone()
                            raw = read_dish_image(order_c, dish['image_filename']) if dish else None
                        if not raw:
                            raise LookupError('not_found')
                        headers[:] = [(k, v) for k, v in headers if k.lower() != 'cache-control']
                        headers.append(('Cache-Control', 'private, max-age=86400'))
                        return respond(200, admin_library_thumbnail(raw, 720), 'image/webp')
                    if method == 'POST' and sub == '/enviar':
                        return respond(200, team_orders_v2.public_submit(order_c, token, read_json(env)))
            except LookupError as exc:
                raise Problem(404, str(exc))
            except ValueError as exc:
                raise Problem(400, str(exc)[:200])
            raise Problem(404, 'not_found')

        if path == '/api/v2/shopify/app-proxy/hold' and method == 'POST':
            if SITE_ROLE == 'player' or not appointments_shopify_bridge_v2.checkout_enabled():
                raise Problem(404, 'not_found')
            # Validate proxy HMAC *before* using any untrusted booking input.
            try:
                appointments_shopify_bridge_v2.verify_proxy(
                    env.get('QUERY_STRING',''))
            except appointments_shopify_bridge_v2.ShopifyBridgeError:
                raise Problem(403,'invalid_shopify_proxy')
            # The existing server JSON validator limits body size.
            try:
                with connect() as shop_c:
                    result=appointments_shopify_bridge_v2.create_checkout_hold(
                        shop_c, env.get('QUERY_STRING',''), read_json(env))
            except LookupError as exc:
                raise Problem(404,str(exc))
            except ValueError as exc:
                raise Problem(409 if str(exc) in (
                    'checkout_hold_conflict','checkout_idempotency_mismatch',
                    'checkout_hold_closed','booking_overlap',
                    'slot_no_longer_available','same_day_unavailable') else 400,str(exc))
            return respond(201,result)

        cookies = SimpleCookie()
        try:
            cookies.load(env.get('HTTP_COOKIE', ''))
        except Exception:
            pass
        token = cookies['mile_session'].value if 'mile_session' in cookies else ''

        with connect() as c:
            now = int(time.time())
            user = c.execute('SELECT u.*,s.csrf FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token=? AND s.expires>? AND u.active=1', (digest(token), now)).fetchone()

            if user and not (SITE_ROLE == 'both' or user['role'] == SITE_ROLE or (SITE_ROLE == 'player' and user['role'] == 'chef')
                             or (SITE_ROLE == 'admin' and user['role'] == 'nutritionist')):
                user = None

            if method != 'GET':
                origin = (env.get('HTTP_ORIGIN') or '').strip().rstrip('/')
                if origin:
                    parsed_origin = urlparse(origin)
                    origin_host = (parsed_origin.hostname or '').lower()
                    if parsed_origin.scheme not in ('https', 'http') or origin_host not in ALLOWED_ORIGIN_HOSTS:
                        logging.warning('Blocked origin: %r', origin)
                        raise Problem(403, 'origin')
                if user and not hmac.compare_digest(env.get('HTTP_X_CSRF_TOKEN', ''), user['csrf']):
                    raise Problem(403, 'csrf')

            # Chef must never inherit player/admin document or clinical endpoints.
            # Each permitted Chef endpoint verifies the athlete from this session.
            if user and user['role'] == 'chef' and path.startswith('/api/'):
                if (path not in ('/api/me','/api/login','/api/logout','/api/change-password')
                        and not path.startswith('/api/v2/chef/')):
                    raise Problem(403, 'forbidden')
            # Nutricionista (18/12/2026): lista fechada. Só passa o que estiver aqui; cada zona
            # entra na lista quando for aberta e testada (com os acessos de staff_accounts_v2).
            if user and user['role'] == 'nutritionist' and path.startswith('/api/'):
                if not staff_accounts_v2.path_open(path):
                    raise Problem(403, 'forbidden')

            # Isolated, opt-in Backoffice translations. No change to
            # existing library APIs, plans or app-language preferences.
            if path in translation_admin_assets:
                if (SITE_ROLE not in ('admin','both') or method != 'GET' or
                        os.environ.get('MILE_BACKOFFICE_TRANSLATIONS_ENABLED','0') != '1'):
                    raise Problem(404,'not_found')
                if not user:
                    raise Problem(401,'unauthorized')
                admin(user)
                if path == '/admin-translations':
                    # Compatibility for saved links: always open the Central
                    # inside the native admin workspace, never a second page.
                    params = parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True)
                    kind = params.get('entity_kind',[''])[0]
                    allowed = ('food','dish','recipe','recipe_category','supplement','plan','notification')
                    target = '/?nav=translations'
                    if kind in allowed:
                        target += '&entity_kind=' + kind
                    headers.extend([('Location',target),('Cache-Control','no-store')])
                    return respond(303,b'','text/plain; charset=utf-8')
                asset, mime = translation_admin_assets[path]
                return respond(200, (ROOT / 'static' / asset).read_bytes(), mime)

            if path in (
                '/api/v2/admin/i18n',
                '/api/v2/admin/i18n/overview',
                '/api/v2/admin/i18n/catalog',
                '/api/v2/admin/i18n/history',
                '/api/v2/admin/i18n/propose',
                '/api/v2/admin/i18n/approve',
                '/api/v2/admin/i18n/batch/preview',
                '/api/v2/admin/i18n/batch/approve',
                '/api/v2/admin/i18n/import/preview',
                '/api/v2/admin/i18n/import/submit',
                '/api/v2/admin/i18n/plans',
                '/api/v2/admin/i18n/plans/fields',
                '/api/v2/admin/i18n/plans/preview',
                '/api/v2/admin/i18n/plans/history',
                '/api/v2/admin/i18n/plans/propose',
                '/api/v2/admin/i18n/plans/approve',
                '/api/v2/admin/i18n/plans/save-approved',
                '/api/v2/admin/i18n/plans/common',
                '/api/v2/admin/i18n/plans/common/approve',
                '/api/v2/admin/i18n/plans/common/import',
                '/api/v2/admin/i18n/plans/recovery',
                '/api/v2/admin/i18n/plans/recovery/approve',
                '/api/v2/admin/i18n/auto',
                '/api/v2/admin/i18n/auto/settings',
                '/api/v2/admin/i18n/auto/glossary',
                '/api/v2/admin/i18n/auto/glossary/delete',
                '/api/v2/admin/i18n/auto/run',
                '/api/v2/admin/i18n/auto/confirm',
                '/api/v2/admin/i18n/auto/confirm-low-risk',
                '/api/v2/admin/i18n/auto/review',
                '/api/v2/admin/i18n/auto/texts',
                '/api/v2/admin/i18n/auto/dismiss',
            ):
                if (SITE_ROLE not in ('admin','both') or
                        os.environ.get('MILE_BACKOFFICE_TRANSLATIONS_ENABLED','0') != '1'):
                    raise Problem(404,'not_found')
                if not user:
                    raise Problem(401,'unauthorized')
                admin(user)
                if method not in ('GET','POST'):
                    raise Problem(404,'not_found')
                import admin_translations_http_v2
                try:
                    status, data = admin_translations_http_v2.dispatch(
                        c,site_role=SITE_ROLE,user=dict(user),path=path,
                        method=method,connect=connect,
                        query=parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True),
                        body=read_json(env) if method=='POST' else None)
                except admin_translations_http_v2.APIError as exc:
                    raise Problem(exc.status,exc.code)
                if method=='POST':
                    c.commit()
                return respond(status,data)

            # Shopify UNPUBLISHED theme preview only: anonymous, read-only,
            # allowlisted public metadata. Never expose internal admin records,
            # booking holds, payments, customer information or Google tokens.
            if path.startswith('/api/v2/public/appointments/'):
                if SITE_ROLE == 'player' or os.environ.get(
                        'MILE_BOOKING_PREVIEW_ENABLED', '0') != '1':
                    raise Problem(404, 'not_found')
                if method != 'GET':
                    raise Problem(404, 'not_found')
                origin = (env.get('HTTP_ORIGIN') or '').strip()
                public_origins = {
                    'https://themile.pt',
                    'https://www.themile.pt',
                    'https://the-mile-sports-nutrition.myshopify.com',
                }
                if origin and origin not in public_origins:
                    raise Problem(403, 'origin')
                if origin:
                    headers.extend([
                        ('Access-Control-Allow-Origin', origin),
                        ('Vary', 'Origin'),
                    ])
                raw_query = env.get('QUERY_STRING', '')
                if len(raw_query) > 500:
                    raise Problem(400, 'invalid_request')
                query = parse_qs(raw_query, keep_blank_values=True)
                if any(len(vals) != 1 for vals in query.values()):
                    raise Problem(400, 'invalid_request')
                public_root = '/api/v2/public/appointments/'
                suffix = path[len(public_root):]
                if suffix.startswith('professionals/') and suffix.endswith('/photo'):
                    # Public-facing portraits only for currently bookable professionals.
                    # The private admin photo endpoint and raw image records remain protected.
                    if query:
                        raise Problem(400, 'invalid_request')
                    match = re.fullmatch(
                        r'professionals/([0-9a-f]{32})/photo', suffix)
                    if not match:
                        raise Problem(404, 'photo_not_found')
                    professional_id = match.group(1)
                    public_people = appointments_storefront_preview_v2.public_catalog(
                        c)['professionals']
                    if not any(person['id'] == professional_id and person['has_photo']
                               for person in public_people):
                        raise Problem(404, 'photo_not_found')
                    photo_row = c.execute("""SELECT photo_data FROM appt_professional_photos
                        WHERE org_id=? AND professional_id=?""",
                        (appointments_catalog_v2.ORG_ID,
                         professional_id)).fetchone()
                    if photo_row is None:
                        raise Problem(404, 'photo_not_found')
                    return respond(200, bytes(photo_row['photo_data']), 'image/webp')
                if suffix == 'catalog':
                    if query:
                        raise Problem(400, 'invalid_request')
                    return respond(200, appointments_storefront_preview_v2.public_catalog(c))
                required = {'professional_id', 'service_id', 'mode'}
                if suffix == 'calendar-month':
                    required.add('month')
                elif suffix == 'slots':
                    required.add('date')
                else:
                    raise Problem(404, 'not_found')
                if set(query) != required:
                    raise Problem(400, 'invalid_request')
                values = {key: query[key][0] for key in required}
                try:
                    if suffix == 'calendar-month':
                        result = appointments_storefront_preview_v2.public_month(
                            c, values['professional_id'], values['service_id'],
                            values['mode'], values['month'])
                    else:
                        result = appointments_storefront_preview_v2.public_day(
                            c, values['professional_id'], values['service_id'],
                            values['mode'], values['date'])
                except LookupError:
                    raise Problem(404, 'booking_selection_not_found')
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)

            # Players can reschedule ordinary events, but cannot change nutrition or games.
            if path.startswith('/api/v2/player/events/') and method in ('PUT','DELETE'):
                if not user: raise Problem(401,'unauthorized')
                if user['role']!='player': raise Problem(403,'forbidden')
                event_id=path.rsplit('/',1)[-1]
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link:raise Problem(404,'player_not_linked')
                existing=c.execute("""SELECT kind,event_date FROM v2_calendar_events WHERE id=? AND athlete_id=?""",
                                   (event_id,link['athlete_id'])).fetchone()
                if not existing: raise Problem(404,'not_found')
                if existing['kind']=='match':raise Problem(403,'forbidden')
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat()
                if method=='DELETE':
                    if existing['event_date']<today:raise Problem(400,'past_event_locked')
                    if not events_v2.delete_event(c,link['athlete_id'],event_id):raise Problem(404,'not_found')
                    return respond(200,{'ok':True})
                body=read_json(env)
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat()
                if existing['event_date']<today or body.get('event_date','')<today:
                    raise Problem(400,'past_event_locked')
                try:
                    changed=events_v2.update_event(c,link['athlete_id'],event_id,
                        {'event_date':body.get('event_date'),'session':body.get('session')},
                        user['id'],False)
                except ValueError:raise Problem(400,'invalid_event')
                if changed is None:raise Problem(404,'not_found')
                return respond(200,{'event':changed})

            # Private internal admin work: not customer bookings, player events,
            # Google calendar writes, availability blocks or Shopify orders.
            if path.startswith('/api/v2/admin/work/'):
                if not user: raise Problem(401, 'unauthorized')
                if user['role'] == 'nutritionist':
                    # Nutricionistas (18/12/2026): veem as reuniões da equipa; criam e gerem as suas
                    # tarefas e os seus eventos (responsável = ela; bloqueio só da sua agenda).
                    try:
                        staff_accounts_v2.home_guard(c, user, '/api/v2/admin/dashboard', 'GET')
                    except PermissionError:
                        raise Problem(403, 'forbidden')
                    if path == '/api/v2/admin/work/tasks' and method == 'GET':
                        query = parse_qs(env.get('QUERY_STRING', ''))
                        return respond(200, admin_work_v2.staff_tasks(c, user['id'], (query.get('status') or ['all'])[0],
                                                                      (query.get('until') or [''])[0] or None))
                    if method in ('POST', 'PUT', 'DELETE') and (path.startswith('/api/v2/admin/work/events') or path.startswith('/api/v2/admin/work/tasks')):
                        raw = read_body(env, MAX_JSON)
                        try:
                            staff_body = json.loads(raw or b'{}')
                        except ValueError:
                            raise Problem(400, 'invalid_request')
                        if not isinstance(staff_body, dict): raise Problem(400, 'invalid_request')
                        ident = path.rsplit('/', 1)[-1]
                        try:
                            if path.startswith('/api/v2/admin/work/events/'):
                                admin_work_v2.staff_event(c, ident, user['id'])
                            if path.startswith('/api/v2/admin/work/tasks/'):
                                admin_work_v2.staff_task(c, ident, user['id'])
                        except PermissionError:
                            raise Problem(403, 'forbidden')
                        except LookupError:
                            raise Problem(404, 'not_found')
                        if method != 'DELETE':
                            staff_body['responsible_id'] = user['id']
                            if 'block_professional_ids' in staff_body:
                                mine = staff_accounts_v2.professional_of(c, user['id'])
                                staff_body['block_professional_ids'] = [p for p in (staff_body.get('block_professional_ids') or []) if p == mine]
                        env['wsgi.input'] = io.BytesIO(json.dumps(staff_body).encode())
                        env['CONTENT_LENGTH'] = str(len(json.dumps(staff_body).encode()))
                    elif not (method == 'GET' and staff_accounts_v2.is_home_path(path)):
                        raise Problem(403, 'forbidden')
                else:
                    admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    if path == '/api/v2/admin/work/admins' and method == 'GET':
                        return respond(200, admin_work_v2.professionals(c))
                    if path == '/api/v2/admin/work/events' and method == 'GET':
                        return respond(200, admin_work_v2.list_events(
                            c, (query.get('from') or [''])[0],
                            (query.get('to') or [''])[0], user['id']))
                    if path == '/api/v2/admin/work/events' and method == 'POST':
                        return respond(201, {'event': admin_work_v2.create_event(
                            c, read_json(env), user['id'])})
                    if path.startswith('/api/v2/admin/work/events/') and method in ('PUT','DELETE'):
                        identifier = path.rsplit('/',1)[-1]
                        payload = read_json(env)
                        if method == 'PUT':
                            return respond(200, {'event': admin_work_v2.update_event(
                                c, identifier, payload, user['id'])})
                        return respond(200, admin_work_v2.delete_event(c, identifier, payload, user['id']))
                    if path == '/api/v2/admin/work/tasks' and method == 'GET':
                        return respond(200, admin_work_v2.list_tasks(
                            c, (query.get('status') or ['all'])[0],
                            (query.get('until') or [''])[0] or None))
                    if path == '/api/v2/admin/work/tasks' and method == 'POST':
                        return respond(201, {'task': admin_work_v2.create_task(
                            c, read_json(env), user['id'])})
                    if path.startswith('/api/v2/admin/work/tasks/') and method in ('PUT','DELETE'):
                        identifier = path.rsplit('/',1)[-1]
                        payload = read_json(env)
                        if method == 'PUT':
                            return respond(200, {'task': admin_work_v2.update_task(
                                c, identifier, payload, user['id'])})
                        return respond(200, admin_work_v2.delete_task(c, identifier, payload))
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) == 'stale_record' else 400, str(exc))
                raise Problem(404, 'not_found')

            # Booking catalogue, separate from nutrition and players. No Shopify writes.
            # Per-professional Google OAuth. The callback requires the original
            # admin session, one-use state, and a server-side token exchange.
            if path == '/api/v2/admin/appointments/google/callback' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    org_id, professional_id = appointments_google_v2.consume_state(
                        c, (query.get('state') or [''])[0], user['id'])
                except appointments_google_v2.GoogleCalendarError:
                    raise Problem(400, 'google_invalid_state')
                if query.get('error'):
                    headers.append(('Location', '/admin-appointments?google=denied#configuracao'))
                    return respond(303, b'', 'text/plain; charset=utf-8')
                try:
                    appointments_google_v2.complete_authorization(
                        c, org_id, professional_id, (query.get('code') or [''])[0])
                except appointments_google_v2.GoogleCalendarError:
                    headers.append(('Location', '/admin-appointments?google=failed#configuracao'))
                    return respond(303, b'', 'text/plain; charset=utf-8')
                headers.append(('Location', '/admin-appointments?google=connected#configuracao'))
                return respond(303, b'', 'text/plain; charset=utf-8')

            if path == '/api/v2/admin/appointments/google/status' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    data = appointments_google_v2.status(
                        c, appointments_catalog_v2.ORG_ID,
                        (query.get('professional_id') or [''])[0])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                return respond(200, data)

            if path == '/api/v2/admin/appointments/google/start' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    data = read_json(env)
                    url = appointments_google_v2.start_authorization(
                        c, appointments_catalog_v2.ORG_ID,
                        data.get('professional_id'), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                return respond(200, {'authorization_url': url})

            if path == '/api/v2/admin/appointments/google/calendars' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    data = appointments_google_v2.calendars(
                        c, appointments_catalog_v2.ORG_ID,
                        (query.get('professional_id') or [''])[0])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                return respond(200, data)

            if path == '/api/v2/admin/appointments/google/settings' and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                body = read_json(env)
                try:
                    data = appointments_google_v2.save_selection(
                        c, appointments_catalog_v2.ORG_ID,
                        body.get('professional_id'), body)
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, data)

            if path == '/api/v2/admin/appointments/google/disconnect' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    appointments_google_v2.disconnect(
                        c, appointments_catalog_v2.ORG_ID,
                        read_json(env).get('professional_id'))
                except LookupError as exc:
                    raise Problem(404, str(exc))
                return respond(200, {'ok': True})

            # Agenda e ligação de marcações para nutricionistas (18/12/2026). O pedido só segue se
            # staff_accounts_v2.agenda_guard o aceitar (zona, profissional, marcação); a partir daí é
            # tratado como um pedido de administrador só para estas rotas da Agenda.
            # Planos (18/12/2026): mesmo modelo, com staff_accounts_v2.plans_guard; as listas
            # (planos e perfis) são filtradas pela rota com user['staff_plan_athletes'].
            staff_home = bool(user and user['role'] == 'nutritionist' and staff_accounts_v2.is_home_path(path))
            staff_plans = bool(user and user['role'] == 'nutritionist' and not staff_home and staff_accounts_v2.is_plan_path(path))
            # Clientes e ficha (18/12/2026): staff_accounts_v2.clients_guard; user['staff_people'] filtra as listas.
            staff_clients = bool(user and user['role'] == 'nutritionist' and not staff_plans and not staff_home
                                 and staff_accounts_v2.is_clients_path(path))
            # Planeamento (18/12/2026): staff_accounts_v2.planning_guard (jogadores atribuídos, bibliotecas
            # só de leitura, mensagens dos Chefs dos seus jogadores).
            staff_planning = bool(user and user['role'] == 'nutritionist' and not staff_plans and not staff_clients
                                  and not staff_home and staff_accounts_v2.is_planning_path(path))
            if (user and user['role'] == 'nutritionist'
                    and (staff_home or staff_plans or staff_clients or staff_planning
                         or path.startswith('/api/v2/admin/appointments/'))):
                guard_body = None
                if method in ('POST', 'PUT'):
                    raw = read_body(env, MAX_JSON)
                    env['wsgi.input'] = io.BytesIO(raw)
                    try:
                        guard_body = json.loads(raw)
                    except ValueError:
                        raise Problem(400, 'invalid_request')
                    if not isinstance(guard_body, dict):
                        raise Problem(400, 'invalid_request')
                guard_query = parse_qs(env.get('QUERY_STRING', ''))
                plan_scope = None
                people_scope = None
                try:
                    if staff_home:
                        new_query = guard_query
                        people_scope = staff_accounts_v2.home_guard(c, user, path, method)
                    elif staff_plans:
                        new_query = guard_query
                        plan_scope = staff_accounts_v2.plans_guard(c, user, path, method, guard_query, guard_body)
                    elif staff_clients:
                        new_query, people_scope = staff_accounts_v2.clients_guard(c, user, path, method, guard_query, guard_body)
                    elif staff_planning:
                        new_query = guard_query
                        people_scope = staff_accounts_v2.planning_guard(c, user, path, method, guard_query, guard_body)
                    elif path == '/api/v2/admin/appointments/catalog' and method == 'GET':
                        new_query = guard_query   # catálogo (só leitura): também usado na ficha
                        if staff_accounts_v2.access_of(c, user['id']).get('agenda', 'none') == 'none':
                            staff_accounts_v2.clients_level(c, user)
                    else:
                        new_query = staff_accounts_v2.agenda_guard(c, user, path, method, guard_query, guard_body)
                except PermissionError:
                    raise Problem(403, 'forbidden')
                except LookupError:
                    raise Problem(404, 'not_found')
                env['QUERY_STRING'] = urlencode(new_query, doseq=True)
                user = {**dict(user), 'role': 'admin', 'staff_role': 'nutritionist', 'staff_plan_athletes': plan_scope,
                        'staff_people': people_scope, 'staff_id': user['id']}
            if path == '/api/v2/admin/appointments/catalog' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                return respond(200, appointments_catalog_v2.catalog(c))
            if path == '/api/v2/admin/appointments/services' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    sid = appointments_catalog_v2.save_service(c, read_json(env))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(201, {'id': sid})
            if path.startswith('/api/v2/admin/appointments/services/') and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    sid = appointments_catalog_v2.save_service(c, read_json(env),
                        path.rsplit('/', 1)[-1])
                except LookupError:
                    raise Problem(404, 'service_not_found')
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, {'id': sid})
            if path == '/api/v2/admin/appointments/professionals' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    pid = appointments_catalog_v2.save_professional(c, read_json(env))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(201, {'id': pid})
            # Private professional photo, sanitized WebP, never exposed to players.
            if (path.startswith('/api/v2/admin/appointments/professionals/')
                    and path.endswith('/photo') and method in ('GET', 'PUT', 'DELETE')):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                professional_id = path.rsplit('/', 2)[-2]
                if not re.fullmatch(r'[0-9a-f]{32}', professional_id):
                    raise Problem(404, 'professional_not_found')
                existing = c.execute("""SELECT id FROM appt_professionals
                    WHERE org_id=? AND id=?""",
                    (appointments_catalog_v2.ORG_ID, professional_id)).fetchone()
                if existing is None:
                    raise Problem(404, 'professional_not_found')
                if method == 'GET':
                    photo_row = c.execute("""SELECT photo_data FROM appt_professional_photos
                        WHERE org_id=? AND professional_id=?""",
                        (appointments_catalog_v2.ORG_ID, professional_id)).fetchone()
                    if photo_row is None:
                        raise Problem(404, 'photo_not_found')
                    return respond(200, bytes(photo_row['photo_data']), 'image/webp')
                if method == 'DELETE':
                    c.execute("""DELETE FROM appt_professional_photos
                        WHERE org_id=? AND professional_id=?""",
                        (appointments_catalog_v2.ORG_ID, professional_id))
                    return respond(200, {'ok': True})
                body = read_json(env)
                photo_data, _photo_mime = prepare_admin_photo(body.get('photo'))
                c.execute("""INSERT INTO appt_professional_photos
                    (org_id,professional_id,photo_data,updated_at) VALUES(?,?,?,?)
                    ON CONFLICT(org_id,professional_id) DO UPDATE SET
                      photo_data=EXCLUDED.photo_data,updated_at=EXCLUDED.updated_at""",
                    (appointments_catalog_v2.ORG_ID,professional_id,photo_data,int(time.time())))
                return respond(200, {'ok': True})
            if path.startswith('/api/v2/admin/appointments/professionals/') and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    pid = appointments_catalog_v2.save_professional(c, read_json(env),
                        path.rsplit('/', 1)[-1])
                except LookupError:
                    raise Problem(404, 'professional_not_found')
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, {'id': pid})
            # Publishing periods and manual exceptions (admin only, organization-scoped).
            if path == '/api/v2/admin/appointments/schedule' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    result = appointments_availability_v2.periods(
                        c, appointments_catalog_v2.ORG_ID,
                        (query.get('professional_id') or [''])[0],
                        (query.get('from') or [''])[0],
                        (query.get('to') or [''])[0])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            # A single read-only month request for the backoffice booking calendar.
            # The output excludes Google Calendar and Sesami until integrated.
            if path == '/api/v2/admin/appointments/calendar-month' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    result = appointments_availability_v2.month_preview(
                        c, appointments_catalog_v2.ORG_ID,
                        (query.get('professional_id') or [''])[0],
                        (query.get('service_id') or [''])[0],
                        (query.get('mode') or [''])[0],
                        (query.get('month') or [''])[0],
                        exclude_booking_id=(query.get('exclude_booking_id') or [''])[0],
                        exclude_hold_id=(query.get('exclude_hold_id') or [''])[0],
                        any_professional=(query.get('any_professional') or [''])[0] == '1')
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            if path == '/api/v2/admin/appointments/slots-preview' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    result = appointments_availability_v2.preview(
                        c, appointments_catalog_v2.ORG_ID,
                        (query.get('professional_id') or [''])[0],
                        (query.get('service_id') or [''])[0],
                        (query.get('mode') or [''])[0],
                        (query.get('date') or [''])[0],
                        exclude_booking_id=(query.get('exclude_booking_id') or [''])[0],
                        exclude_hold_id=(query.get('exclude_hold_id') or [''])[0],
                        any_professional=(query.get('any_professional') or [''])[0] == '1')
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            if path == '/api/v2/admin/appointments/availability/copy' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                try:
                    result = appointments_availability_v2.copy_periods(
                        c, read_json(env))
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc)=='overlapping_period' else 400, str(exc))
                return respond(200, result)
            if path in ('/api/v2/admin/appointments/availability',
                        '/api/v2/admin/appointments/blocks') and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                kind = 'availability' if path.endswith('/availability') else 'block'
                try:
                    identifier = appointments_availability_v2.save_period(
                        c, kind, read_json(env))
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc)=='overlapping_period' else 400, str(exc))
                return respond(201, {'id': identifier})
            if method == 'DELETE' and (
                    path.startswith('/api/v2/admin/appointments/availability/')
                    or path.startswith('/api/v2/admin/appointments/blocks/')):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                kind = 'availability' if '/availability/' in path else 'block'
                try:
                    appointments_availability_v2.remove_period(
                        c, kind, path.rsplit('/',1)[-1])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                return respond(200, {'ok': True})
            # Phase 6.1: checkout holds are ADMIN-ONLY for controlled testing.
            # No storefront, app proxy, payment or Shopify webhook endpoints yet.
            if path == '/api/v2/admin/appointments/checkout/google-readiness' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                return respond(200,appointments_launch_readiness_v2.readiness(c))
            if path == '/api/v2/admin/appointments/checkout/webhook-setup' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                return respond(200,appointments_shopify_registration_v2.setup_status())
            if path == '/api/v2/admin/appointments/checkout/register-paid-webhook' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try:
                    result=appointments_shopify_registration_v2.register_paid_webhook()
                except appointments_shopify_registration_v2.ShopifyRegistrationError as exc:
                    reason=str(exc)
                    raise Problem(409 if reason=='shopify_registration_not_ready' else 503,reason)
                return respond(200,result)
            if path == '/api/v2/admin/appointments/checkout/smoke-test' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try:
                    result=appointments_shopify_smoke_v2.run_signed_smoke(c)
                except appointments_shopify_smoke_v2.SmokeTestError as exc:
                    raise Problem(409 if str(exc)=='smoke_webhook_not_configured' else 503,
                                  str(exc))
                return respond(200,result)
            if path == '/api/v2/admin/appointments/checkout/paid-booking-smoke-test' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try:
                    result=appointments_shopify_paid_booking_smoke_v2.run_paid_booking_smoke(c)
                except appointments_shopify_paid_booking_smoke_v2.PaidBookingSmokeError as exc:
                    reason=str(exc)
                    raise Problem(409 if reason in (
                        'paid_smoke_webhook_not_configured',
                        'paid_smoke_requires_checkout_off',
                        'paid_smoke_no_mapped_service') else 503,reason)
                return respond(200,result)
            # Pagamentos por rever (18/12/2026): ver, confirmar a marcação (se a hora estiver livre) ou arquivar.
            if path == '/api/v2/admin/appointments/checkout/reviews' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                return respond(200,appointments_shopify_bridge_v2.list_reviews(c))
            if (path.startswith('/api/v2/admin/appointments/checkout/reviews/') and method == 'POST'
                    and path.rsplit('/',1)[-1] in ('confirm','dismiss')):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                bits = path.strip('/').split('/')
                if len(bits) != 8: raise Problem(404,'not_found')
                try:
                    if bits[7] == 'confirm':
                        result = appointments_shopify_bridge_v2.confirm_review(c, bits[6], read_json(env), user['id'])
                    else:
                        result = appointments_shopify_bridge_v2.dismiss_review(c, bits[6], user['id'])
                except LookupError:
                    raise Problem(404,'not_found')
                except ValueError as exc:
                    raise Problem(409,str(exc))
                return respond(200,result)
            if path == '/api/v2/admin/appointments/checkout/payment-status' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                return respond(200,appointments_shopify_bridge_v2.payment_summary(c))
            if path == '/api/v2/admin/appointments/rules' and method in ('GET','PUT'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                if method == 'GET':
                    return respond(200, appointments_rules_v2.get(c))
                try:
                    saved = appointments_rules_v2.save(c, read_json(env))
                except ValueError as exc:
                    raise Problem(409 if str(exc) == 'stale_booking_rules'
                                  else 400, str(exc))
                return respond(200, saved)
            if path == '/api/v2/admin/appointments/checkout/status' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                return respond(200,appointments_checkout_v2.summary(c))
            if path == '/api/v2/admin/appointments/checkout/holds' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try:
                    result = appointments_checkout_v2.start_hold(
                        c, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404,str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in (
                        'checkout_hold_conflict','checkout_idempotency_mismatch',
                        'checkout_hold_closed','booking_overlap','slot_no_longer_available') else 400,str(exc))
                return respond(201,result)
            if (path.startswith('/api/v2/admin/appointments/checkout/holds/')
                    and path.endswith('/release') and method == 'POST'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                hold_id = path.split('/')[-2]
                try:
                    result=appointments_checkout_v2.release_hold(
                        c,hold_id,user['id'])
                except LookupError as exc:
                    raise Problem(404,str(exc))
                return respond(200,result)
            # Phase 4.1: internal manual bookings; no Shopify or Google side-effects.
            if path == '/api/v2/admin/appointments/bookings' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    result = appointments_bookings_v2.list_bookings(
                        c, (query.get('from') or [''])[0],
                        (query.get('to') or [''])[0],
                        (query.get('professional_id') or [''])[0],
                        (query.get('service_id') or [''])[0],
                        (query.get('status') or ['all'])[0])
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            if path == '/api/v2/admin/appointments/bookings' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                body = read_json(env)
                try:
                    identifier = appointments_bookings_v2.create(
                        c, body, user['id'])
                    # Marcação feita a partir de um cliente: fica logo ligada ao perfil
                    # de Consulta, sem depender do email (01/12/2026).
                    consult_id = body.get('consult_client_id') if isinstance(body, dict) else None
                    note = body.get('note') if isinstance(body, dict) else None
                    if isinstance(note, str) and note.strip():
                        appointments_bookings_v2.set_note(
                            c, identifier, {'source': 'manual', 'note': note}, user['id'])
                    if consult_id:
                        consult_clients_v2.link_booking(c, 'manual', identifier, consult_id, user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('booking_overlap','checkout_hold_conflict','event_overlap') else 400, str(exc))
                return respond(201, {'id': identifier, 'consult_client_id': consult_id or None})
            if (path.startswith('/api/v2/admin/appointments/bookings/paid/')
                    and path.endswith('/cancel') and method == 'POST'):
                # Paga no site, cancelada no backoffice: liberta o horário; o
                # reembolso faz-se na Shopify (04/12/2026).
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                try:
                    appointments_shopify_bridge_v2.cancel_paid(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('stale_booking','booking_cancelled') else 400, str(exc))
                return respond(200, {'ok': True})
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and method == 'DELETE' and '/paid/' not in path):
                # Eliminar de vez: só marcações do backoffice (sem pagamento).
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',1)[-1]
                try:
                    appointments_bookings_v2.delete(c, identifier, user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409, str(exc))
                return respond(200, {'ok': True})
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/cancel') and method == 'POST'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                body = read_json(env)
                try:
                    appointments_bookings_v2.cancel(
                        c, identifier, body.get('version'), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) == 'stale_booking' else 400, str(exc))
                return respond(200, {'ok': True})
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/history') and method == 'GET'):
                # Histórico de uma marcação (só leitura).
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                source = (parse_qs(env.get('QUERY_STRING','')).get('source') or [''])[0]
                try:
                    return respond(200, appointments_bookings_v2.booking_history(c, identifier, source))
                except LookupError as exc:
                    raise Problem(404, str(exc))
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/no-show') and method == 'POST'):
                # Falta (só indicação da equipa): não mexe em pagamento nem confirmação.
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                try:
                    result = appointments_bookings_v2.set_no_show(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('booking_cancelled','booking_in_future') else 400, str(exc))
                return respond(200, result)
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/display-name') and method == 'POST'):
                # Nome na agenda (quem vem à consulta); os dados da encomenda não mudam.
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                try:
                    result = appointments_bookings_v2.set_display_name(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/visit-kind') and method == 'POST'):
                # 1.ª consulta / seguimento só no backoffice; a encomenda não muda.
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                try:
                    result = appointments_bookings_v2.set_visit_kind(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/note') and method == 'POST'):
                # Nota interna da marcação (backoffice e pagas no site).
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                try:
                    result = appointments_bookings_v2.set_note(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(400, str(exc))
                return respond(200, result)
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and path.endswith('/confirmation') and method == 'POST'):
                # Presença confirmada pelo cliente/equipa; independente do pagamento.
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',2)[-2]
                try:
                    result = appointments_bookings_v2.set_confirmation(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) == 'booking_cancelled' else 400, str(exc))
                return respond(200, result)
            if (path.startswith('/api/v2/admin/appointments/bookings/paid/')
                    and method == 'PUT'):
                # Marcações pagas no site: só se muda dia, hora ou profissional.
                # Cancelamentos fazem-se na Shopify (reembolso) e chegam por webhook.
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',1)[-1]
                try:
                    appointments_shopify_bridge_v2.reschedule_paid(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('booking_overlap','checkout_hold_conflict','stale_booking','booking_cancelled') else 400, str(exc))
                return respond(200, {'id': identifier})
            if (path.startswith('/api/v2/admin/appointments/bookings/')
                    and method == 'PUT'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier = path.rsplit('/',1)[-1]
                try:
                    appointments_bookings_v2.reschedule(
                        c, identifier, read_json(env), user['id'])
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('booking_overlap','checkout_hold_conflict','stale_booking','event_overlap') else 400, str(exc))
                return respond(200, {'id': identifier})
            # Consultas: listas, ficha e registo de cada consulta (Nota e Fecho).
            if path == '/api/v2/admin/consultations' or path.startswith('/api/v2/admin/consultations/'):
                if not user: raise Problem(401, 'unauthorized')
                # Administradores: tudo. Nutricionistas (18/12/2026): só a zona Consultas, e só as suas clientes.
                try:
                    allowed = staff_accounts_v2.consult_scope(c, user)
                except PermissionError:
                    raise Problem(403, 'forbidden')
                parts = path[len('/api/v2/admin/consultations'):].strip('/').split('/') if path != '/api/v2/admin/consultations' else []
                lisbon_today = datetime.now(ZoneInfo('Europe/Lisbon')).date()
                try:
                    if allowed is not None:
                        if parts and parts[0] == 'clients' and len(parts) >= 2:
                            staff_accounts_v2.require_client(allowed, parts[1])
                        elif parts and parts[0] == 'bookings' and len(parts) >= 3:
                            staff_accounts_v2.require_client(allowed, consult_sessions_v2.booking_client(c, parts[1], parts[2]))
                        elif parts and parts[0] == 'sessions' and len(parts) >= 2:
                            staff_accounts_v2.require_client(allowed, consult_sessions_v2.session_client(c, parts[1]))
                        elif parts == ['plan-notes']:
                            athlete = (parse_qs(env.get('QUERY_STRING', '')).get('athlete_id') or [''])[0]
                            staff_accounts_v2.require_client(allowed, consult_sessions_v2.athlete_client(c, athlete))
                        elif parts:
                            raise Problem(404, 'not_found')
                    if not parts and method == 'GET':
                        if allowed is None:
                            consult_clients_v2.sync(c)
                        return respond(200, consult_sessions_v2.workspace(c, lisbon_today, allowed=allowed))
                    if len(parts) == 2 and parts[0] == 'clients' and method == 'GET':
                        return respond(200, consult_sessions_v2.client_view(c, parts[1], lisbon_today))
                    if len(parts) == 3 and parts[0] == 'clients' and parts[2] == 'past-notes' and method == 'GET':
                        exclude = (parse_qs(env.get('QUERY_STRING', '')).get('exclude') or [None])[0]
                        return respond(200, consult_history_v2.past_notes(c, parts[1], exclude))
                    if len(parts) == 3 and parts[0] == 'clients' and parts[2] == 'anamnesis' and method == 'GET':
                        return respond(200, consult_forms_v2.anamnesis(c, parts[1]))
                    if len(parts) == 3 and parts[0] == 'clients' and parts[2] == 'anamnesis' and method == 'PUT':
                        return respond(200, {'form': consult_forms_v2.save_anamnesis(c, parts[1], read_json(env), user['id'])})
                    if len(parts) == 3 and parts[0] == 'clients' and parts[2] == 'form' and method == 'POST':
                        return respond(200, {'form': consult_forms_v2.ensure(c, parts[1], user['id'])})
                    if len(parts) == 3 and parts[0] == 'bookings' and method == 'GET':
                        return respond(200, consult_sessions_v2.session(c, parts[1], parts[2]))
                    if len(parts) == 4 and parts[0] == 'bookings' and parts[3] == 'start' and method == 'POST':
                        return respond(200, consult_sessions_v2.start(c, parts[1], parts[2], user['id']))
                    if len(parts) == 2 and parts[0] == 'sessions' and method == 'PUT':
                        return respond(200, {'version': consult_sessions_v2.save(c, parts[1], read_json(env), user['id'])})
                    if len(parts) == 2 and parts[0] == 'sessions' and method == 'DELETE':
                        if allowed is not None: raise Problem(403, 'forbidden')
                        return respond(200, consult_sessions_v2.discard(c, parts[1]))
                    if len(parts) == 3 and parts[0] == 'sessions' and parts[2] == 'assessment' and method == 'PUT':
                        return respond(200, {'assessment': consult_sessions_v2.save_assessment(c, parts[1], read_json(env), user['id'])})
                    if len(parts) == 3 and parts[0] == 'sessions' and parts[2] == 'reopen' and method == 'POST':
                        body = read_json(env)
                        return respond(200, {'version': consult_sessions_v2.reopen(c, parts[1], body.get('version'), user['id'])})
                    if parts == ['plan-notes'] and method == 'GET':
                        query = parse_qs(env.get('QUERY_STRING', ''))
                        return respond(200, {'notes': consult_sessions_v2.plan_notes(
                            c, (query.get('athlete_id') or [''])[0], (query.get('plan_type') or [''])[0])})
                    if len(parts) == 3 and parts[0] == 'sessions' and parts[2] == 'applied' and method == 'POST':
                        body = read_json(env)
                        return respond(200, {'applied': consult_sessions_v2.set_applied(
                            c, parts[1], body.get('key'), body.get('applied'), user['id'])})
                    if len(parts) == 3 and parts[0] == 'sessions' and parts[2] == 'close' and method == 'POST':
                        body = read_json(env)
                        return respond(200, {'version': consult_sessions_v2.close(c, parts[1], body.get('version'), user['id'])})
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('stale_session', 'session_closed', 'session_open', 'stale_assessment') else 400, str(exc))
                raise Problem(404, 'not_found')
            # Clientes de consulta (fase 1): perfil central, só gestão (admin).
            if path == '/api/v2/admin/consult-clients' or path.startswith('/api/v2/admin/consult-clients/'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                parts = path[len('/api/v2/admin/consult-clients'):].strip('/').split('/') if path != '/api/v2/admin/consult-clients' else []
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    if not parts and method == 'GET':
                        if not user_is_staff(user):
                            consult_clients_v2.sync(c)
                        listed = consult_clients_v2.list_clients(
                            c, (query.get('q') or [''])[0], (query.get('status') or ['active'])[0])
                        if user_is_staff(user) and user.get('staff_people') is not None:
                            mine = staff_accounts_v2.visible_clients(c, user['staff_id'])
                            listed['clients'] = [x for x in listed['clients']
                                                 if x.get('id') in mine or x.get('athlete_id') in user['staff_people']]
                        return respond(200, listed)
                    if not parts and method == 'POST':
                        payload = read_json(env)
                        if user_is_staff(user):
                            # Nutricionista: a cliente fica dela (responsável = a sua profissional na agenda).
                            payload = {**payload, 'active_professional_id': staff_accounts_v2.professional_of(c, user['staff_id']) or None}
                        new_id = consult_clients_v2.create(c, payload, user['id'])
                        consult_app_link_v2.ensure_profile(c, new_id, user['id'])  # quem está em Clientes está em tudo
                        athlete = c.execute("SELECT athlete_id FROM consult_clients WHERE id=?", (new_id,)).fetchone()
                        if user_is_staff(user) and athlete and athlete['athlete_id']:
                            staff_accounts_v2.claim_new_client(c, athlete['athlete_id'], user['staff_id'])
                        return respond(201, {'id': new_id, 'athlete_id': athlete['athlete_id'] if athlete else None})
                    if parts == ['unassigned'] and method == 'GET':
                        consult_clients_v2.sync(c)
                        return respond(200, consult_clients_v2.unassigned(c))
                    if parts == ['birthdays'] and method == 'GET':
                        found = consult_clients_v2.birthdays(c, (query.get('date') or [''])[0])
                        if user_is_staff(user) and user['staff_people'] is not None:
                            mine = staff_accounts_v2.visible_clients(c, user['staff_id'])
                            found['birthdays'] = [b for b in found['birthdays'] if b['id'] in mine]
                        return respond(200, found)
                    if parts == ['link'] and method == 'POST':
                        body = read_json(env)
                        consult_clients_v2.link_booking(c, body.get('kind'), body.get('booking_id'), body.get('client_id'), user['id'])
                        return respond(200, {'ok': True})
                    if len(parts) == 1 and method == 'GET':
                        return respond(200, consult_clients_v2.get_client(c, parts[0]))
                    if len(parts) == 1 and method == 'PUT':
                        return respond(200, {'version': consult_clients_v2.update(c, parts[0], read_json(env), user['id'])})
                    if len(parts) == 2 and parts[1] in ('confirm', 'archive') and method == 'POST':
                        body = read_json(env)
                        status = 'confirmed' if parts[1] == 'confirm' else 'archived'
                        version = consult_clients_v2.set_status(c, parts[0], status, body.get('version'), user['id'])
                        if status == 'confirmed' and consult_app_link_v2.ensure_profile(c, parts[0], user['id']) == 'created':
                            version += 1
                        return respond(200, {'version': version})
                    # Acesso à app de um cliente de Consulta (só quando a equipa ativa).
                    if len(parts) == 2 and parts[1] == 'app' and method == 'GET':
                        return respond(200, {'app': consult_app_link_v2.app_status(c, parts[0]),
                                             'candidates': consult_app_link_v2.candidates(c, parts[0])})
                    if len(parts) == 2 and parts[1] == 'app-access' and method == 'POST':
                        try:
                            status = consult_app_link_v2.create_app_access(c, parts[0], read_json(env), user['id'], password_hash)
                        except ValueError as exc:
                            if str(exc) in ('username_exists', 'already_linked'): raise Problem(409, str(exc))
                            if str(exc) == 'invalid_initial_weight': raise Problem(400, 'invalid_initial_weight')
                            raise
                        return respond(201, {'app': status})
                    if len(parts) == 2 and parts[1] == 'app-link' and method == 'POST':
                        try:
                            status = consult_app_link_v2.link(c, parts[0], read_json(env).get('athlete_id'), user['id'])
                        except ValueError as exc:
                            if str(exc) in ('already_linked', 'athlete_already_linked'): raise Problem(409, str(exc))
                            raise
                        return respond(200, {'app': status})
                    # Registos de consultas anteriores (só data e notas).
                    if len(parts) == 2 and parts[1] == 'history-notes' and method == 'GET':
                        return respond(200, {'notes': consult_history_v2.for_client(c, parts[0])})
                    if len(parts) == 2 and parts[1] == 'history-notes' and method == 'POST':
                        return respond(201, {'note': consult_history_v2.create(c, parts[0], read_json(env), user['id'])})
                    if len(parts) == 3 and parts[1] == 'history-notes' and method == 'PUT':
                        return respond(200, {'note': consult_history_v2.update(c, parts[0], parts[2], read_json(env), user['id'])})
                    if len(parts) == 3 and parts[1] == 'history-notes' and method == 'DELETE':
                        return respond(200, consult_history_v2.delete(c, parts[0], parts[2]))
                    if len(parts) == 1 and method == 'DELETE':
                        # Eliminar de vez: só registos sem dados (os outros arquivam-se).
                        # As marcações do backoffice ligadas (só da agenda) são apagadas também.
                        body = read_json(env)
                        row = consult_clients_v2._row(c, parts[0], consult_clients_v2.ORG_ID)
                        if not isinstance(body, dict) or body.get('version') != row['version']:
                            raise ValueError('stale_client')
                        reason, manual_ids = consult_clients_v2.delete_check(c, parts[0])
                        if reason: raise ValueError(reason)
                        try:
                            for booking_id in manual_ids:
                                appointments_bookings_v2.delete(c, booking_id, user['id'])
                            consult_clients_v2.purge(c, parts[0])
                            c.commit()
                        except Exception:
                            c.rollback()
                            raise
                        return respond(200, {'deleted': parts[0], 'bookings_deleted': len(manual_ids)})
                    if len(parts) == 2 and parts[1] == 'merge' and method == 'POST':
                        body = read_json(env)
                        moved = consult_clients_v2.merge(c, parts[0], body.get('target_id'), user['id'])
                        consult_app_link_v2.move_profile_on_merge(c, parts[0], body.get('target_id'))
                        return respond(200, {'moved': moved})
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('stale_client', 'client_archived', 'stale_note') else 400, str(exc))
                raise Problem(404, 'not_found')
            if path.startswith('/api/v2/admin/appointments/'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                raise Problem(404, 'not_found')

            if path == '/api/v2/supplement-library/transfer' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                rows=c.execute("SELECT id,name,dose,moment,rule,note,timing_text,image_data,prescriptions_json,package_kind,package_size,package_unit FROM v2_supplement_library ORDER BY name").fetchall()
                data=json.dumps({'format':'the-mile-supplements-v1','items':[dict(r) for r in rows]},ensure_ascii=False).encode()
                if len(data)>5*1024*1024: raise Problem(413,'library_too_large')
                headers.append(('Content-Disposition','attachment; filename="the-mile-suplementos.json"'))
                return respond(200,data,'application/json; charset=utf-8')
            if path == '/api/v2/supplement-library/transfer' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                payload=read_json(env)
                items=payload.get('items')
                if payload.get('format')!='the-mile-supplements-v1' or not isinstance(items,list) or len(items)>500:
                    raise Problem(400,'invalid_package')
                existing={r['name'].strip().casefold() for r in c.execute('SELECT name FROM v2_supplement_library').fetchall()}
                added=0
                try:
                    for item in items:
                        if not isinstance(item,dict): raise ValueError()
                        name=str(item['name']).strip()
                        if not name: raise ValueError()
                        if name.casefold() in existing: continue
                        supplements_v2.library_save(c,{'name':name,'dose':item['dose'],'moment':item['moment'],'rule':item['rule'],'note':item['note'],'timing_text':item['timing_text'],'image_data':item['image_data'],**{k:item[k] for k in ('package_kind','package_size','package_unit') if k in item},**({'prescriptions':json.loads(item['prescriptions_json'])} if json.loads(item['prescriptions_json']) else {})})
                        existing.add(name.casefold())
                        added+=1
                    c.commit()
                except (ValueError,KeyError,TypeError):
                    c.rollback()
                    raise Problem(400,'invalid_package')
                return respond(200,{'imported':added,'total':len(items)})
            if path == '/api/v2/supplement-library/bulk-preview' and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                try: result=supplements_v2.library_bulk_zip(c,body.get('package_base64',''),False)
                except ValueError:raise Problem(400,'invalid_supplement_package')
                return respond(200,result)
            if path == '/api/v2/supplement-library/bulk-import' and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                if body.get('confirmation')!='IMPORTAR':raise Problem(400,'confirmation_required')
                try: result=supplements_v2.library_bulk_zip(c,body.get('package_base64',''),True)
                except ValueError:raise Problem(400,'invalid_supplement_package')
                return respond(200,result)
            # Detailed read-only comparison of active publications against the food library.
            if path == '/api/v2/food-plan-migration-comparison' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                import re as _audit_re
                import unicodedata as _audit_ud
                def _audit_key(value):
                    value=_audit_ud.normalize('NFKC',str(value or '')).casefold()
                    return ' '.join(value.split())
                foods=c.execute("SELECT id,display_name,base_name,variant,kcal,protein_g,carbs_g,fat_g FROM v2_food_library WHERE active=1").fetchall()
                by_display={}
                by_base={}
                for food in foods:
                    by_display.setdefault(_audit_key(food['display_name']),[]).append(food)
                    by_base.setdefault(_audit_key(food['base_name']),[]).append(food)
                rows=c.execute("""SELECT p.id,p.athlete_id,a.name AS athlete_name,p.color,p.snapshot_json
                    FROM v2_plan_publications p JOIN v2_athletes a ON a.id=p.athlete_id
                    WHERE p.replaced_at IS NULL ORDER BY a.name,p.color""").fetchall()
                reports=[]
                totals={'plans':len(rows),'options':0,'food_items':0,'exact':0,'ambiguous':0,'unmatched':0,
                    'missing_quantity':0,'nutrition_comparable':0,'nutrition_mismatch':0}
                for row in rows:
                    snapshot=json.loads(row['snapshot_json'])
                    groups=plan_import_v2.enrich_groups(snapshot.get('groups',[]))
                    report={'athlete_name':row['athlete_name'],'athlete_id':row['athlete_id'],
                        'color':row['color'],'publication_id':row['id'],'groups':len(groups),
                        'options':0,'food_items':0,'exact':0,'ambiguous':0,'unmatched':0,
                        'missing_quantity':0,'nutrition_comparable':0,'nutrition_mismatch':0,
                        'issues':[]}
                    for gi,group in enumerate(groups):
                        for oi,option in enumerate(group.get('options',[])):
                            report['options']+=1
                            for ii,item in enumerate(option.get('items',[])):
                                if item.get('kind')!='food': continue
                                report['food_items']+=1
                                name=str(item.get('name') or '').strip()
                                key=_audit_key(name)
                                matches=by_display.get(key,[])
                                match_basis='display_name'
                                if not matches:
                                    matches=by_base.get(key,[])
                                    match_basis='base_name'
                                issue={'group':gi,'option':oi,'item':ii,'name':name,
                                    'quantity':item.get('quantity'),'match_basis':match_basis}
                                if len(matches)==1:
                                    report['exact']+=1
                                    issue['food_id']=matches[0]['id']
                                elif len(matches)>1:
                                    report['ambiguous']+=1
                                    issue['reason']='ambiguous_food_name'
                                    issue['candidate_ids']=[f['id'] for f in matches[:12]]
                                else:
                                    report['unmatched']+=1
                                    issue['reason']='food_name_not_found'
                                quantity=str(item.get('quantity') or '').strip()
                                grams=_audit_re.fullmatch(r'(\\d+(?:[.,]\\d+)?)\\s*(?:g|gr|gramas?)',quantity,flags=_audit_re.I)
                                if not grams:
                                    report['missing_quantity']+=1
                                    issue['quantity_review']='not_unambiguous_grams'
                                if len(matches)==1 and grams and isinstance(item.get('nutrients'),dict):
                                    grams_value=float(grams.group(1).replace(',','.'))
                                    source=item['nutrients']
                                    keys=('kcal','protein_g','carbs_g','fat_g')
                                    try:
                                        original={k:float(str(source[k]).replace(',','.')) for k in keys}
                                        computed={k:float(matches[0][k])*grams_value/100 for k in keys}
                                        delta={k:round(computed[k]-original[k],2) for k in keys}
                                        report['nutrition_comparable']+=1
                                        if abs(delta['kcal'])>2 or any(abs(delta[k])>0.5 for k in keys[1:]):
                                            report['nutrition_mismatch']+=1
                                            issue['nutrition_delta']=delta
                                            issue['reason']='nutrition_mismatch'
                                    except (ValueError,TypeError,KeyError):
                                        issue['nutrition_review']='unparseable_source_nutrients'
                                if issue.get('reason') or issue.get('quantity_review') or issue.get('nutrition_review'):
                                    report['issues'].append(issue)
                    for key in totals:
                        if key!='plans':totals[key]+=report[key]
                    reports.append(report)
                return respond(200,{'read_only':True,'matching_policy':'exact_normalized_display_name_then_base_name',
                    'nutrition_policy':'only explicit grams and source nutrients; library assumed per 100g; tolerance 2 kcal and 0.5g',
                    'summary':totals,'plans':reports})
            # Read-only migration inventory. Never imports, edits, or publishes plans.
            if path == '/api/v2/food-plan-migration-audit' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                athletes=c.execute("""SELECT a.id,a.name,l.user_id
                    FROM v2_athletes a LEFT JOIN v2_player_links l ON l.athlete_id=a.id
                    WHERE a.archived_at IS NULL ORDER BY a.name""").fetchall()
                imports=c.execute("""SELECT athlete_id,color,status,COUNT(*) AS total
                    FROM v2_plan_imports GROUP BY athlete_id,color,status""").fetchall()
                publications=c.execute("""SELECT athlete_id,color,COUNT(*) AS total,
                    SUM(CASE WHEN replaced_at IS NULL THEN 1 ELSE 0 END) AS active
                    FROM v2_plan_publications GROUP BY athlete_id,color""").fetchall()
                draft_rows=c.execute("SELECT id,content FROM v2_food_plan_drafts").fetchall()
                by_athlete={}
                for a in athletes:
                    by_athlete[a['id']]={'athlete_id':a['id'],'name':a['name'],
                        'linked_player':bool(a['user_id']),'imports':[],
                        'publications':[],'editor_drafts':[]}
                for item in imports:
                    if item['athlete_id'] in by_athlete:
                        by_athlete[item['athlete_id']]['imports'].append({
                            'color':item['color'],'status':item['status'],'count':item['total']})
                for item in publications:
                    if item['athlete_id'] in by_athlete:
                        by_athlete[item['athlete_id']]['publications'].append({
                            'color':item['color'],'count':item['total'],'active':item['active']})
                user_to_athlete={a['user_id']:a['id'] for a in athletes if a['user_id']}
                unmatched_drafts=0
                for item in draft_rows:
                    try: data=json.loads(item['content'])
                    except (ValueError,TypeError):
                        unmatched_drafts+=1
                        continue
                    athlete_id=user_to_athlete.get(str(data.get('player_id') or ''))
                    if athlete_id in by_athlete:
                        by_athlete[athlete_id]['editor_drafts'].append({
                            'id':item['id'],'plan_type':data.get('plan_type'),
                            'meal_count':len(data.get('meals') or [])})
                    else: unmatched_drafts+=1
                foods=c.execute("SELECT COUNT(*) AS total, SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) AS active FROM v2_food_library").fetchone()
                result=list(by_athlete.values())
                return respond(200,{'read_only':True,'athletes':result,
                    'summary':{'athletes':len(result),
                        'linked_players':sum(1 for a in result if a['linked_player']),
                        'athletes_with_imports':sum(1 for a in result if a['imports']),
                        'athletes_with_active_publications':sum(1 for a in result if any(p['active'] for p in a['publications'])),
                        'editor_drafts':len(draft_rows),'unmatched_editor_drafts':unmatched_drafts,
                        'food_library_total':foods['total'],'food_library_active':foods['active'] or 0}})
            if path == '/api/v2/food-plan-drafts/post-training-transfer' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                try:
                    result=food_plan_drafts_v2.transfer_post_training(c,body.get('source_ids'),body.get('dry_run') is not False)
                except ValueError as error:
                    raise Problem(409,str(error))
                return respond(200,{'transfer':result})
            # Export exactly the saved editor draft, without publication side effects.
            if path.startswith('/api/v2/food-plan-drafts/') and path.endswith('/pdf') and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5 or parts[:3]!=['api','v2','food-plan-drafts'] or parts[4]!='pdf':
                    raise Problem(404,'not_found')
                draft=food_plan_drafts_v2.get(c,parts[3])
                if draft is None: raise Problem(404,'not_found')
                query=parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True)
                raw=query.get('meals')
                if raw is not None and (len(raw)!=1 or not raw[0] or len(raw[0])>500):
                    raise Problem(400,'invalid_pdf_meals')
                selected=raw[0].split(',') if raw is not None else None
                try: pdf=food_plan_pdf_export_v2.render_editor_pdf(c,draft,selected)
                except ValueError: raise Problem(409,'plan_pdf_incomplete')
                headers.append(('Content-Disposition', 'attachment; filename="the-mile-plano.pdf"'))
                return respond(200,pdf,'application/pdf')
            if path.startswith('/api/v2/food-plan-drafts/') and path.endswith('/publish') and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                ident=path.split('/')[-2]
                body=read_json(env)
                try: approved=food_plan_publications_v2.publish(c,ident,body.get('updated_at'))
                except ValueError as error: raise Problem(409,str(error))
                return respond(200,{'publication':approved,'scope':'planning_and_player_app'})
            if path.startswith('/api/v2/food-plan-drafts/') and path.endswith('/discard') and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                ident=path.split('/')[-2]
                body=read_json(env)
                try: result=food_plan_publications_v2.discard_changes(c,ident,body.get('updated_at'))
                except LookupError: raise Problem(404,'not_found')
                except ValueError as error: raise Problem(409,str(error))
                return respond(200,result)
            if path == '/api/v2/food-plan-drafts' and method in ('GET','POST'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                if method == 'GET':
                    from general_free_rollout_v2 import eligible
                    pilot_ids = [str(row['id']) for row in c.execute(
                        "SELECT id FROM v2_athletes WHERE archived_at IS NULL").fetchall()
                        if eligible(row['id'])]
                    scope=user.get('staff_plan_athletes') if hasattr(user,'get') else None
                    drafts=food_plan_drafts_v2.list_drafts(c)
                    if scope is not None:
                        drafts=[d for d in drafts if d['athlete_id'] in scope]
                        pilot_ids=[a for a in pilot_ids if a in scope]
                    return respond(200,{'drafts':drafts,
                                        'special_plan_pilot_athlete_ids':pilot_ids,
                                        **({'free_publication_enabled':True} if food_plan_publications_v2.free_publication_enabled() else {})})
                try: ident=food_plan_drafts_v2.save(c,read_json(env))
                except ValueError as error:
                    if str(error) in ('plan_type_exists','plan_type_has_timings'):
                        raise Problem(409,str(error))
                    raise Problem(400,'invalid_plan')
                saved=c.execute('SELECT updated_at,content FROM v2_food_plan_drafts WHERE id=?',(ident,)).fetchone()
                return respond(200,{'id':ident, 'updated_at':saved['updated_at'],
                    'publication':food_plan_publications_v2.state_for_draft(c,ident,saved['content'])})
            if path.startswith('/api/v2/food-plan-drafts/') and method in ('GET','DELETE'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                if method == 'DELETE':
                    if not food_plan_publications_v2.may_delete(c,path.rsplit('/',1)[-1]):
                        raise Problem(409,'active_plan_cannot_delete')
                    if not food_plan_drafts_v2.delete(c,path.rsplit('/',1)[-1]): raise Problem(404,'not_found')
                    return respond(200,{'deleted':True})
                draft=food_plan_drafts_v2.get(c,path.rsplit('/',1)[-1])
                if draft is None: raise Problem(404,'not_found')
                return respond(200,{'draft':draft})
            # Admin-only photo library. This stage deliberately has no player endpoint.
            if path.startswith('/api/v2/visual-portions'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                if path == '/api/v2/visual-portions/preview' and method == 'GET':
                    query = parse_qs(env.get('QUERY_STRING', ''))
                    athlete_id = (query.get('athlete_id') or [''])[0]
                    if not re.fullmatch(r'[0-9a-f]{32}', athlete_id):
                        raise Problem(400,'invalid_athlete')
                    preview = visual_portion_matching_v2.preview_for_athlete(c,athlete_id)
                    if preview is None: raise Problem(404,'athlete_not_found')
                    return respond(200,preview)
                if path == '/api/v2/visual-portions' and method == 'GET':
                    return respond(200,{'references':visual_portions_v2.list_references(c),
                                        'scope':'admin_only','published_to_players':False})
                if path == '/api/v2/visual-portions/import' and method == 'POST':
                    try:
                        result=visual_portions_v2.import_approved_archive(
                            c,read_body(env,visual_portions_v2.MAX_ARCHIVE))
                    except ValueError:
                        raise Problem(400,'invalid_visual_portion_archive')
                    return respond(200,result)
                if path.startswith('/api/v2/visual-portions/image/') and method == 'POST':
                    try:
                        result = visual_portions_v2.replace_image(
                            c, path.rsplit('/',1)[-1],
                            read_body(env, visual_portions_v2.MAX_PHOTO_UPLOAD))
                    except ValueError:
                        raise Problem(400, 'invalid_visual_portion_photo')
                    if result is None: raise Problem(404, 'not_found')
                    return respond(200,result)
                if path.startswith('/api/v2/visual-portions/image/') and method == 'GET':
                    data=visual_portions_v2.get_image(c,path.rsplit('/',1)[-1])
                    if data is None: raise Problem(404,'not_found')
                    return respond(200,data,'image/webp')
                if path.startswith('/api/v2/visual-portions/') and method == 'PUT':
                    try:
                        result=visual_portions_v2.set_active(
                            c,path.rsplit('/',1)[-1],read_json(env).get('active'))
                    except ValueError:
                        raise Problem(400,'invalid_reference')
                    if result is None: raise Problem(404,'not_found')
                    return respond(200,{'active':result})
                raise Problem(404,'not_found')
            if path == '/api/v2/food-library/import' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try:
                    payload=read_json(env)
                    count=food_library_v2.import_batch(c,payload.get('foods'))
                except ValueError:
                    raise Problem(400,'invalid_food_import')
                return respond(200,{'imported':count})
            if path.startswith('/api/v2/food-library/') and method == 'DELETE':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                ident=path.rsplit('/',1)[-1]
                if not re.fullmatch(r'[0-9a-f]{1,64}',ident): raise Problem(400,'invalid_id')
                outcome=food_library_v2.archive_food(c,ident)
                if outcome=='not_found': raise Problem(404,'not_found')
                if outcome=='in_use': raise Problem(409,'food_in_use')
                c.commit()
                return respond(200,{'archived':True})
            if path == '/api/v2/food-library' and method in ('GET','POST'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                if method == 'GET':
                    query=parse_qs(env.get('QUERY_STRING',''))
                    if query.get('paged') == ['1']:
                        try:
                            page=max(1,min(100000,int(query.get('page',['1'])[0])))
                        except (TypeError,ValueError):
                            page=1
                        return respond(200,food_library_v2.page_foods(
                            c,query.get('q',[''])[0],query.get('category',[''])[0],page))
                    return respond(200,{'foods':food_library_v2.list_foods(c,limit=2000,offset=0)})
                try:
                    ident=food_library_v2.upsert(c,read_json(env),actor=user['id'])
                except ValueError:
                    raise Problem(400,'invalid_food')
                return respond(200,{'id':ident})
            if path == '/api/v2/equivalents' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                q=parse_qs(env.get('QUERY_STRING',''))
                return respond(200,equivalents_v2.library(c,q.get('amount',[None])[0],q.get('basis',['carbs'])[0]))
            if path == '/api/v2/equivalents/settings' and method == 'PUT':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try: out=equivalents_v2.save_settings(c,read_json(env))
                except ValueError as exc: raise Problem(400,str(exc))
                c.commit()
                return respond(200,{'settings':out})
            if path == '/api/v2/equivalents/sources' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try: ident=equivalents_v2.save_source(c,read_json(env))
                except ValueError as exc: raise Problem(400,str(exc))
                except LookupError: raise Problem(404,'not_found')
                c.commit()
                return respond(200,{'id':ident})
            if path.startswith('/api/v2/equivalents/sources/') and method == 'DELETE':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try: equivalents_v2.remove_source(c,path.rsplit('/',1)[-1])
                except LookupError: raise Problem(404,'not_found')
                c.commit()
                return respond(200,{'ok':True})
            if path == '/api/v2/equivalents/combos' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try: ident=equivalents_v2.save_combo(c,read_json(env))
                except ValueError as exc: raise Problem(400,str(exc))
                c.commit()
                return respond(200,{'id':ident})
            if path.startswith('/api/v2/equivalents/combos/') and method == 'DELETE':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try: equivalents_v2.remove_combo(c,path.rsplit('/',1)[-1])
                except LookupError: raise Problem(404,'not_found')
                c.commit()
                return respond(200,{'ok':True})
            if path == '/api/v2/equivalents/dishes' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                # Pratos novos recebem aqui a sugestão automática pelo nome.
                if equivalents_v2.backfill_dishes(c): c.commit()
                return respond(200,{'dishes':equivalents_v2.dish_sources(c)})
            if path.startswith('/api/v2/equivalents/dishes/') and method == 'PUT':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try: equivalents_v2.save_dish(c,path.rsplit('/',1)[-1],read_json(env),user['id'])
                except ValueError as exc: raise Problem(400,str(exc))
                except LookupError: raise Problem(404,'not_found')
                c.commit()
                return respond(200,{'dish':equivalents_v2.dish_sources(c).get(path.rsplit('/',1)[-1])})
            if path == '/api/v2/supplement-library' and method in ('GET','POST'):
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                if method=='GET':return respond(200,{'items':supplements_v2.library_list(c)})
                try:ident=supplements_v2.library_save(c,read_json(env))
                except ValueError as exc:raise Problem(400,'invalid_package_size' if str(exc)=='invalid_package_size' else 'invalid_supplement_catalogue')
                return respond(200,{'id':ident})
            if path.startswith('/api/v2/supplement-library/') and method=='DELETE':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                ident=path.rsplit('/',1)[-1]
                if not re.fullmatch(r'[0-9a-f]{1,64}',ident):raise Problem(400,'invalid_id')
                c.execute('DELETE FROM v2_supplement_library WHERE id=?',(ident,))
                return respond(200,{'ok':True})
            if path.startswith('/api/v2/supplement-library/') and path.endswith('/image') and method=='GET':
                if not user:raise Problem(401,'unauthorized')
                ident=path.split('/')[-2]
                image=supplements_v2.library_image(c,ident)
                if not image:raise Problem(404,'not_found')
                binary=base64.b64decode(image)
                mime='image/png' if binary.startswith(b'\x89PNG') else 'image/jpeg' if binary.startswith(b'\xff\xd8') else 'image/webp'
                return respond(200,binary,mime)
            # Scenario configuration is isolated from the currently published High model.
            if path.startswith('/api/v2/athletes/') and path.endswith('/scenario-cells') and method in ('GET','PUT'):
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                pieces=path.strip('/').split('/')
                if len(pieces)!=5 or pieces[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                aid=pieces[3]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():raise Problem(404,'not_found')
                if method=='GET':
                    rows=[dict(row) for row in c.execute("SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",(aid,)).fetchall()]
                    return respond(200,{'cells':rows})
                body=read_json(env)
                classification=body.get('classification');scenario=body.get('scenario')
                meal=body.get('meal');color=body.get('color')
                allowed=('MD+1','MD+2','MD+1/-3','MD+2/-2','MD+1/-2','MD+2/-1')
                if classification not in allowed or scenario not in ('very_low','low','medium') or meal not in microcycles_v2.MEALS or color not in (*microcycles_v2.COLORS,None):
                    raise Problem(400,'invalid_scenario_cell')
                c.execute("DELETE FROM v2_scenario_cells WHERE athlete_id=? AND classification=? AND scenario=? AND meal=?",(aid,classification,scenario,meal))
                if color is not None:
                    c.execute("INSERT INTO v2_scenario_cells(athlete_id,classification,scenario,meal,color) VALUES(?,?,?,?,?)",(aid,classification,scenario,meal,color))
                c.commit()
                return respond(200,{'ok':True})
            # Player-scoped staging feed; expressly NOT used by live player cards.
            if path == '/api/v2/player/effective-colors-preview' and method=='GET':
                if not user:raise Problem(401,'unauthorized')
                if user['role']!='player':raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link:raise Problem(404,'player_not_linked')
                aid=link['athlete_id']
                q=parse_qs(env.get('QUERY_STRING',''))
                start=(q.get('start') or [''])[0];end=(q.get('end') or [''])[0]
                try:
                    first=calendar_v2.parse_day(start);last=calendar_v2.parse_day(end)
                    if last<first or (last-first).days>6:raise ValueError()
                except ValueError:raise Problem(400,'invalid_preview_range')
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date()
                if first<today-timedelta(days=365) or last>today+timedelta(days=60):
                    raise Problem(400,'invalid_preview_range')
                model_data=microcycles_v2.get_model(c,aid)
                matches=microcycles_v2.list_matches(c,aid)
                rows=calendar_v2.effective_days(c,aid,calendar_v2.classify_range(start,end,[m['match_date'] for m in matches]))
                classes={r['name']:r['meals'] for r in model_data['classifications']}
                manual={(r['meal_date'],r['meal']):r['color'] for r in day_colors_v2.list_colors(c,aid,start,end)}
                scenarios={(r['classification'],r['scenario'],r['meal']):r['color'] for r in c.execute(
                    "SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",(aid,)).fetchall()}
                responses=[]
                for record in c.execute("SELECT id,match_id,scenario,created_at FROM v2_post_match_responses WHERE athlete_id=?",(aid,)).fetchall():
                    raw=dict(record)
                    audit=[dict(a) for a in c.execute(
                        "SELECT id,record_type,record_id,new_json,created_at FROM v2_monitoring_audit WHERE athlete_id=? AND record_type='post_match' AND record_id=? ORDER BY created_at,id",(aid,raw['id'])).fetchall()]
                    responses.append({'match_id':raw['match_id'],'revisions':prescription_effective_v2.revisions_from_audit(raw,audit)})
                result=[]
                for row in rows:
                    day=row['date'];classification=row['classification'];base=classes.get(classification,{})
                    effective=prescription_effective_v2.resolve_day(day,classification,base,manual,scenarios,matches,responses,today.isoformat())
                    current={meal:None if manual.get((day,meal),base.get(meal))=='none' else manual.get((day,meal),base.get(meal)) for meal in microcycles_v2.MEALS}
                    result.append({'date':day,'classification':classification,'current_colors':current,'simulated_colors':{meal:effective[meal]['color'] for meal in microcycles_v2.MEALS}})
                return respond(200,{'days':result,'preview_only':True,'automation_enabled':False})
            # Seven-day read-only nutrition and menu preview (not used by published views).
            if path.startswith('/api/v2/athletes/') and path.endswith('/prescription-week-preview') and method=='GET':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                aid=path.strip('/').split('/')[3]
                query=parse_qs(env.get('QUERY_STRING',''))
                try: selected=calendar_v2.parse_day((query.get('date') or [''])[0])
                except ValueError:raise Problem(400,'invalid_preview_date')
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date()
                if selected<today-timedelta(days=365) or selected>today+timedelta(days=60):raise Problem(400,'invalid_preview_range')
                start=selected-timedelta(days=selected.weekday())
                first=start.isoformat();last=(start+timedelta(days=6)).isoformat()
                model_data=microcycles_v2.get_model(c,aid)
                if not model_data:raise Problem(404,'not_found')
                matches=microcycles_v2.list_matches(c,aid)
                model_rows={r['name']:r['meals'] for r in model_data['classifications']}
                days=calendar_v2.effective_days(c,aid,calendar_v2.classify_range(first,last,[m['match_date'] for m in matches]))
                manual={(r['meal_date'],r['meal']):r['color'] for r in day_colors_v2.list_colors(c,aid,first,last)}
                variants={(r['classification'],r['scenario'],r['meal']):r['color'] for r in c.execute("SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",(aid,)).fetchall()}
                responses=[]
                for record in c.execute("SELECT id,match_id,scenario,created_at FROM v2_post_match_responses WHERE athlete_id=?",(aid,)).fetchall():
                    raw=dict(record)
                    audit=[dict(a) for a in c.execute("SELECT id,record_type,record_id,new_json,created_at FROM v2_monitoring_audit WHERE athlete_id=? AND record_type='post_match' AND record_id=? ORDER BY created_at,id",(aid,raw['id'])).fetchall()]
                    responses.append({'match_id':raw['match_id'],'revisions':prescription_effective_v2.revisions_from_audit(raw,audit)})
                options=plan_import_v2.validated_meal_options(c,aid)
                events=events_v2.list_events(c,aid,first,last)
                peri=peri_v2.list_event_meals(c,aid,first,last,events)
                menus=microcycles_v2.list_menus(c,aid,first,last)
                rows=[]
                for item in days:
                    day=item['date'];classification=item['classification']
                    baseline=model_rows.get(classification,{})
                    current={meal:{'color':manual.get((day,meal),baseline.get(meal))} for meal in microcycles_v2.MEALS}
                    simulated=prescription_effective_v2.resolve_day(day,classification,baseline,manual,variants,matches,responses,today.isoformat())
                    peri_today=[p for p in peri if p['event_date']==day]
                    menu_colors=[{'meal':m['meal'],'current_color':None if current[m['meal']]['color']=='none' else current[m['meal']]['color'],'simulated_color':simulated[m['meal']]['color']} for m in menus if m['menu_date']==day and m['meal'] in current]
                    rows.append({'date':day,'classification':classification,'current':effective_nutrition_v2.calculate_day(current,options,peri_today),'simulated':effective_nutrition_v2.calculate_day(simulated,options,peri_today),'menu_colors':menu_colors,'peri_count':len(peri_today)})
                return respond(200,{'start':first,'end':last,'days':rows,'preview_only':True})
            # Admin-only parity audit: validated options vs immutable player publications.
            # Never writes, never changes a player's active prescription.
            if path.startswith('/api/v2/athletes/') and path.endswith('/nutrition-source-parity') and method=='GET':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5 or parts[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                aid=parts[3]
                query=parse_qs(env.get('QUERY_STRING',''))
                try: selected=calendar_v2.parse_day((query.get('date') or [''])[0])
                except ValueError:raise Problem(400,'invalid_preview_date')
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date()
                if selected<today-timedelta(days=365) or selected>today+timedelta(days=60):
                    raise Problem(400,'invalid_preview_range')
                first=(selected-timedelta(days=selected.weekday())).isoformat()
                last=(selected-timedelta(days=selected.weekday())+timedelta(days=6)).isoformat()
                model=microcycles_v2.get_model(c,aid)
                if not model:raise Problem(404,'not_found')
                matches=microcycles_v2.list_matches(c,aid)
                baseline={r['name']:r['meals'] for r in model['classifications']}
                days=calendar_v2.effective_days(c,aid,calendar_v2.classify_range(first,last,[m['match_date'] for m in matches]))
                manual={(r['meal_date'],r['meal']):r['color'] for r in day_colors_v2.list_colors(c,aid,first,last)}
                cells={(r['classification'],r['scenario'],r['meal']):r['color'] for r in c.execute(
                    "SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",(aid,)).fetchall()}
                responses=[]
                for record in c.execute("SELECT id,match_id,scenario,created_at FROM v2_post_match_responses WHERE athlete_id=?",(aid,)).fetchall():
                    raw=dict(record)
                    audit=[dict(a) for a in c.execute("SELECT id,record_type,record_id,new_json,created_at FROM v2_monitoring_audit WHERE athlete_id=? AND record_type='post_match' AND record_id=? ORDER BY created_at,id",(aid,raw['id'])).fetchall()]
                    responses.append({'match_id':raw['match_id'],'revisions':prescription_effective_v2.revisions_from_audit(raw,audit)})
                validated=plan_import_v2.validated_meal_options(c,aid)
                published=plan_import_v2.published_meal_options(c,aid)
                events=events_v2.list_events(c,aid,first,last)
                peri=peri_v2.list_event_meals(c,aid,first,last,events)
                rows=[]
                for item in days:
                    day=item['date'];classification=item['classification'];base=baseline.get(classification,{})
                    current={meal:{'color':manual.get((day,meal),base.get(meal))} for meal in microcycles_v2.MEALS}
                    simulated=prescription_effective_v2.resolve_day(day,classification,base,manual,cells,matches,responses,today.isoformat())
                    peri_today=[x for x in peri if x['event_date']==day]
                    sources={}
                    for label,options in (('validated',validated),('published',published)):
                        sources[label]={
                          'current':effective_nutrition_v2.calculate_day(current,options,peri_today),
                          'simulated':effective_nutrition_v2.calculate_day(simulated,options,peri_today)}
                    comparison={}
                    for mode in ('current','simulated'):
                        left=sources['validated'][mode];right=sources['published'][mode]
                        comparison[mode]={
                          'comparable':left['state']=='complete' and right['state']=='complete' and left['total'] is not None and right['total'] is not None,
                          'delta':({key:right['total'][key]-left['total'][key] for key in effective_nutrition_v2.KEYS}
                            if left['state']=='complete' and right['state']=='complete' and left['total'] is not None and right['total'] is not None else None)}
                    rows.append({'date':day,'classification':classification,'sources':sources,
                                 'comparison':comparison,'peri_count':len(peri_today)})
                return respond(200,{'start':first,'end':last,'days':rows,'preview_only':True,
                                    'sources':['validated','published']})
            # Read-only preview of effective post-match colors; not consumed by live views.
            if path.startswith('/api/v2/athletes/') and path.endswith('/prescription-preview') and method=='GET':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5 or parts[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                aid=parts[3]
                query=parse_qs(env.get('QUERY_STRING',''))
                day=(query.get('date') or [''])[0]
                try:
                    target=calendar_v2.parse_day(day)
                except ValueError:raise Problem(400,'invalid_preview_date')
                current=datetime.now(ZoneInfo('Europe/Lisbon')).date()
                if target>current+timedelta(days=60) or target<current-timedelta(days=365):
                    raise Problem(400,'invalid_preview_range')
                model_data=microcycles_v2.get_model(c,aid)
                if model_data is None:raise Problem(404,'not_found')
                matches=microcycles_v2.list_matches(c,aid)
                classification=calendar_v2.classify_calendar_day(day,[m['match_date'] for m in matches])['classification']
                base_row=next((r['meals'] for r in model_data['classifications'] if r['name']==classification),{})
                overrides={(r['meal_date'],r['meal']):r['color'] for r in day_colors_v2.list_colors(c,aid,day,day)}
                scenarios={(r['classification'],r['scenario'],r['meal']):r['color'] for r in c.execute(
                    "SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",(aid,)).fetchall()}
                responses=[]
                for record in c.execute("SELECT id,match_id,scenario,created_at FROM v2_post_match_responses WHERE athlete_id=?",(aid,)).fetchall():
                    raw=dict(record)
                    audit=[dict(a) for a in c.execute(
                        "SELECT id,record_type,record_id,new_json,created_at FROM v2_monitoring_audit WHERE athlete_id=? AND record_type='post_match' AND record_id=? ORDER BY created_at,id",
                        (aid,raw['id'])).fetchall()]
                    responses.append({'match_id':raw['match_id'],'revisions':prescription_effective_v2.revisions_from_audit(raw,audit)})
                colors=prescription_effective_v2.resolve_day(day,classification,base_row,overrides,scenarios,matches,responses,current.isoformat())
                # Match the existing ADMIN nutrition preview: validated plan options, not only player publications.
                validated_options=plan_import_v2.validated_meal_options(c,aid)
                # Peri meals are identical for both scenarios and must be included in both totals.
                event_data=events_v2.list_events(c,aid,day,day)
                peri_meals=peri_v2.list_event_meals(c,aid,day,day,event_data)
                effective_totals=effective_nutrition_v2.calculate_day(colors,validated_options,peri_meals)
                baseline_colors={meal:{'color':overrides.get((day,meal),base_row.get(meal))} for meal in microcycles_v2.MEALS}
                baseline_totals=effective_nutrition_v2.calculate_day(baseline_colors,validated_options,peri_meals)
                return respond(200,{'date':day,'classification':classification,'meals':colors,
                                    'nutrition_preview':effective_totals,
                                    'nutrition_current':baseline_totals,'nutrition_source':'validated_admin_plans','peri_count':len(peri_meals),'preview_only':True})
            # Admin-only post-match records: no automatic microcycle changes.
            if path.startswith('/api/v2/athletes/') and path.endswith('/monitoring/game') and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=6 or parts[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                athlete_id=parts[3]
                body=read_json(env)
                action=body.get('action')
                match_id=body.get('match_id')
                match=c.execute("SELECT id FROM v2_match_events WHERE id=? AND athlete_id=?",(match_id,athlete_id)).fetchone()
                if not match:raise Problem(404,'match_not_found')
                prior=c.execute("SELECT * FROM v2_post_match_responses WHERE athlete_id=? AND match_id=?",(athlete_id,match_id)).fetchone()
                if action=='save':
                    minutes_raw=body.get('minutes')
                    try:
                        if minutes_raw=='not_played':
                            minutes=None
                            scenario='very_low'
                        else:
                            minutes=int(minutes_raw)
                            if str(minutes)!=str(minutes_raw) or minutes not in range(5,121,5):raise ValueError()
                            scenario=monitoring_v2.scenario_for_minutes(minutes)
                    except (ValueError,TypeError):raise Problem(400,'invalid_match_minutes')
                    answers=body.get('answers',{})
                    # A minutes-only admin correction must not erase player monitoring answers.
                    if prior and answers=={}:answers=json.loads(prior['answers_json'] or '{}')
                    if not isinstance(answers,dict) or len(json.dumps(answers))>10000:raise Problem(400,'invalid_match_answers')
                    import time as monitor_time
                    import secrets as monitor_secrets
                    now=int(monitor_time.time())
                    if prior:
                        record_id=prior['id']
                        c.execute("UPDATE v2_post_match_responses SET minutes=?,scenario=?,answers_json=?,updated_at=? WHERE id=? AND athlete_id=?",(minutes,scenario,json.dumps(answers),now,record_id,athlete_id))
                    else:
                        record_id=monitor_secrets.token_hex(16)
                        c.execute("INSERT INTO v2_post_match_responses(id,athlete_id,match_id,minutes,scenario,answers_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",(record_id,athlete_id,match_id,minutes,scenario,json.dumps(answers),now,now))
                    c.execute("INSERT INTO v2_monitoring_audit(id,athlete_id,record_type,record_id,actor_id,prior_json,new_json,created_at) VALUES(?,?,?,?,?,?,?,?)",(monitor_secrets.token_hex(16),athlete_id,'post_match',record_id,user['id'],json.dumps(dict(prior)) if prior else None,json.dumps({'match_id':match_id,'minutes':minutes,'scenario':scenario,'answers':answers}),now))
                    c.commit()
                    return respond(200,{'ok':True,'scenario':scenario})
                if action=='delete':
                    if body.get('confirm')!='ELIMINAR_POS_JOGO' or not prior:raise Problem(400,'invalid_game_delete')
                    import time as monitor_time
                    import secrets as monitor_secrets
                    c.execute("INSERT INTO v2_monitoring_audit(id,athlete_id,record_type,record_id,actor_id,prior_json,new_json,created_at) VALUES(?,?,?,?,?,?,?,?)",(monitor_secrets.token_hex(16),athlete_id,'post_match',prior['id'],user['id'],json.dumps(dict(prior)),json.dumps({'deleted':True}),int(monitor_time.time())))
                    c.execute("DELETE FROM v2_post_match_responses WHERE id=? AND athlete_id=?",(prior['id'],athlete_id))
                    c.commit()
                    return respond(200,{'ok':True})
                raise Problem(400,'invalid_game_action')
            # Admin-only weight entry, correction and deletion; no prescription side effects.
            if path.startswith('/api/v2/athletes/') and path.endswith('/monitoring/weight') and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                seg=path.strip('/').split('/')
                if len(seg)!=6 or seg[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                aid=seg[3]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():raise Problem(404,'not_found')
                body=read_json(env)
                action=body.get('action')
                from datetime import date as weight_date
                try:
                    day=weight_date.fromisoformat(body.get('date',''))
                    if day.isoformat()!=body.get('date') or day>weight_date.today():raise ValueError()
                except (TypeError,ValueError):raise Problem(400,'invalid_weight_date')
                previous=c.execute("SELECT * FROM v2_daily_weighins WHERE athlete_id=? AND weigh_date=?",(aid,day.isoformat())).fetchone()
                if action=='save':
                    # The optional menstrual value is only editable for female athletes.
                    sex_row=c.execute("SELECT u.sex FROM users u JOIN v2_player_links l ON l.user_id=u.id WHERE l.athlete_id=? AND u.role='player'",(aid,)).fetchone()
                    is_female=str(sex_row["sex"] or "").upper()=="F" if sex_row else False
                    response=body.get("menstruating") if is_female else None
                    if response is not None and type(response) is not bool:raise Problem(400,"invalid_menstruation")
                    stored_response=None if response is None else int(response)
                    # An old administrative client must not erase an existing response.
                    if is_female and "menstruating" not in body and previous:stored_response=previous["menstruating"]
                    try:
                        value=float(str(body.get('weight')).replace(',','.'))
                        import math
                        if not math.isfinite(value) or not 40<=value<=140 or round(value,1)!=value:raise ValueError()
                    except (TypeError,ValueError):raise Problem(400,'invalid_weight')
                    import secrets as weight_secrets
                    import time as weight_time
                    now=int(weight_time.time())
                    if previous:
                        c.execute("UPDATE v2_daily_weighins SET weight_kg=?,menstruating=?,updated_at=? WHERE id=?",(value,stored_response,now,previous['id']))
                        entry_id=previous['id']
                    else:
                        entry_id=weight_secrets.token_hex(16)
                        c.execute("INSERT INTO v2_daily_weighins(id,athlete_id,weigh_date,weight_kg,menstruating,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",(entry_id,aid,day.isoformat(),value,stored_response,now,now))
                    c.execute("INSERT INTO v2_monitoring_audit(id,athlete_id,record_type,record_id,actor_id,prior_json,new_json,created_at) VALUES(?,?,?,?,?,?,?,?)",(weight_secrets.token_hex(16),aid,'weight',entry_id,user['id'],json.dumps(dict(previous)) if previous else None,json.dumps({'date':day.isoformat(),'weight_kg':value,'menstruating':stored_response}),now))
                    c.commit()
                    return respond(200,{'ok':True})
                if action=='delete':
                    if body.get('confirm')!='ELIMINAR_PESO' or not previous:raise Problem(400,'invalid_weight_delete')
                    import secrets as weight_secrets
                    import time as weight_time
                    now=int(weight_time.time())
                    c.execute("INSERT INTO v2_monitoring_audit(id,athlete_id,record_type,record_id,actor_id,prior_json,new_json,created_at) VALUES(?,?,?,?,?,?,?,?)",(weight_secrets.token_hex(16),aid,'weight',previous['id'],user['id'],json.dumps(dict(previous)),json.dumps({'deleted':True}),now))
                    c.execute("DELETE FROM v2_daily_weighins WHERE id=? AND athlete_id=?",(previous['id'],aid))
                    c.commit()
                    return respond(200,{'ok':True})
                raise Problem(400,'invalid_weight_action')
            # Read-only monitoring foundation, available only to authorised admins.
            if path.startswith('/api/v2/athletes/') and path.endswith('/monitoring') and method=='GET':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                seg=path.strip('/').split('/')
                if len(seg)!=5 or seg[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                aid=seg[3]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():
                    raise Problem(404,'not_found')
                weights=[dict(row) for row in c.execute(
                    "SELECT weigh_date,weight_kg,menstruating FROM v2_daily_weighins WHERE athlete_id=? ORDER BY weigh_date DESC LIMIT 100",(aid,)).fetchall()]
                games=[dict(row) for row in c.execute(
                    """SELECT r.id,r.match_id,m.match_date,m.opponent,m.venue,r.minutes,r.scenario,r.answers_json,r.created_at,r.updated_at
                       FROM v2_post_match_responses r JOIN v2_match_events m
                       ON m.id=r.match_id AND m.athlete_id=r.athlete_id
                       WHERE r.athlete_id=? ORDER BY m.match_date DESC LIMIT 100""",(aid,)).fetchall()]
                from datetime import date as monitoring_date
                reference=monitoring_v2.reference_weight(c,aid,monitoring_date.today().isoformat())
                matches=[dict(row) for row in c.execute("SELECT id,match_date,opponent,venue FROM v2_match_events WHERE athlete_id=? ORDER BY match_date DESC",(aid,)).fetchall()]
                return respond(200,{"weights":weights,"games":games,"matches":matches,"weight_reference":reference})
            if path.startswith('/api/v2/athletes/') and path.endswith('/reference-weights') and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                bits=path.strip('/').split('/')
                if len(bits)!=5 or bits[:3]!=['api','v2','athletes']: raise Problem(404,'not_found')
                aid=bits[3]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():raise Problem(404,'not_found')
                q=parse_qs(env.get('QUERY_STRING',''))
                first=(q.get('start') or [''])[0]
                last=(q.get('end') or [''])[0]
                try:
                    from datetime import date as ref_date, timedelta as ref_delta
                    start_day=ref_date.fromisoformat(first)
                    end_day=ref_date.fromisoformat(last)
                    if end_day<start_day or (end_day-start_day).days>31:raise ValueError()
                except ValueError:raise Problem(400,'invalid_date_range')
                weights={}
                for offset in range((end_day-start_day).days+1):
                    current=(start_day+ref_delta(days=offset)).isoformat()
                    weights[current]=monitoring_v2.reference_weight(c,aid,current)
                return respond(200,{'weights_by_date':weights})
            # Supplementation: published routine and calendar day exceptions.
            # Ficha do acompanhamento (29/12/2026): anamnese, notas nutricionais, avaliações e planos publicados.
            if path.startswith('/api/v2/athletes/') and path.strip('/').split('/')[4:5]==['ficha']:
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                seg=path.strip('/').split('/')
                aid=seg[3]
                try:
                    if len(seg)==5 and method=='GET':
                        return respond(200,athlete_ficha_v2.view(c,aid,today=datetime.now(ZoneInfo('Europe/Lisbon')).date()))
                    if seg[5:]==['form'] and method=='POST':
                        return respond(200,{'form':athlete_ficha_v2.ensure_form(c,aid,user['id'])})
                    if seg[5:]==['notes'] and method=='POST':
                        return respond(200,{'notes':athlete_ficha_v2.add_note(c,aid,read_json(env).get('body'),user)})
                    if len(seg)==7 and seg[5]=='notes' and method=='PUT':
                        return respond(200,{'notes':athlete_ficha_v2.update_note(c,aid,seg[6],read_json(env).get('body'))})
                    if len(seg)==7 and seg[5]=='notes' and method=='DELETE':
                        return respond(200,{'notes':athlete_ficha_v2.delete_note(c,aid,seg[6])})
                except LookupError:raise Problem(404,'not_found')
                except ValueError:raise Problem(400,'invalid_note')
                raise Problem(404,'not_found')
            if path.startswith('/api/v2/athletes/') and path.endswith('/supplements') and method in ('GET','PUT'):
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                seg=path.strip('/').split('/')
                if len(seg)!=5 or seg[:3]!=['api','v2','athletes']:raise Problem(404,'not_found')
                aid=seg[3]
                if method=='GET':return respond(200,supplements_v2.read(c,aid))
                try: return respond(200,supplements_v2.save(c,aid,read_json(env)))
                except ValueError:raise Problem(400,'invalid_supplementation')
            if path == '/api/v2/player/supplements' and method=='GET':
                if not user or user['role']!='player':raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link:raise Problem(404,'player_not_linked')
                return respond(200,{"plan":supplements_v2.read(c,link['athlete_id'])['plan']})
            # Peri-training and peri-match imports: draft review precedes publication.
            if path.startswith('/api/v2/athletes/') and '/peri-imports' in path:
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                seg=path.strip('/').split('/')
                if len(seg)<5 or seg[:3]!=['api','v2','athletes'] or seg[4]!='peri-imports':
                    raise Problem(404,'not_found')
                aid=seg[3]
                if len(seg)==5 and method=='GET':
                    return respond(200,{'imports':peri_v2.list_imports(c,aid),'active':peri_v2.current(c,aid)})
                if len(seg)==5 and method=='POST':
                    body=read_json(env)
                    try:
                        encoded=body.get('pdf_base64','')
                        if not isinstance(encoded,str) or len(encoded)>4*1024*1024:raise ValueError('invalid_pdf')
                        content=base64.b64decode(encoded,validate=True)
                        draft=peri_v2.save_import(c,aid,body.get('kind'),body.get('filename'),content)
                    except (ValueError,TypeError,base64.binascii.Error):
                        raise Problem(400,'invalid_or_unreadable_peri_pdf')
                    if draft is None:raise Problem(404,'not_found')
                    return respond(201,{'draft':draft})
                if len(seg)==6 and method=='GET':
                    draft=peri_v2.get_import(c,aid,seg[5])
                    if draft is None:raise Problem(404,'not_found')
                    return respond(200,{'draft':draft})
                if len(seg)==7 and seg[6]=='copy' and method=='POST':
                    draft=peri_v2.copy_as_draft(c,aid,seg[5])
                    if draft is None:raise Problem(404,'not_found')
                    return respond(201,{'draft':draft})
                if len(seg)==7 and seg[6]=='option' and method=='PUT':
                    body=read_json(env)
                    try:
                        option=peri_v2.update_option(c,aid,seg[5],body.get('group_index'),body.get('option_index'),body.get('option'))
                    except ValueError:raise Problem(400,'invalid_peri_option')
                    if option is None:raise Problem(404,'not_found')
                    return respond(200,{'option':option})
                if len(seg)==7 and seg[6]=='restore-empty' and method=='POST':
                    try: draft=peri_v2.restore_empty_draft(c,aid,seg[5])
                    except ValueError:raise Problem(400,'peri_draft_restore_unavailable')
                    if draft is None:raise Problem(404,'not_found')
                    return respond(200,{'draft':draft})
                if len(seg)==7 and seg[6]=='option-add' and method=='POST':
                    body=read_json(env)
                    try: draft=peri_v2.add_option(c,aid,seg[5],body.get('group_index'),body.get('phase'))
                    except ValueError:raise Problem(400,'invalid_peri_option')
                    if draft is None:raise Problem(404,'not_found')
                    return respond(200,{'draft':draft})
                if len(seg)==7 and seg[6]=='option-delete' and method=='POST':
                    body=read_json(env)
                    try: draft=peri_v2.delete_option(c,aid,seg[5],body.get('group_index'),body.get('option_index'))
                    except ValueError:raise Problem(400,'invalid_peri_option')
                    if draft is None:raise Problem(404,'not_found')
                    return respond(200,{'draft':draft})
                if len(seg)==7 and seg[6]=='publish' and method=='POST':
                    body=read_json(env)
                    if body.get('confirmation')!='PUBLICAR' or body.get('athlete_id')!=aid:
                        raise Problem(400,'publication_confirmation_required')
                    try: published=peri_v2.publish(c,aid,seg[5],user['id'])
                    except ValueError:raise Problem(400,'peri_review_incomplete')
                    if published is None:raise Problem(404,'not_found')
                    return respond(200,{'publication':published})
                raise Problem(404,'not_found')
            if path.startswith('/api/v2/athletes/') and '/match-peri/' in path and method=='PUT':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                seg=path.strip('/').split('/')
                if len(seg)!=7 or seg[4]!='match-peri':raise Problem(404,'not_found')
                try: saved=peri_v2.update_match_override(c,seg[3],seg[5],seg[6],read_json(env).get('state'))
                except ValueError:raise Problem(400,'invalid_override')
                if not saved:raise Problem(404,'not_found')
                return respond(200,{'ok':True})

            # Training and other simple calendar events. Nutrition overrides belong to admins.
            if path.startswith('/api/v2/athletes/') and '/events' in path:
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                segments=path.strip('/').split('/')
                if len(segments) not in (5,6) or segments[:3]!=['api','v2','athletes'] or segments[4]!='events':
                    raise Problem(404,'not_found')
                athlete_id=segments[3]
                if len(segments)==5 and method=='GET':
                    q=parse_qs(env.get('QUERY_STRING',''))
                    try: entries=events_v2.list_events(c,athlete_id,(q.get('start') or [''])[0],(q.get('end') or [''])[0])
                    except ValueError: raise Problem(400,'invalid_range')
                    return respond(200,{'events':entries})
                if len(segments)==5 and method=='POST':
                    try: event=events_v2.create_event(c,athlete_id,read_json(env),user['id'])
                    except ValueError: raise Problem(400,'invalid_event')
                    if event is None: raise Problem(404,'not_found')
                    return respond(201,{'event':event})
                if len(segments)==6 and method=='PUT':
                    try: event=events_v2.update_event(c,athlete_id,segments[5],read_json(env),user['id'],True)
                    except ValueError: raise Problem(400,'invalid_event')
                    if event is None: raise Problem(404,'not_found')
                    return respond(200,{'event':event})
                if len(segments)==6 and method=='DELETE':
                    if not events_v2.delete_event(c,athlete_id,segments[5]): raise Problem(404,'not_found')
                    return respond(200,{'ok':True})
                raise Problem(404,'not_found')

            # Administrator-only draft imports. Never expose these via player APIs.
            if path.startswith('/api/v2/athletes/') and '/plan-imports' in path:
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                segments = path.strip('/').split('/')
                if len(segments) < 5 or segments[:3] != ['api', 'v2', 'athletes'] or segments[4] != 'plan-imports':
                    raise Problem(404, 'not_found')
                athlete_id = segments[3]
                if len(segments) == 6 and segments[5] == 'meal-options' and method == 'GET':
                    return respond(200, {'options_by_color': plan_import_v2.validated_meal_options(c, athlete_id)})
                if len(segments) == 6 and segments[5] == 'published-preview' and method == 'GET':
                    return respond(200,{'options_by_color':plan_import_v2.published_meal_options(c,athlete_id)})
                if len(segments) == 6 and segments[5] == 'publication-history' and method == 'GET':
                    return respond(200,{'history':plan_import_v2.publication_history(c,athlete_id)})
                if len(segments) == 7 and segments[6] == 'publish' and method == 'POST':
                    body=read_json(env)
                    if body.get('confirmation')!='PUBLICAR' or body.get('athlete_id')!=athlete_id:
                        raise Problem(400,'publication_confirmation_required')
                    try:
                        publication=plan_import_v2.publish_validated_plan(c,athlete_id,segments[5],user['id'])
                    except ValueError: raise Problem(400,'plan_not_validated')
                    if publication is None: raise Problem(404,'not_found')
                    return respond(200,{'publication':publication})
                if len(segments) == 6 and segments[5] == 'publication-status' and method == 'GET':
                    return respond(200, {'colors': plan_import_v2.color_plan_status(c, athlete_id)})
                if len(segments) == 5:
                    if method == 'GET':
                        return respond(200, {'drafts': plan_import_v2.list_drafts(c, athlete_id)})
                    if method == 'POST':
                        body = read_json(env)
                        try:
                            encoded = body.get('pdf_base64', '')
                            if not isinstance(encoded, str) or len(encoded) > 4 * 1024 * 1024:
                                raise ValueError('invalid_pdf')
                            content = base64.b64decode(encoded, validate=True)
                            if not content.startswith(b'%PDF-') or len(content) > 3 * 1024 * 1024:
                                raise ValueError('invalid_pdf')
                            draft = plan_import_v2.save_draft(c, athlete_id, body.get('color'),
                                                               body.get('filename'), content)
                        except (ValueError, TypeError, base64.binascii.Error):
                            raise Problem(400, 'invalid_or_unreadable_pdf')
                        if draft is None:
                            raise Problem(404, 'not_found')
                        return respond(201, {'draft': draft})
                if len(segments) == 7 and segments[6] == 'group-meals' and method == 'PUT':
                    body=read_json(env)
                    try:
                        meals=plan_import_v2.update_group_meals(c,athlete_id,segments[5],body.get('group_index'),body.get('meals'))
                    except ValueError: raise Problem(400,'invalid_meal_mapping')
                    if meals is None: raise Problem(404,'not_found')
                    return respond(200,{'meals':meals})
                if len(segments) == 7 and segments[6] == 'review-status' and method == 'POST':
                    body = read_json(env)
                    try:
                        state = plan_import_v2.set_review_status(c, athlete_id, segments[5], body.get('action'))
                    except ValueError:
                        raise Problem(400, 'review_incomplete_or_invalid_status')
                    if state is None:
                        raise Problem(404, 'not_found')
                    return respond(200, {'status': state})
                if len(segments) == 6 and method == 'DELETE':
                    body = read_json(env)
                    try:
                        draft = plan_import_v2.delete_option(c, athlete_id, segments[5],
                            body.get('group_index'), body.get('option_index'))
                    except ValueError:
                        raise Problem(400, 'invalid_option_or_plan_status')
                    if draft is None:
                        raise Problem(404, 'not_found')
                    return respond(200, {'draft': draft})
                if len(segments) == 6 and method == 'PUT':
                    body = read_json(env)
                    try:
                        updated = plan_import_v2.update_option(c, athlete_id, segments[5],
                            body.get('group_index'), body.get('option_index'), body.get('option'))
                    except ValueError:
                        raise Problem(400, 'invalid_option_data')
                    if updated is None:
                        raise Problem(404, 'not_found')
                    return respond(200, {'option': updated})
                if len(segments) == 6 and method == 'GET':
                    draft = plan_import_v2.get_draft(c, athlete_id, segments[5])
                    if draft is None:
                        raise Problem(404, 'not_found')
                    return respond(200, {'draft': draft})
                raise Problem(404, 'not_found')


            # A manual choice applies to one athlete/date only. Deleting it restores
            # automatic MD chronology and Off event handling; manual meal colours win.
            if path.startswith('/api/v2/athletes/') and path.endswith('/calendar/day-classification') and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                body=read_json(env)
                try:
                    saved=calendar_v2.set_day_classification(
                        c,aid,body.get('date'),body.get('classification'),user['id'])
                except ValueError: raise Problem(400,'invalid_day_classification')
                if saved is None: raise Problem(404,'not_found')
                return respond(200,{'override':saved})

            if path.startswith('/api/v2/athletes/') and path.endswith('/calendar/meal-color') and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                body=read_json(env)
                try:
                    saved=day_colors_v2.set_color(c,aid,body.get('date'),body.get('meal'),body.get('color'),user['id'])
                except ValueError: raise Problem(400,'invalid_day_meal_color')
                if saved is None: raise Problem(404,'not_found')
                return respond(200,{'override':saved})

            # Independent nutrition choice publication. Save is a draft only;
            # the player app never receives unapproved selections.
            if path.startswith('/api/v2/athletes/') and path.endswith('/meal-options') and method in ('GET','PUT','POST'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                try:
                    if method=='GET':
                        query=parse_qs(env.get('QUERY_STRING',''))
                        return respond(200,meal_option_selection_v2.read(
                            c,aid,(query.get('start') or [''])[0],(query.get('end') or [''])[0]))
                    body=read_json(env)
                    date=body.get('date')
                    meal=body.get('meal')
                    event_id=body.get('event_id','')
                    if method=='PUT':
                        if 'option_index' not in body: raise Problem(400,'invalid_option_index')
                        saved=meal_option_selection_v2.stage(
                            c,aid,date,meal,event_id,body['option_index'],user['id'])
                        return respond(200,saved)
                    if body.get('action')!='publish': raise Problem(400,'invalid_selection_action')
                    result=meal_option_selection_v2.publish(
                        c,aid,date,meal,event_id,user['id'])
                    return respond(200,result)
                except ValueError as err:
                    raise Problem(400,str(err))

            if path.startswith('/api/v2/athletes/') and path.endswith('/calendar') and method == 'GET':
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                aid = path.split('/')[4]
                query = parse_qs(env.get('QUERY_STRING', ''))
                start = (query.get('start') or [''])[0]
                end = (query.get('end') or [''])[0]
                try:
                    from calendar_v2 import classify_range
                    matches = microcycles_v2.list_matches(c, aid, with_context=True)
                    days = calendar_v2.effective_days(c,aid,classify_range(start, end, [m['match_date'] for m in matches]))
                except ValueError:
                    raise Problem(400, 'invalid_calendar_range')
                event_data=events_v2.list_events(c,aid,start,end)
                override_rows=c.execute("SELECT match_id,phase,state FROM v2_match_peri_overrides WHERE athlete_id=?",(aid,)).fetchall()
                model_data=microcycles_v2.get_model(c,aid)
                base_rows={row['name']:row['meals'] for row in model_data['classifications']} if model_data else {}
                manual={(row['meal_date'],row['meal']):row['color'] for row in day_colors_v2.list_colors(c,aid,start,end)}
                variants={(row['classification'],row['scenario'],row['meal']):row['color'] for row in c.execute(
                    "SELECT classification,scenario,meal,color FROM v2_scenario_cells WHERE athlete_id=?",(aid,)).fetchall()}
                responses=[]
                for response in c.execute("SELECT id,match_id,scenario,created_at FROM v2_post_match_responses WHERE athlete_id=?",(aid,)).fetchall():
                    raw=dict(response)
                    audit=[dict(row) for row in c.execute(
                        "SELECT id,record_type,record_id,new_json,created_at FROM v2_monitoring_audit WHERE athlete_id=? AND record_type='post_match' AND record_id=? ORDER BY created_at,id",(aid,raw['id'])).fetchall()]
                    responses.append({'match_id':raw['match_id'],'revisions':prescription_effective_v2.revisions_from_audit(raw,audit)})
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat()
                effective_colors={}
                for item in days:
                    resolved=prescription_effective_v2.resolve_day(
                        item['date'],item['classification'],base_rows.get(item['classification'] or 'Geral',{}),
                        manual,variants,matches,responses,today)
                    effective_colors[item['date']]={meal:{'color':value['color'],'source':value['source']}
                        for meal,value in resolved.items()}
                effective_colors=calendar_v2.effective_colors(c,aid,days,model_data)
                return respond(200, {'matches': matches, 'days': days,'events':event_data,
                                     'peri_meals':peri_v2.list_event_meals(c,aid,start,end,event_data),
                                     'meal_color_overrides':day_colors_v2.list_colors(c,aid,start,end),
                                     'match_peri_overrides':[dict(r) for r in override_rows],
                                     'effective_colors':effective_colors,
                                     'supplements_by_day':supplements_v2.days(c,aid,start,end,matches,event_data),
                                     'supplements_base_by_day':supplements_v2.days(c,aid,start,end,matches,event_data,apply_overrides=False),
                                      **({'live_food_plans':food_plan_calendar_bridge_v2.resolve(c,aid,effective_colors,event_data,matches,{(row['match_id'],row['phase']):row['state'] for row in override_rows},include_color_previews=(query.get('include_color_previews') or [''])[0]=='1')} if (query.get('include_food_plans') or [''])[0]=='1' else {})})
            if path.startswith('/api/v2/athletes/') and path.endswith('/recipe-categories') and method in ('GET','PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5 or parts[:3]!=['api','v2','athletes'] or parts[4]!='recipe-categories':
                    raise Problem(404,'not_found')
                aid=parts[3]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():
                    raise Problem(404,'not_found')
                if method=='GET':
                    return respond(200,{'categories':recipe_library_v2.list_categories(c),
                                        'category_ids':recipe_library_v2.athlete_recipe_categories(c,aid)})
                try:
                    ids=recipe_library_v2.set_athlete_recipe_categories(c,aid,read_json(env).get('category_ids'))
                except ValueError: raise Problem(400,'invalid_recipe_categories')
                return respond(200,{'category_ids':ids})
            if path == '/api/v2/player/recipes' and method=='GET':
                if not user or user['role']!='player':raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link:raise Problem(404,'player_not_linked')
                return respond(200,{'recipes':recipe_library_v2.published_for_athlete(c,link['athlete_id'])})
            if path.startswith('/api/v2/player/recipes/') and method=='GET':
                if not user or user['role']!='player':raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link:raise Problem(404,'player_not_linked')
                recipe_id=path.rsplit('/',1)[-1]
                recipe=recipe_library_v2.published_recipe_for_athlete(c,link['athlete_id'],recipe_id)
                if not recipe:raise Problem(404,'not_found')
                return respond(200,{'recipe':recipe})
            # Admin-only culinary catalogue. This route family is never exposed
            # to players and never changes meal plans or nutrition calculations.
            if path.startswith('/api/v2/recipes'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                if path == '/api/v2/recipes/pdf/preview' and method == 'POST':
                    raw=read_body(env,recipe_pdf_import_v2.MAX_PDF_BYTES)
                    filename=unquote((env.get('HTTP_X_RECIPE_FILENAME') or 'receitas.pdf')[:180])
                    try:
                        preview=recipe_pdf_import_v2.preview_pdf(raw,filename)
                    except ValueError as error:
                        raise Problem(400,str(error))
                    return respond(200,preview)
                if path == '/api/v2/recipes/pdf/import' and method == 'POST':
                    body=read_json(env)
                    try:
                        result=recipe_pdf_import_v2.commit_drafts(
                            c,body.get('category_id'),body.get('filename'),
                            body.get('recipes'),store_dish_image)
                    except ValueError as error:
                        code=str(error)
                        raise Problem(400,code if code in ('invalid_recipe_reference','cyclic_recipe_reference') else 'invalid_recipe_import')
                    return respond(200,result)
                if path == '/api/v2/recipes/categories':
                    if method == 'GET':
                        return respond(200, {'categories':recipe_library_v2.list_categories(c)})
                    if method == 'POST':
                        body=read_json(env)
                        try:
                            category=recipe_library_v2.create_category(c,body.get('name'))
                        except ValueError:
                            raise Problem(400,'invalid_recipe_category')
                        return respond(200,{'category':category})
                if path.startswith('/api/v2/recipes/categories/') and path.endswith('/cover') and method == 'PUT':
                    parts=path.strip('/').split('/')
                    if len(parts)!=6 or parts[:4]!=['api','v2','recipes','categories'] or parts[5]!='cover':
                        raise Problem(404,'not_found')
                    body=read_json(env)
                    try:
                        category=recipe_library_v2.set_category_cover(c,parts[4],body.get('cover_recipe_id'))
                    except ValueError:
                        raise Problem(400,'invalid_category_cover')
                    if category is None: raise Problem(404,'not_found')
                    return respond(200,{'category':category})
                if path.startswith('/api/v2/recipes/categories/'):
                    category_id=path.rsplit('/',1)[-1]
                    if not re.fullmatch(r'[a-f0-9]{24}',category_id):
                        raise Problem(404,'not_found')
                    if method == 'PUT':
                        body=read_json(env)
                        try:
                            category=recipe_library_v2.rename_category(c,category_id,body.get('name'))
                        except ValueError as error:
                            code=str(error)
                            raise Problem(409 if code=='duplicate_recipe_category' else 400,
                                          code if code in ('duplicate_recipe_category','invalid_recipe_category') else 'invalid_recipe_category')
                        if not category: raise Problem(404,'not_found')
                        return respond(200,{'category':category})
                    if method == 'DELETE':
                        try:
                            result=recipe_library_v2.delete_category(c,category_id)
                        except ValueError as error:
                            code=str(error)
                            raise Problem(409 if code=='category_in_use' else 400,
                                          code if code in ('category_in_use','invalid_recipe_category') else 'invalid_recipe_category')
                        if not result: raise Problem(404,'not_found')
                        return respond(200,result)
                if path == '/api/v2/recipes':
                    if method == 'GET':
                        q=parse_qs(env.get('QUERY_STRING',''))
                        if q.get('paged') == ['1']:
                            try:
                                page=max(1,min(100000,int(q.get('page',['1'])[0])))
                            except (ValueError,TypeError):
                                page=1
                            return respond(200,recipe_library_v2.page_recipes(
                                c, q.get('q',[''])[0][:180],
                                q.get('category',[''])[0][:100],
                                q.get('type',[''])[0][:30],
                                q.get('status',[''])[0][:30],page))
                        return respond(200,{'recipes':recipe_library_v2.list_recipes(c)})
                    if method == 'POST':
                        try:
                            recipe=recipe_library_v2.create_recipe(c,read_json(env))
                        except ValueError as exc:
                            raise Problem(400,str(exc) if str(exc) in ('invalid_recipe','invalid_recipe_category','incomplete_recipe','invalid_recipe_reference','cyclic_recipe_reference') else 'invalid_recipe')
                        return respond(201,{'recipe':recipe})
                if path.startswith('/api/v2/recipes/image/') and method == 'GET':
                    recipe_id=path.rsplit('/',1)[-1]
                    recipe=c.execute("SELECT photo_key FROM v2_recipe_library WHERE id=?", (recipe_id,)).fetchone()
                    if not recipe or not recipe['photo_key']: raise Problem(404,'not_found')
                    photo=read_dish_image(c,recipe['photo_key'])
                    if photo is None: raise Problem(404,'not_found')
                    if parse_qs(env.get('QUERY_STRING', '')).get('thumb') == ['1']:
                        photo=admin_library_thumbnail(photo)
                    return respond(200,photo,'image/webp')
                if path.startswith('/api/v2/recipes/photo/') and method == 'POST':
                    recipe_id=path.rsplit('/',1)[-1]
                    recipe=recipe_library_v2.get_recipe(c,recipe_id)
                    if not recipe: raise Problem(404,'not_found')
                    body=read_json(env)
                    payload=body.get('image')
                    if not isinstance(payload,str) or len(payload)>4200000: raise Problem(400,'invalid_image')
                    try:
                        raw=base64.b64decode(payload,validate=True)
                        if len(raw)>3000000: raise ValueError()
                        source=Image.open(io.BytesIO(raw))
                        source.verify()
                        source=Image.open(io.BytesIO(raw))
                        if source.width>8000 or source.height>8000 or source.width*source.height>32000000: raise ValueError()
                        source=ImageOps.exif_transpose(source).convert('RGB')
                        source.thumbnail((1100,1100))
                        image_file=io.BytesIO()
                        source.save(image_file,format='WEBP',quality=78,method=4)
                        raw=image_file.getvalue()
                        if len(raw)>1200000: raise ValueError()
                    except (ValueError,UnidentifiedImageError,OSError,base64.binascii.Error):
                        raise Problem(400,'invalid_image')
                    image_key=recipe_library_v2.photo_key(recipe_id)
                    store_dish_image(c,image_key,raw)
                    recipe_library_v2.set_photo(c,recipe_id)
                    return respond(200,{'ok':True})
                if path.startswith('/api/v2/recipes/') and not path.startswith(('/api/v2/recipes/photo/','/api/v2/recipes/image/')):
                    recipe_id=path.rsplit('/',1)[-1]
                    if not re.fullmatch(r'[a-f0-9]{24}',recipe_id):
                        raise Problem(404,'not_found')
                    if method == 'GET':
                        recipe=recipe_library_v2.get_recipe(c,recipe_id)
                        if not recipe: raise Problem(404,'not_found')
                        return respond(200,{'recipe':recipe})
                    if method == 'PUT':
                        try:
                            recipe=recipe_library_v2.update_recipe(c,recipe_id,read_json(env))
                        except ValueError as exc:
                            raise Problem(400,str(exc) if str(exc) in ('invalid_recipe','invalid_recipe_category','incomplete_recipe','invalid_recipe_reference','cyclic_recipe_reference') else 'invalid_recipe')
                        if not recipe: raise Problem(404,'not_found')
                        return respond(200,{'recipe':recipe})
                    if method == 'DELETE':
                        try:
                            deleted=recipe_library_v2.delete_recipe(c,recipe_id)
                        except ValueError as error:
                            if str(error)=='recipe_in_use':
                                raise Problem(409,'recipe_in_use')
                            raise
                        if not deleted: raise Problem(404,'not_found')
                        return respond(200,{'deleted':True})
                raise Problem(404,'not_found')
            if path == '/api/v2/dishes/photo' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                import uuid
                body=read_json(env)
                dish_id=body.get('id')
                payload=body.get('image')
                if not isinstance(payload,str) or len(payload)>17000000: raise Problem(400,'invalid_image')
                try:
                    raw=base64.b64decode(payload,validate=True)
                    if len(raw)>12000000: raise ValueError()
                    source=Image.open(io.BytesIO(raw))
                    source.verify()
                    source=Image.open(io.BytesIO(raw))
                    if source.width>8000 or source.height>8000 or source.width*source.height>32000000: raise ValueError()
                    source=source.convert('RGB')
                    source.thumbnail((900,900))
                    result=io.BytesIO()
                    source.save(result,format='WEBP',quality=76,method=4)
                    raw=result.getvalue()
                    if len(raw)>1200000: raise ValueError()
                except (ValueError,UnidentifiedImageError,OSError,base64.binascii.Error):
                    raise Problem(400,'invalid_image')
                if dish_id:
                    dish=c.execute("SELECT id FROM v2_dish_library WHERE id=?",(dish_id,)).fetchone()
                    if not dish: raise Problem(404,'not_found')
                else:
                    name_pt=body.get('name_pt')
                    name_en=body.get('name_en','')
                    category=body.get('category')
                    if not all(isinstance(v,str) for v in (name_pt,name_en,category)) or not 1<=len(name_pt.strip())<=200 or not 1<=len(category.strip())<=100 or len(name_en)>200: raise Problem(400,'invalid_dish')
                    dish_id=secrets.token_hex(12)
                filename=dish_id+'.webp'
                store_dish_image(c, filename, raw)
                if not body.get('id'):
                    c.execute("INSERT INTO v2_dish_library(id,category,name_pt,name_en,image_filename) VALUES(?,?,?,?,?)",(dish_id,category.strip(),name_pt.strip(),name_en.strip(),filename))
                    c.commit()
                return respond(200,{'id':dish_id,'ok':True})
            if path.startswith('/api/v2/dishes/') and method == 'DELETE':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                dish_id = path[len('/api/v2/dishes/'):]
                if not re.fullmatch(r'[a-z0-9-]{4,60}', dish_id):
                    raise Problem(404, 'not_found')
                dish = c.execute(
                    "SELECT id,name_pt,name_en,category,active FROM v2_dish_library WHERE id=?",
                    (dish_id,)).fetchone()
                if not dish or not dish['active']:
                    raise Problem(404, 'not_found')
                # Soft archive instead of physical deletion, preserving linked menus and recipes.
                microcycles_v2.update_dish(c, dish_id, dish['name_pt'],
                    dish['name_en'], dish['category'], False)
                return respond(200, {'ok': True, 'archived': True})
            if path == '/api/v2/dishes/edit' and method == 'PUT':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                try:
                    ok=microcycles_v2.update_dish(c,body.get('id'),body.get('name_pt'),body.get('name_en',''),body.get('category'),body.get('active',True))
                except ValueError: raise Problem(400,'invalid_dish')
                if not ok: raise Problem(404,'not_found')
                # Nome novo: refaz só a sugestão automática dos hidratos (correções manuais ficam).
                equivalents_v2.refresh_auto(c,body.get('id'),body.get('name_pt'))
                c.commit()
                return respond(200,{'ok':True})
            if path == '/api/v2/dishes/recipe-association-audit' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                return respond(200, recipe_library_v2.audit_dish_recipe_associations(c))
            if path == '/api/v2/dishes/recipe-links' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                return respond(200, {'links': recipe_library_v2.list_dish_recipe_links(c)})
            if path == '/api/v2/dishes/recipe-link' and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                body=read_json(env)
                try:
                    linked=recipe_library_v2.link_dish_recipe(c,body.get('dish_id'),body.get('recipe_id'))
                except ValueError as error:
                    code=str(error)
                    raise Problem(400,code if code in ('invalid_dish','invalid_recipe_reference') else 'invalid_recipe_reference')
                if linked is None: raise Problem(404,'not_found')
                return respond(200,{'link':linked})
            if path == '/api/v2/dishes/recipe-link-item' and method in ('POST', 'DELETE'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                body=read_json(env)
                try:
                    if method == 'POST':
                        linked=recipe_library_v2.add_dish_recipe(c,body.get('dish_id'),body.get('recipe_id'))
                    else:
                        linked=recipe_library_v2.remove_dish_recipe(c,body.get('dish_id'),body.get('recipe_id'))
                except ValueError as error:
                    code=str(error)
                    raise Problem(400,code if code in ('invalid_dish','invalid_recipe_reference') else 'invalid_recipe_reference')
                if linked is None: raise Problem(404,'not_found')
                return respond(200,{'link':linked})
            if path == '/api/v2/dishes/menu-id-audit' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                return respond(200, microcycles_v2.menu_dish_id_audit(c))
            if path == '/api/v2/dishes' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                q=parse_qs(env.get('QUERY_STRING',''))
                if q.get('paged') == ['1']:
                    try:
                        page=max(1,min(100000,int(q.get('page',['1'])[0])))
                    except (ValueError,TypeError):
                        page=1
                    return respond(200,microcycles_v2.page_dish_library(
                        c,q.get('q',[''])[0][:180],q.get('category',[''])[0][:100],page))
                return respond(200, {'dishes':microcycles_v2.list_dish_library(c)})
            if path == '/api/v2/dishes/export' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                dishes = microcycles_v2.list_dish_library(c)
                if not dishes: raise Problem(404, 'empty_dish_library')
                if len(dishes) > 1000: raise Problem(400, 'dish_library_too_large')
                archive = io.BytesIO()
                columns = ('id', 'category', 'name_pt', 'name_en', 'image_filename')
                catalog = io.StringIO()
                writer = csv.DictWriter(catalog, fieldnames=columns)
                writer.writeheader()
                total_bytes = 0
                with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
                    for dish in dishes:
                        filename = dish['image_filename']
                        if not re.fullmatch(r'[a-z0-9-]{4,60}', dish['id']) or filename != dish['id'] + '.webp':
                            raise Problem(400, 'invalid_dish_catalog')
                        photo = read_dish_image(c, filename)
                        if photo is None:
                            raise Problem(409, 'dish_photo_missing')
                        if len(photo) > 400000 or photo[:4] != b'RIFF' or photo[8:12] != b'WEBP':
                            raise Problem(400, 'invalid_dish_photo')
                        total_bytes += len(photo)
                        if total_bytes > 20 * 1024 * 1024:
                            raise Problem(413, 'dish_library_too_large')
                        z.writestr('images/' + filename, photo)
                        writer.writerow({field: dish.get(field, '') for field in columns})
                    z.writestr('catalog.csv', catalog.getvalue().encode('utf-8-sig'))
                headers.append(('Content-Disposition', 'attachment; filename="the-mile-biblioteca-pratos.zip"'))
                return respond(200, archive.getvalue(), 'application/zip')
            if path == '/api/v2/dishes/import' and method == 'POST':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                raw=read_body(env, 22*1024*1024)
                try:
                    with zipfile.ZipFile(io.BytesIO(raw)) as z:
                        rows=list(csv.DictReader(io.TextIOWrapper(z.open('catalog.csv'),encoding='utf-8-sig')))
                        if not 1 <= len(rows) <= 1000: raise ValueError()
                        files={}
                        for row in rows:
                            dish_id=row['id']
                            filename=row['image_filename']
                            if not re.fullmatch(r'[a-z0-9-]{4,60}',dish_id) or filename!=dish_id+'.webp':
                                raise ValueError()
                            if not row['name_pt'].strip() or not row['category'].strip(): raise ValueError()
                            data=z.read('images/'+filename)
                            if len(data)>400000 or data[:4]!=b'RIFF' or data[8:12]!=b'WEBP': raise ValueError()
                            files[filename]=data
                    for filename,data in files.items():
                        store_dish_image(c,filename,data)
                    microcycles_v2.import_dish_catalog(c,rows)
                except (ValueError,KeyError,zipfile.BadZipFile,FileNotFoundError) as exc:
                    raise Problem(400,'invalid_dish_archive') from exc
                return respond(200,{'imported':len(rows)})
            if path.startswith('/api/v2/dishes/image/') and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                identifier=path.rsplit('/',1)[-1]
                if not re.fullmatch(r'[a-z0-9-]{4,60}',identifier): raise Problem(404,'not_found')
                dish=c.execute("SELECT image_filename FROM v2_dish_library WHERE id=? AND active=1",(identifier,)).fetchone()
                if not dish: raise Problem(404,'not_found')
                image_data=read_dish_image(c,dish['image_filename'])
                if image_data is None: raise Problem(404,'not_found')
                args=parse_qs(env.get('QUERY_STRING', ''))
                if args.get('thumb') == ['1']:
                    image_data=(admin_menu_thumbnail(image_data)
                        if args.get('menu') == ['1']
                        else admin_library_thumbnail(image_data))
                return respond(200,image_data,'image/webp')
            # Admin sets only the INITIAL language; the player's own selection is separate.
            # This endpoint never edits v2_player_language_preferences or prescriptions.
            # Definições › Equipa (17/12/2026): ligar cada profissional da agenda à sua conta.
            if path == '/api/v2/admin/team-links' and method in ('GET','PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                try:
                    result=(athlete_care_team_v2.links_view(c,user['id']) if method=='GET'
                            else athlete_care_team_v2.link(c,user['id'],read_json(env)))
                    if method=='PUT': c.commit()
                except LookupError as exc: raise Problem(404,str(exc))
                except PermissionError: raise Problem(403,'forbidden')
                except ValueError as exc: raise Problem(400,str(exc))
                return respond(200,result)
            if path.startswith('/api/v2/athletes/') and path.endswith('/care-team') and method in ('GET','PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5: raise Problem(404,'not_found')
                try:
                    result=(athlete_care_team_v2.get(c,parts[3],user['id'],read_only=user_is_staff(user)) if method=='GET'
                            else athlete_care_team_v2.save(c,parts[3],user['id'],read_json(env)))
                    if method=='PUT': c.commit()
                except LookupError: raise Problem(404,'not_found')
                except PermissionError: raise Problem(403,'forbidden')
                except ValueError as exc: raise Problem(400,str(exc))
                except RuntimeError as exc: raise Problem(409,str(exc))
                return respond(200,result)
            # Equivalentes por (02/01/2027): hidratos ou energia; sem valor = o do tipo de cliente.
            if path.startswith('/api/v2/athletes/') and path.endswith('/equivalents-basis') and method == 'PUT':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5 or parts[:3]!=['api','v2','athletes'] or parts[4]!='equivalents-basis':
                    raise Problem(404,'not_found')
                body=read_json(env)
                basis=body.get('basis') if isinstance(body,dict) else 'invalid'
                if basis not in (None,'carbs','kcal'): raise Problem(400,'invalid_equivalents_basis')
                if not c.execute('SELECT 1 FROM v2_athletes WHERE id=?',(parts[3],)).fetchone(): raise Problem(404,'not_found')
                c.execute('UPDATE v2_athletes SET equivalents_basis=? WHERE id=?',(basis,parts[3]))
                c.commit()
                explicit,effective=equivalents_v2.athlete_basis(c,parts[3])
                return respond(200,{'basis':explicit,'effective':effective})
            if path.startswith('/api/v2/athletes/') and path.endswith('/initial-language') and method in ('GET','PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5 or parts[:3]!=['api','v2','athletes'] or parts[4]!='initial-language':
                    raise Problem(404,'not_found')
                link=c.execute("""SELECT u.id FROM v2_player_links l
                    JOIN users u ON u.id=l.user_id AND u.role='player'
                    WHERE l.athlete_id=?""",(parts[3],)).fetchone()
                if not link: raise Problem(409,'player_account_not_linked')
                if method=='GET':
                    return respond(200,{'language':player_language_defaults_v2.get(c,link['id'])})
                body=read_json(env)
                if not isinstance(body,dict) or set(body)!={'language'} or type(body['language']) is not str or body['language'] not in player_language_defaults_v2.LANGUAGES:
                    raise Problem(400,'invalid_initial_language')
                player_language_defaults_v2.set_initial(c,link['id'],body['language'])
                c.commit()
                return respond(200,{'language':body['language']})
            # «Marcar consulta» a partir de um cliente de app: usa (ou cria) o perfil de Consulta.
            if path.startswith('/api/v2/athletes/') and path.endswith('/consult-profile') and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5: raise Problem(404,'not_found')
                try:
                    return respond(200,{'consult_client_id':consult_app_link_v2.ensure_for_athlete(c,parts[3],user['id'])})
                except LookupError: raise Problem(404,'not_found')
                except ValueError as exc: raise Problem(400,str(exc))
            if path.startswith('/api/v2/athletes/') and path.endswith('/photo') and method == 'GET':
                # Fotografia da ficha: a da conta, se existir; senão a guardada sem app (17/12/2026).
                if not user: raise Problem(401,'unauthorized')
                athlete_id=path.split('/')[4]
                if not staff_accounts_v2.can_see_athlete(c,user,athlete_id): raise Problem(404,'not_found')
                row=c.execute("SELECT u.photo,u.photo_mime FROM v2_player_links l JOIN users u ON u.id=l.user_id AND u.role='player' WHERE l.athlete_id=? AND u.photo IS NOT NULL",(athlete_id,)).fetchone() or consult_app_link_v2.athlete_photo(c,athlete_id)
                if not row: raise Problem(404,'not_found')
                data=bytes(row['photo'])
                if parse_qs(env.get('QUERY_STRING','')).get('thumb')==['1']:
                    return respond(200,admin_library_thumbnail(data,160),'image/webp')
                return respond(200,data,row['photo_mime'] or 'image/jpeg')
            if path.startswith('/api/v2/athletes/') and path.endswith('/profile') and method in ('GET', 'PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                athlete_id=path.split('/')[4]
                linked=c.execute("SELECT u.id,u.birth_date,u.photo_mime FROM v2_player_links l JOIN users u ON u.id=l.user_id AND u.role='player' WHERE l.athlete_id=?",(athlete_id,)).fetchone()
                details=c.execute("SELECT followup_plan,followup_renewal_date,meal_option_selection_enabled,visual_portions_enabled,service_mode,ethnicity,equivalents_basis FROM v2_athletes WHERE id=?",(athlete_id,)).fetchone()
                if details is None: raise Problem(404,'not_found')
                if method=='GET':
                    return respond(200,{'details':{'birth_date':linked['birth_date'] if linked else None,'has_photo':bool(linked and linked['photo_mime'] or not linked and consult_app_link_v2.athlete_photo(c,athlete_id)),'user_id':linked['id'] if linked else None,'initial_language':player_language_defaults_v2.get(c,linked['id']) if linked else None,'followup_plan':details['followup_plan'],'followup_renewal_date':details['followup_renewal_date'],'meal_option_selection_enabled':bool(details['meal_option_selection_enabled']),'visual_portions_enabled':bool(details['visual_portions_enabled']),'equivalents_basis':details['equivalents_basis'],'equivalents_basis_default':equivalents_v2.settings(c).get('default_basis_'+('consulta' if microcycles_v2.normalize_service_mode(details['service_mode'])=='consulta' else 'acompanhamento'),'carbs'),'service_mode':microcycles_v2.normalize_service_mode(details['service_mode']),'ethnicity':details['ethnicity'] or 'none','consult_client_id':consult_app_link_v2.linked_client_id(c,athlete_id),**_consult_fallback(c,athlete_id,linked)}})
                body=read_json(env)
                # Omitted by older Planning profile forms: preserve the saved preference.
                selection_enabled=body.get('meal_option_selection_enabled',bool(details['meal_option_selection_enabled']))
                if not isinstance(selection_enabled,bool): raise Problem(400,'invalid_meal_option_selection')
                visual_portions_enabled=body.get('visual_portions_enabled',bool(details['visual_portions_enabled']))
                if not isinstance(visual_portions_enabled,bool): raise Problem(400,'invalid_visual_portions_preference')
                # Equivalentes por (hidratos/energia): None = o valor por defeito do tipo de cliente.
                equivalents_basis=body.get('equivalents_basis',details['equivalents_basis'])
                if equivalents_basis=='': equivalents_basis=None
                if equivalents_basis not in (None,'carbs','kcal'): raise Problem(400,'invalid_equivalents_basis')
                # Tipo de cliente: omitido por formulários antigos = mantém o guardado.
                service_mode=body.get('service_mode',microcycles_v2.normalize_service_mode(details['service_mode']))
                if service_mode=='wellness': service_mode='consulta'
                if service_mode not in microcycles_v2.SERVICE_MODES: raise Problem(400,'invalid_service_mode')
                # Etnia (equações de Evans e de Lee): omitida por formulários antigos = mantém a guardada.
                ethnicity=body.get('ethnicity',details['ethnicity'] or 'none')
                if ethnicity not in ('none','african','asian'): raise Problem(400,'invalid_ethnicity')
                followup=body.get('followup_plan',details['followup_plan'])
                if followup in ('',None): followup=None
                if followup not in (None,'Pro','Elite'): raise Problem(400,'invalid_followup_plan')
                renewal=body.get('followup_renewal_date',details['followup_renewal_date'])
                if renewal in ('',None):renewal=None
                if renewal is not None:
                    try: renewal=datetime.strptime(renewal,'%Y-%m-%d').date().isoformat()
                    except (TypeError,ValueError): raise Problem(400,'invalid_followup_date')
                birth=body.get('birth_date')
                if birth in ('',None):birth=None
                if birth is not None:
                    try: birth_date=datetime.strptime(birth,'%Y-%m-%d').date()
                    except (TypeError,ValueError): raise Problem(400,'invalid_birth_date')
                    if birth_date > datetime.now(ZoneInfo('Europe/Lisbon')).date() or birth_date.year<1900: raise Problem(400,'invalid_birth_date')
                photo=body.get('photo',None)
                photo_bytes=photo_mime=None
                if photo is not None and photo!='':
                    photo_bytes,photo_mime=parse_photo(photo)
                consult_row=consult_app_link_v2.consult_for_athlete(c,athlete_id)
                # Sem login, o nascimento fica na ficha de Consulta ligada (a mesma pessoa).
                # Sem conta na app, a fotografia fica guardada na ficha (17/12/2026).
                if birth is not None and not consult_row and linked is None: raise Problem(409,'player_account_not_linked')
                current=c.execute('SELECT field_position,arm_point,thigh_point FROM v2_athletes WHERE id=?',(athlete_id,)).fetchone()
                try:
                    athlete=microcycles_v2.update_athlete_profile(c,athlete_id,body.get('name'),body.get('weight_kg'),body.get('height_cm'),body.get('profile_notes',''),body.get('sex'),body.get('field_position', current['field_position']),body.get('arm_point', current['arm_point']),body.get('thigh_point', current['thigh_point']),commit=False)
                except ValueError: raise Problem(400,'invalid_athlete_profile')
                c.execute("UPDATE v2_athletes SET followup_plan=?,followup_renewal_date=?,meal_option_selection_enabled=?,visual_portions_enabled=?,service_mode=?,ethnicity=?,equivalents_basis=? WHERE id=?",(followup,renewal,int(selection_enabled),int(visual_portions_enabled),service_mode,ethnicity,equivalents_basis,athlete_id))
                # A ficha de Consulta ligada é a que entra nos cálculos: mantém a mesma etnia.
                c.execute("UPDATE consult_clients SET ethnicity=? WHERE athlete_id=?",(ethnicity,athlete_id))
                # Passar a Consulta liga (ou cria) o perfil de Consulta desta pessoa.
                consult_client_id=consult_app_link_v2.ensure_for_athlete(c,athlete_id,user['id']) if service_mode=='consulta' else consult_app_link_v2.linked_client_id(c,athlete_id)
                # Ficha única: dados comuns e (se vierem) os da Consulta passam para a ficha de Consulta.
                shared={'name':athlete['name'],'sex':athlete['sex'] or '','height_cm':athlete['height_cm'],'weight_kg':athlete['weight_kg'],'ethnicity':ethnicity}
                if 'birth_date' in body: shared['birth_date']=birth
                try: consult_app_link_v2.sync_from_profile(c,athlete_id,shared,body.get('consult'),user['id'])
                except ValueError as exc: raise Problem(409 if str(exc)=='stale_client' else 400,str(exc))
                if linked:
                    if birth is not None:c.execute("UPDATE users SET birth_date=? WHERE id=? AND role='player'",(birth,linked['id']))
                    if photo_bytes is not None:c.execute("UPDATE users SET photo=?,photo_mime=? WHERE id=? AND role='player'",(photo_bytes,photo_mime,linked['id']))
                elif photo_bytes is not None:
                    consult_app_link_v2.save_athlete_photo(c,athlete_id,photo_bytes,photo_mime)
                c.commit()
                athlete.update({'ethnicity':ethnicity,'followup_plan':followup,'followup_renewal_date':renewal,'meal_option_selection_enabled':selection_enabled,'visual_portions_enabled':visual_portions_enabled,'equivalents_basis':equivalents_basis,'service_mode':service_mode,'consult_client_id':consult_client_id,'birth_date':birth,'has_photo':bool(photo_bytes or linked and linked['photo_mime'] or consult_app_link_v2.athlete_photo(c,athlete_id)),'user_id':linked['id'] if linked else None})
                return respond(200,{'athlete':athlete})
            if path.startswith('/api/v2/athletes/') and path.endswith('/menus/batch') and method == 'PUT':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                items=read_json(env).get('items')
                if not isinstance(items,list) or len(items)>14:
                    raise Problem(400,'invalid_menu_batch')
                try:
                    validated=[]
                    for item in items:
                        if not isinstance(item,dict): raise ValueError()
                        date=calendar_v2.parse_day(item.get('menu_date')).isoformat()
                        meal=item.get('meal')
                        kind=item.get('kind')
                        value=item.get('value')
                        if meal not in ('lunch','dinner'):
                            raise ValueError()
                        if item.get('delete') is True:
                            if kind is not None or value is not None or item.get('dish_id') is not None:
                                raise ValueError()
                            validated.append((date,meal,None,None,None))
                            continue
                        if 'delete' in item or kind not in ('category','dish','text'):
                            raise ValueError()
                        dish_id=item.get('dish_id')
                        value,dish_id=microcycles_v2.resolve_menu_dish(c,kind,value,dish_id)
                        if kind=='category' and value not in ('Carne branca','Carne vermelha','Peixe magro','Peixe gordo','Livre','Pós-jogo','Mix','CT','Estágio'):
                            raise ValueError()
                        validated.append((date,meal,kind,value,dish_id))
                    if len(set((v[0],v[1]) for v in validated))!=len(validated): raise ValueError()
                except (ValueError,TypeError,AttributeError):
                    raise Problem(400,'invalid_menu_batch')
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone(): raise Problem(404,'not_found')
                import notification_capture_v2 as capture
                menu_days=[v[0] for v in validated]
                before_notification=capture.before(c,lambda:capture.menu(c,aid,menu_days))
                for date,meal,kind,value,dish_id in validated:
                    prior_row=c.execute("""SELECT kind,value,dish_id FROM v2_weekly_menus
                        WHERE athlete_id=? AND menu_date=? AND meal=?""",(aid,date,meal)).fetchone()
                    previous=dict(prior_row) if prior_row else None
                    if kind is None:
                        if previous:
                            c.execute("DELETE FROM v2_weekly_menus WHERE athlete_id=? AND menu_date=? AND meal=?",
                                      (aid,date,meal))
                            microcycles_v2.remove_scheduled_menu_history(c,aid,date,meal)
                            chef_collaboration_v2.record_admin_menu(c,aid,user['id'],date,meal,
                                previous,None,action="plan_deleted")
                        continue
                    c.execute("""INSERT INTO v2_weekly_menus(athlete_id,menu_date,meal,kind,value,dish_id)
                      VALUES(?,?,?,?,?,?) ON CONFLICT(athlete_id,menu_date,meal) DO UPDATE SET
                      kind=excluded.kind,value=excluded.value,dish_id=excluded.dish_id""",
                      (aid,date,meal,kind,value,dish_id))
                    microcycles_v2.record_menu_history(c,aid,date,meal,kind,value,dish_id)
                    chef_collaboration_v2.record_admin_menu(c,aid,user['id'],date,meal,
                        previous,{'kind':kind,'value':value,'dish_id':dish_id})
                capture.after(c,before_notification,lambda:capture.menu(c,aid,menu_days))
                c.commit()
                return respond(200,{'saved':len(validated)})
            if path.startswith('/api/v2/athletes/') and path.endswith('/menus/history') and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():
                    raise Problem(404,'not_found')
                q=parse_qs(env.get('QUERY_STRING',''))
                try:
                    limit=int((q.get('limit') or ['12'])[0])
                    before=(q.get('before') or [None])[0]
                    search=(q.get('q') or [''])[0]
                    result=microcycles_v2.list_menu_history(c,aid,before,limit,search)
                except (ValueError,TypeError):
                    raise Problem(400,'invalid_menu_history')
                return respond(200,result)
            if path.startswith('/api/v2/athletes/') and path.endswith('/menus/dish-usage') and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():
                    raise Problem(404,'not_found')
                q=parse_qs(env.get('QUERY_STRING',''))
                try:
                    usage=microcycles_v2.last_menu_dish_uses(c,aid,(q.get('before') or [''])[0])
                except (ValueError,TypeError):
                    raise Problem(400,'invalid_menu_usage')
                return respond(200,{'last_used':usage})
            if path.startswith('/api/v2/athletes/') and path.endswith('/menus/dish-last-used') and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                aid=path.split('/')[4]
                if not c.execute("SELECT 1 FROM v2_athletes WHERE id=?",(aid,)).fetchone():
                    raise Problem(404,'not_found')
                q=parse_qs(env.get('QUERY_STRING',''))
                try:
                    used=microcycles_v2.last_menu_dish_use(c,aid,
                        (q.get('dish_id') or [''])[0],(q.get('before') or [''])[0])
                except (ValueError,TypeError):
                    raise Problem(400,'invalid_menu_usage')
                return respond(200,{'last_used':used})
            if path.startswith('/api/v2/athletes/') and path.endswith('/menus'):
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                aid = path.split('/')[4]
                if method == 'GET':
                    q = parse_qs(env.get('QUERY_STRING', ''))
                    try:
                        menus = microcycles_v2.list_menus(c, aid, (q.get('start') or [''])[0], (q.get('end') or [''])[0])
                    except ValueError:
                        raise Problem(400, 'invalid_menu_range')
                    return respond(200, {'menus': menus})
                if method == 'PUT':
                    body = read_json(env)
                    try:
                        item = microcycles_v2.save_menu(c, aid, body.get('menu_date'), body.get('meal'), body.get('kind'), body.get('value'), body.get('dish_id'), actor_id=user['id'])
                    except ValueError:
                        raise Problem(400, 'invalid_menu')
                    if item is None:
                        raise Problem(404, 'not_found')
                    return respond(200, {'menu': item})
                if method == 'DELETE':
                    body = read_json(env)
                    try:
                        microcycles_v2.delete_menu(c, aid, body.get('menu_date'), body.get('meal'), actor_id=user['id'])
                    except ValueError:
                        raise Problem(400, 'invalid_menu')
                    return respond(200, {'ok': True})
            if path.startswith('/api/v2/athletes/') and path.endswith('/matches'):
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                aid = path.split('/')[4]
                if method == 'GET':
                    return respond(200, {'matches': microcycles_v2.list_matches(c, aid, with_context=True)})
                if method == 'POST':
                    body = read_json(env)
                    try:
                        if c.execute("SELECT 1 FROM v2_calendar_events WHERE athlete_id=? AND event_date=? AND kind='off'", (aid,body.get('match_date'))).fetchone():
                            raise Problem(409,'day_has_off_event')
                        match = microcycles_v2.add_match(c, aid, body.get('match_date'), body.get('match_time'), body.get('opponent'), body.get('venue'))
                    except ValueError:
                        raise Problem(400, 'invalid_or_duplicate_match')
                    if match is None:
                        raise Problem(404, 'not_found')
                    return respond(201, {'match': match})
            if path.startswith('/api/v2/athletes/') and '/matches/' in path and method == 'PUT':
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                parts = path.split('/')
                if len(parts) != 7 or parts[5] != 'matches':
                    raise Problem(404, 'not_found')
                body = read_json(env)
                try:
                    if c.execute("SELECT 1 FROM v2_calendar_events WHERE athlete_id=? AND event_date=? AND kind='off'", (parts[4],body.get('match_date'))).fetchone():
                        raise Problem(409,'day_has_off_event')
                    match = microcycles_v2.update_match(c, parts[4], parts[6], body.get('match_date'), body.get('match_time'),
                                                         body['opponent'] if 'opponent' in body else microcycles_v2._KEEP,
                                                         body['venue'] if 'venue' in body else microcycles_v2._KEEP)
                except ValueError:
                    raise Problem(400, 'invalid_or_duplicate_match')
                if match is None:
                    raise Problem(404, 'not_found')
                return respond(200, {'match': match})
            if path.startswith('/api/v2/athletes/') and '/matches/' in path and method == 'DELETE':
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                parts = path.split('/')
                if len(parts) != 7 or parts[5] != 'matches':
                    raise Problem(404, 'not_found')
                if not microcycles_v2.delete_match(c, parts[4], parts[6]):
                    raise Problem(404, 'not_found')
                return respond(200, {'ok': True})

            if path == '/api/v2/admin/archived-players' and method == 'GET':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                archived=[dict(row) for row in c.execute(
                    "SELECT id,name,archived_at FROM v2_athletes WHERE archived_at IS NOT NULL ORDER BY name,id").fetchall()]
                return respond(200,{'players':archived})
            if path == '/api/v2/admin/players-overview' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat()
                result=admin_players_v2.overview(c,today,access_valid)
                excluded=team_reports_v2.exclusive_team_ids(c)
                result['players']=[p for p in result['players'] if p['id'] not in excluded]
                with_photo=consult_app_link_v2.athletes_with_photo(c)
                for p in result['players']:
                    if not p.get('user_id') and p['id'] in with_photo: p['has_photo']=True
                staff_people=user.get('staff_people') if hasattr(user,'get') else None
                if user_is_staff(user):
                    if staff_people is not None:
                        result['players']=[p for p in result['players'] if p['id'] in staff_people]
                elif (parse_qs(env.get('QUERY_STRING','')).get('scope') or ['all'])[0]=='mine':
                    allowed=athlete_care_team_v2.mine(c,user['id'])
                    result['players']=[p for p in result['players'] if p['id'] in allowed]
                return respond(200,result)
            # Chef chat is opt-in and NEVER initializes its schema on request.
            # Permission gates, CSRF and Origin checks run before this route.
            if path.startswith('/api/v2/admin/chat'):
                if SITE_ROLE == 'player':
                    raise Problem(404,'not_found')
                if not user:
                    raise Problem(401,'unauthorized')
                admin(user)
                if os.environ.get('MILE_CHAT_API_ENABLED')!='1':
                    raise Problem(404,'not_found')
                try:
                    status,data=chat_admin_api_v2.handle(
                        c,user['id'],path,method,env.get('QUERY_STRING',''),lambda:read_json(env),
                        staff_scope=user.get('staff_people') if user_is_staff(user) else False)
                except chat_admin_api_v2.ChatApiError as exc:
                    raise Problem(exc.status,exc.code)
                except chat_admin_api_v2.domain.ChatAccessError:
                    raise Problem(403,'forbidden')
                return respond(status,data)
            # Chef accounts: admin-only, bound to a single existing athlete.
            if path == '/api/v2/admin/chefs':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                if method == 'GET' and user_is_staff(user):
                    return respond(200, {'chefs': []})   # gestão de Chefs: só administradores
                if method == 'GET':
                    return respond(200, {'chefs': chef_accounts_v2.list_accounts(c),
                                         'archived_chefs': chef_accounts_v2.list_archived(c)})
                if method == 'POST':
                    body=read_json(env)
                    if not isinstance(body,dict): raise Problem(400,'invalid_chef')
                    name=body.get('name')
                    username=body.get('username')
                    password=body.get('password')
                    athlete_id=body.get('athlete_id')
                    language=body.get('language','pt')
                    if (not isinstance(name,str) or not 2<=len(name.strip())<=120
                        or not isinstance(username,str) or not re.fullmatch(r'[a-z]{4,40}',username)
                        or not isinstance(password,str) or not 12<=len(password)<=256
                        or language not in ('pt','en','es') or not isinstance(athlete_id,str)):
                        raise Problem(400,'invalid_chef')
                    athlete=c.execute("SELECT id,service_mode FROM v2_athletes WHERE id=? AND archived_at IS NULL",(athlete_id,)).fetchone()
                    if not athlete: raise Problem(404,'athlete_not_found')
                    # Chefs só cozinham para clientes de Acompanhamento.
                    if microcycles_v2.normalize_service_mode(athlete['service_mode'])!='acompanhamento': raise Problem(409,'athlete_not_acompanhamento')
                    if c.execute("SELECT id FROM users WHERE username=?",(username,)).fetchone():
                        raise Problem(409,'username_exists')
                    uid=secrets.token_hex(16)
                    try:
                        c.execute("""INSERT INTO users(id,name,email,username,role,password,active)
                                     VALUES(?,?,?,?,?,?,1)""",
                                  (uid,name.strip(),'chef-'+uid+'@accounts.internal.invalid',
                                   username,'chef',password_hash(password)))
                        c.execute("""INSERT INTO v2_chef_links(user_id,athlete_id,language,linked_at,created_by)
                                     VALUES(?,?,?,?,?)""",(uid,athlete_id,language,int(time.time()),user['id']))
                        c.commit()
                    except Exception:
                        c.rollback()
                        raise
                    return respond(201,{'chef':{'id':uid,'name':name.strip(),'username':username,
                                               'athlete_id':athlete_id,'language':language,'active':1}})
                raise Problem(404,'not_found')
            if path == '/api/v2/admin/chef-dishes' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                q=parse_qs(env.get('QUERY_STRING',''))
                search=(q.get('q') or [''])[0]
                if not isinstance(search,str) or len(search)>90: raise Problem(400,'invalid_search')
                rows=c.execute("""SELECT id,name_pt,category FROM v2_dish_library
                    WHERE active=1 AND LOWER(name_pt) LIKE LOWER(?)
                    ORDER BY name_pt LIMIT 100""",('%'+search+'%',)).fetchall()
                return respond(200,{'dishes':[dict(row) for row in rows]})
            if path.startswith('/api/v2/admin/chefs/') and (path.endswith('/archive') or path.endswith('/restore')):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=6 or method!='POST': raise Problem(404,'not_found')
                chef_id=parts[4]
                action=parts[5]
                target=c.execute("""SELECT l.archived_at FROM users u
                    JOIN v2_chef_links l ON l.user_id=u.id
                    WHERE u.id=? AND u.role='chef'""",(chef_id,)).fetchone()
                if not target: raise Problem(404,'chef_not_found')
                if action=='archive':
                    body=read_json(env)
                    if not isinstance(body,dict) or body.get('confirmation')!='ARQUIVAR':
                        raise Problem(400,'invalid_confirmation')
                    if target['archived_at'] is not None: raise Problem(409,'already_archived')
                    c.execute("UPDATE v2_chef_links SET archived_at=?, archived_by=? WHERE user_id=? AND archived_at IS NULL",
                              (int(time.time()), user['id'], chef_id))
                    c.execute("UPDATE users SET active=0 WHERE id=? AND role='chef'",(chef_id,))
                    c.execute("DELETE FROM sessions WHERE user_id=?",(chef_id,))
                    c.execute("DELETE FROM activations WHERE user_id=?",(chef_id,))
                    c.commit()
                    return respond(200,{'ok':True,'archived':True})
                if action=='restore':
                    if target['archived_at'] is None: raise Problem(409,'not_archived')
                    c.execute("UPDATE v2_chef_links SET archived_at=NULL, archived_by=NULL WHERE user_id=?",
                              (chef_id,))
                    # As with players, restoration must never reactivate access automatically.
                    c.commit()
                    return respond(200,{'ok':True,'archived':False,'active':False})
                raise Problem(404,'not_found')
            if path.startswith('/api/v2/admin/chefs/') and path.endswith('/athlete') and method=='PUT':
                # Ficha de Chef: «Cozinha para» é uma só pessoa; «Trocar» muda a associação.
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=6: raise Problem(404,'not_found')
                body=read_json(env)
                athlete_id=body.get('athlete_id') if isinstance(body,dict) else None
                if not isinstance(athlete_id,str) or not athlete_id: raise Problem(400,'invalid_athlete')
                if not c.execute("""SELECT u.id FROM users u JOIN v2_chef_links l ON l.user_id=u.id
                    WHERE u.id=? AND u.role='chef' AND l.archived_at IS NULL""",(parts[4],)).fetchone():
                    raise Problem(404,'chef_not_found')
                athlete=c.execute("SELECT id,name,service_mode FROM v2_athletes WHERE id=? AND archived_at IS NULL",(athlete_id,)).fetchone()
                if not athlete: raise Problem(404,'athlete_not_found')
                if microcycles_v2.normalize_service_mode(athlete['service_mode'])!='acompanhamento': raise Problem(409,'athlete_not_acompanhamento')
                c.execute("UPDATE v2_chef_links SET athlete_id=?,linked_at=? WHERE user_id=?",(athlete_id,int(time.time()),parts[4]))
                c.commit()
                return respond(200,{'chef':{'id':parts[4],'athlete_id':athlete_id,'athlete_name':athlete['name']}})
            if path.startswith('/api/v2/admin/chefs/') and path.endswith('/password-reset'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=6 or method!='POST': raise Problem(404,'not_found')
                target_id=parts[4]
                found=c.execute("""SELECT u.id FROM users u
                    JOIN v2_chef_links l ON l.user_id=u.id
                    WHERE u.id=? AND u.role='chef'""",(target_id,)).fetchone()
                if not found: raise Problem(404,'chef_not_found')
                new=read_json(env).get('password')
                if not isinstance(new,str) or not 12<=len(new)<=256:
                    raise Problem(400,'password_length')
                c.execute("UPDATE users SET password=? WHERE id=? AND role='chef'",
                          (password_hash(new),target_id))
                c.execute("DELETE FROM sessions WHERE user_id=?",(target_id,))
                c.commit()
                return respond(200,{'ok':True,'sessions_revoked':True})
            if path.startswith('/api/v2/admin/chefs/') and path.endswith('/initial-language') and method in ('GET','PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=6 or parts[:4]!=['api','v2','admin','chefs'] or parts[5]!='initial-language':
                    raise Problem(404,'not_found')
                chef_id=parts[4]
                target=c.execute("""SELECT l.language FROM v2_chef_links l
                    JOIN users u ON u.id=l.user_id AND u.role='chef'
                    WHERE l.user_id=? AND l.archived_at IS NULL""",(chef_id,)).fetchone()
                if not target: raise Problem(404,'chef_not_found')
                if method=='GET':
                    return respond(200,{'language':target['language']})
                body=read_json(env)
                if not isinstance(body,dict) or set(body)!={'language'} or type(body['language']) is not str or body['language'] not in ('pt','en','es'):
                    raise Problem(400,'invalid_initial_language')
                c.execute("UPDATE v2_chef_links SET language=? WHERE user_id=? AND archived_at IS NULL",
                          (body['language'],chef_id))
                c.commit()
                return respond(200,{'language':body['language']})
            if path.startswith('/api/v2/admin/chefs/'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5: raise Problem(404,'not_found')
                chef_id=parts[4]
                target=c.execute("""SELECT u.id,u.username FROM users u
                    JOIN v2_chef_links l ON l.user_id=u.id
                    WHERE u.id=? AND u.role='chef' AND l.archived_at IS NULL""",(chef_id,)).fetchone()
                if not target: raise Problem(404,'chef_not_found')
                if method=='PUT':
                    body=read_json(env)
                    if not isinstance(body,dict) or set(body) != {'active'} or type(body['active']) is not bool:
                        raise Problem(400,'invalid_status')
                    active=int(body['active'])
                    c.execute("UPDATE users SET active=? WHERE id=? AND role='chef'",(active,chef_id))
                    if not active: c.execute("DELETE FROM sessions WHERE user_id=?",(chef_id,))
                    c.commit()
                    return respond(200,{'chef':{'id':chef_id,'active':active}})
                raise Problem(404,'not_found')
            if path == '/api/v2/admin/chef-activity' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                q=parse_qs(env.get('QUERY_STRING',''))
                aid=(q.get('athlete_id') or [None])[0]
                if aid is not None and not c.execute(
                    "SELECT id FROM v2_athletes WHERE id=?",(aid,)).fetchone():
                    raise Problem(404,'athlete_not_found')
                if aid is None and (q.get('pending') or [''])[0]=='1':
                    return respond(200,{'activity':chef_collaboration_v2.pending_menu(c,200)})
                chef_only=(q.get('chef_only') or [''])[0]=='1'
                return respond(200,{'activity':chef_collaboration_v2.activity(c,aid,100,chef_only)})
            if path == '/api/v2/admin/chef-reviews' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                if not isinstance(body,dict): raise Problem(400,'invalid_review')
                try:
                    result=chef_collaboration_v2.review(
                        c,body.get('id'),user['id'],body.get('decision'),body.get('dish_id'))
                except LookupError: raise Problem(404,'audit_not_found')
                except (ValueError,TypeError): raise Problem(400,'invalid_review')
                return respond(200,result)
            # Explicit administrative text editing, separate from notification sending.
            if path == '/api/v2/admin/notifications-templates':
                if SITE_ROLE != 'admin' or os.environ.get('MILE_NOTIFICATIONS_PREVIEW','') != '1':
                    raise Problem(404,'not_found')
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                import notification_templates_v2 as templates
                if method=='GET':
                    return respond(200,{'items':templates.editable_templates(c)})
                if method!='POST':raise Problem(405,'method_not_allowed')
                import notification_dispatch_v2 as dispatch
                dispatch.lock_manual(c)
                try:
                    item=templates.save_template(c,actor_id=user['id'],payload=read_json(env))
                except PermissionError:
                    raise Problem(403,'forbidden')
                except ValueError as exc:
                    if str(exc)=='template_changed':raise Problem(409,'template_changed')
                    raise Problem(400,'invalid_notification_template')
                c.commit()
                return respond(200,{'item':item})
            # Explicit manual pilot send. No startup, scheduler or automatic retry.
            if path == '/api/v2/admin/notifications-send':
                if SITE_ROLE != 'admin' or os.environ.get('MILE_NOTIFICATIONS_PREVIEW','') != '1':
                    raise Problem(404,'not_found')
                import notification_manual_v2, notification_dispatch_v2 as dispatch
                if not dispatch.enabled():raise Problem(404,'not_found')
                if method != 'POST':raise Problem(405,'method_not_allowed')
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                if not isinstance(body,dict):raise Problem(400,'invalid_request')
                request_id=body.get('request_id')
                confirmed=body.get('confirmation')
                selections=body.get('selections')
                public_copy_confirmed=body.get('public_copy_confirmed',False)
                if not isinstance(public_copy_confirmed,bool):raise Problem(400,'invalid_public_copy_confirmation')
                allowed=dispatch.allowed_recipients(c)
                if (not isinstance(request_id,str) or not re.fullmatch(r'[a-zA-Z0-9-]{32,64}',request_id)
                        or not isinstance(confirmed,str) or not re.fullmatch(r'[a-f0-9]{64}',confirmed)
                        or not isinstance(selections,list) or not 1<=len(selections)<=10
                        or any(not isinstance(s,dict) or not isinstance(s.get('recipient_id'),str)
                               or s['recipient_id'] not in allowed for s in selections)):
                    raise Problem(400,'invalid_pilot_selection')
                dispatch.lock_manual(c)
                # Recheck eligibility after taking the manual-send lock.
                allowed=dispatch.allowed_recipients(c)
                if any(s['recipient_id'] not in allowed for s in selections):
                    raise Problem(400,'invalid_pilot_selection')
                previous=c.execute("""SELECT id,sender_id,recipient_id,target_id,content_version AS version,
                    kind,language,title,body,push_status FROM v2_manual_notifications
                    WHERE request_id=? ORDER BY recipient_id""",(request_id,)).fetchall()
                if previous:
                    keys=('recipient_id','target_id','version','kind','language','title','body')
                    if (any(r['sender_id']!=user['id'] or r['recipient_id'] not in allowed for r in previous)
                            or dispatch.confirmation_digest([{k:r[k] for k in keys} for r in previous])!=confirmed):
                        raise Problem(409,'request_conflict')
                    c.commit()
                    return respond(200,{'recorded_ids':[r['id'] for r in previous],
                        'push':{r['id']:r['push_status'] for r in previous},'replayed':True})
                scope=[r['id'] for r in c.execute(
                    "SELECT id FROM v2_athletes WHERE archived_at IS NULL").fetchall()]
                try:
                    result=notification_manual_v2.record_manual(c,sender_id=user['id'],request_id=request_id,
                        authorised_athlete_ids=scope,kind=body.get('kind'),selections=selections,
                        custom_copy=body.get('custom_copy'),menu_change=body.get('menu_change'),
                        expected_digest=confirmed,now=datetime.now(ZoneInfo('Europe/Lisbon')))
                except (ValueError,TypeError):
                    raise Problem(409,'notification_selection_invalid_or_changed')
                c.commit()
                # Persist first. A gateway problem never rolls back internal notifications.
                push={}
                if os.environ.get('MILE_NOTIFICATIONS_PUSH_SEND','')=='1':
                    try:
                        push=dispatch.dispatch(c,result['recorded_ids'],dispatch.transport(),public_copy_confirmed=public_copy_confirmed)
                    except Exception:
                        c.rollback()
                        logging.warning('Manual v2 push unavailable; internal notifications preserved')
                return respond(200,{'recorded_ids':result['recorded_ids'],'push':push,'replayed':False})

            # Confirmation preview: explicit request, no write or push.
            if path == '/api/v2/admin/notifications-prepare':
                if SITE_ROLE != 'admin' or os.environ.get('MILE_NOTIFICATIONS_PREVIEW','') != '1':
                    raise Problem(404,'not_found')
                if method != 'POST':
                    raise Problem(405,'method_not_allowed')
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                if not isinstance(body,dict):raise Problem(400,'invalid_request')
                import notification_manual_v2
                scope=[r['id'] for r in c.execute(
                    "SELECT id FROM v2_athletes WHERE archived_at IS NULL").fetchall()]
                try:
                    rows=notification_manual_v2.prepare(c,
                        authorised_athlete_ids=scope,kind=body.get('kind'),
                        selections=body.get('selections'),custom_copy=body.get('custom_copy'),
                        menu_change=body.get('menu_change'),
                        now=datetime.now(ZoneInfo('Europe/Lisbon')))
                except ValueError as exc:
                    if str(exc) in ('notification_translation_requires_review','notification_translation_unavailable',
                                    'invalid_notification_placeholder','invalid_notification_translation'):
                        raise Problem(409,'notification_translation_requires_review')
                    raise Problem(400,'notification_selection_invalid_or_changed')
                except TypeError:
                    raise Problem(400,'notification_selection_invalid_or_changed')
                import notification_dispatch_v2 as dispatch
                allowed=dispatch.allowed_recipients(c) if dispatch.enabled() else set()
                send_allowed=dispatch.enabled() and 1<=len(rows)<=10 and all(
                    r['recipient_id'] in allowed for r in rows)
                return respond(200,{'items':rows,'read_only':not send_allowed,
                    'confirmation':dispatch.confirmation_digest(rows) if send_allowed else None})
            # Read-only notification preview, disabled unless explicitly configured.
            # Never initialize schemas or dispatch notifications from this route.
            if path == '/api/v2/admin/notifications-preview':
                if SITE_ROLE != 'admin' or os.environ.get('MILE_NOTIFICATIONS_PREVIEW','') != '1':
                    raise Problem(404,'not_found')
                if method != 'GET':
                    raise Problem(405,'method_not_allowed')
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                query=parse_qs(env.get('QUERY_STRING',''))
                kind=(query.get('kind') or ['config'])[0]
                historical=(query.get('recipient') or [None])[0]
                # Readiness checks: the staging schema must have been installed explicitly.
                c.execute("SELECT id FROM v2_manual_notifications LIMIT 0")
                c.execute("SELECT recipient_id FROM v2_notification_content_changes LIMIT 0")
                if kind=='config':
                    return respond(200,{'enabled':True,'read_only':True})
                import notification_admin_preview_v2
                scope=[r['id'] for r in c.execute(
                    "SELECT id FROM v2_athletes WHERE archived_at IS NULL").fetchall()]
                try:
                    result=notification_admin_preview_v2.preview(c,
                        authorised_athlete_ids=scope,kind=kind,
                        now=datetime.now(ZoneInfo('Europe/Lisbon')),historical_recipient=historical)
                    if kind=='custom':
                        import notification_manual_v2
                        for item in result['items']:
                            item['language']=notification_manual_v2.recipient_locale(c,item['recipient_id'])
                except ValueError:
                    raise Problem(400,'invalid_notification_kind')
                return respond(200,result)
            if path == '/api/v2/admin/dashboard/activity' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                selected=(parse_qs(env.get('QUERY_STRING','')).get('date') or [''])[0]
                try:
                    result=dashboard_v2.day_activity(c,selected)
                    if user_is_staff(user):
                        if user['staff_people'] is not None:
                            athlete_care_team_v2.filter_dashboard(result,user['staff_people'],activity=True)
                    elif (parse_qs(env.get('QUERY_STRING','')).get('scope') or ['all'])[0]=='mine':
                        athlete_care_team_v2.filter_dashboard(result,athlete_care_team_v2.mine(c,user['id']),activity=True)
                except ValueError:
                    raise Problem(400,'invalid_dashboard_date')
                return respond(200,result)
            if path == '/api/v2/admin/dashboard' and method == 'GET':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                query=parse_qs(env.get('QUERY_STRING',''))
                week=(query.get('week') or [''])[0]
                today=datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat()
                try:
                    allowed=(user['staff_people'] if user_is_staff(user) else
                             athlete_care_team_v2.mine(c,user['id']) if (query.get('scope') or ['all'])[0]=='mine' else None)
                    result=dashboard_v2.snapshot(c,week,today,athlete_ids=allowed)
                    if allowed is not None:
                        athlete_care_team_v2.filter_dashboard(result,allowed)
                    # Microciclo semanal: só clientes de acompanhamento (19/12/2026).
                    followup=dashboard_v2.followup_ids(c)
                    result['players']=[p for p in result.get('players',[]) if p.get('id') in followup]
                except ValueError:
                    raise Problem(400,'invalid_dashboard_week')
                return respond(200,result)
            if path == '/api/v2/team-reports' or path.startswith('/api/v2/team-reports/'):
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                if SITE_ROLE == 'player':
                    raise Problem(403, 'forbidden')
                parts = path.strip('/').split('/')
                if len(parts) == 3 and method == 'GET':
                    return respond(200, {'teams': team_reports_v2.list_teams(c)})
                if len(parts) == 3 and method == 'POST':
                    body = read_json(env)
                    try:
                        tid = team_reports_v2.create_team(c, body.get('club'), body.get('name'), body.get('emblem'))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    c.commit()
                    return respond(201, {'id': tid})
                if len(parts) == 4 and parts[3] == 'client-directory' and method == 'GET':
                    rows=c.execute("""SELECT a.id,a.name,t.id AS team_id,t.club,t.name AS team_name,m.position
                        FROM v2_athletes a JOIN v2_report_memberships m ON m.athlete_id=a.id
                        JOIN v2_report_teams t ON t.id=m.team_id
                        WHERE a.archived_at IS NULL AND m.started_on<=? AND (m.ended_on IS NULL OR m.ended_on>=?)
                        ORDER BY a.name,t.club,t.name""",(datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat(),datetime.now(ZoneInfo('Europe/Lisbon')).date().isoformat())).fetchall()
                    return respond(200,{'clients':[dict(r) for r in rows]})
                if len(parts) == 4 and parts[3] == 'exclusive-clients' and method == 'GET':
                    return respond(200, {'athlete_ids': sorted(team_reports_v2.exclusive_team_ids(c))})
                if len(parts) == 5 and parts[3] == 'clients':
                    aid=parts[4]
                    if method == 'GET':
                        return respond(200, team_reports_v2.client_team_context(c,aid))
                    if method == 'PUT':
                        body=read_json(env)
                        team_reports_v2.set_client_services(c,aid,body.get('individual_followup'),body.get('individual_consultation'))
                        c.commit()
                        return respond(200, team_reports_v2.client_team_context(c,aid))
                if len(parts) == 4:
                    if method == 'GET':
                        return respond(200, {'team': team_reports_v2.team_details(c, parts[3])})
                    if method == 'PUT':
                        body = read_json(env)
                        try:
                            team_reports_v2.edit_team(c, parts[3], body.get('club'), body.get('name'), body.get('emblem'))
                        except ValueError as exc:
                            raise Problem(400, str(exc))
                        c.commit()
                        return respond(200, {'ok': True})
                if len(parts) == 5 and parts[4] == 'new-player' and method == 'POST':
                    try:
                        aid=team_reports_v2.create_team_player(c,parts[3],read_json(env))
                    except ValueError as exc:
                        raise Problem(400,str(exc))
                    c.commit()
                    return respond(201,{'id':aid})
                if len(parts) == 5 and parts[4] == 'members':
                    if method == 'GET':
                        return respond(200, {'members': team_reports_v2.memberships(c, parts[3])})
                    if method == 'POST':
                        body = read_json(env)
                        try:
                            team_reports_v2.add_membership(c, parts[3], body.get('athlete_id'),
                                body.get('started_on'), body.get('position') or None, body.get('ended_on') or None)
                        except ValueError as exc:
                            raise Problem(400, str(exc))
                        c.commit()
                        return respond(201, {'ok': True})
                if len(parts) == 6 and parts[4] == 'players' and method == 'PUT':
                    # Perfil do jogador (nome, posição, nascimento, altura, pontos de medição).
                    try:
                        team_reports_v2.update_team_player(c, parts[3], parts[5], read_json(env))
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    c.commit()
                    return respond(200, {'ok': True})
                if len(parts) == 6 and parts[4] == 'members' and method == 'PUT':
                    # Saída do plantel (o histórico mantém-se).
                    body = read_json(env)
                    try:
                        team_reports_v2.end_membership(c, parts[3], parts[5], body.get('started_on'), body.get('ended_on'))
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    c.commit()
                    return respond(200, {'ok': True})
                if len(parts) == 5 and parts[4] == 'cutoffs':
                    # Pontos de corte da soma de 8 pregas da equipa, por posição.
                    if method == 'GET':
                        return respond(200, team_reports_v2.cutoffs_view(c, parts[3]))
                    if method == 'PUT':
                        body = read_json(env)
                        try:
                            team_reports_v2.save_cutoffs(c, parts[3], body.get('effective_on'), body.get('positions'))
                        except ValueError as exc:
                            raise Problem(400, str(exc))
                        c.commit()
                        return respond(200, team_reports_v2.cutoffs_view(c, parts[3]))
                if len(parts) == 5 and parts[4] == 'emblem' and method == 'GET':
                    # Servido como imagem (a política de segurança da página não permite data: URIs).
                    row = c.execute("SELECT image_base64 FROM v2_report_emblems WHERE team_id=?", (parts[3],)).fetchone()
                    if not row:
                        raise Problem(404, 'not_found')
                    return respond(200, base64.b64decode(row['image_base64']), 'image/png')
                if len(parts) == 5 and parts[4] == 'overview' and method == 'GET':
                    q = parse_qs(env.get('QUERY_STRING', ''))
                    try:
                        return respond(200, team_reports_v2.overview(c, parts[3],
                            (q.get('moment') or [None])[0], (q.get('compare') or [None])[0]))
                    except ValueError as exc:
                        raise Problem(404, str(exc))
                if len(parts) == 6 and parts[4] == 'moments' and method in ('PUT', 'DELETE'):
                    try:
                        if method == 'PUT':
                            body = read_json(env)
                            team_reports_v2.update_moment(c, parts[3], parts[5], body.get('name'),
                                body.get('start'), body.get('end'))
                        else:
                            team_reports_v2.delete_moment(c, parts[3], parts[5])
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    c.commit()
                    return respond(200, {'ok': True})
                if len(parts) == 5 and parts[4] == 'calendar' and method in ('POST', 'DELETE'):
                    # Visão geral › +: jogo ou treino para todo o plantel desse dia.
                    try:
                        if method == 'POST':
                            out = team_reports_v2.add_team_entry(c, parts[3], read_json(env), user['id'])
                            c.commit()
                            return respond(201, out)
                        n = team_reports_v2.delete_team_entry(c, parts[3], read_json(env))
                        c.commit()
                        return respond(200, {'deleted': n})
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc) or 'invalid_team_entry')
                if len(parts) == 5 and parts[4] == 'agenda' and method == 'GET':
                    # Visão geral da equipa: agenda (jogos, viagens, aniversários, avaliações, testes).
                    q = parse_qs(env.get('QUERY_STRING', ''))
                    try:
                        return respond(200, team_reports_v2.agenda(c, parts[3], (q.get('date') or [''])[0], int((q.get('days') or ['14'])[0])))
                    except ValueError as exc:
                        raise Problem(400, str(exc) or 'invalid_date')
                if len(parts) >= 5 and parts[4] == 'hydration':
                    # Equipas · Hidratação: testes, registo por jogador, pontos de corte e notas.
                    tid = parts[3]
                    q = parse_qs(env.get('QUERY_STRING', ''))
                    try:
                        if len(parts) == 5 and method == 'GET':
                            return respond(200, team_hydration_v2.overview(c, tid,
                                (q.get('test') or [None])[0], (q.get('compare') or [None])[0]))
                        if len(parts) == 6 and parts[5] == 'settings' and method == 'PUT':
                            team_hydration_v2.save_settings(c, tid, read_json(env))
                            c.commit()
                            return respond(200, team_hydration_v2.settings(c, tid))
                        if len(parts) == 6 and parts[5] == 'tests' and method == 'POST':
                            key = team_hydration_v2.create_test(c, tid, read_json(env))
                            c.commit()
                            return respond(201, {'id': key})
                        if len(parts) == 7 and parts[5] == 'tests' and method in ('PUT', 'DELETE'):
                            if method == 'PUT':
                                team_hydration_v2.update_test(c, tid, parts[6], read_json(env))
                            else:
                                team_hydration_v2.delete_test(c, tid, parts[6])
                            c.commit()
                            return respond(200, {'ok': True})
                        if len(parts) == 8 and parts[5] == 'tests' and parts[7] == 'results' and method == 'PUT':
                            team_hydration_v2.save_results(c, tid, parts[6], read_json(env).get('results'))
                            c.commit()
                            return respond(200, {'ok': True})
                        if len(parts) == 7 and parts[5] == 'players' and method == 'GET':
                            return respond(200, team_hydration_v2.player(c, tid, parts[6]))
                        if len(parts) == 8 and parts[5] == 'players' and parts[7] == 'note' and method == 'PUT':
                            team_hydration_v2.save_note(c, tid, parts[6], read_json(env).get('note'))
                            c.commit()
                            return respond(200, {'ok': True})
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    raise Problem(404, 'not_found')
                if len(parts) >= 5 and parts[4] == 'meals':
                    # Equipas · Menus e refeições (21/12/2026): semanal, estágios e informações gerais.
                    tid, uid = parts[3], user['id']
                    q = parse_qs(env.get('QUERY_STRING', ''))
                    sub = parts[5] if len(parts) > 5 else ''
                    key = parts[6] if len(parts) > 6 else None
                    try:
                        if sub == 'week' and method == 'GET' and key is None:
                            return respond(200, team_meals_v2.week(c, tid, (q.get('date') or [''])[0]))
                        if sub == 'week' and method == 'PUT' and key and len(parts) == 7:
                            team_meals_v2.save_week(c, tid, key, read_json(env).get('days'))
                            c.commit()
                            return respond(200, team_meals_v2.week(c, tid, key))
                        if sub == 'week' and method == 'POST' and key and len(parts) == 8 and parts[7] == 'copy':
                            team_meals_v2.copy_week(c, tid, key, read_json(env).get('target'))
                            c.commit()
                            return respond(200, {'ok': True})
                        if sub == 'base' and method == 'PUT' and len(parts) == 6:
                            team_meals_v2.save_base(c, tid, read_json(env).get('items'))
                            c.commit()
                            return respond(200, {'ok': True})
                        if sub == 'templates' and len(parts) == 6:
                            if method == 'GET':
                                out = team_meals_v2.templates(c, tid, uid, {'name': user['name'], 'email': user['email']})
                                c.commit()
                                return respond(200, {'templates': out})
                            if method == 'POST':
                                new = team_meals_v2.create_template(c, tid, uid, read_json(env))
                                c.commit()
                                return respond(201, {'id': new})
                        if sub == 'templates' and key and len(parts) == 7 and method in ('PUT', 'DELETE'):
                            if method == 'PUT':
                                team_meals_v2.update_template(c, tid, uid, key, read_json(env))
                            else:
                                team_meals_v2.delete_template(c, tid, uid, key)
                            c.commit()
                            return respond(200, {'ok': True})
                        if sub == 'templates' and key and len(parts) == 8 and parts[7] == 'duplicate' and method == 'POST':
                            new = team_meals_v2.duplicate_template(c, tid, uid, key)
                            c.commit()
                            return respond(201, {'id': new})
                        if sub == 'library' and len(parts) == 6:
                            if method == 'GET':
                                out = team_meals_v2.library(c, tid, uid)
                                c.commit()
                                return respond(200, out)
                            if method == 'POST':
                                new = team_meals_v2.add_library_item(c, tid, uid, read_json(env))
                                c.commit()
                                return respond(201, {'id': new})
                        if sub == 'library' and key and len(parts) == 7 and method in ('PUT', 'DELETE'):
                            if method == 'PUT':
                                team_meals_v2.update_library_item(c, tid, uid, key, read_json(env))
                            else:
                                team_meals_v2.delete_library_item(c, tid, uid, key)
                            c.commit()
                            return respond(200, {'ok': True})
                        if sub == 'meal-models' and len(parts) == 6:
                            if method == 'GET':
                                out = team_meals_v2.meal_models(c, tid, uid)
                                c.commit()
                                return respond(200, {'models': out})
                            if method == 'POST':
                                new = team_meals_v2.create_meal_model(c, tid, uid, read_json(env))
                                c.commit()
                                return respond(201, {'id': new})
                        if sub == 'meal-models' and key and len(parts) == 7 and method in ('PUT', 'DELETE'):
                            if method == 'PUT':
                                team_meals_v2.update_meal_model(c, tid, uid, key, read_json(env))
                            else:
                                team_meals_v2.delete_meal_model(c, tid, uid, key)
                            c.commit()
                            return respond(200, {'ok': True})
                        if sub == 'rules' and len(parts) == 6:
                            if method == 'GET':
                                return respond(200, team_meals_v2.rules(c, tid, uid))
                            if method == 'PUT':
                                team_meals_v2.save_rules(c, tid, uid, read_json(env).get('rules'))
                                c.commit()
                                return respond(200, team_meals_v2.rules(c, tid, uid))
                        if sub == 'games' and method == 'GET' and len(parts) == 6:
                            return respond(200, {'games': team_meals_v2.games(c, tid)})
                        if sub == 'camps' and len(parts) == 6:
                            if method == 'GET':
                                return respond(200, {'camps': team_meals_v2.camps(c, tid)})
                            if method == 'POST':
                                new = team_meals_v2.create_camp(c, tid, uid, read_json(env))
                                c.commit()
                                return respond(201, {'id': new})
                        if sub == 'camps' and key and len(parts) == 7:
                            if method == 'GET':
                                return respond(200, team_meals_v2.camp(c, tid, key, uid))
                            if method == 'PUT':
                                team_meals_v2.update_camp(c, tid, key, read_json(env))
                                c.commit()
                                return respond(200, team_meals_v2.camp(c, tid, key, uid))
                            if method == 'DELETE':
                                team_meals_v2.delete_camp(c, tid, key)
                                c.commit()
                                return respond(200, {'ok': True})
                        if sub == 'camps' and key and len(parts) == 8 and parts[7] == 'duplicate' and method == 'POST':
                            new = team_meals_v2.duplicate_camp(c, tid, key, uid)
                            c.commit()
                            return respond(201, {'id': new})
                        if sub == 'images' and len(parts) == 6 and method == 'POST':
                            new = team_meals_v2.save_image(c, tid, uid, read_json(env).get('image'))
                            c.commit()
                            return respond(201, {'id': new})
                        if sub == 'images' and key and len(parts) == 7 and method == 'GET':
                            raw, mime = team_meals_v2.image(c, tid, key)
                            return respond(200, raw, mime)
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    raise Problem(404, 'not_found')
                if len(parts) >= 5 and parts[4] == 'orders':
                    # Equipas · Pedidos (28/12/2026): formulários de refeições, divisões, respostas e extras.
                    tid = parts[3]
                    sub = parts[5:]
                    O = team_orders_v2
                    done = {'ok': True}
                    try:
                        if not sub and method == 'GET':
                            result = O.list_forms(c, tid)
                            c.commit()
                            return respond(200, result)
                        if not sub and method == 'POST':
                            new = O.create_form(c, tid, read_json(env))
                            c.commit()
                            return respond(201, {'id': new})
                        if sub[:1] == ['divisions']:
                            new = None
                            if len(sub) == 1 and method == 'POST': new = O.create_division(c, tid, read_json(env).get('name'))
                            elif len(sub) == 1 and method == 'PUT': O.order_divisions(c, tid, read_json(env).get('ids'))
                            elif len(sub) == 2 and method == 'PUT': O.rename_division(c, tid, sub[1], read_json(env).get('name'))
                            elif len(sub) == 2 and method == 'DELETE': O.delete_division(c, tid, sub[1])
                            elif len(sub) == 3 and sub[2] == 'people' and method == 'POST': new = O.add_person(c, tid, sub[1], read_json(env).get('name'))
                            else: raise Problem(404, 'not_found')
                            c.commit()
                            return respond(200, {'id': new, 'divisions': O.divisions(c, tid)})
                        if len(sub) == 2 and sub[0] == 'people' and method in ('PUT', 'DELETE'):
                            if method == 'PUT': O.update_person(c, tid, sub[1], read_json(env))
                            else: O.delete_person(c, tid, sub[1])
                            c.commit()
                            return respond(200, {'divisions': O.divisions(c, tid)})
                        if sub[:1] == ['library'] and len(sub) <= 2:
                            # Biblioteca de refeições da equipa (29/12/2026).
                            new = None
                            if len(sub) == 1 and method == 'POST': new = O.save_library(c, tid, read_json(env))
                            elif sub[1:] == ['import'] and method == 'POST': new = O.import_library(c, tid)
                            elif len(sub) == 2 and method == 'PUT': new = O.save_library(c, tid, read_json(env), sub[1])
                            elif len(sub) == 2 and method == 'DELETE': O.delete_library(c, tid, sub[1])
                            else: raise Problem(404, 'not_found')
                            c.commit()
                            return respond(200, {'id': new, 'library': O.library(c, tid)})
                        if sub == ['images'] and method == 'POST':
                            new = O.save_image(c, tid, read_json(env).get('image'))
                            c.commit()
                            return respond(201, {'id': new})
                        if len(sub) == 2 and sub[0] == 'images' and method == 'GET':
                            return respond(200, O.image(c, tid, sub[1]), 'image/jpeg')
                        if sub and re.fullmatch(r'[0-9a-f]{32}', sub[0]):
                            fid, rest = sub[0], sub[1:]
                            if rest == ['email'] and method == 'GET':
                                # Assunto e texto do email para o catering (31/12/2026).
                                order = team_orders_email_v2.data(c, tid, fid)
                                c.commit()
                                return respond(200, team_orders_email_v2.draft(order))
                            if not rest and method == 'DELETE':
                                O.delete_form(c, tid, fid)
                                c.commit()
                                return respond(200, done)
                            if not rest and method == 'PUT': O.update_form(c, tid, fid, read_json(env))
                            elif rest == ['close'] and method == 'POST': O.close_form(c, tid, fid)
                            elif rest == ['answers'] and method == 'PUT': O.admin_answer(c, tid, fid, read_json(env))
                            elif rest == ['answers'] and method == 'DELETE': O.delete_answer(c, tid, fid, read_json(env).get('key'))
                            elif rest == ['extras'] and method == 'POST': O.add_extras(c, tid, fid, read_json(env))
                            elif rest or method != 'GET': raise Problem(404, 'not_found')
                            result = O.view(c, tid, fid)
                            c.commit()
                            return respond(200, result)
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                    raise Problem(404, 'not_found')
                if len(parts) >= 5 and parts[4] == 'supply':
                    # Equipas · Suplementação (31/12/2026): stock em embalagens e encomendas.
                    tid, sub = parts[3], parts[5:]
                    Y = team_supply_v2
                    try:
                        new = None
                        if not sub and method == 'GET': pass
                        elif len(sub) == 2 and sub[0] == 'products' and method == 'PUT': new = Y.save_product(c, tid, sub[1], read_json(env))
                        elif sub == ['stock'] and method == 'POST': new = Y.add_stock(c, tid, read_json(env))
                        elif sub == ['exits'] and method == 'POST': new = Y.take_out(c, tid, read_json(env))
                        elif len(sub) == 2 and sub[0] == 'moves' and method == 'DELETE': Y.undo_move(c, tid, sub[1])
                        elif sub == ['orders'] and method == 'POST': new = Y.create_order(c, tid, read_json(env))
                        elif len(sub) == 2 and sub[0] == 'orders' and method == 'PUT': Y.update_order(c, tid, sub[1], read_json(env))
                        elif len(sub) == 2 and sub[0] == 'orders' and method == 'DELETE': Y.delete_order(c, tid, sub[1])
                        elif len(sub) == 3 and sub[0] == 'orders' and sub[2] == 'receive' and method == 'POST': Y.receive(c, tid, sub[1], read_json(env))
                        else: raise Problem(404, 'not_found')
                        result = {'id': new, **Y.overview(c, tid)}
                        c.commit()
                        return respond(200, result)
                    except LookupError as exc:
                        raise Problem(404, str(exc))
                    except ValueError as exc:
                        raise Problem(400, str(exc))
                if len(parts) == 5 and parts[4] == 'moments':
                    if method == 'GET':
                        return respond(200, {'moments': team_reports_v2.moments(c, parts[3])})
                    if method == 'POST':
                        body = read_json(env)
                        try:
                            mid = team_reports_v2.create_moment(c, parts[3], body.get('name'),
                                body.get('start'), body.get('end'))
                        except ValueError as exc:
                            raise Problem(400, str(exc))
                        c.commit()
                        return respond(201, {'id': mid})
                raise Problem(404, 'not_found')

            if path == '/api/v2/athletes':
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                if method == 'GET':
                    # Admin-only metadata for the shared player pickers. No photo blobs in JSON.
                    roster = microcycles_v2.list_athletes(c)
                    if parse_qs(env.get('QUERY_STRING','')).get('include_team_only') != ['1']:
                        excluded=team_reports_v2.exclusive_team_ids(c)
                        roster=[a for a in roster if a['id'] not in excluded]
                    # Planeamento mostra só clientes de acompanhamento (27/12/2026).
                    followup=dashboard_v2.followup_ids(c)
                    for a in roster:
                        a['followup']=a['id'] in followup
                    linked_photos = {
                        row['athlete_id']: row for row in c.execute(
                            """SELECT l.athlete_id,l.user_id,(u.photo IS NOT NULL) AS has_photo
                               FROM v2_player_links l JOIN users u ON u.id=l.user_id
                               WHERE u.role='player'"""
                        ).fetchall()
                    }
                    scope = user.get('staff_plan_athletes') if hasattr(user, 'get') else None
                    if scope is not None:   # nutricionista com Planos «Só os seus»
                        roster = [a for a in roster if a['id'] in scope]
                    for athlete in roster:
                        linked = linked_photos.get(athlete['id'])
                        athlete['user_id'] = linked['user_id'] if linked else None
                        athlete['has_photo'] = bool(linked and linked['has_photo'])
                    return respond(200, {'athletes': roster})
                if method == 'POST':
                    body=read_json(env)
                    name=str(body.get('name','')).strip()
                    username=str(body.get('username','')).strip().lower()
                    password=body.get('password','')
                    sex=body.get('sex')
                    if not 2<=len(name)<=120 or sex not in ('M','F'):
                        raise Problem(400,'invalid_athlete_profile')
                    if not re.fullmatch(r'[a-z]{4,40}',username) or not isinstance(password,str) or not 12<=len(password)<=256:
                        raise Problem(400,'invalid_credentials')
                    if c.execute("SELECT id FROM users WHERE username=?",(username,)).fetchone():
                        raise Problem(409,'username_exists')
                    try:
                        athlete=microcycles_v2.create_athlete(c,name,commit=False,weight_kg=body.get('weight_kg'))
                        uid=secrets.token_hex(16)
                        email='v2-'+uid+'@accounts.internal.invalid'
                        c.execute("""INSERT INTO users(id,name,email,username,role,password,active,sex)
                                     VALUES(?,?,?,?,?,?,1,?)""",(uid,name,email,username,'player',password_hash(password),sex))
                        c.execute("INSERT INTO v2_player_links(user_id,athlete_id,linked_at) VALUES(?,?,?)",
                                  (uid,athlete['id'],int(time.time())))
                        c.commit()
                    except ValueError:
                        c.rollback()
                        raise Problem(400,'invalid_initial_weight')
                    except Exception:
                        c.rollback()
                        raise
                    return respond(201,{'athlete':athlete,'access':{'id':uid,'username':username,'active':1}})
            if path.startswith('/api/v2/athletes/'):
                if not user:
                    raise Problem(401, 'unauthorized')
                admin(user)
                segments = path.strip('/').split('/')
                if len(segments) == 5 and segments[4] == 'weight' and method == 'PUT':
                    try:
                        weight = microcycles_v2.update_athlete_weight(c, segments[3], read_json(env).get('weight_kg'))
                    except ValueError:
                        raise Problem(400, 'invalid_weight')
                    return respond(200, {'weight_kg': weight})
                if len(segments) == 5 and segments[4] == 'microcycles' and method == 'GET':
                    result = microcycles_v2.get_model(c, segments[3])
                    if result is None:
                        raise Problem(404, 'not_found')
                    return respond(200, result)
                if len(segments) >= 6 and segments[4] == 'microcycles' and method == 'PUT':
                    body = read_json(env)
                    if 'color' not in body:
                        raise Problem(400, 'invalid_model_cell')
                    try:
                        ok = microcycles_v2.update_cell(c, segments[3], '/'.join(segments[5:]),
                            body.get('meal'), body.get('color'), user['id'])
                    except ValueError:
                        raise Problem(400, 'invalid_model_cell')
                    if not ok:
                        raise Problem(404, 'not_found')
                    return respond(200, {'ok': True})

            # Administrative V2 account management; all operations scoped to an athlete.
            if path.startswith('/api/v2/athletes/') and path.endswith('/access'):
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5: raise Problem(404,'not_found')
                aid=parts[3]
                athlete=c.execute("SELECT id,name FROM v2_athletes WHERE id=? AND archived_at IS NULL",(aid,)).fetchone()
                if not athlete: raise Problem(404,'not_found')
                existing=c.execute("""SELECT u.id,u.username,u.active FROM v2_player_links l
                   JOIN users u ON u.id=l.user_id WHERE l.athlete_id=?""",(aid,)).fetchone()
                if method=='GET':
                    return respond(200,{'access':dict(existing) if existing else None})
                if method=='POST':
                    if existing: raise Problem(409,'access_exists')
                    body=read_json(env);username=str(body.get('username','')).strip().lower()
                    password=body.get('password','')
                    if not re.fullmatch(r'[a-z]{4,40}',username) or not isinstance(password,str) or len(password)<12 or len(password)>256:
                        raise Problem(400,'invalid_credentials')
                    if c.execute("SELECT id FROM users WHERE username=?",(username,)).fetchone():
                        raise Problem(409,'username_exists')
                    uid=secrets.token_hex(16)
                    # Internal unique email is never a login identifier for player accounts.
                    email='v2-'+uid+'@accounts.internal.invalid'
                    c.execute("""INSERT INTO users(id,name,email,username,role,password,active)
                                 VALUES(?,?,?,?,?,?,1)""",(uid,athlete['name'],email,username,'player',password_hash(password)))
                    c.execute("INSERT INTO v2_player_links(user_id,athlete_id,linked_at) VALUES(?,?,?)",(uid,aid,int(time.time())))
                    consult_app_link_v2.adopt_photo(c,aid,uid)
                    c.commit()
                    return respond(201,{'access':{'id':uid,'username':username,'active':1}})
                if method=='PUT':
                    if not existing: raise Problem(404,'access_not_found')
                    body=read_json(env)
                    if type(body.get('active')) is not bool: raise Problem(400,'invalid_status')
                    active=int(body['active'])
                    c.execute("UPDATE users SET active=? WHERE id=? AND role='player'",(active,existing['id']))
                    if not active: c.execute("DELETE FROM sessions WHERE user_id=?",(existing['id'],))
                    c.commit()
                    return respond(200,{'access':{'id':existing['id'],'username':existing['username'],'active':active}})
            # Admin-only credential reset and reversible player archival.
            if path.startswith('/api/v2/athletes/') and path.endswith('/password-reset') and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5:raise Problem(404,'not_found')
                body=read_json(env);new_password=body.get('password')
                if not isinstance(new_password,str) or not 12<=len(new_password)<=256:raise Problem(400,'password_length')
                target=c.execute("""SELECT u.id FROM users u JOIN v2_player_links l ON l.user_id=u.id
                    JOIN v2_athletes a ON a.id=l.athlete_id
                    WHERE a.id=? AND a.archived_at IS NULL AND u.role='player'""",(parts[3],)).fetchone()
                if not target:raise Problem(404,'access_not_found')
                c.execute("UPDATE users SET password=? WHERE id=? AND role='player'",(password_hash(new_password),target['id']))
                c.execute("DELETE FROM sessions WHERE user_id=?",(target['id'],))
                c.execute("DELETE FROM activations WHERE user_id=?",(target['id'],))
                c.commit()
                return respond(200,{'ok':True,'sessions_revoked':True})
            if path.startswith('/api/v2/athletes/') and path.endswith('/archive') and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5:raise Problem(404,'not_found')
                body=read_json(env)
                if body.get('confirmation')!='ARQUIVAR':raise Problem(400,'invalid_confirmation')
                target=c.execute("SELECT id,name,archived_at FROM v2_athletes WHERE id=?",(parts[3],)).fetchone()
                if not target:raise Problem(404,'not_found')
                if target['archived_at'] is not None:raise Problem(409,'already_archived')
                c.execute("UPDATE v2_athletes SET archived_at=?,archived_by=? WHERE id=? AND archived_at IS NULL",(int(time.time()),user['id'],parts[3]))
                linked=c.execute("SELECT user_id FROM v2_player_links WHERE athlete_id=?",(parts[3],)).fetchone()
                if linked:
                    c.execute("UPDATE users SET active=0 WHERE id=? AND role='player'",(linked['user_id'],))
                    c.execute("DELETE FROM sessions WHERE user_id=?",(linked['user_id'],))
                    c.execute("DELETE FROM activations WHERE user_id=?",(linked['user_id'],))
                c.commit()
                return respond(200,{'ok':True,'archived':True})
            if path.startswith('/api/v2/athletes/') and path.endswith('/restore') and method=='POST':
                if not user:raise Problem(401,'unauthorized')
                admin(user)
                parts=path.strip('/').split('/')
                if len(parts)!=5:raise Problem(404,'not_found')
                target=c.execute("SELECT archived_at FROM v2_athletes WHERE id=?",(parts[3],)).fetchone()
                if not target:raise Problem(404,'not_found')
                if target['archived_at'] is None:raise Problem(409,'not_archived')
                c.execute("UPDATE v2_athletes SET archived_at=NULL,archived_by=NULL WHERE id=?",(parts[3],))
                # Access remains blocked until the admin reactivates it explicitly.
                c.commit()
                return respond(200,{'ok':True,'archived':False})
            # V2 player access: self-only, no athlete id supplied by the client.
            # Accounts are not linked or activated by this read-only endpoint.
            if path == '/api/v2/player/assessments' and method == 'GET':
                if not user or user['role'] != 'player': raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link: raise Problem(404,'player_not_linked')
                return respond(200,{'assessments':assessments_v2.rows(c,link['athlete_id'],public=True),
                                   'fields':assessments_v2.FIELDS,'averages_fields':assessments_v2.AVERAGES,
                                   'skinfold_cutoffs':body_assessments_v2.profile(c,body_assessments_v2.resolve_person(c,'a:'+link['athlete_id']))['cutoffs']})
            # Avaliações: registo comum de jogadores e clientes de consulta (body_assessments_v2).
            if path == '/api/v2/body-assessments' or path.startswith('/api/v2/body-assessments/'):
                if not user: raise Problem(401, 'unauthorized')
                # Nutricionistas (18/12/2026): zona Avaliações; «Só as suas» limita às suas pessoas.
                try:
                    allowed = staff_accounts_v2.assessment_scope(c, user)
                except PermissionError:
                    raise Problem(403, 'forbidden')
                parts = path[len('/api/v2/body-assessments'):].strip('/').split('/') if path != '/api/v2/body-assessments' else []
                params = parse_qs(env.get('QUERY_STRING', ''))
                arg = lambda name: (params.get(name) or [''])[0]
                if user['role'] != 'admin' and parts[:1] == ['review']:
                    raise Problem(403, 'forbidden')   # recálculo do histórico: só administradores
                try:
                    if len(parts) in (1, 2) and parts[0] not in ('people', 'person', 'preview', 'review'):
                        staff_accounts_v2.require_person(allowed, staff_accounts_v2.assessment_person(c, parts[0]))
                    if not parts and method == 'GET':
                        multi = lambda name: [v for v in arg(name).split(',') if v]
                        return respond(200, body_assessments_v2.list_page(c, arg('q'), arg('page') or 1, allowed=allowed, filters={
                            'from': arg('from'), 'to': arg('to'), 'people': multi('people'), 'types': multi('types'),
                            'status': multi('status'), 'sort': arg('sort')}))
                    if not parts and method == 'POST':
                        payload = read_json(env)
                        staff_accounts_v2.require_person(allowed, payload.get('person'))
                        return respond(200, {'assessment': body_assessments_v2.create(c, payload.get('person'), payload, user['id'])})
                    if parts == ['people'] and method == 'GET':
                        return respond(200, {'people': body_assessments_v2.search_people(c, arg('q'), allowed=allowed)})
                    if parts == ['person'] and method == 'GET':
                        staff_accounts_v2.require_person(allowed, arg('key'))
                        return respond(200, body_assessments_v2.person_view(c, arg('key')))
                    if parts == ['person', 'cutoffs'] and method == 'PUT':
                        staff_accounts_v2.require_person(allowed, arg('key'))
                        ids = body_assessments_v2.resolve_person(c, arg('key'))
                        return respond(200, {'person': body_assessments_v2.set_cutoffs(c, ids, read_json(env), user['id'])})
                    if parts == ['preview'] and method == 'POST':
                        payload = read_json(env)
                        staff_accounts_v2.require_person(allowed, payload.get('person'))
                        return respond(200, {'assessment': body_assessments_v2.preview(c, payload.get('person'), payload)})
                    if parts == ['review'] and method == 'GET':
                        return respond(200, body_assessments_v2.review(c))
                    if parts == ['review', 'apply'] and method == 'POST':
                        if read_json(env).get('confirmation') != 'APLICAR_RECALCULO':
                            raise ValueError('confirmation_required')
                        return respond(200, body_assessments_v2.apply_recalc(c, user['id']))
                    if len(parts) == 1 and method == 'GET':
                        return respond(200, {'assessment': body_assessments_v2.get(c, parts[0])})
                    if len(parts) == 1 and method == 'PUT':
                        return respond(200, {'assessment': body_assessments_v2.update(c, parts[0], read_json(env), user['id'])})
                    if len(parts) == 2 and parts[1] == 'delete' and method == 'POST':
                        return respond(200, body_assessments_v2.delete(c, parts[0]))
                except LookupError as exc:
                    raise Problem(404, str(exc))
                except ValueError as exc:
                    raise Problem(409 if str(exc) in ('stale_assessment', 'date_taken', 'session_closed') else 400, str(exc))
                raise Problem(404, 'not_found')
            # Chef API: the athlete scope always comes from the authenticated session.
            if path.startswith('/api/v2/chef/'):
                if SITE_ROLE == 'admin': raise Problem(404,'not_found')
                if not user: raise Problem(401,'unauthorized')
                if user['role'] != 'chef': raise Problem(403,'forbidden')
                athlete=chef_accounts_v2.assigned_athlete(c,user['id'])
                if not athlete: raise Problem(403,'chef_unlinked')
                aid=athlete['id']
                if path == '/api/v2/chef/preferences' and method == 'PUT':
                    body=read_json(env)
                    if not isinstance(body,dict) or set(body) != {'language'} or body['language'] not in ('pt','en','es'):
                        raise Problem(400,'invalid_language')
                    chef_accounts_v2.set_language_preference(c,user['id'],body['language'])
                    c.commit()
                    return respond(200,{'language':body['language']})
                if path == '/api/v2/chef/me' and method == 'GET':
                    return respond(200,{'chef':{'id':user['id'],'name':user['name'],
                         'username':user['username'],'language':athlete['language']},
                         'player':{'id':aid,'name':athlete['name']}})
                if path == '/api/v2/chef/menu-executions' and method=='GET':
                    q=parse_qs(env.get('QUERY_STRING',''))
                    try:
                        items=chef_collaboration_v2.executions(
                            c,aid,(q.get('start') or [''])[0],(q.get('end') or [''])[0])
                    except (ValueError,TypeError):
                        raise Problem(400,'invalid_execution_range')
                    return respond(200,{'executions':items})
                if path == '/api/v2/chef/menu-executions' and method=='POST':
                    body=read_json(env)
                    if not isinstance(body,dict): raise Problem(400,'invalid_execution')
                    try:
                        result=chef_collaboration_v2.record_execution(c,aid,user['id'],
                            body.get('menu_date'),body.get('meal'),body.get('state'),
                            body.get('served_description',''),body.get('note',''))
                    except (ValueError,TypeError):
                        raise Problem(400,'invalid_execution')
                    return respond(201,{'execution':result})
                if path == '/api/v2/chef/menu-proposals' and method=='POST':
                    body=read_json(env)
                    if not isinstance(body,dict): raise Problem(400,'invalid_proposal')
                    try:
                        result=chef_collaboration_v2.propose_dish(c,aid,user['id'],
                            body.get('menu_date'),body.get('meal'),
                            body.get('name'),body.get('note',''))
                    except (ValueError,TypeError):
                        raise Problem(400,'invalid_proposal')
                    return respond(201,{'proposal':result})
                if path == '/api/v2/chef/menus' and method=='PUT':
                    body=read_json(env)
                    if not isinstance(body,dict): raise Problem(400,'invalid_menu')
                    try:
                        result=chef_collaboration_v2.save_menu(c,aid,user['id'],
                            body.get('menu_date'),body.get('meal'),
                            body.get('kind'),body.get('value'),body.get('dish_id'))
                    except (ValueError,TypeError):
                        raise Problem(400,'invalid_menu')
                    return respond(200,{'menu':result})
                if path == '/api/v2/chef/dishes' and method=='GET':
                    q=parse_qs(env.get('QUERY_STRING',''))
                    search=(q.get('q') or [''])[0]
                    if not isinstance(search,str) or len(search)>90:
                        raise Problem(400,'invalid_search')
                    rows=c.execute("""SELECT id,name_pt,category
                      FROM v2_dish_library WHERE active=1
                        AND LOWER(name_pt) LIKE LOWER(?) ORDER BY name_pt LIMIT 100""",
                        ('%'+search+'%',)).fetchall()
                    return respond(200,{'dishes':[dict(row) for row in rows]})
                if path == '/api/v2/chef/menus' and method == 'GET':
                    query=parse_qs(env.get('QUERY_STRING',''))
                    try:
                        items=microcycles_v2.list_menus(c,aid,(query.get('start') or [''])[0],(query.get('end') or [''])[0])
                    except (ValueError,TypeError):
                        raise Problem(400,'invalid_menu_range')
                    return respond(200,{'menus':items})
                if method != 'GET': raise Problem(403,'forbidden')
                if path == '/api/v2/chef/calendar':
                    q=parse_qs(env.get('QUERY_STRING',''))
                    first=(q.get('start') or [''])[0]
                    last=(q.get('end') or [''])[0]
                    try:
                        matches=microcycles_v2.list_matches(c,aid)
                        days=calendar_v2.effective_days(c,aid,calendar_v2.classify_range(
                            first,last,[m['match_date'] for m in matches]))
                        model_data=microcycles_v2.get_model(c,aid)
                        colors=calendar_v2.effective_colors(c,aid,days,model_data)
                    except ValueError:
                        raise Problem(400,'invalid_calendar_range')
                    return respond(200,{'days':days,'effective_colors':colors})
                if path.startswith('/api/v2/chef/dish-photo/'):
                    identifier=path.rsplit('/',1)[-1]
                    if not re.fullmatch(r'[a-z0-9-]{4,60}',identifier):
                        raise Problem(404,'not_found')
                    linked=c.execute("""SELECT d.image_filename FROM v2_dish_library d
                        JOIN v2_weekly_menus m ON m.kind='dish' AND m.dish_id=d.id
                        WHERE m.athlete_id=? AND d.id=? AND d.active=1 LIMIT 1""",
                        (aid,identifier)).fetchone()
                    if not linked: raise Problem(404,'not_found')
                    image=read_dish_image(c,linked['image_filename'])
                    if image is None: raise Problem(404,'not_found')
                    return respond(200,image,'image/webp')
                if path == '/api/v2/chef/plans':
                    return respond(200,{'options_by_color':plan_import_v2.published_meal_options(c,aid)})
                raise Problem(404,'not_found')
            if path == '/api/v2/player/me' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                if user['role'] != 'player': raise Problem(403, 'forbidden')
                link = c.execute("""SELECT a.id,a.name,a.weight_kg FROM v2_player_links l
                                    JOIN v2_athletes a ON a.id=l.athlete_id
                                    WHERE l.user_id=?""", (user['id'],)).fetchone()
                if not link: raise Problem(404, 'player_not_linked')
                return respond(200, {'player': dict(link)})
            if path.startswith('/api/v2/athletes/') and path.endswith('/consumption-records') and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                admin(user)
                aid = path.split('/')[4]
                athlete = c.execute("SELECT id FROM v2_athletes WHERE id=? AND archived_at IS NULL", (aid,)).fetchone()
                if not athlete: raise Problem(404, 'not_found')
                query = parse_qs(env.get('QUERY_STRING', ''))
                try:
                    records = consumption_records_v2.read_range(c, aid, (query.get('start') or [''])[0], (query.get('end') or [''])[0])
                except ValueError:
                    raise Problem(400, 'invalid_date_range')
                return respond(200, {'records': records})

            if path in ('/api/v2/player/calendar', '/api/v2/player/menus') and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                if user['role'] != 'player': raise Problem(403, 'forbidden')
                link = c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?", (user['id'],)).fetchone()
                if not link: raise Problem(404, 'player_not_linked')
                q = parse_qs(env.get('QUERY_STRING', ''))
                first=(q.get('start') or [''])[0]
                last=(q.get('end') or [''])[0]
                try:
                    if path.endswith('/menus'):
                        menus=microcycles_v2.list_menus(c,link['athlete_id'],first,last)
                        classes=calendar_v2.effective_days(c,link['athlete_id'],calendar_v2.classify_range(first,last,[m['match_date'] for m in microcycles_v2.list_matches(c,link['athlete_id'])]))
                        class_by_day={d['date']:d['classification'] for d in classes}
                        model_data=microcycles_v2.get_model(c,link['athlete_id'])
                        class_meals={row['name']:row['meals'] for row in model_data['classifications']}
                        colors_by_day=calendar_v2.effective_colors(c,link['athlete_id'],classes,model_data)
                        for menu in menus:
                            key=(menu['menu_date'],menu['meal'])
                            base=class_meals.get(class_by_day.get(menu['menu_date']) or 'Geral',{}).get(menu['meal'])
                            menu['effective_color']=colors_by_day.get(menu['menu_date'],{}).get(menu['meal'],{}).get('color')
                        return respond(200,{'menus':menus})
                    days = calendar_v2.effective_days(c,link['athlete_id'],calendar_v2.classify_range(first, last, [m['match_date'] for m in microcycles_v2.list_matches(c, link['athlete_id'])]))
                except ValueError: raise Problem(400, 'invalid_calendar_range')
                model_data = microcycles_v2.get_model(c, link['athlete_id'])
                event_data=events_v2.list_events(c,link['athlete_id'],first,last)
                return respond(200, {'days': days, 'classifications': model_data['classifications'], 'meals':model_data['meals'], 'events':event_data, 'matches':[m for m in microcycles_v2.list_matches(c,link['athlete_id']) if first<=m['match_date']<=last], 'peri_meals':peri_v2.list_event_meals(c,link['athlete_id'],first,last,event_data), 'meal_color_overrides':day_colors_v2.list_colors(c,link['athlete_id'],first,last), 'effective_colors':calendar_v2.effective_colors(c,link['athlete_id'],days,model_data), 'supplements_by_day':supplements_v2.days(c,link['athlete_id'],first,last,microcycles_v2.list_matches(c,link['athlete_id']),event_data)})
            if path == '/api/v2/player/dishes' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                if user['role']!='player': raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link: raise Problem(404,'player_not_linked')
                rows=c.execute("""SELECT DISTINCT d.id,d.name_pt FROM v2_dish_library d
                  JOIN v2_weekly_menus m ON m.kind='dish' AND
                    (m.dish_id=d.id OR
                     (m.dish_id IS NULL AND m.value=d.name_pt AND
                      (SELECT COUNT(*) FROM v2_dish_library exact
                       WHERE exact.name_pt=m.value)=1))
                  WHERE m.athlete_id=? AND d.active=1""",(link['athlete_id'],)).fetchall()
                return respond(200,{'dishes':[dict(row) for row in rows]})
            if path.startswith('/api/v2/player/dish-photo/') and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                if user['role']!='player': raise Problem(403,'forbidden')
                link=c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?",(user['id'],)).fetchone()
                if not link: raise Problem(404,'player_not_linked')
                identifier=path.rsplit('/',1)[-1]
                if not re.fullmatch(r'[a-z0-9-]{4,60}',identifier): raise Problem(404,'not_found')
                row=c.execute("""SELECT d.image_filename FROM v2_dish_library d
                   JOIN v2_weekly_menus m ON m.kind='dish' AND
                     (m.dish_id=d.id OR
                      (m.dish_id IS NULL AND m.value=d.name_pt AND
                       (SELECT COUNT(*) FROM v2_dish_library exact
                        WHERE exact.name_pt=m.value)=1))
                   WHERE m.athlete_id=? AND d.id=? AND d.active=1 LIMIT 1""",(link['athlete_id'],identifier)).fetchone()
                if not row: raise Problem(404,'not_found')
                image_data=read_dish_image(c,row['image_filename'])
                if image_data is None: raise Problem(404,'not_found')
                return respond(200,image_data,'image/webp')
            if path == '/api/v2/player/plans' and method == 'GET':
                if not user: raise Problem(401, 'unauthorized')
                if user['role'] != 'player': raise Problem(403, 'forbidden')
                link = c.execute("SELECT athlete_id FROM v2_player_links WHERE user_id=?", (user['id'],)).fetchone()
                if not link: raise Problem(404, 'player_not_linked')
                return respond(200, {'options_by_color': plan_import_v2.published_meal_options(c, link['athlete_id']), 'peri_plans': peri_v2.current(c, link['athlete_id'])})
            if path == '/api/admin/chef-preview' and method == 'POST':
                # The same one-use, 60-second read-only preview as for players.
                # Ticket redemption and write blocking are enforced by the app service.
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                body=read_json(env)
                if not isinstance(body,dict) or set(body)!={'user_id'} or not isinstance(body['user_id'],str):
                    raise Problem(400,'invalid_preview_target')
                requested=body['user_id']
                target=c.execute(
                    "SELECT id FROM users WHERE id=? AND role='chef' AND active=1",
                    (requested,)).fetchone()
                if not target or not chef_accounts_v2.assigned_athlete(c,requested):
                    raise Problem(404,'chef_unavailable')
                ticket=secrets.token_urlsafe(32)
                expires=now+60
                c.execute("DELETE FROM v2_admin_preview_tickets WHERE expires<=?",(now,))
                c.execute("INSERT INTO v2_admin_preview_tickets(token,admin_id,player_id,expires) VALUES(?,?,?,?)",
                          (digest(ticket),user['id'],requested,expires))
                c.commit()
                return respond(200,{'url':'https://app.themile.pt/preview-entry?token='+quote(ticket)})
            if path == '/api/admin/player-preview' and method == 'POST':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                requested=str(read_json(env).get('user_id',''))
                target=c.execute(
                    "SELECT id FROM users WHERE id=? AND role='player' AND active=1",
                    (requested,)).fetchone()
                if not target: raise Problem(404,'player_unavailable')
                linked=c.execute(
                    "SELECT athlete_id FROM v2_player_links WHERE user_id=?",
                    (requested,)).fetchone()
                if not linked: raise Problem(404,'player_not_linked')
                ticket=secrets.token_urlsafe(32)
                expires=now+60
                c.execute("DELETE FROM v2_admin_preview_tickets WHERE expires<=?",(now,))
                c.execute("INSERT INTO v2_admin_preview_tickets(token,admin_id,player_id,expires) VALUES(?,?,?,?)",
                          (digest(ticket),user['id'],requested,expires))
                c.commit()
                return respond(200,{'url':'https://app.themile.pt/preview-entry?token='+quote(ticket)})
            if path == '/api/me' and method == 'GET':
                if not user:
                    return respond(200, {'user': None, 'csrf': None})
                if user['role'] == 'player':
                    data = player_dict(user)
                    data['weight_form_url'] = WEIGHT_FORM_M if user['sex'] == 'M' else WEIGHT_FORM_F if user['sex'] == 'F' else ''
                    data['game_form_url'] = GAME_FORM
                elif user['role'] == 'chef':
                    data = {'id': user['id'], 'name': user['name'],
                            'username': user['username'], 'role': 'chef'}
                elif user['role'] == 'nutritionist':
                    data = {'id': user['id'], 'name': user['name'], 'email': user['email'], 'role': 'nutritionist',
                            'has_photo': bool(user['photo']), 'access': staff_accounts_v2.access_of(c, user['id']),
                            'professional_id': staff_accounts_v2.professional_of(c, user['id'])}
                else:
                    data = {'id': user['id'], 'name': user['name'], 'email': user['email'], 'role': user['role'], 'has_photo': bool(user['photo'])}
                return respond(200, {'user': data, 'csrf': user['csrf']})

            if path in ('/api/login', '/api/activate') and method == 'POST':
                body = read_json(env)
                account_key = None
                limit_key = digest(client_ip(env) + ':' + path)
                rate_limit(c, limit_key, now)
                password = body.get('password', '')
                if not isinstance(password, str) or len(password) > 256:
                    raise Problem(400, 'password')
                if path == '/api/login':
                    identifier = str(body.get('identifier', body.get('email', ''))).strip().lower()
                    account_key = digest('account:' + identifier + ':' + path)
                    rate_limit(c, account_key, now)
                    u = c.execute("SELECT * FROM users WHERE active=1 AND ((role IN ('admin','nutritionist') AND lower(email)=?) OR (role IN ('player','chef') AND username=?))", (identifier, identifier)).fetchone()
                    if u and not (SITE_ROLE == 'both' or u['role'] == SITE_ROLE or (SITE_ROLE == 'player' and u['role'] == 'chef')
                                  or (SITE_ROLE == 'admin' and u['role'] == 'nutritionist')):
                        u = None
                    if not password_valid(password, u['password'] if u else None):
                        raise Problem(401, 'credentials')
                else:
                    if SITE_ROLE == 'player':
                        raise Problem(404, 'not_found')
                    if len(password) < 12:
                        raise Problem(400, 'password_length')
                    a = c.execute("SELECT u.* FROM activations a JOIN users u ON u.id=a.user_id WHERE a.token=? AND a.expires>? AND u.active=1 AND u.role IN ('admin','nutritionist')", (digest(str(body.get('token', ''))), now)).fetchone()
                    if not a:
                        raise Problem(400, 'activation')
                    c.execute('UPDATE users SET password=? WHERE id=?', (password_hash(password), a['id']))
                    c.execute('DELETE FROM activations WHERE user_id=?', (a['id'],))
                    c.execute('DELETE FROM sessions WHERE user_id=?', (a['id'],))
                    u = a
                if SITE_ROLE in ('admin', 'both') and staff_2fa_v2.is_staff(u):
                    if path == '/api/activate' and (staff_2fa_v2.required() or (staff_2fa_v2.available() and staff_2fa_v2.enabled(c, u['id']))):
                        # Palavra-passe definida; o código pede-se no login normal a seguir.
                        c.commit()
                        return respond(200, {'ok': True, 'two_factor': 'login'})
                    trusted = cookies[staff_2fa_v2.TRUSTED_COOKIE].value if staff_2fa_v2.TRUSTED_COOKIE in cookies else ''
                    gate = staff_2fa_v2.login_gate(c, u, now, trusted)
                    if gate:
                        c.commit()
                        return respond(200, gate)
                issue_session(c, u, now, headers)
                c.execute('DELETE FROM attempts WHERE key=?', (limit_key,))
                if account_key: c.execute('DELETE FROM attempts WHERE key=?', (account_key,))
                c.commit()
                return respond(200, {'ok': True})

            if path in ('/api/login/2fa', '/api/login/2fa/setup', '/api/login/2fa/enable') and method == 'POST':
                if SITE_ROLE not in ('admin', 'both') or not staff_2fa_v2.available():
                    raise Problem(404, 'not_found')
                body = read_json(env)
                limit_key = digest(client_ip(env) + ':' + path)
                rate_limit(c, limit_key, now)
                ticket = str(body.get('ticket', ''))
                try:
                    if path == '/api/login/2fa/setup':
                        uid = staff_2fa_v2.setup_ticket_user(c, ticket, now)
                        target = c.execute("SELECT * FROM users WHERE id=? AND active=1", (uid,)).fetchone()
                        if not target:
                            raise PermissionError('two_factor_ticket')
                        result = staff_2fa_v2.start_setup(c, uid, target['email'], now)
                        c.commit()
                        return respond(200, result)
                    codes = None
                    if path == '/api/login/2fa':
                        uid = staff_2fa_v2.verify_login(c, ticket, body.get('code', ''), now)
                    else:
                        uid, codes = staff_2fa_v2.finish_setup_with_ticket(c, ticket, body.get('code', ''), now)
                except PermissionError:
                    c.commit()
                    raise Problem(401, 'two_factor_ticket')
                if not uid:
                    c.commit()
                    raise Problem(401, 'two_factor_code')
                target = c.execute("SELECT * FROM users WHERE id=? AND active=1", (uid,)).fetchone()
                if not target:
                    c.commit()
                    raise Problem(401, 'two_factor_ticket')
                issue_session(c, target, now, headers)
                if body.get('remember') is True:
                    remembered = staff_2fa_v2.remember_device(c, target['id'], now)
                    headers.append(('Set-Cookie', f'{staff_2fa_v2.TRUSTED_COOKIE}={remembered}; HttpOnly; SameSite=Lax; Path=/; Max-Age={staff_2fa_v2.TRUSTED_SECONDS}' + ('; Secure' if SECURE else '')))
                c.execute('DELETE FROM attempts WHERE key=?', (limit_key,))
                c.commit()
                return respond(200, {'ok': True, 'recovery_codes': codes} if codes else {'ok': True})

            if path == '/api/change-password' and method == 'POST':
                body = read_json(env)
                account_key = None
                limit_key = digest(client_ip(env) + ':' + path)
                rate_limit(c, limit_key, now)
                identifier = str(body.get('identifier', '')).strip().lower()
                account_key = digest('account:' + identifier + ':' + path)
                rate_limit(c, account_key, now)
                current = body.get('current_password', '')
                new = body.get('new_password', '')
                if not isinstance(current, str) or not isinstance(new, str) or len(new) < 8 or len(new) > 256:
                    raise Problem(400, 'password_change')
                target = c.execute("SELECT * FROM users WHERE active=1 AND ((role IN ('admin','nutritionist') AND lower(email)=?) OR (role IN ('player','chef') AND username=?))", (identifier, identifier)).fetchone()
                if target and not (SITE_ROLE == 'both' or target['role'] == SITE_ROLE or (SITE_ROLE == 'player' and target['role'] == 'chef')
                                   or (SITE_ROLE == 'admin' and target['role'] == 'nutritionist')):
                    target = None
                if not target or not password_valid(current, target['password']):
                    raise Problem(400, 'password_change')
                c.execute('UPDATE users SET password=? WHERE id=?', (password_hash(new), target['id']))
                c.execute('DELETE FROM sessions WHERE user_id=?', (target['id'],))
                staff_2fa_v2.forget_devices(c, target['id'])
                c.execute('DELETE FROM attempts WHERE key=?', (limit_key,))
                if account_key: c.execute('DELETE FROM attempts WHERE key=?', (account_key,))
                c.commit()
                return respond(200, {'ok': True})

            if not user:
                raise Problem(401, 'login_required')

            if path == '/api/admin/me/photo' and method in ('GET', 'PUT', 'DELETE'):
                # This URL has no user id: even administrators can modify only themselves.
                admin(user)
                if method == 'GET':
                    if not user['photo']:
                        raise Problem(404, 'not_found')
                    return respond(200, bytes(user['photo']), user['photo_mime'] or 'image/webp')
                if method == 'PUT':
                    photo, mime = prepare_admin_photo(read_json(env).get('photo'))
                    c.execute("UPDATE users SET photo=?,photo_mime=? WHERE id=? AND role='admin'",
                              (photo, mime, user['id']))
                    c.commit()
                    return respond(200, {'ok': True, 'has_photo': True})
                c.execute("UPDATE users SET photo=NULL,photo_mime=NULL WHERE id=? AND role='admin'", (user['id'],))
                c.commit()
                return respond(200, {'ok': True, 'has_photo': False})

            if path == '/api/logout' and method == 'POST':
                c.execute('DELETE FROM sessions WHERE token=?', (digest(token),))
                c.commit()
                headers.append(('Set-Cookie', 'mile_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + ('; Secure' if SECURE else '')))
                return respond(200, {'ok': True})

            if path == '/api/password' and method == 'POST':
                body = read_json(env)
                current = body.get('current_password', '')
                new = body.get('new_password', '')
                if not password_valid(current, user['password']) or not isinstance(new, str) or len(new) < 8 or len(new) > 256:
                    raise Problem(400, 'password_change')
                c.execute('UPDATE users SET password=? WHERE id=?', (password_hash(new), user['id']))
                c.execute('DELETE FROM sessions WHERE user_id=? AND token<>?', (user['id'], digest(token)))
                staff_2fa_v2.forget_devices(c, user['id'])
                c.commit()
                return respond(200, {'ok': True})

            if path.startswith('/api/me/2fa') or path.startswith('/api/admin/staff-2fa'):
                if SITE_ROLE not in ('admin', 'both'):
                    raise Problem(404, 'not_found')
                real = c.execute("SELECT * FROM users WHERE id=? AND active=1", (user['id'],)).fetchone()
                if not real or real['role'] != 'admin':
                    raise Problem(403, 'forbidden')
                if path == '/api/me/2fa' and method == 'GET':
                    return respond(200, staff_2fa_v2.status(c, real))
                if not staff_2fa_v2.available():
                    raise Problem(409, 'two_factor_unavailable')
                if path == '/api/me/2fa/setup' and method == 'POST':
                    try:
                        result = staff_2fa_v2.start_setup(c, real['id'], real['email'], now)
                    except ValueError:
                        raise Problem(409, 'two_factor_enabled')
                    c.commit()
                    return respond(200, result)
                if path == '/api/me/2fa/enable' and method == 'POST':
                    try:
                        codes = staff_2fa_v2.finish_setup(c, real['id'], read_json(env).get('code', ''), now)
                    except ValueError:
                        raise Problem(409, 'two_factor_setup')
                    if not codes:
                        raise Problem(400, 'two_factor_code')
                    c.commit()
                    return respond(200, {'ok': True, 'recovery_codes': codes})
                if path == '/api/me/2fa/disable' and method == 'POST':
                    if staff_2fa_v2.required():
                        raise Problem(409, 'two_factor_required')
                    if not staff_2fa_v2.check_code(c, real['id'], read_json(env).get('code', ''), now):
                        c.commit()
                        raise Problem(400, 'two_factor_code')
                    staff_2fa_v2.reset(c, real['id'])
                    c.commit()
                    return respond(200, {'ok': True})
                if path == '/api/admin/staff-2fa' and method == 'GET':
                    return respond(200, {'team': staff_2fa_v2.team_status(c), 'required': staff_2fa_v2.required()})
                m = re.fullmatch(r'/api/admin/staff-2fa/([A-Za-z0-9_-]{1,64})/reset', path)
                if m and method == 'POST':
                    if m.group(1) == real['id']:
                        raise Problem(400, 'two_factor_self')
                    if not c.execute("SELECT 1 FROM users WHERE id=? AND role IN ('admin','nutritionist')", (m.group(1),)).fetchone():
                        raise Problem(404, 'not_found')
                    staff_2fa_v2.reset(c, m.group(1))
                    c.commit()
                    return respond(200, {'ok': True})
                raise Problem(404, 'not_found')

            if path == '/api/players':
                admin(user)
                if method == 'GET':
                    rows = c.execute("""SELECT u.*,(SELECT count(*) FROM documents d WHERE d.user_id=u.id) documents
                                      FROM users u WHERE role='player' ORDER BY u.name""").fetchall()
                    players = []
                    for r in rows:
                        p = player_dict(r)
                        p['documents'] = r['documents']
                        players.append(p)
                    return respond(200, {'players': players})
                if method == 'POST':
                    body = read_json(env)
                    p = clean_player_payload(body, require_password=True, require_photo=True)
                    uid = secrets.token_hex(16)
                    internal_email = f"{p['username']}@players.themile.local"
                    c.execute("""INSERT INTO users(id,name,email,username,role,password,active,birth_date,sex,height,weight,menus_enabled,anthropometry_enabled,photo,photo_mime,plan_name,renewal_date)
                                 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                              (uid, p['name'], internal_email, p['username'], 'player', password_hash(p['password']), 1,
                               p['birth_date'], p['sex'], p['height'], p['weight'], p['menus_enabled'], p['anthropometry_enabled'], p['photo'], p['photo_mime'], p['plan_name'], p['renewal_date']))
                    c.commit()
                    return respond(201, {'id': uid})

            # Definições › Equipa (18/12/2026): contas de nutricionista e os seus acessos. Só administradores.
            if path == '/api/v2/admin/team' and method == 'GET':
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                return respond(200, staff_accounts_v2.team_view(c, user['id']))
            if path.startswith('/api/v2/admin/team/nutritionists') and method in ('POST','PUT'):
                if not user: raise Problem(401,'unauthorized')
                admin(user)
                parts = path.strip('/').split('/')
                try:
                    if len(parts) == 5 and method == 'POST':
                        result = staff_accounts_v2.create(c, user['id'], read_json(env), activation); status = 201
                    elif len(parts) == 6 and method == 'PUT':
                        result = staff_accounts_v2.update(c, user['id'], parts[5], read_json(env)); status = 200
                    elif len(parts) == 7 and parts[6] == 'activation' and method == 'POST':
                        result = staff_accounts_v2.activation_link(c, user['id'], parts[5], activation); status = 200
                    else:
                        raise Problem(404, 'not_found')
                    c.commit()
                except LookupError as exc: raise Problem(404, str(exc))
                except PermissionError: raise Problem(403, 'forbidden')
                except ValueError as exc: raise Problem(400, str(exc))
                except RuntimeError as exc: raise Problem(409, str(exc))
                return respond(status, result)

            if path == '/api/admins' and method in ('GET','POST'):
                admin(user)
                if method == 'GET':
                    rows = c.execute("SELECT id,name,email,active,(password IS NOT NULL) activated FROM users WHERE role='admin' ORDER BY name").fetchall()
                    return respond(200, {'admins': [dict(r) for r in rows]})
                body=read_json(env)
                name=str(body.get('name','')).strip()
                email=str(body.get('email','')).strip().lower()
                if not (2<=len(name)<=120 and re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email) and len(email)<=200):
                    raise Problem(400,'invalid_admin')
                if c.execute("SELECT id FROM users WHERE lower(email)=?",(email,)).fetchone():
                    raise Problem(409,'email_exists')
                uid=secrets.token_hex(16)
                c.execute("INSERT INTO users(id,name,email,role,password,active) VALUES(?,?,?,'admin',NULL,1)",(uid,name,email))
                link=activation(c,uid)
                c.commit()
                return respond(201,{'activation_url':link})

            if path.startswith('/api/admins/') and method == 'POST':
                admin(user)
                parts = path.split('/')
                if len(parts) != 5:
                    raise Problem(404, 'not_found')
                uid, action = parts[3:]
                target = c.execute("SELECT * FROM users WHERE id=? AND role='admin' AND active=1", (uid,)).fetchone()
                if not target:
                    raise Problem(404, 'not_found')
                if action == 'activation':
                    link = activation(c, uid)
                    c.commit()
                    return respond(200, {'activation_url': link})
                raise Problem(404, 'not_found')

            # The admin owns the private, optional full-screen loading photograph.
            if path.startswith('/api/players/') and path.endswith('/loading-photo') and method in ('GET','PUT','DELETE'):
                admin(user)
                parts = path.split('/')
                if len(parts) != 5: raise Problem(404, 'not_found')
                target = c.execute("SELECT id FROM users WHERE id=? AND role='player'", (parts[3],)).fetchone()
                if not target: raise Problem(404, 'not_found')
                key = 'player-loading:' + target['id']
                if method == 'GET':
                    photo = c.execute("SELECT image_data FROM v2_shared_images WHERE image_key=?", (key,)).fetchone()
                    if not photo: raise Problem(404, 'not_found')
                    data = bytes(photo['image_data'])
                    return respond(200, data, 'image/webp' if data[:4] == b'RIFF' and data[8:12] == b'WEBP' else 'image/jpeg')
                if method == 'PUT':
                    raw, mime = parse_photo(read_json(env).get('photo'))
                    if mime not in ('image/webp', 'image/jpeg'): raise Problem(400, 'photo_format')
                    try:
                        with Image.open(io.BytesIO(raw)) as image:
                            image.verify()
                        with Image.open(io.BytesIO(raw)) as image:
                            if image.width > 1400 or image.height > 2500:
                                raise Problem(400, 'photo_dimensions')
                    except (OSError, UnidentifiedImageError, ValueError, Image.DecompressionBombError):
                        raise Problem(400, 'photo')
                    c.execute("DELETE FROM v2_shared_images WHERE image_key=?", (key,))
                    c.execute("INSERT INTO v2_shared_images(image_key,image_data) VALUES(?,?)", (key, raw))
                    c.commit()
                    return respond(200, {'ok':True,'has_photo':True})
                c.execute("DELETE FROM v2_shared_images WHERE image_key=?", (key,))
                c.commit()
                return respond(200, {'ok':True,'has_photo':False})

            if path.startswith('/api/players/') and path.endswith('/photo') and method == 'GET':
                parts = path.split('/')
                if len(parts) != 5:
                    raise Problem(404, 'not_found')
                uid = parts[3]
                target = c.execute("SELECT photo,photo_mime FROM users WHERE id=? AND role='player'", (uid,)).fetchone()
                if not target:
                    raise Problem(404, 'not_found')
                authorize_owner(user, uid)
                if not target['photo']:
                    raise Problem(404, 'not_found')
                data=bytes(target['photo'])
                if user['role']=='admin' and parse_qs(env.get('QUERY_STRING','')).get('thumb')==['1']:
                    return respond(200,admin_library_thumbnail(data,160),'image/webp')
                return respond(200, data, target['photo_mime'] or 'image/jpeg')

            if path.startswith('/api/players/') and path.endswith('/access-extension') and method == 'POST':
                admin(user)
                # Disabled: historical renewal and access dates no longer drive access.
                # Preserve stored access_until rather than extending or erasing it.
                raise Problem(409, 'access_expiry_disabled')

            if path.startswith('/api/players/') and method in ('PUT', 'DELETE'):
                admin(user)
                parts = path.split('/')
                if len(parts) != 4:
                    raise Problem(404, 'not_found')
                uid = parts[3]
                player = c.execute("SELECT * FROM users WHERE id=? AND role='player'", (uid,)).fetchone()
                if not player:
                    raise Problem(404, 'not_found')
                if method == 'PUT':
                    body = read_json(env)
                    p = clean_player_payload(body)
                    access_until = body.get('access_until', player['access_until'])
                    if access_until in (None, ''):
                        access_until = None
                    else:
                        if not isinstance(access_until, str):
                            raise Problem(400, 'invalid_request')
                        try:
                            access_until = datetime.strptime(access_until, '%Y-%m-%d').date().isoformat()
                        except ValueError:
                            raise Problem(400, 'invalid_request')
                    fields = [p['name'], f"{p['username']}@players.themile.local", p['username'], p['birth_date'], p['sex'],
                              p['height'], p['weight'], p['menus_enabled'], p['anthropometry_enabled'], p['plan_name'], p['renewal_date'], access_until]
                    sql = 'UPDATE users SET name=?,email=?,username=?,birth_date=?,sex=?,height=?,weight=?,menus_enabled=?,anthropometry_enabled=?,plan_name=?,renewal_date=?,access_until=?'
                    if p['password']:
                        sql += ',password=?'
                        fields.append(password_hash(p['password']))
                    if p['photo'] is not None:
                        sql += ',photo=?,photo_mime=?'
                        fields.extend([p['photo'], p['photo_mime']])
                    sql += ' WHERE id=?'
                    fields.append(uid)
                    c.execute(sql, tuple(fields))
                    # Revoke all active sessions when access or credentials change.
                    if p['password'] or (access_until != player['access_until']):
                        c.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
                    c.commit()
                    return respond(200, {'ok': True})
                # Legacy hard delete removes only legacy portal rows. Accounts
                # linked to a v2 athlete are refused so that link is never broken.
                if c.execute('SELECT 1 FROM v2_player_links WHERE user_id=?', (uid,)).fetchone():
                    raise Problem(409, 'player_linked')
                c.execute('DELETE FROM notifications WHERE user_id=?', (uid,))
                c.execute('DELETE FROM push_subscriptions WHERE user_id=?', (uid,))
                c.execute('DELETE FROM documents WHERE user_id=?', (uid,))
                c.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
                c.execute('DELETE FROM activations WHERE user_id=?', (uid,))
                c.execute('DELETE FROM users WHERE id=?', (uid,))
                c.commit()
                return respond(200, {'ok': True})

            if path.startswith('/api/players/') and method == 'POST':
                admin(user)
                parts = path.split('/')
                if len(parts) != 5:
                    raise Problem(404, 'not_found')
                uid, action = parts[3:]
                player = c.execute("SELECT * FROM users WHERE id=? AND role='player'", (uid,)).fetchone()
                if not player:
                    raise Problem(404, 'not_found')
                if action == 'status':
                    active = read_json(env).get('active')
                    if not isinstance(active, bool):
                        raise Problem(400, 'user_fields')
                    c.execute('UPDATE users SET active=? WHERE id=?', (int(active), uid))
                    c.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
                    c.commit()
                    return respond(200, {'ok': True})
                if action == 'password':
                    password = read_json(env).get('password', '')
                    if not isinstance(password, str) or len(password) < 8 or len(password) > 256:
                        raise Problem(400, 'password_length')
                    c.execute('UPDATE users SET password=? WHERE id=?', (password_hash(password), uid))
                    c.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
                    c.commit()
                    return respond(200, {'ok': True})
                if action == 'weekly-status':
                    status = str(read_json(env).get('status', '')).strip()
                    if status not in ('available', 'waiting', 'updating'):
                        raise Problem(400, 'weekly_status')
                    c.execute('UPDATE users SET weekly_status=? WHERE id=?', (status, uid))
                    c.commit()
                    return respond(200, {'ok': True})
                if action == 'weekly-current':
                    did = str(read_json(env).get('document_id', '')).strip()
                    doc = c.execute("SELECT id FROM documents WHERE id=? AND user_id=? AND folder='weekly'", (did, uid)).fetchone()
                    if not doc:
                        raise Problem(404, 'not_found')
                    c.execute("UPDATE users SET current_weekly_document_id=?,weekly_status='available',weekly_next_activate_at=NULL WHERE id=?", (did, uid))
                    c.commit()
                    return respond(200, {'ok': True})
                raise Problem(404, 'not_found')

            if path == '/api/push/config' and method == 'GET':
                if not user or user['role'] != 'player':
                    raise Problem(401, 'unauthorized')
                return respond(200, {'publicKey': os.environ.get('MILE_VAPID_PUBLIC_KEY','')})

            if path == '/api/push/subscription':
                if not user or user['role'] != 'player':
                    raise Problem(401, 'unauthorized')
                if method == 'POST':
                    body = read_json(env)
                    endpoint = body.get('endpoint')
                    keys = body.get('keys')
                    if (not isinstance(endpoint,str) or len(endpoint)>1800 or not endpoint.startswith('https://') or
                        not isinstance(keys,dict) or not all(isinstance(keys.get(k),str) and 10<=len(keys[k])<=300 for k in ('p256dh','auth'))):
                        raise Problem(400,'invalid_request')
                    c.execute("DELETE FROM push_subscriptions WHERE user_id=? OR endpoint=?", (user['id'],endpoint))
                    c.execute("INSERT INTO push_subscriptions(endpoint,user_id,p256dh,auth,created) VALUES(?,?,?,?,?)",(endpoint,user['id'],keys['p256dh'],keys['auth'],now))
                    c.commit()
                    return respond(200, {'ok':True})
                if method == 'DELETE':
                    body=read_json(env)
                    endpoint=body.get('endpoint','')
                    c.execute("DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?",(endpoint,user['id']))
                    c.commit()
                    return respond(200, {'ok':True})

            if path == '/api/notifications':
                if not user:
                    raise Problem(401, 'unauthorized')
                if method == 'GET':
                    if user['role'] == 'player':
                        rows = c.execute('SELECT id,title,message,category,document_id,folder,created,read_at,document_opened_at FROM notifications WHERE user_id=? ORDER BY created DESC LIMIT 150', (user['id'],)).fetchall()
                    else:
                        rows = c.execute('SELECT id,user_id,title,message,category,document_id,folder,created,read_at,document_opened_at FROM notifications ORDER BY created DESC LIMIT 200').fetchall()
                    return respond(200, {'notifications': [dict(r) for r in rows]})
                if method == 'POST':
                    admin(user)
                    payload = read_json(env)
                    title = str(payload.get('title', '')).strip()
                    message = str(payload.get('message', '')).strip()
                    category = str(payload.get('category', 'manual')).strip()
                    recipients = payload.get('recipients', [])
                    document_id = payload.get('document_id')
                    if (not title or len(title)>120 or not message or len(message)>1000
                            or category not in ('manual','weight','game','document','renewal')
                            or not isinstance(recipients,list) or not 1<=len(recipients)<=200
                            or not all(isinstance(x,str) for x in recipients)
                            or len(set(recipients))!=len(recipients)):
                        raise Problem(400, 'invalid_request')
                    valid = c.execute("SELECT id FROM users WHERE role='player' AND active=1").fetchall()
                    allowed = {r['id'] for r in valid}
                    if not set(recipients).issubset(allowed):
                        raise Problem(400, 'invalid_request')
                    folder_target = None
                    if document_id:
                        if len(recipients)!=1:
                            raise Problem(400, 'invalid_request')
                        d = c.execute('SELECT user_id,folder FROM documents WHERE id=?', (document_id,)).fetchone()
                        if not d or d['user_id']!=recipients[0]:
                            raise Problem(400, 'invalid_request')
                        folder_target = d['folder']
                    created_push=[]
                    for uid in recipients:
                        nid=secrets.token_hex(16)
                        c.execute('INSERT INTO notifications(id,user_id,title,message,category,document_id,folder,created,read_at,document_opened_at,created_by) VALUES(?,?,?,?,?,?,?,?,NULL,NULL,?)',
                                  (nid,uid,title,message,category,document_id,folder_target,now,user['id']))
                        created_push.append((uid,nid))
                    c.commit()
                    for uid,nid in created_push:
                        send_player_push(c,uid,title,message,nid)
                    return respond(201, {'ok':True,'sent':len(recipients)})

            if path.startswith('/api/notifications/'):
                if not user:
                    raise Problem(401, 'unauthorized')
                parts = path.strip('/').split('/')
                if len(parts)==4 and parts[1]=='notifications' and parts[3]=='read' and method=='POST':
                    nid=parts[2]
                    c.execute('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?', (now,nid,user['id']))
                    c.commit()
                    return respond(200, {'ok':True})

            if path == '/api/documents':
                # Session lookup already enforces manual account activation.
                # Renewal dates cannot restrict access to documents.
                qs = parse_qs(env.get('QUERY_STRING', ''))
                uid = qs.get('player', [user['id']])[0]
                authorize_owner(user, uid)
                owner = c.execute("SELECT * FROM users WHERE id=? AND role='player'", (uid,)).fetchone()
                if not owner:
                    raise Problem(404, 'not_found')
                if method == 'GET':
                    rows = c.execute('SELECT id,folder,title,size,updated FROM documents WHERE user_id=? ORDER BY updated DESC', (uid,)).fetchall()
                    result = [dict(r) for r in rows if user['role'] == 'admin' or folder_allowed(owner, r['folder'])]
                    return respond(200, {'documents': result})
                if method == 'POST':
                    admin(user)
                    folder = qs.get('folder', [''])[0]
                    title = qs.get('title', [''])[0].strip()
                    if folder not in FOLDERS or not title or len(title) > 180 or any(ord(ch) < 32 for ch in title):
                        raise Problem(400, 'document_fields')
                    blob = read_body(env, MAX_PDF)
                    if not blob.startswith(b'%PDF-') or b'%%EOF' not in blob[-4096:]:
                        raise Problem(400, 'pdf_only')
                    import notification_capture_v2 as capture
                    did = secrets.token_hex(16)
                    c.execute('INSERT INTO documents(id,user_id,folder,title,size,updated,uploaded_by,data) VALUES(?,?,?,?,?,?,?,?)',
                              (did, uid, folder, title, len(blob), now, user['id'], blob))
                    capture.after(c,{} if capture.enabled() else None,lambda:capture.document(c,did))
                    document_push=None
                    if not capture.enabled() and qs.get('notify', ['0'])[0] == '1':
                        labels = {'weekly':'Plano semanal', 'nutrition':'Plano alimentar', 'menus':'Menu', 'other':'Documento', 'anthropometry':'Avaliação antropométrica'}
                        nid=secrets.token_hex(16)
                        msg=labels.get(folder,'Documento') + ': ' + title
                        c.execute('INSERT INTO notifications(id,user_id,title,message,category,document_id,folder,created,read_at,document_opened_at,created_by) VALUES(?,?,?,?,?,?,?,?,NULL,NULL,?)',
                                  (nid,uid,'Novo documento disponível',msg,'document',did,folder,now,user['id']))
                        document_push=(nid,msg)
                    c.commit()
                    if document_push:
                        send_player_push(c,uid,'Novo documento disponível',document_push[1],document_push[0])
                    return respond(201, {'id': did})

            if path.startswith('/api/documents/'):
                # No date-driven restrictions on individual documents.
                did = path.split('/')[-1]
                d = c.execute('SELECT * FROM documents WHERE id=?', (did,)).fetchone()
                if not d:
                    raise Problem(404, 'not_found')
                authorize_owner(user, d['user_id'])
                owner = c.execute("SELECT * FROM users WHERE id=? AND role='player'", (d['user_id'],)).fetchone()
                if user['role'] != 'admin' and not folder_allowed(owner, d['folder']):
                    raise Problem(403, 'forbidden')
                if method == 'PATCH':
                    admin(user)
                    payload = read_json(env)
                    title = str(payload.get('title', '')).strip()
                    if not title or len(title) > 180 or any(ord(ch) < 32 for ch in title):
                        raise Problem(400, 'document_fields')
                    import notification_capture_v2 as capture
                    before_notification=capture.before(c,lambda:capture.document(c,did))
                    c.execute('UPDATE documents SET title=?,updated=? WHERE id=?', (title, now, d['id']))
                    capture.after(c,before_notification,lambda:capture.document(c,did))
                    c.commit()
                    return respond(200, {'ok': True})
                if method == 'PUT':
                    admin(user)
                    blob = read_body(env, MAX_PDF)
                    if not blob.startswith(b'%PDF-') or b'%%EOF' not in blob[-4096:]:
                        raise Problem(400, 'pdf_only')
                    import notification_capture_v2 as capture
                    before_notification=capture.before(c,lambda:capture.document(c,did))
                    c.execute('UPDATE documents SET size=?,updated=?,uploaded_by=?,data=? WHERE id=?', (len(blob), now, user['id'], blob, d['id']))
                    capture.after(c,before_notification,lambda:capture.document(c,did))
                    c.commit()
                    return respond(200, {'ok': True})
                if method == 'GET':
                    if user['role']=='player':
                        c.execute('UPDATE notifications SET document_opened_at=COALESCE(document_opened_at,?) WHERE user_id=? AND document_id=?', (now,user['id'],did))
                        c.commit()
                    headers.append(('Content-Disposition', "inline; filename=document.pdf; filename*=UTF-8''" + quote((d['title'] if d['title'].lower().endswith('.pdf') else d['title'] + '.pdf'), safe='')))
                    return respond(200, bytes(d['data']), 'application/pdf')
                if method == 'DELETE':
                    admin(user)
                    if d['folder'] == 'weekly':
                        c.execute("UPDATE users SET current_weekly_document_id=NULL,weekly_status=CASE WHEN current_weekly_document_id=? THEN 'waiting' ELSE weekly_status END WHERE id=? AND current_weekly_document_id=?", (did, d['user_id'], did))
                    c.execute('DELETE FROM documents WHERE id=?', (did,))
                    c.commit()
                    return respond(200, {'ok': True})

            raise Problem(404, 'not_found')
    except appointments_google_v2.GoogleCalendarError as e:
        return respond(503, {'error': e.code})
    except Problem as e:
        return respond(e.status, {'error': e.code})
    except sqlite3.IntegrityError:
        return respond(409, {'error': 'username_exists'})
    except (ValueError, json.JSONDecodeError):
        return respond(400, {'error': 'invalid_request'})
    except Exception as e:
        if psycopg is not None and isinstance(e, psycopg.errors.UniqueViolation):
            return respond(409, {'error': 'username_exists'})
        logging.exception('The Mile request failed')
        return respond(500, {'error': 'server_error'})


def read_body(env, limit):
    try:
        length = int(env.get('CONTENT_LENGTH') or 0)
    except ValueError:
        raise Problem(400, 'invalid_request')
    if length <= 0:
        raise Problem(400, 'invalid_request')
    if length > limit:
        raise Problem(413, 'file_size')
    data = env['wsgi.input'].read(length)
    if len(data) != length:
        raise Problem(400, 'invalid_request')
    return data


def read_json(env):
    value = json.loads(read_body(env, MAX_JSON))
    if not isinstance(value, dict):
        raise Problem(400, 'invalid_request')
    return value


def admin(user):
    if user['role'] != 'admin':
        raise Problem(403, 'forbidden')


def authorize_owner(user, uid):
    if user['role'] != 'admin' and user['id'] != uid:
        raise Problem(403, 'forbidden')


def issue_session(c, u, now, headers):
    session_token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
    c.execute('DELETE FROM sessions WHERE expires<=?', (now,))
    c.execute('INSERT INTO sessions VALUES(?,?,?,?)', (digest(session_token), u['id'], csrf, now + 43200))
    headers.append(('Set-Cookie', f'mile_session={session_token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200' + ('; Secure' if SECURE else '')))


def client_ip(env):
    """IP real de quem faz o pedido.

    No Render todos os pedidos chegam através do proxy da plataforma, por isso
    REMOTE_ADDR é sempre o IP interno do proxy. O IP do visitante vem no primeiro
    valor de X-Forwarded-For. Se faltar ou for inválido, usa REMOTE_ADDR.
    O limite por conta (abaixo) não depende deste valor.
    """
    for value in (env.get('HTTP_X_FORWARDED_FOR') or '').split(','):
        value = value.strip()
        try:
            return str(ipaddress.ip_address(value))
        except ValueError:
            break
    return env.get('REMOTE_ADDR', '')


def rate_limit(c, key, now):
    row = c.execute('SELECT * FROM attempts WHERE key=?', (key,)).fetchone()
    if row and row['until_time'] > now and row['count'] >= 10:
        raise Problem(429, 'rate_limit')
    count = row['count'] + 1 if row and row['until_time'] > now else 1
    until = row['until_time'] if row and row['until_time'] > now else now + 900
    c.execute('INSERT OR REPLACE INTO attempts VALUES(?,?,?)', (key, count, until))
    c.execute('DELETE FROM attempts WHERE until_time<=?', (now,))
    c.commit()


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=('init', 'activate', 'serve'))
    parser.add_argument('--email')
    args = parser.parse_args()
    initialize()
    if args.command == 'activate':
        with connect() as c:
            user = c.execute("SELECT id FROM users WHERE email=? AND active=1 AND role='admin'", ((args.email or '').lower(),)).fetchone()
            if not user:
                parser.error('Conta de administrador inexistente ou desativada.')
            print(activation(c, user['id']))
    elif args.command == 'serve':
        from wsgiref.simple_server import make_server
        print('Desenvolvimento local: http://localhost:8000')
        make_server('127.0.0.1', 8000, application).serve_forever()

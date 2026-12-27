"""Verificação em dois passos (código de 6 dígitos) para a equipa do backoffice.

Aplica-se só a administradores e nutricionistas no backoffice. Jogadores e chefs
não são afetados.

Redes de segurança:
- Sem MILE_STAFF_2FA_KEY no Render, nada disto está ativo (o login fica como antes).
- MILE_STAFF_2FA_REQUIRED=1 torna a verificação obrigatória. Apagar essa variável
  no Render volta a deixar o login só com palavra-passe para quem não a ativou.
- Um administrador pode repor a verificação de outra pessoa no backoffice.
- Emergência pela consola do Render:  python staff_2fa_v2.py reset <email>

O segredo de cada pessoa fica cifrado na base de dados com MILE_STAFF_2FA_KEY.
Os códigos de recuperação e os bilhetes guardam-se só em hash.
"""
import base64
import hashlib
import hmac
import io
import json
import os
import secrets
import struct
import time
from urllib.parse import quote

STAFF_ROLES = ("admin", "nutritionist")
ISSUER = "The Mile"
STEP = 30
DIGITS = 6
TICKET_SECONDS = 600
TICKET_ATTEMPTS = 5
TRUSTED_SECONDS = 30 * 86400
TRUSTED_COOKIE = "mile_trusted"
RECOVERY_COUNT = 8


# ---------- configuração ----------

def _key_material():
    return os.environ.get("MILE_STAFF_2FA_KEY", "").strip()


def available():
    return bool(_key_material())


def required():
    return available() and os.environ.get("MILE_STAFF_2FA_REQUIRED") == "1"


def _fernet():
    from cryptography.fernet import Fernet
    raw = hashlib.sha256(("the-mile-staff-2fa:" + _key_material()).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(raw))


def _digest(value):
    return hashlib.sha256(str(value).encode()).hexdigest()


# ---------- TOTP (RFC 6238) ----------

def new_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _code_at(secret, step):
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    mac = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    offset = mac[-1] & 0x0F
    value = struct.unpack(">I", mac[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(value % (10 ** DIGITS)).zfill(DIGITS)


def code_now(secret, now=None):
    return _code_at(secret, int((now if now is not None else time.time()) // STEP))


def match_step(secret, code, now, last_step=0):
    """Passo de tempo em que o código é válido (±1 passo), ou None.

    Um código já usado (passo <= last_step) não volta a valer.
    """
    code = "".join(ch for ch in str(code or "") if ch.isdigit())
    if len(code) != DIGITS:
        return None
    current = int(now // STEP)
    for step in (current - 1, current, current + 1):
        if step > (last_step or 0) and hmac.compare_digest(_code_at(secret, step), code):
            return step
    return None


def otpauth_uri(secret, account):
    label = quote(f"{ISSUER}:{account}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(ISSUER)}&algorithm=SHA1&digits={DIGITS}&period={STEP}"


def qr_svg(uri):
    import segno
    out = io.BytesIO()
    segno.make(uri, error="m").save(out, kind="svg", scale=5, border=2, xmldecl=False,
                                    svgns=True, dark="#111111", light="#ffffff")
    return out.getvalue().decode()


def _normalize_recovery(code):
    return "".join(ch for ch in str(code or "").upper() if ch.isalnum())


def new_recovery_codes():
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    codes = []
    for _ in range(RECOVERY_COUNT):
        raw = "".join(secrets.choice(alphabet) for _ in range(8))
        codes.append(raw[:4] + "-" + raw[4:])
    return codes


# ---------- base de dados ----------

def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_staff_2fa (
        user_id TEXT PRIMARY KEY,
        secret_enc TEXT NOT NULL,
        enabled_at BIGINT,
        last_step BIGINT NOT NULL DEFAULT 0,
        recovery TEXT NOT NULL DEFAULT '[]',
        updated_at BIGINT NOT NULL
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_staff_2fa_tickets (
        ticket_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        purpose TEXT NOT NULL,
        expires BIGINT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
    )""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_staff_2fa_trusted (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires BIGINT NOT NULL
    )""")


def _row(c, user_id):
    return c.execute("SELECT * FROM v2_staff_2fa WHERE user_id=?", (user_id,)).fetchone()


def enabled(c, user_id):
    row = _row(c, user_id)
    return bool(row and row["enabled_at"])


def _secret(row):
    return _fernet().decrypt(str(row["secret_enc"]).encode()).decode()


def status(c, user):
    return {"available": available(), "required": required(),
            "enabled": bool(available() and enabled(c, user["id"]))}


# ---------- login ----------

def is_staff(user):
    return bool(user) and user["role"] in STAFF_ROLES


def _trusted(c, user_id, cookie_token, now):
    if not cookie_token:
        return False
    row = c.execute("SELECT user_id FROM v2_staff_2fa_trusted WHERE token_hash=? AND expires>?",
                    (_digest(cookie_token), now)).fetchone()
    return bool(row and str(row["user_id"]) == str(user_id))


def login_gate(c, user, now, trusted_token=None):
    """None = pode entrar já. Senão, o passo que falta: verify ou setup."""
    if not available() or not is_staff(user):
        return None
    if enabled(c, user["id"]):
        if _trusted(c, user["id"], trusted_token, now):
            return None
        purpose = "verify"
    elif required():
        purpose = "setup"
    else:
        return None
    ticket = secrets.token_urlsafe(32)
    c.execute("DELETE FROM v2_staff_2fa_tickets WHERE expires<=?", (now,))
    c.execute("INSERT INTO v2_staff_2fa_tickets(ticket_hash,user_id,purpose,expires,attempts) VALUES(?,?,?,?,0)",
              (_digest(ticket), user["id"], purpose, now + TICKET_SECONDS))
    return {"two_factor": purpose, "ticket": ticket}


def _ticket(c, ticket, purpose, now):
    row = c.execute("SELECT * FROM v2_staff_2fa_tickets WHERE ticket_hash=? AND purpose=? AND expires>?",
                    (_digest(ticket or ""), purpose, now)).fetchone()
    if not row:
        raise PermissionError("two_factor_ticket")
    if int(row["attempts"]) >= TICKET_ATTEMPTS:
        c.execute("DELETE FROM v2_staff_2fa_tickets WHERE ticket_hash=?", (row["ticket_hash"],))
        raise PermissionError("two_factor_ticket")
    return row


def _spend_attempt(c, row):
    c.execute("UPDATE v2_staff_2fa_tickets SET attempts=attempts+1 WHERE ticket_hash=?", (row["ticket_hash"],))


def _close_ticket(c, row):
    c.execute("DELETE FROM v2_staff_2fa_tickets WHERE ticket_hash=?", (row["ticket_hash"],))


def check_code(c, user_id, code, now, allow_recovery=True):
    """Confirma um código da app (ou de recuperação) para quem já tem 2FA ativo."""
    row = _row(c, user_id)
    if not row or not row["enabled_at"]:
        return False
    step = match_step(_secret(row), code, now, int(row["last_step"] or 0))
    if step is not None:
        c.execute("UPDATE v2_staff_2fa SET last_step=?, updated_at=? WHERE user_id=?", (step, now, user_id))
        return True
    if allow_recovery:
        wanted = _digest(_normalize_recovery(code))
        hashes = json.loads(row["recovery"] or "[]")
        if len(_normalize_recovery(code)) == 8 and wanted in hashes:
            hashes.remove(wanted)
            c.execute("UPDATE v2_staff_2fa SET recovery=?, updated_at=? WHERE user_id=?",
                      (json.dumps(hashes), now, user_id))
            return True
    return False


def verify_login(c, ticket, code, now):
    """Devolve o user_id quando o código é certo."""
    row = _ticket(c, ticket, "verify", now)
    if check_code(c, row["user_id"], code, now):
        _close_ticket(c, row)
        return str(row["user_id"])
    _spend_attempt(c, row)
    return None


def start_setup(c, user_id, account, now):
    """Novo segredo por ativar. Devolve o que o ecrã de ativação mostra."""
    if not available():
        raise PermissionError("two_factor_unavailable")
    if enabled(c, user_id):
        raise ValueError("two_factor_enabled")
    secret = new_secret()
    enc = _fernet().encrypt(secret.encode()).decode()
    if _row(c, user_id):
        c.execute("UPDATE v2_staff_2fa SET secret_enc=?, enabled_at=NULL, last_step=0, recovery='[]', updated_at=? WHERE user_id=?",
                  (enc, now, user_id))
    else:
        c.execute("INSERT INTO v2_staff_2fa(user_id,secret_enc,enabled_at,last_step,recovery,updated_at) VALUES(?,?,NULL,0,'[]',?)",
                  (user_id, enc, now))
    uri = otpauth_uri(secret, account)
    return {"secret": " ".join(secret[i:i + 4] for i in range(0, len(secret), 4)), "otpauth": uri, "qr_svg": qr_svg(uri)}


def finish_setup(c, user_id, code, now):
    """Ativa com o primeiro código certo. Devolve os códigos de recuperação."""
    row = _row(c, user_id)
    if not row or row["enabled_at"]:
        raise ValueError("two_factor_setup")
    step = match_step(_secret(row), code, now, 0)
    if step is None:
        return None
    codes = new_recovery_codes()
    c.execute("UPDATE v2_staff_2fa SET enabled_at=?, last_step=?, recovery=?, updated_at=? WHERE user_id=?",
              (now, step, json.dumps([_digest(_normalize_recovery(x)) for x in codes]), now, user_id))
    return codes


def setup_ticket_user(c, ticket, now):
    return str(_ticket(c, ticket, "setup", now)["user_id"])


def finish_setup_with_ticket(c, ticket, code, now):
    row = _ticket(c, ticket, "setup", now)
    codes = finish_setup(c, row["user_id"], code, now)
    if codes is None:
        _spend_attempt(c, row)
        return None, None
    _close_ticket(c, row)
    return str(row["user_id"]), codes


def remember_device(c, user_id, now):
    token = secrets.token_urlsafe(32)
    c.execute("DELETE FROM v2_staff_2fa_trusted WHERE expires<=?", (now,))
    c.execute("INSERT INTO v2_staff_2fa_trusted(token_hash,user_id,expires) VALUES(?,?,?)",
              (_digest(token), user_id, now + TRUSTED_SECONDS))
    return token


def forget_devices(c, user_id):
    c.execute("DELETE FROM v2_staff_2fa_trusted WHERE user_id=?", (user_id,))


def reset(c, user_id):
    """Desliga a verificação desta pessoa (volta a ativar no próximo login, se obrigatória)."""
    c.execute("DELETE FROM v2_staff_2fa WHERE user_id=?", (user_id,))
    c.execute("DELETE FROM v2_staff_2fa_tickets WHERE user_id=?", (user_id,))
    forget_devices(c, user_id)


def team_status(c):
    rows = c.execute("SELECT u.id, u.name, u.email, u.role, f.enabled_at FROM users u "
                     "LEFT JOIN v2_staff_2fa f ON f.user_id=u.id "
                     "WHERE u.active=1 AND u.role IN ('admin','nutritionist') ORDER BY u.name").fetchall()
    return [{"id": r["id"], "name": r["name"], "email": r["email"], "role": r["role"],
             "enabled": bool(r["enabled_at"])} for r in rows]


def _main(argv):
    """Emergência:  python staff_2fa_v2.py reset <email>"""
    if len(argv) != 3 or argv[1] != "reset":
        print("Uso: python staff_2fa_v2.py reset <email>")
        return 2
    import app
    with app.connect() as c:
        initialize(c)
        u = c.execute("SELECT id, email FROM users WHERE lower(email)=? AND role IN ('admin','nutritionist')",
                      (argv[2].strip().lower(),)).fetchone()
        if not u:
            print("Não encontrei essa conta da equipa.")
            return 1
        reset(c, u["id"])
        c.commit()
    print("Verificação em dois passos reposta para", u["email"])
    return 0


if __name__ == "__main__":
    import sys
    raise SystemExit(_main(sys.argv))

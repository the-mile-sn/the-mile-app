"""Automatic translation of displayed content (30/12/2026).

Active languages, a house glossary and automatic translation through the
Claude API. Only presentation text already exposed to the player/chef apps is
sent (library names, recipe steps, plan display text); never client names,
clinical records or identifiers. Plan notes that look personal are not sent.

Translations that pass every check are approved directly (approved_by
"auto:claude" or "auto:memory"); anything doubtful stays "pending" with a
reason in v2_i18n_auto_flags, so the app keeps showing Portuguese until a
person confirms it. Without ANTHROPIC_API_KEY nothing is sent anywhere.
All tables here are additive; no existing table is altered.
"""
import hashlib
import json
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.request

import app_translation_admin_v2 as admin
import app_translation_plans_v2 as plans
import app_translation_sources_v2 as sources
import content_translations_v2 as store

SUPPORTED = {"en": "British English (en-GB)", "es": "Spanish from Spain (es-ES)"}
LABELS = {"en": "Inglês", "es": "Espanhol"}
AUTO_ACTOR = "auto:claude"
MEMORY_ACTOR = "auto:memory"
DEFAULT_SETTINGS = {
    "languages": ["en"],
    "auto": True,
    # Só se pede confirmação nas dúvidas (números, dados pessoais, termos ambíguos).
    "confirm": {"supplement_doses": False, "plan_notes": False, "recipes": False},
}
AREAS = (("food", "Alimentos"), ("dish", "Pratos"), ("recipe", "Receitas"),
         ("recipe_category", "Categorias de receitas"),
         ("supplement", "Suplementação"), ("notification", "Notificações"),
         ("plan", "Planos"))
REASONS = {
    "numbers": "Número ou unidade diferente",
    "doubt": "Termo ambíguo",
    "personal": "Pode ter dados pessoais",
    "dose": "Dose · confirmação sempre pedida",
    "plan_note": "Nota do plano · confirmação pedida",
    "recipe": "Receita · confirmação pedida",
    "error": "Não foi possível traduzir",
    "review": "Revisão · sugestão de melhoria",
    "source_typo": "Gralha no português",
}
REVIEWABLE = ("review", "source_typo")
LOW_RISK = ("dose", "plan_note", "recipe")
BATCH = 40
WATCH_EVERY = 15 * 60
_last_check = None  # última verificação automática (mesmo sem nada para traduzir)
API_URL = "https://api.anthropic.com/v1/messages"


def _now():
    return int(time.time())


def _hash(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def initialize(c):
    c.execute("""CREATE TABLE IF NOT EXISTS v2_i18n_settings (
        key TEXT PRIMARY KEY, value_json TEXT NOT NULL,
        updated_at BIGINT NOT NULL, updated_by TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_i18n_glossary (
        id TEXT PRIMARY KEY, source_text TEXT NOT NULL,
        translations_json TEXT NOT NULL,
        updated_at BIGINT NOT NULL, updated_by TEXT NOT NULL)""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_i18n_auto_flags (
        entity_kind TEXT NOT NULL, entity_id TEXT NOT NULL,
        field_path TEXT NOT NULL, language TEXT NOT NULL,
        source_hash TEXT NOT NULL, reason TEXT NOT NULL,
        detail TEXT NOT NULL, candidate TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (entity_kind, entity_id, field_path, language))""")
    c.execute("""CREATE TABLE IF NOT EXISTS v2_i18n_auto_jobs (
        id TEXT PRIMARY KEY, language TEXT NOT NULL, state TEXT NOT NULL,
        total BIGINT NOT NULL, done BIGINT NOT NULL,
        translated BIGINT NOT NULL, flagged BIGINT NOT NULL,
        error TEXT NOT NULL, started_at BIGINT NOT NULL,
        finished_at BIGINT, actor TEXT NOT NULL)""")


# ---------- settings and glossary ----------

def key_configured():
    return bool(os.environ.get("ANTHROPIC_API_KEY", "").strip())


def model():
    return os.environ.get("MILE_TRANSLATION_MODEL", "").strip() or "claude-sonnet-5-5"


def settings(c):
    row = c.execute("SELECT value_json FROM v2_i18n_settings WHERE key='settings'").fetchone()
    value = json.loads(json.dumps(DEFAULT_SETTINGS))
    if row:
        try:
            saved = json.loads(row["value_json"])
        except (TypeError, ValueError):
            saved = {}
        if isinstance(saved, dict):
            langs = [l for l in saved.get("languages", []) if l in SUPPORTED]
            value["languages"] = langs
            if isinstance(saved.get("auto"), bool):
                value["auto"] = saved["auto"]
            for k in value["confirm"]:
                if isinstance((saved.get("confirm") or {}).get(k), bool):
                    value["confirm"][k] = saved["confirm"][k]
    return value


def save_settings(c, actor, body):
    actor_id = admin._admin(c, actor)
    if not isinstance(body, dict) or set(body) != {"languages", "auto", "confirm"}:
        raise ValueError("invalid_i18n_settings")
    langs = body["languages"]
    if (not isinstance(langs, list) or len(langs) > len(SUPPORTED)
            or any(l not in SUPPORTED for l in langs) or len(set(langs)) != len(langs)):
        raise ValueError("invalid_i18n_languages")
    confirm = body["confirm"]
    if (not isinstance(body["auto"], bool) or not isinstance(confirm, dict)
            or set(confirm) != set(DEFAULT_SETTINGS["confirm"])
            or any(not isinstance(v, bool) for v in confirm.values())):
        raise ValueError("invalid_i18n_settings")
    value = {"languages": [l for l in SUPPORTED if l in langs],
             "auto": body["auto"], "confirm": confirm}
    c.execute("""INSERT INTO v2_i18n_settings(key,value_json,updated_at,updated_by)
        VALUES('settings',?,?,?) ON CONFLICT(key) DO UPDATE SET
        value_json=excluded.value_json,updated_at=excluded.updated_at,
        updated_by=excluded.updated_by""", (json.dumps(value), _now(), actor_id))
    return value


def glossary(c):
    out = []
    for r in c.execute("""SELECT id,source_text,translations_json FROM v2_i18n_glossary
                          ORDER BY source_text""").fetchall():
        try:
            tr = json.loads(r["translations_json"])
        except (TypeError, ValueError):
            tr = {}
        out.append({"id": r["id"], "source_text": r["source_text"],
                    "translations": {l: str(tr.get(l) or "") for l in SUPPORTED}})
    return out


def save_term(c, actor, body):
    actor_id = admin._admin(c, actor)
    if not isinstance(body, dict) or not {"source_text", "translations"} <= set(body) <= {"id", "source_text", "translations"}:
        raise ValueError("invalid_glossary_term")
    src = body["source_text"]
    tr = body["translations"]
    if (not isinstance(src, str) or not 1 <= len(src.strip()) <= 200
            or not isinstance(tr, dict) or set(tr) - set(SUPPORTED)
            or any(not isinstance(v, str) or len(v) > 200 for v in tr.values())):
        raise ValueError("invalid_glossary_term")
    ident = body.get("id") or secrets.token_hex(8)
    if not isinstance(ident, str) or not re.fullmatch(r"[a-f0-9]{16}", ident):
        raise ValueError("invalid_glossary_term")
    clash = c.execute("SELECT id FROM v2_i18n_glossary WHERE lower(source_text)=lower(?) AND id<>?",
                      (src.strip(), ident)).fetchone()
    if clash:
        raise ValueError("glossary_term_exists")
    clean = {l: tr.get(l, "").strip() for l in SUPPORTED}
    c.execute("""INSERT INTO v2_i18n_glossary(id,source_text,translations_json,updated_at,updated_by)
        VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET source_text=excluded.source_text,
        translations_json=excluded.translations_json,updated_at=excluded.updated_at,
        updated_by=excluded.updated_by""",
              (ident, src.strip(), json.dumps(clean, ensure_ascii=False), _now(), actor_id))
    return {"id": ident, "source_text": src.strip(), "translations": clean}


def delete_term(c, actor, body):
    admin._admin(c, actor)
    if not isinstance(body, dict) or set(body) != {"id"} or not isinstance(body["id"], str):
        raise ValueError("invalid_glossary_term")
    c.execute("DELETE FROM v2_i18n_glossary WHERE id=?", (body["id"],))
    return {"deleted": body["id"]}


# ---------- what is translatable ----------

def fields(c):
    """Every displayed field, with its area and kind; plans use publication refs."""
    out = []
    for kind in (*sources.KINDS, "notification"):
        try:
            rows = sources.rows_for(c, kind)
        except Exception:
            continue
        for row in rows:
            got = sources.fields_for(kind, row)
            # Título da entidade (receita, prato, suplemento…) como contexto de cada campo.
            title = next((f["source_text"] for f in got
                          if f["field_path"] in ("name", "display_name", "title")), "")
            for f in got:
                out.append({"entity_kind": kind, "entity_id": str(row["id"]),
                            "field_path": f["field_path"], "source_text": f["source_text"],
                            "area": kind, "field_kind": kind + ":" + f["field_path"].split("/")[0],
                            "label": f["field_label"], "context": title, "personal": []})
    try:
        pub_rows = plans._rows(c)
    except Exception:
        pub_rows = []
    names = plans._name_map(c) if pub_rows else {}
    for row in pub_rows:
        try:
            value = json.loads(row["snapshot_json"])
            got, _, _ = plans._fields(value, names)
        except Exception:
            continue
        ref = plans._ref(row["draft_id"], row["snapshot_json"])
        person = str(value.get("player_name") or "")
        for f in got:
            out.append({"entity_kind": "plan", "entity_id": "pub:" + ref,
                        "field_path": f["field_path"], "source_text": f["source_text"],
                        "area": "plan", "field_kind": "plan:" + f["field_kind"],
                        "label": f["field_label"], "context": str(row["plan_type"] or ""),
                        "personal": [p for p in person.split() if len(p) > 2]})
    return out


def _rows(c, language):
    return {(r["entity_kind"], r["entity_id"], r["field_path"]): r for r in c.execute(
        """SELECT entity_kind,entity_id,field_path,source_hash,translated_text,status,approved_by
           FROM v2_content_translations WHERE language=?""", (language,)).fetchall()}


def _flags(c, language):
    return {(r["entity_kind"], r["entity_id"], r["field_path"]): r for r in c.execute(
        """SELECT entity_kind,entity_id,field_path,source_hash,reason,detail,candidate,created_at
           FROM v2_i18n_auto_flags WHERE language=?""", (language,)).fetchall()}


def _state(field, row):
    if row is None:
        return "missing"
    if row["source_hash"] != _hash(field["source_text"]):
        return "outdated"
    return row["status"] if row["status"] in ("pending", "approved") else "missing"


def overview(c, actor, language):
    admin._admin(c, actor)
    if language not in SUPPORTED:
        raise ValueError("invalid_translation_language")
    all_fields = fields(c)
    rows, flags = _rows(c, language), _flags(c, language)
    areas = {k: {"kind": k, "label": l, "total": 0, "approved": 0, "flagged": 0}
             for k, l in AREAS}
    kpi = {"approved": 0, "automatic": 0, "flagged": 0, "missing": 0}
    confirm = []
    for f in all_fields:
        key = (f["entity_kind"], f["entity_id"], f["field_path"])
        row = rows.get(key)
        st = _state(f, row)
        a = areas[f["area"]]
        a["total"] += 1
        flag = flags.get(key)
        live = flag and flag["source_hash"] == _hash(f["source_text"])
        reviewing = live and st == "approved" and flag["reason"] in REVIEWABLE
        if reviewing:  # continua aprovada e visível; a sugestão espera por alguém
            a["approved"] += 1
            kpi["approved"] += 1
            if str(row["approved_by"] or "").startswith("auto:"):
                kpi["automatic"] += 1
        if live and (st != "approved" or reviewing):
            a["flagged"] += 1
            kpi["flagged"] += 1
            if len(confirm) < 300:
                confirm.append({"entity_kind": key[0], "entity_id": key[1], "field_path": key[2],
                                "area": f["area"], "area_label": dict(AREAS)[f["area"]],
                                "label": f["label"], "context": f["context"],
                                "source_text": f["source_text"],
                                "source_hash": _hash(f["source_text"]),
                                "candidate": flag["candidate"], "reason": flag["reason"],
                                "reason_label": REASONS.get(flag["reason"], flag["reason"]),
                                "detail": flag["detail"],
                                "current": row["translated_text"] if row is not None and st == "approved" else ""})
        elif st == "approved":
            a["approved"] += 1
            kpi["approved"] += 1
            if str(row["approved_by"] or "").startswith("auto:"):
                kpi["automatic"] += 1
        else:
            kpi["missing"] += 1
    return {"language": language, "label": LABELS[language], "kpi": kpi,
            "areas": [areas[k] for k, _ in AREAS], "confirm": confirm,
            "settings": settings(c), "key_configured": key_configured(),
            "job": last_job(c, language), "review_job": last_job(c, language + ":review"),
            "checked_at": _last_check}


# ---------- checks ----------

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
_PHONE = re.compile(r"(?:\+?\d[\s-]?){9,}")
_TITLE = re.compile(r"\b(?:Dr|Dra|Sr|Sra|Enf)\.?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]", re.U)


def _looks_personal(field):
    if not field["field_kind"].startswith("plan:") or field["field_kind"] not in (
            "plan:individual_note", "plan:free_guidance"):
        return False
    text = field["source_text"]
    if _EMAIL.search(text) or _PHONE.search(text) or _TITLE.search(text):
        return True
    low = text.casefold()
    return any(re.search(r"\b" + re.escape(p.casefold()) + r"\b", low) for p in field["personal"])


def _numbers_ok(source, text):
    return plans._numbers(source) == plans._numbers(text) and plans._units(source) == plans._units(text)


def _confirm_reason(field, conf):
    fk = field["field_kind"]
    if conf.get("supplement_doses") and (fk.startswith("supplement:") and not fk.endswith(":name")
                                         or fk == "plan:supplement_label"):
        return "dose"
    if conf.get("plan_notes") and fk in ("plan:individual_note", "plan:free_guidance"):
        return "plan_note"
    if conf.get("recipes") and fk.startswith("recipe:"):
        return "recipe"
    return None


# ---------- writing ----------

def _write(c, field, language, text, actor_id, approve):
    text = text.strip()
    store.submit(c, entity_kind=field["entity_kind"], entity_id=field["entity_id"],
                 field_path=field["field_path"], source_text=field["source_text"],
                 translated_text=text, actor_id=actor_id, language=language)
    if approve:
        store.approve(c, entity_kind=field["entity_kind"], entity_id=field["entity_id"],
                      field_path=field["field_path"], source_text=field["source_text"],
                      reviewer_id=actor_id, language=language,
                      expected_candidate_hash=_hash(text))
        c.execute("""DELETE FROM v2_i18n_auto_flags WHERE entity_kind=? AND entity_id=?
                     AND field_path=? AND language=?""",
                  (field["entity_kind"], field["entity_id"], field["field_path"], language))


def _flag(c, field, language, reason, detail="", candidate=""):
    c.execute("""INSERT INTO v2_i18n_auto_flags(entity_kind,entity_id,field_path,language,
        source_hash,reason,detail,candidate,created_at) VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(entity_kind,entity_id,field_path,language) DO UPDATE SET
        source_hash=excluded.source_hash,reason=excluded.reason,detail=excluded.detail,
        candidate=excluded.candidate,created_at=excluded.created_at""",
              (field["entity_kind"], field["entity_id"], field["field_path"], language,
               _hash(field["source_text"]), reason, detail[:300], candidate[:10000], _now()))


# ---------- Claude ----------

_SYSTEM = (
    "You translate the display text of a sports-nutrition app from European Portuguese (pt-PT) "
    "into {target}. Texts are food names, dish and recipe names, recipe steps and ingredients, "
    "supplement instructions, notification messages and lines of meal plans.\n"
    "Rules: keep every number, unit (g, mg, ml, kcal, %, kg), brand name and emoji exactly as "
    "written; translate naturally and briefly, as a nutritionist would write for a player; never "
    "add, remove or explain information; always use the house glossary when a term appears; "
    "keep capitalisation style. Each text comes with \"where\" (the kind of field) and usually "
    "\"context\" (the recipe, dish, supplement or plan it belongs to): texts of the same context "
    "belong together, so keep their terminology consistent. Use the vocabulary of Spain for "
    "Spanish and of the UK for English (e.g. batata = patata/potato, batata-doce = boniato/sweet "
    "potato). If the Portuguese has an obvious typo, translate what was meant and mention the "
    "typo in \"doubt\". If a text is ambiguous or you are not sure of its meaning, still give "
    "your best translation and explain the doubt in \"doubt\", ALWAYS written in European "
    "Portuguese (pt-PT), max 14 words; otherwise \"doubt\" is null.\n"
    "Answer ONLY with a JSON array, one object per input: {{\"i\": <index>, \"text\": "
    "\"<translation>\", \"doubt\": null or \"<reason>\"}}."
)


def _call_claude(items, language, terms):
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not key:
        raise RuntimeError("translation_key_missing")
    payload = {"glossary": terms, "texts": items}
    body = json.dumps({
        "model": model(), "max_tokens": 8000,
        "system": _SYSTEM.format(target=SUPPORTED[language]),
        "messages": [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
    }).encode("utf-8")
    req = urllib.request.Request(API_URL, data=body, method="POST", headers={
        "x-api-key": key, "anthropic-version": "2023-06-01",
        "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        code = {401: "translation_key_invalid", 402: "translation_credits",
                429: "translation_rate_limited"}.get(e.code, "translation_api_error")
        if e.code == 400:
            try:
                msg = json.loads(e.read().decode("utf-8")).get("error", {}).get("message", "")
            except Exception:
                msg = ""
            if "credit" in msg.lower():
                code = "translation_credits"
        raise RuntimeError(code) from None
    except (urllib.error.URLError, TimeoutError):
        raise RuntimeError("translation_api_unreachable") from None
    text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end < start:
        raise RuntimeError("translation_bad_answer")
    try:
        answer = json.loads(text[start:end + 1])
    except ValueError:
        raise RuntimeError("translation_bad_answer") from None
    out = {}
    for a in answer if isinstance(answer, list) else []:
        if isinstance(a, dict) and isinstance(a.get("i"), int) and isinstance(a.get("text"), str):
            doubt = a.get("doubt")
            out[a["i"]] = (a["text"].strip(), doubt.strip() if isinstance(doubt, str) and doubt.strip() else "")
    return out


# The caller can be replaced in tests.
translate_batch = _call_claude


_REVIEW_SYSTEM = (
    "You review existing translations of a sports-nutrition app from European Portuguese (pt-PT) "
    "into {target}. Each item has the Portuguese (\"pt\"), the current translation (\"current\"), "
    "the kind of field (\"where\") and often its \"context\" (recipe, dish, supplement or plan).\n"
    "Report ONLY real problems: wrong meaning, wrong food or cut (e.g. batata-doce vs batata), "
    "missing or added information, numbers or units that differ, unnatural wording a native "
    "speaker would not use, wrong regional vocabulary ({target}), inconsistency with the house "
    "glossary or with other items of the same context. Do not report matters of taste. "
    "Also report obvious typos in the Portuguese itself.\n"
    "Answer ONLY with a JSON array (empty if all is fine). For each problem: {{\"i\": <index>, "
    "\"text\": \"<better translation, or null if the translation is fine>\", \"why\": \"<reason "
    "in pt-PT, max 14 words>\", \"pt_fix\": \"<the Portuguese with the typo corrected, or null>\"}}. "
    "Keep every number, unit, brand and emoji exactly."
)


def _call_review(items, language, terms):
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not key:
        raise RuntimeError("translation_key_missing")
    body = json.dumps({
        "model": model(), "max_tokens": 8000,
        "system": _REVIEW_SYSTEM.format(target=SUPPORTED[language]),
        "messages": [{"role": "user", "content": json.dumps({"glossary": terms, "items": items},
                                                             ensure_ascii=False)}],
    }).encode("utf-8")
    req = urllib.request.Request(API_URL, data=body, method="POST", headers={
        "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError({401: "translation_key_invalid", 402: "translation_credits",
                            429: "translation_rate_limited"}.get(e.code, "translation_api_error")) from None
    except (urllib.error.URLError, TimeoutError):
        raise RuntimeError("translation_api_unreachable") from None
    text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end < start:
        raise RuntimeError("translation_bad_answer")
    try:
        answer = json.loads(text[start:end + 1])
    except ValueError:
        raise RuntimeError("translation_bad_answer") from None
    out = {}
    for a in answer if isinstance(answer, list) else []:
        if not isinstance(a, dict) or not isinstance(a.get("i"), int):
            continue
        clean = lambda v: v.strip() if isinstance(v, str) and v.strip() else ""
        out[a["i"]] = (clean(a.get("text")), clean(a.get("why")), clean(a.get("pt_fix")))
    return out


review_batch = _call_review


def _ask(call, items, language, terms):
    """Pede um lote; se a resposta vier incompleta ou ilegível, divide-o e tenta de novo.
    Um bocado pequeno que continue a falhar fica sem resposta (e não faz parar o resto)."""
    try:
        return call(items, language, terms)
    except RuntimeError as e:
        if str(e) != "translation_bad_answer":
            raise
        if len(items) <= 3:
            return {}
    half = len(items) // 2
    out = {}
    for part in (items[:half], items[half:]):
        local = [dict(x, i=n) for n, x in enumerate(part)]
        got = _ask(call, local, language, terms)
        for n, x in enumerate(part):
            if n in got:
                out[x["i"]] = got[n]
    return out


def review(c, language, actor_id, job_id=None):
    """Revê as traduções aprovadas de uma língua; o que tiver problemas vai para «Para confirmar»
    com uma sugestão. A tradução atual continua visível até alguém confirmar."""
    if language not in SUPPORTED:
        raise ValueError("invalid_translation_language")
    rows, flags = _rows(c, language), _flags(c, language)
    todo = []
    for f in fields(c):
        key = (f["entity_kind"], f["entity_id"], f["field_path"])
        row = rows.get(key)
        if (row is None or row["status"] != "approved" or row["source_hash"] != _hash(f["source_text"])
                or key in flags or _looks_personal(f)):
            continue
        f = dict(f, current=row["translated_text"])
        todo.append(f)
    job_id = job_id or secrets.token_hex(8)
    c.execute("""INSERT INTO v2_i18n_auto_jobs(id,language,state,total,done,translated,flagged,
        error,started_at,finished_at,actor) VALUES(?,?,'running',?,0,0,0,'',?,NULL,?)""",
              (job_id, language + ":review", len(todo), _now(), actor_id))
    c.commit()
    terms = [{"pt": g["source_text"], language: g["translations"].get(language, "")}
             for g in glossary(c) if g["translations"].get(language)]
    done = flagged = 0
    state, error = "done", ""
    try:
        for chunk in _batches(todo):
            items = []
            for i, f in enumerate(chunk):
                item = {"i": i, "pt": f["source_text"], "current": f["current"], "where": f["label"]}
                if f.get("context"):
                    item["context"] = f["context"]
                items.append(item)
            answer = _ask(review_batch, items, language, terms)
            for i, f in enumerate(chunk):
                got = answer.get(i)
                if not got:
                    continue
                text, why, pt_fix = got
                better = text and text != f["current"] and _numbers_ok(f["source_text"], text)
                if better:
                    detail = why + (" · Gralha no português: «" + pt_fix + "»" if pt_fix else "")
                    _flag(c, f, language, "review", detail, text)
                    flagged += 1
                elif pt_fix and pt_fix != f["source_text"]:
                    _flag(c, f, language, "source_typo", pt_fix, f["current"])
                    flagged += 1
            done += len(chunk)
            c.execute("UPDATE v2_i18n_auto_jobs SET done=?,flagged=? WHERE id=?", (done, flagged, job_id))
            c.commit()
    except Exception as e:
        try:
            c.rollback()
        except Exception:
            pass
        state, error = "failed", (str(e) if str(e).startswith("translation_") else "translation_failed")
    c.execute("UPDATE v2_i18n_auto_jobs SET state=?,error=?,finished_at=?,done=?,flagged=? WHERE id=?",
              (state, error, _now(), done, flagged, job_id))
    c.commit()
    return {"id": job_id, "state": state, "error": error, "total": len(todo), "done": done,
            "flagged": flagged}


def texts(c, actor, language, area="", query="", page=1, size=40):
    """Lista de textos de uma língua para procurar e corrigir (vista «Textos»)."""
    admin._admin(c, actor)
    if language not in SUPPORTED:
        raise ValueError("invalid_translation_language")
    labels = dict(AREAS)
    if area and area not in labels:
        raise ValueError("invalid_translation_area")
    page = max(1, int(page or 1))
    size = min(100, max(10, int(size or 40)))
    rows, flags = _rows(c, language), _flags(c, language)
    needle = (query or "").strip().lower()
    counts, items = {}, []
    for f in fields(c):
        counts[f["area"]] = counts.get(f["area"], 0) + 1
        if area and f["area"] != area:
            continue
        key = (f["entity_kind"], f["entity_id"], f["field_path"])
        h = _hash(f["source_text"])
        row = rows.get(key)
        current = row is not None and row["source_hash"] == h
        text = row["translated_text"] if current else ""
        state = "approved" if current and row["status"] == "approved" else "missing"
        flag = flags.get(key)
        if flag and flag["source_hash"] == h:
            state = "flagged"
        if needle and needle not in f["source_text"].lower() and needle not in text.lower() \
                and needle not in (f.get("context") or "").lower():
            continue
        items.append({"entity_kind": f["entity_kind"], "entity_id": f["entity_id"],
                      "field_path": f["field_path"], "label": f["label"],
                      "context": f.get("context") or "", "source_text": f["source_text"],
                      "source_hash": h, "text": text, "state": state})
    total = len(items)
    start = (page - 1) * size
    return {"language": language, "area": area, "query": query or "", "page": page,
            "page_size": size, "total": total, "items": items[start:start + size],
            "areas": [{"kind": k, "label": labels[k], "total": counts.get(k, 0)}
                      for k, _ in AREAS if counts.get(k)]}


def dismiss(c, actor, body):
    """«Manter»: fecha uma sugestão da revisão sem mudar a tradução atual."""
    admin._admin(c, actor)
    need = {"entity_kind", "entity_id", "field_path", "language"}
    if not isinstance(body, dict) or set(body) != need or any(not isinstance(body[k], str) for k in need):
        raise ValueError("invalid_translation_field")
    cur = c.execute("""DELETE FROM v2_i18n_auto_flags WHERE entity_kind=? AND entity_id=? AND field_path=?
        AND language=? AND reason IN ('review','source_typo')""",
                    (body["entity_kind"], body["entity_id"], body["field_path"], body["language"]))
    if not cur.rowcount:
        raise LookupError("translation_flag_not_found")
    return {"status": "kept"}


# ---------- jobs ----------

_lock = threading.Lock()


def last_job(c, language):
    r = c.execute("""SELECT id,language,state,total,done,translated,flagged,error,started_at,finished_at
        FROM v2_i18n_auto_jobs WHERE language=? ORDER BY started_at DESC LIMIT 1""", (language,)).fetchone()
    return dict(r) if r else None


def targets(c, language):
    rows, flags = _rows(c, language), _flags(c, language)
    out = []
    for f in fields(c):
        key = (f["entity_kind"], f["entity_id"], f["field_path"])
        st = _state(f, rows.get(key))
        if st not in ("missing", "outdated"):
            continue
        flag = flags.get(key)
        if flag and flag["source_hash"] == _hash(f["source_text"]):
            continue  # already waiting for a person
        out.append(f)
    return out


def _batches(items, size=None):
    """Lotes de até `size` textos sem partir uma entidade (receita, prato, plano) entre lotes,
    a não ser que ela sozinha seja maior do que um lote."""
    size = size or BATCH
    groups, order = {}, []
    for f in items:
        key = (f["entity_kind"], f["entity_id"])
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(f)
    out, cur = [], []
    for key in order:
        g = groups[key]
        if len(g) > size:
            if cur:
                out.append(cur)
                cur = []
            out.extend(g[i:i + size] for i in range(0, len(g), size))
            continue
        if len(cur) + len(g) > size:
            out.append(cur)
            cur = []
        cur.extend(g)
    if cur:
        out.append(cur)
    return out


def run(c, language, actor_id, job_id=None):
    """Translate everything missing/outdated in one language. Commits per batch."""
    conf = settings(c)
    if language not in conf["languages"]:
        raise ValueError("translation_language_inactive")
    todo = targets(c, language)
    job_id = job_id or secrets.token_hex(8)
    c.execute("""INSERT INTO v2_i18n_auto_jobs(id,language,state,total,done,translated,flagged,
        error,started_at,finished_at,actor) VALUES(?,?,'running',?,0,0,0,'',?,NULL,?)""",
              (job_id, language, len(todo), _now(), actor_id))
    c.commit()
    done = translated = flagged = 0
    error = ""
    try:
        # 1) Memory: the same Portuguese already approved somewhere in this language.
        memory = {}
        for r in c.execute("""SELECT t.translated_text,t.source_hash,t.entity_kind,t.entity_id,t.field_path
                FROM v2_content_translations t WHERE t.language=? AND t.status='approved'""",
                           (language,)).fetchall():
            memory.setdefault(r["source_hash"], r["translated_text"])
        terms = [{"pt": g["source_text"], language: g["translations"].get(language, "")}
                 for g in glossary(c) if g["translations"].get(language)]
        exact = {t["pt"].casefold(): t[language] for t in terms}
        reference = _rows(c, "en") if language != "en" else {}
        send = []
        for f in todo:
            src = f["source_text"]
            known = memory.get(_hash(src)) or exact.get(src.strip().casefold())
            if _looks_personal(f):
                _flag(c, f, language, "personal", "Nota não enviada para tradução")
                flagged += 1
            elif known and _numbers_ok(src, known):
                reason = _confirm_reason(f, conf["confirm"])
                if reason:
                    _write(c, f, language, known, MEMORY_ACTOR, False)
                    _flag(c, f, language, reason, "", known)
                    flagged += 1
                else:
                    _write(c, f, language, known, MEMORY_ACTOR, True)
                    translated += 1
            else:
                send.append(f)
                continue
            done += 1
        c.execute("UPDATE v2_i18n_auto_jobs SET done=?,translated=?,flagged=? WHERE id=?",
                  (done, translated, flagged, job_id))
        c.commit()
        # 2) Claude, in batches that keep each recipe/dish/plan together.
        for chunk in _batches(send):
            items = []
            for i, f in enumerate(chunk):
                item = {"i": i, "pt": f["source_text"], "where": f["label"]}
                if f.get("context"):
                    item["context"] = f["context"]
                ref = reference.get((f["entity_kind"], f["entity_id"], f["field_path"]))
                if ref is not None and ref["status"] == "approved" and ref["source_hash"] == _hash(f["source_text"]):
                    item["en"] = ref["translated_text"]
                items.append(item)
            answer = _ask(translate_batch, items, language, terms)
            for i, f in enumerate(chunk):
                got = answer.get(i)
                if not got or not got[0]:
                    _flag(c, f, language, "error", "Sem resposta da tradução")
                    flagged += 1
                    continue
                text, doubt = got
                if not _numbers_ok(f["source_text"], text):
                    _write(c, f, language, text, AUTO_ACTOR, False)
                    _flag(c, f, language, "numbers", "", text)
                    flagged += 1
                elif doubt:
                    _write(c, f, language, text, AUTO_ACTOR, False)
                    _flag(c, f, language, "doubt", doubt, text)
                    flagged += 1
                else:
                    reason = _confirm_reason(f, conf["confirm"])
                    _write(c, f, language, text, AUTO_ACTOR, not reason)
                    if reason:
                        _flag(c, f, language, reason, "", text)
                        flagged += 1
                    else:
                        translated += 1
            done += len(chunk)
            c.execute("UPDATE v2_i18n_auto_jobs SET done=?,translated=?,flagged=? WHERE id=?",
                      (done, translated, flagged, job_id))
            c.commit()
        state = "done"
    except Exception as e:  # recorded for the page; nothing half-written survives a batch
        try:
            c.rollback()
        except Exception:
            pass
        state, error = "failed", (str(e) if str(e).startswith("translation_") else "translation_failed")
    c.execute("UPDATE v2_i18n_auto_jobs SET state=?,error=?,finished_at=?,done=?,translated=?,flagged=? WHERE id=?",
              (state, error, _now(), done, translated, flagged, job_id))
    c.commit()
    return {"id": job_id, "state": state, "error": error, "total": len(todo),
            "done": done, "translated": translated, "flagged": flagged}


_connect = None
_watcher = None


def start(connect, language, actor_id, task=None):
    """Start a background run (translate, or review); only one at a time."""
    task = task or run
    if not key_configured():
        raise ValueError("translation_key_missing")
    if not _lock.acquire(blocking=False):
        raise ValueError("translation_already_running")
    job_id = secrets.token_hex(8)

    def work():
        conn = None
        try:
            conn = connect()
            initialize(conn)
            conn.commit()
            task(conn, language, actor_id, job_id)
        except Exception:
            pass
        finally:
            try:
                conn and conn.close()
            except Exception:
                pass
            _lock.release()

    threading.Thread(target=work, name="i18n-auto", daemon=True).start()
    return {"id": job_id, "state": "running"}


def ensure_watcher(connect):
    """Every 15 min, translate what is new for each active language (auto on, key set)."""
    global _connect, _watcher
    _connect = connect
    if _watcher is not None or connect is None:
        return

    def loop():
        global _last_check
        time.sleep(60)  # primeira verificação pouco depois de arrancar
        while True:
            if not key_configured() or not _lock.acquire(blocking=False):
                time.sleep(WATCH_EVERY)
                continue
            conn = None
            try:
                conn = _connect()
                initialize(conn)
                conn.commit()
                conf = settings(conn)
                if conf["auto"]:
                    for language in conf["languages"]:
                        if targets(conn, language):
                            run(conn, language, AUTO_ACTOR)
                    _last_check = int(time.time())
            except Exception:
                pass
            finally:
                try:
                    conn and conn.close()
                except Exception:
                    pass
                _lock.release()
            time.sleep(WATCH_EVERY)

    _watcher = threading.Thread(target=loop, name="i18n-auto-watch", daemon=True)
    _watcher.start()


# ---------- people confirming ----------

def _find(c, key):
    for f in fields(c):
        if (f["entity_kind"], f["entity_id"], f["field_path"]) == key:
            return f
    raise LookupError("content_not_found")


def confirm(c, actor, body):
    actor_id = admin._admin(c, actor)
    need = {"entity_kind", "entity_id", "field_path", "language", "expected_source_hash", "translated_text"}
    if not isinstance(body, dict) or set(body) != need or any(not isinstance(body[k], str) for k in need):
        raise ValueError("invalid_translation_field")
    language = body["language"]
    if language not in SUPPORTED:
        raise ValueError("invalid_translation_language")
    f = _find(c, (body["entity_kind"], body["entity_id"], body["field_path"]))
    if body["expected_source_hash"] != _hash(f["source_text"]):
        raise ValueError("translation_source_changed")
    text = body["translated_text"].strip()
    if not 1 <= len(text) <= 10000:
        raise ValueError("invalid_translation_text")
    if not _numbers_ok(f["source_text"], text):
        raise ValueError("translation_numbers_changed")
    _write(c, f, language, text, actor_id, True)
    return {"status": "approved"}


def confirm_low_risk(c, actor, body):
    actor_id = admin._admin(c, actor)
    if not isinstance(body, dict) or set(body) != {"language"} or body["language"] not in SUPPORTED:
        raise ValueError("invalid_translation_language")
    language = body["language"]
    by_key = {(f["entity_kind"], f["entity_id"], f["field_path"]): f for f in fields(c)}
    count = 0
    for flag in list(_flags(c, language).values()):
        key = (flag["entity_kind"], flag["entity_id"], flag["field_path"])
        f = by_key.get(key)
        if (not f or flag["reason"] not in LOW_RISK or not flag["candidate"]
                or flag["source_hash"] != _hash(f["source_text"])
                or not _numbers_ok(f["source_text"], flag["candidate"])):
            continue
        _write(c, f, language, flag["candidate"], actor_id, True)
        count += 1
    return {"approved": count}

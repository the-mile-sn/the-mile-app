"""Equipas · Encomendas (31/12/2026): assunto e texto do email para o catering.

O backoffice não envia nada: abre um email novo na aplicação de cada nutricionista, já preenchido.
"""
from datetime import date

import team_orders_v2 as orders

WEEK = ("segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo")
MONTH = ("janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro")


def long_day(iso):
    d = date.fromisoformat(iso)
    return "%s, %d %s %d" % (WEEK[d.weekday()], d.day, MONTH[d.month - 1], d.year)


def short_day(iso):
    d = date.fromisoformat(iso)
    return "%02d/%02d/%d" % (d.day, d.month, d.year)


def data(c, team_id, form_id):
    """Tudo o que o email mostra, a partir da mesma vista do backoffice."""
    v = orders.view(c, team_id, form_id)
    team = c.execute("SELECT club,name FROM v2_report_teams WHERE id=?", (team_id,)).fetchone()
    same = [r for r in c.execute("SELECT id,club FROM v2_report_teams").fetchall() if orders.fold(r["club"]) == orders.fold(team["club"])]
    rows = v["rows"]
    meals = [m for m in v["form"]["meals"] if any(r["choices"].get(m["id"]) for r in rows)]
    return {"form": v["form"], "rows": rows, "meals": meals,
            "team": team["club"] + " · " + team["name"], "short": team["club"] if len(same) < 2 else team["club"] + " " + team["name"]}


def _count(d, meal, option=None):
    return sum(1 for r in d["rows"] if r["choices"].get(meal["id"]) and (option is None or r["choices"][meal["id"]] == option["id"]))


def subject(d):
    return "Encomenda %s - %s" % (d["short"], short_day(d["form"]["deliver_on"]))


def body(d):
    f = d["form"]
    out = ["Olá,", "", "Segue a encomenda de refeições de %s." % d["team"], "",
           "Entrega: %s, %s" % (long_day(f["deliver_on"]), f["deliver_time"])]
    if f["place"]:
        out.append("Local: " + f["place"])
    for m in d["meals"]:
        out += ["", m["name"]]
        out += ["- %s: %d" % (o["name"], _count(d, m, o)) for o in m["options"] if _count(d, m, o)]
        out.append("Total: %d" % _count(d, m))
    notes = [r for r in d["rows"] if r["note"]]
    if notes:
        out += ["", "Notas para a cozinha"]
        out += ["- %s (%s): %s" % (r["name"], r["division"], r["note"]) for r in notes]
    out += ["", "Obrigado"]
    return "\n".join(out)


def draft(d):
    if not d["meals"]:
        raise ValueError("empty_order")
    return {"subject": subject(d), "body": body(d)}

"""Equipas · Encomendas (31/12/2026): PDF como ficheiro e rascunho de email para o catering.

* ``pdf`` repete o relatório que o backoffice mostra (resumo por prato e, depois, pessoa a pessoa).
* ``draft`` devolve o assunto, o texto e o nome do anexo.
* ``eml`` junta tudo num rascunho por enviar, que abre na aplicação de email de cada nutricionista.
  Nada é enviado por nós: quem envia é a pessoa, da sua própria conta.
"""
import io
import re
import unicodedata
import html
from datetime import date
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from pathlib import Path

from PIL import Image, ImageOps
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

import team_orders_v2 as orders

FONTS = Path(__file__).resolve().parent / "static" / "fonts"
R, B = "TmOrder", "TmOrder-Bold"
pdfmetrics.registerFont(TTFont(R, str(FONTS / "InterTight-Regular.ttf")))
pdfmetrics.registerFont(TTFont(B, str(FONTS / "InterTight-Bold.ttf")))
WEEK = ("segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo")
MONTH = ("janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro")
INK, MUTED, LINE = HexColor("#1e1e20"), HexColor("#5c5c60"), HexColor("#d4d4d8")
W, H = A4
X0, X1, TOP, FLOOR = 36, W - 36, H - 33, 46


def long_day(iso):
    d = date.fromisoformat(iso)
    return "%s, %d %s %d" % (WEEK[d.weekday()], d.day, MONTH[d.month - 1], d.year)


def short_day(iso):
    d = date.fromisoformat(iso)
    return "%02d/%02d/%d" % (d.day, d.month, d.year)


def data(c, team_id, form_id):
    """Tudo o que o PDF e o email mostram, a partir da mesma vista do backoffice."""
    v = orders.view(c, team_id, form_id)
    team = c.execute("SELECT club,name FROM v2_report_teams WHERE id=?", (team_id,)).fetchone()
    same = [r for r in c.execute("SELECT id,club FROM v2_report_teams").fetchall() if orders.fold(r["club"]) == orders.fold(team["club"])]
    used, rows = {r["division"] for r in v["rows"]}, v["rows"]
    known = [d["name"] for d in orders.divisions(c, team_id)]
    divs = [d for d in known if d in used] + sorted(d for d in used if d not in known and d != "Extras") + (["Extras"] if "Extras" in used and "Extras" not in known else [])
    meals = [m for m in v["form"]["meals"] if any(r["choices"].get(m["id"]) for r in rows)]
    return {"form": v["form"], "rows": rows, "divs": divs, "meals": meals,
            "team": team["club"] + " · " + team["name"], "short": team["club"] if len(same) < 2 else team["club"] + " " + team["name"]}


def _count(d, meal, option=None, division=None):
    return sum(1 for r in d["rows"] if r["choices"].get(meal["id"]) and (option is None or r["choices"][meal["id"]] == option["id"])
               and (division is None or r["division"] == division))


def _plural(meal, n):
    w = meal["name"].lower()
    return "%d %s" % (n, w if n == 1 or " " in w else w + "s" if re.search(r"[aeiouáéãõkt]$", w) else w + "es" if re.search(r"[rz]$", w) else w)


# ---------- PDF ----------
def _wrap(text, font, size, width):
    out = []
    for word in str(text).split():
        while pdfmetrics.stringWidth(word, font, size) > width and len(word) > 1:
            cut = len(word) - 1
            while cut > 1 and pdfmetrics.stringWidth(word[:cut], font, size) > width:
                cut -= 1
            out.append(word[:cut])
            word = word[cut:]
        if out and pdfmetrics.stringWidth(out[-1] + " " + word, font, size) <= width:
            out[-1] += " " + word
        else:
            out.append(word)
    return out or [""]


def _cover(raw, ratio):
    try:
        with Image.open(io.BytesIO(raw)) as im:
            im = ImageOps.exif_transpose(im).convert("RGBA")
            flat = Image.new("RGB", im.size, "white")
            flat.paste(im, mask=im.getchannel("A"))
            out = io.BytesIO()
            ImageOps.fit(flat, (360, max(1, round(360 / ratio))), Image.Resampling.LANCZOS).save(out, format="JPEG", quality=82)
            return ImageReader(io.BytesIO(out.getvalue()))
    except Exception:
        return None


class _Sheet:
    def __init__(self, out, footer, title):
        self.c, self.footer, self.page, self.y = canvas.Canvas(out, pagesize=A4), footer, 1, TOP
        self.c.setTitle(title)
        self.c.setAuthor("The Mile")
        self.marks = []

    def text(self, x, y, value, font=R, size=9.75, color=INK, align="l"):
        self.c.setFont(font, size)
        self.c.setFillColor(color)
        {"l": self.c.drawString, "c": self.c.drawCentredString, "r": self.c.drawRightString}[align](x, y, value)

    def rule(self, y, weight=.75, color=LINE):
        self.c.setStrokeColor(color)
        self.c.setLineWidth(weight)
        self.c.line(X0, y, X1, y)

    def foot(self, total):
        self.text(X0, 24, self.footer, size=9, color=MUTED)
        self.text(X1, 24, "%d de %s" % (self.page, total), size=9, color=MUTED, align="r")

    def next(self, total):
        self.foot(total)
        self.c.showPage()
        self.page += 1
        self.y = TOP


def pdf(d, photo):
    """``photo(option)`` devolve os bytes da fotografia ou ``None``."""
    pictures = {}

    def draw(total):
        out = io.BytesIO()
        s = _Sheet(out, d["team"] + " · Nutrição · " + d["form"]["title"], subject(d))
        _summary(s, d, photo, pictures, total)
        s.next(total)
        _people(s, d, total)
        s.foot(total)
        s.c.save()
        return out.getvalue(), s.page
    _, total = draw("1")
    return draw(str(total))[0]


def _summary(s, d, photo, pictures, total):
    f = d["form"]
    left = _wrap(d["team"] + " · " + f["title"], R, 11.25, 300)
    right = _wrap(f["place"], R, 11.25, 190) if f["place"] else []
    s.text(X0, s.y - 20, "Encomenda de refeições", B, 22)
    s.text(X1, s.y - 12, "Entrega " + short_day(f["deliver_on"]) + ", " + f["deliver_time"], B, 11.25, align="r")
    for i, t in enumerate(left):
        s.text(X0, s.y - 38 - i * 15, t, size=11.25)
    for i, t in enumerate(right):
        s.text(X1, s.y - 28 - i * 15, t, size=11.25, align="r")
    s.y -= 38 + max(len(left), len(right)) * 15
    for m in d["meals"]:
        opts, c0, ct = m["options"], .19 * (X1 - X0), .09 * (X1 - X0)
        cw = (X1 - X0 - c0 - ct) / len(opts)
        size = 9 if len(opts) < 6 else 7.5 if len(opts) < 8 else 6.5
        heads = [_wrap(o["name"], B, size, cw - 9) for o in opts]
        for h in heads:
            if len(h) > 6:
                del h[6:]
                h[5] = h[5].rstrip(" ,.;") + "…"
        rows = [(n, _wrap(n, R, 9.75, c0 - 9)) for n in d["divs"] if _count(d, m, division=n)]
        hh = 48 + max(len(h) for h in heads) * size * 1.2
        need = 24 + hh + sum(6 + 13 * len(x[1]) for x in rows) + 26
        if s.y - need < FLOOR:
            s.next(total)
        s.text(X0, s.y - 14, _plural(m, _count(d, m)), B, 12.75)
        y = s.y - 24
        for i, (o, h) in enumerate(zip(opts, heads)):
            x = X0 + c0 + i * cw
            if o["id"] not in pictures:
                raw = photo(o)
                pictures[o["id"]] = _cover(raw, (cw - 9) / 43.5) if raw else None
            path = s.c.beginPath()
            path.roundRect(x + 4.5, y - 43.5, cw - 9, 43.5, 6)
            s.c.saveState()
            s.c.clipPath(path, stroke=0)
            s.c.setFillColor(HexColor("#ededef"))
            s.c.rect(x, y - 43.5, cw, 43.5, stroke=0, fill=1)
            if pictures[o["id"]]:
                s.c.drawImage(pictures[o["id"]], x + 4.5, y - 43.5, cw - 9, 43.5)
            s.c.restoreState()
            for k, t in enumerate(h):
                s.text(x + cw / 2, y - 43.5 - (k + 1) * size * 1.2 - 1, t, B, size, align="c")
        y -= hh + 4
        s.text(X1 - ct / 2, y + 6, "Total", B, 9, align="c")
        for name, lines in rows:
            s.rule(y)
            for k, t in enumerate(lines):
                s.text(X0 + 4.5, y - 13 - k * 13, t)
            for i, o in enumerate(opts):
                n = _count(d, m, o, name)
                if n:
                    s.text(X0 + c0 + (i + .5) * cw, y - 13, str(n), align="c")
            s.text(X1 - ct / 2, y - 13, str(_count(d, m, division=name)), B, align="c")
            y -= 6 + 13 * len(lines)
        s.rule(y, 1.5, INK)
        s.text(X0 + 4.5, y - 17, "Total", B, 12)
        for i, o in enumerate(opts):
            s.text(X0 + c0 + (i + .5) * cw, y - 17, str(_count(d, m, o)), B, 12, align="c")
        s.text(X1 - ct / 2, y - 17, str(_count(d, m)), B, 12, align="c")
        s.y = y - 38
    notes = [r for r in d["rows"] if r["note"]]
    if notes:
        lines = [(i == 0, t) for r in notes for i, t in enumerate(_wrap("%s (%s): %s" % (r["name"], r["division"], r["note"]), R, 10.5, X1 - X0 - 24))]
        while lines:
            room = int((s.y - FLOOR - 36) // 14)
            if room < min(3, len(lines)):
                s.next(total)
                continue
            part, lines = lines[:room], lines[room:]
            box = 30 + 14 * len(part)
            s.c.setStrokeColor(INK)
            s.c.setLineWidth(1.5)
            s.c.roundRect(X0 + 1, s.y - box, X1 - X0 - 2, box, 7.5, stroke=1, fill=0)
            s.text(X0 + 12, s.y - 17, "Atenção na cozinha", B, 10.5)
            for k, (_, t) in enumerate(part):
                s.text(X0 + 12, s.y - 32 - k * 14, t, size=10.5)
            s.y -= box + 10
    draws = sum(1 for r in d["rows"] if r["source"] == "draw")
    if draws:
        if s.y - 16 < FLOOR:
            s.next(total)
        s.text(X0, s.y - 12, ("1 pedido extra é" if draws == 1 else "%d pedidos extra são" % draws) + " de quem não respondeu, com pratos escolhidos ao acaso.", color=MUTED)


def _people(s, d, total):
    meals, full = d["meals"], X1 - X0
    cols = [.04 * full, .22 * full] + [.56 * full / max(1, len(meals))] * len(meals) + [.18 * full]
    names = {m["id"]: {o["id"]: o["name"] for o in m["options"]} for m in meals}

    def lines(r):
        cells = [_wrap(r["name"], B, 9.75, cols[1] - 9)]
        cells += [_wrap(names[m["id"]].get(r["choices"].get(m["id"]), "—"), R, 9.75, w - 9) for m, w in zip(meals, cols[2:])]
        return cells + [_wrap(r["note"], B, 9.75, cols[-1] - 9)]

    def height(cells):
        return max(16.5, 5 + 12.5 * max(len(x) for x in cells))

    def head(name, more, counts):
        s.text(X0, s.y - 14, name + (" (continuação)" if more else ""), B, 12.75)
        if not more:
            x = X0 + pdfmetrics.stringWidth(name, B, 12.75) + 8
            s.text(x, s.y - 14, counts, color=MUTED)
        x = X0 + cols[0]
        for t, w in zip(["Nome"] + [m["name"] for m in meals] + ["Nota"], cols[1:]):
            s.text(x + 4.5, s.y - 32, _wrap(t, B, 9, w - 9)[0], B, 9, MUTED)
            x += w
        s.y -= 38

    for name in d["divs"]:
        people = sorted((r for r in d["rows"] if r["division"] == name), key=lambda r: (r["unnamed"], "" if r["unnamed"] else orders.fold(r["name"])))
        cells = [lines(r) for r in people]
        counts = " · ".join(_plural(m, _count(d, m, division=name)) for m in meals)
        need = 38 + sum(height(x) for x in cells)
        # A divisão fica inteira numa página; só se parte quando não cabe numa página só dela.
        if s.y < TOP and s.y - need < FLOOR:
            s.next(total)
        head(name, False, counts)
        for x in cells:
            h = height(x)
            if s.y - h < FLOOR:
                s.next(total)
                head(name, True, "")
            s.rule(s.y)
            s.c.setStrokeColor(INK)
            s.c.setLineWidth(1.1)
            s.c.roundRect(X0 + 4.5, s.y - 13.2, 9.75, 9.75, 2.2, stroke=1, fill=0)
            left = X0 + cols[0]
            for i, (t, w) in enumerate(zip(x, cols[1:])):
                for k, line in enumerate(t):
                    s.text(left + 4.5, s.y - 12 - k * 12.5, line, B if i in (0, len(x) - 1) else R)
                left += w
            s.y -= h
        s.y -= 15


# ---------- email ----------
def subject(d):
    return "Encomenda %s - %s" % (d["short"], short_day(d["form"]["deliver_on"]))


def filename(d):
    plain = unicodedata.normalize("NFD", d["short"]).encode("ascii", "ignore").decode()
    return "Encomenda_%s_%s.pdf" % (re.sub(r"\W+", "_", plain).strip("_") or "Equipa", d["form"]["deliver_on"])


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
    out += ["", "O PDF em anexo tem o nome de cada pessoa, por divisão." + (" Inclui notas para a cozinha." if any(r["note"] for r in d["rows"]) else ""), "", "Obrigado"]
    return "\n".join(out)


def draft(d):
    if not d["meals"]:
        raise ValueError("empty_order")
    return {"subject": subject(d), "body": body(d), "filename": filename(d)}


def eml(d, raw):
    """Rascunho por enviar. Só ASCII e linhas LF: é a forma que o Outlook clássico e o novo abrem com anexo."""
    info, mail = draft(d), EmailMessage()
    mail["X-Unsent"] = "1"
    mail["Subject"] = info["subject"]
    mail["Date"] = formatdate(localtime=False)
    mail["Message-ID"] = make_msgid(domain="themile.pt")
    mail.set_content("<html><body><div>" + "<br>\n".join(html.escape(x) for x in info["body"].split("\n")) + "</div></body></html>\n",
                     subtype="html", charset="utf-8", cte="quoted-printable")
    mail.add_attachment(raw, maintype="application", subtype="pdf", filename=info["filename"])
    return mail.as_bytes().replace(b"\r\n", b"\n")

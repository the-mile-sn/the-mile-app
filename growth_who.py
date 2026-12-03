"""Percentis e z-scores de crescimento pela referência OMS 2007 (5–19 anos).

Dados: ``who_growth_2007.json`` — parâmetros L, M e S por mês de idade, copiados das tabelas
«expanded» oficiais da OMS (IMC, altura e peso para a idade; peso só até aos 10 anos).

Regras (como as macros oficiais da OMS para 5–19 anos):
- idade em meses = dias / 30,4375, arredondada ao mês mais próximo para escolher a linha da tabela;
- z = ((x / M) ** L − 1) / (L × S);
- IMC e peso para a idade: acima de +3 ou abaixo de −3 DP o z é calculado com a distância entre
  as curvas de ±2 e ±3 DP (ajuste da OMS); a altura não leva ajuste.
Só o backoffice usa estes valores.
"""
import json
import math
import os
from datetime import date
from statistics import NormalDist

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "who_growth_2007.json")
_NORMAL = NormalDist()
INDICATORS = {
    # chave: (rótulo, unidade, campo de valor, com ajuste da OMS acima de ±3 DP)
    "bmi": ("IMC para a idade", "kg/m²", True),
    "hfa": ("Altura para a idade", "cm", False),
    "wfa": ("Peso para a idade", "kg", True),
}
CURVE_PERCENTILES = (3, 15, 50, 85, 97)
_TABLES = None


def _tables():
    global _TABLES
    if _TABLES is None:
        with open(_PATH, encoding="utf-8") as fh:
            raw = json.load(fh)["indicators"]
        _TABLES = {ind: {sex: {row[0]: tuple(row[1:]) for row in rows} for sex, rows in by_sex.items()}
                   for ind, by_sex in raw.items()}
    return _TABLES


def age_months(birth_date, on_date):
    """Idade exata em meses (decimal) entre duas datas AAAA-MM-DD."""
    if not birth_date or not on_date:
        return None
    days = (date.fromisoformat(on_date) - date.fromisoformat(birth_date)).days
    return days / 30.4375 if days >= 0 else None


def month_range(indicator, sex):
    rows = _tables()[indicator].get(sex)
    return (min(rows), max(rows)) if rows else None


def lms(indicator, sex, months):
    """(L, M, S) da linha da tabela para esta idade, ou None fora do intervalo da OMS."""
    if months is None or sex not in ("M", "F"):
        return None
    rows = _tables()[indicator][sex]
    return rows.get(int(math.floor(months + 0.5)))


def value_at(params, z):
    L, M, S = params
    return M * (1 + L * S * z) ** (1 / L) if L else M * math.exp(S * z)


def zscore(indicator, params, x):
    L, M, S = params
    z = ((x / M) ** L - 1) / (L * S) if L else math.log(x / M) / S
    if INDICATORS[indicator][2] and abs(z) > 3:
        sd3, sd2 = value_at(params, 3 if z > 0 else -3), value_at(params, 2 if z > 0 else -2)
        z = (3 + (x - sd3) / (sd3 - sd2)) if z > 0 else (-3 + (x - sd3) / (sd2 - sd3))
    return z


def classify(indicator, z):
    """Leitura da OMS para 5–19 anos."""
    if indicator == "bmi":
        if z > 2:
            return ("Obesidade (> +2 DP)", "high")
        if z > 1:
            return ("Excesso de peso (> +1 DP)", "watch")
        if z < -3:
            return ("Magreza acentuada (< −3 DP)", "high")
        if z < -2:
            return ("Magreza (< −2 DP)", "watch")
        return ("Dentro do esperado (−2 a +1 DP)", "ok")
    if indicator == "hfa":
        if z > 3:
            return ("Muito alto (> +3 DP)", "watch")
        if z < -3:
            return ("Baixa estatura acentuada (< −3 DP)", "high")
        if z < -2:
            return ("Baixa estatura (< −2 DP)", "watch")
        return ("Dentro do esperado (≥ −2 DP)", "ok")
    if z < -3:
        return ("Peso muito baixo (< −3 DP)", "high")
    if z < -2:
        return ("Peso baixo (< −2 DP)", "watch")
    if z > 2:
        return ("Peso elevado para a idade (> +2 DP): confirma com o IMC", "watch")
    return ("Dentro do esperado", "ok")


def reading(indicator, sex, months, x):
    """Percentil, z e leitura de um valor; None se a idade/sexo estiver fora da referência."""
    if x is None:
        return None
    params = lms(indicator, sex, months)
    if not params:
        return None
    z = zscore(indicator, params, float(x))
    label, level = classify(indicator, z)
    return {"value": round(float(x), 1), "z": round(z, 2), "percentile": round(_NORMAL.cdf(z) * 100, 1),
            "label": label, "level": level}


def curves(indicator, sex, start, end):
    """Curvas P3/P15/P50/P85/P97 mês a mês entre ``start`` e ``end`` (dentro do intervalo da OMS)."""
    rng = month_range(indicator, sex)
    if not rng:
        return []
    lo, hi = max(rng[0], int(math.floor(start))), min(rng[1], int(math.ceil(end)))
    rows = _tables()[indicator][sex]
    out = []
    for m in range(lo, hi + 1):
        params = rows[m]
        out.append({"month": m, **{"p%d" % p: round(value_at(params, _NORMAL.inv_cdf(p / 100)), 2)
                                   for p in CURVE_PERCENTILES}})
    return out


def for_person(sex, birth_date, assessments):
    """Crescimento de uma pessoa: leituras por avaliação e curvas para o gráfico.

    ``assessments``: lista de dicts com ``id``, ``assessed_on``, ``weight_kg``, ``height_cm`` e ``bmi``.
    Devolve None quando não há sexo/data de nascimento ou nenhuma avaliação dentro dos 5–19 anos.
    """
    if sex not in ("M", "F") or not birth_date:
        return None
    points = []
    for a in assessments:
        months = age_months(birth_date, a["assessed_on"])
        if months is None:
            continue
        entry = {"id": a["id"], "assessed_on": a["assessed_on"], "age_months": round(months, 2),
                 "bmi": reading("bmi", sex, months, a.get("bmi")),
                 "hfa": reading("hfa", sex, months, a.get("height_cm")),
                 "wfa": reading("wfa", sex, months, a.get("weight_kg"))}
        points.append(entry)
    inside = [p for p in points if p["bmi"] or p["hfa"] or p["wfa"]]
    if not inside:
        return None
    result = {"sex": sex, "points": points, "indicators": {}}
    for ind, (label, unit, _adj) in INDICATORS.items():
        with_value = [p for p in points if p[ind]]
        rng = month_range(ind, sex)
        if not with_value:
            result["indicators"][ind] = {"label": label, "unit": unit, "available": False,
                                         "range_months": list(rng), "curves": []}
            continue
        ages = [p["age_months"] for p in with_value]
        result["indicators"][ind] = {"label": label, "unit": unit, "available": True, "range_months": list(rng),
                                     "curves": curves(ind, sex, min(ages) - 12, max(ages) + 12)}
    return result

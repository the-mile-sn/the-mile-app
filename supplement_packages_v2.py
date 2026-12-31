"""Quantidade por embalagem dos suplementos da base geral (31/12/2026).

Três campos opcionais em ``v2_supplement_library``: tipo de embalagem, quantidade e unidade
(ex.: frasco · 100 · cáps.). Servem para saber o que encomendar, por cliente e por equipa.

``KNOWN`` são os tamanhos dos suplementos que já existiam, vistos na fotografia da biblioteca e
confirmados nos sites das marcas. Entram uma única vez, quando as colunas são criadas: a partir
daí manda o que estiver no backoffice, incluindo um campo que alguém tenha limpado.
"""
KINDS = ("embalagem", "saco", "frasco", "caixa", "tubo", "garrafa")
UNITS = ("g", "mg", "ml", "cáps.", "comp.", "saquetas", "gotas", "pastilhas", "un.")
WEIGHTS = ("g", "mg", "ml")  # as restantes contam-se à unidade

KNOWN = {
    # 6d Sports Nutrition
    "Beta-alanina (6d) Fase de carga": ("caixa", 90, "comp."),
    "Beta-alanina (6d) Fase de manutenção": ("caixa", 90, "comp."),
    "Cafeína, chiclete (6d)": ("caixa", 10, "un."),
    "Colagénio (6d)": ("frasco", 300, "g"),
    "Creatina (6d)": ("saco", 300, "g"),
    "Eletrólitos (6d)": ("caixa", 20, "saquetas"),
    "Multivitamínico (6d)": ("caixa", 90, "cáps."),
    "Ómega-3 (6d)": ("caixa", 90, "cáps."),
    "Proteína Whey - Baunilha (6d)": ("saco", 500, "g"),
    "Proteína Whey - Chocolate (6d)": ("saco", 500, "g"),
    "Proteína Whey - Morango (6d)": ("saco", 500, "g"),
    "Shot de nitrato (6d)": ("caixa", 6, "un."),
    "Vegan Whey - Baunilha (6d)": ("saco", 540, "g"),
    "Vitamina D (6d)": ("frasco", 190, "gotas"),
    # Healthspan Elite
    "Beta-alanina (Healthspan Elite) Fase de carga": ("embalagem", 250, "g"),
    "Beta-alanina (Healthspan Elite) Fase de manutenção": ("embalagem", 250, "g"),
    "Cálcio (Healthspan Elite)": ("caixa", 120, "comp."),
    "Magnésio (Healthspan Elite)": ("caixa", 120, "comp."),
    "Ómega-3 (Healthspan Elite)": ("caixa", 120, "cáps."),
    "Tart cherry (Healthspan Elite)": ("caixa", 24, "saquetas"),
    "Vitamina C (Healthspan Elite)": ("caixa", 120, "comp."),
    "Vitamina D (Healthspan Elite)": ("caixa", 120, "cáps."),
    "Zinc Defense (Healthspan Elite)": ("caixa", 45, "pastilhas"),
    "Zinco + Vitamina C (Healthspan Elite)": ("caixa", 180, "comp."),
    # Nutrition X
    "Beta-alanina (NutritionX) Fase de carga": ("saco", 400, "g"),
    "Beta-alanina (NutritionX) Fase de manutenção": ("saco", 400, "g"),
    "Creatina (NutritionX)": ("saco", 400, "g"),
    "Multivitamínico (NutritionX)": ("caixa", 120, "comp."),
    "Ómega-3 (NutritionX)": ("caixa", 120, "cáps."),
    "Probiótico (NutritionX)": ("caixa", 60, "cáps."),
    "Proteína Whey (NutritionX)": ("saco", 1800, "g"),
    "Shot de colagénio (NutritionX)": ("caixa", 12, "un."),
    "Vitamina D + K2 (NutritionX)": ("caixa", 120, "comp."),
    # Outras marcas
    "Colagénio (Kinetica)": ("frasco", 350, "g"),
    "Creatina (Kinetica)": ("frasco", 500, "g"),
    "Proteína Whey (Kinetica)": ("frasco", 1000, "g"),
    "Shot de colagénio (Kinetica)": ("caixa", 12, "un."),
    "Colagénio (Zumub)": ("frasco", 300, "g"),
    "Creatina (Zumub)": ("saco", 500, "g"),
    "Melatonina (Zumub)": ("frasco", 30, "cáps."),
    "Probióticos (Bulk)": ("caixa", 60, "cáps."),
    "Proteína Whey (Bulk)": ("saco", 2270, "g"),
    "Cafeína, cápsula (Scientific Nutrition)": ("frasco", 100, "cáps."),
    "Magnésio (Scientiffic Nutrition)": ("caixa", 20, "un."),
    "Nitratos (Scientiffic Nutrition)": ("frasco", 500, "g"),
    "Gel (NDuranz)": ("caixa", 16, "un."),
    "SIS GO Isotonic Gel": ("caixa", 30, "un."),
    "Shot de nitrato (Beet it)": ("caixa", 15, "un."),
    "Tart cherry (Beet it)": ("caixa", 15, "un."),
    # Por preencher à mão: «Creatina» (sem marca), «Bioniq» (personalizado) e
    # «Tart cherry (6d)» (saqueta de 40 ml que a marca substituiu pelo Cherry Shot).
}


def _key(name):
    return " ".join(str(name or "").split()).casefold()


def initialize(c):
    if hasattr(c, "conn"):
        have = {r["column_name"] for r in c.execute("""SELECT column_name FROM information_schema.columns
            WHERE table_schema=current_schema() AND table_name='v2_supplement_library'""").fetchall()}
        guard = "IF NOT EXISTS "
    else:
        have, guard = {r["name"] for r in c.execute("PRAGMA table_info(v2_supplement_library)").fetchall()}, ""
    if "package_size" in have:
        return 0
    for column in ("package_kind TEXT NOT NULL DEFAULT ''", "package_unit TEXT NOT NULL DEFAULT ''", "package_size DOUBLE PRECISION"):
        if column.split()[0] not in have:
            c.execute(f"ALTER TABLE v2_supplement_library ADD COLUMN {guard}{column}")
    known, filled = {_key(k): v for k, v in KNOWN.items()}, 0
    for r in c.execute("SELECT id,name FROM v2_supplement_library").fetchall():
        found = known.get(_key(r["name"]))
        if found:
            c.execute("UPDATE v2_supplement_library SET package_kind=?,package_size=?,package_unit=? WHERE id=?", (*found, r["id"]))
            filled += 1
    return filled


def parse(payload):
    """(tipo, quantidade, unidade) de um pedido; ``None`` se o pedido não falar da embalagem."""
    if "package_size" not in payload:
        return None
    raw = payload["package_size"]
    if raw is None or str(raw).strip() == "":
        return "", None, ""
    try:
        if isinstance(raw, bool):
            raise ValueError
        size = round(float(str(raw).strip().replace(",", ".")), 3)
    except ValueError as exc:
        raise ValueError("invalid_package_size") from exc
    kind, unit = payload.get("package_kind") or "embalagem", payload.get("package_unit")
    if not 0 < size <= 100_000 or kind not in KINDS or unit not in UNITS:
        raise ValueError("invalid_package_size")
    if unit not in WEIGHTS and size != int(size):
        raise ValueError("invalid_package_size")
    return kind, size, unit


def same_measure(a, b):
    """A dose e a embalagem podem dividir-se: a mesma unidade, ou ambas contadas à unidade."""
    return a == b or (a not in WEIGHTS and b not in WEIGHTS)

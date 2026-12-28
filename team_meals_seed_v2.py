"""Modelos de refeições The Mile (21/12/2026), tirados do plano de estágio de exemplo J34 (jogo às 18:00).

MD-1 = véspera do jogo; MD = dia do jogo. Os alimentos ficam como texto livre (o nutricionista pode
trocá-los por pratos da base de dados). As secções do buffet seguem a ordem dos rechauds.
"""


def _i(text, note=""):
    return {"type": "item", "text": text, "note": note}


def _s(text):
    return {"type": "section", "text": text}


_TABLE = {"kind": "table", "title": "Dispor ao longo das mesas dos jogadores e staff", "instruction": "", "items": [
    _i("Broa de milho e seleção de pão fresco: trigo, centeio, rústico, mistura e de água", "em cestos, ao longo da mesa"),
    _i("Bruschettas de tomate, queijo e manjericão"),
    _i("Focaccia simples (ingredientes: farinha, fermento, azeite, água, sal)"),
    _i("Croutons (em tigelas, com colher para servir) e Grissinis (palitos simples)"),
    _i("Gelo (em cubos) e sal"),
    _i("Água mineral com e sem gás"),
    _i("Limonada sem adição de açúcar, com hortelã"),
    _i("Sumo de laranja 100% natural, espremido no dia"),
    _i("Compal® (disponibilizar vários sabores: Laranja, Maçã, Frutos tropicais e Maracujá)"),
]}
_COLD = [
    _s("Vegetais frios e saladas"),
    _i("Alface (crespa, frisada e roxa); cebola roxa; cenoura ralada; tomate às rodelas e tomate cherry; pepino; milho"),
    _i("Salada de grão de bico c/cebola roxa picada e salsa"),
    _i("Salada de feijão frade c/cebola picada"),
    _i("Beterraba raspada c/maçã aos cubos"),
    _i("Salada de abacate c/tomate cherry cortado e milho"),
    _i("Atum, em lata (ao natural/em água)"),
    _i("Azeite virgem extra (spray e \"normal\"), vinagre balsâmico, orégãos, sal, pimenta, limão (às rodelas e em metades)"),
    _s("Vegetais quentes"),
    _i("Misto de legumes salteados (brócolos, pimentos, cenoura, feijão verde e cogumelos)"),
]
_BOLOGNESE = _i("Carne de vaca, magra, à bolonhesa", "picar 100% carne e preparar/servir com menor teor de gordura visível possível")
_SAUCE = [_s("Molho"), _i("Molho Napolitano (passado)"), _i("Queijo parmesão ralado")]


def _dessert(drink):
    return {"kind": "buffet", "title": "Sobremesas", "instruction": "Tigelas grandes e pratos rasos para sobremesas", "items": [
        _i("Fruta da época laminada (incluir kiwi, laranja e ananás)"),
        _i("Fruta da época inteira (incluir bananas maduras, uvas, maçãs e peras)"),
        _i("Frutos silvestres (incluir morangos, mirtilos e framboesas)", "mínimo de 3 kg no total"),
        _i("Salada de frutas frescas"),
        _i("Mel, em frasco grande tipo 'topdown' e em embalagens individuais"),
        _i("Canela, em pó"),
        _i(drink, "por favor disponibilizar mais do que 2 máquinas para cápsulas"),
    ]}


_PLATES = "Pratos rasos para entradas e pratos rasos grandes (diâmetro mínimo: 24 cm) para prato principal"

DINNER_MD1 = {"place": "", "blocks": [
    _TABLE,
    {"kind": "serve", "title": "Servir na mesa dos jogadores e staff (antes de iniciado o buffet)", "instruction": "",
     "items": [_i("Creme de batatas com ervilha e hortelã")]},
    {"kind": "buffet", "title": "Dispor em buffet, pela ordem disposta abaixo", "instruction": _PLATES, "items": _COLD + [
        _s("Guarnições"), _i("Esparguete, al dente"), _i("Puré de batata"), _i("Arroz basmati"), _i("Batata, a murro (com alho e um fio de azeite)"),
    ] + _SAUCE + [
        _s("Peixe / Carne"), _BOLOGNESE, _i("Lombos de bacalhau c/broa, assado c/cebola"),
        _i("Vitela estufada, com cenoura (corte baixo em gordura)"), _i("Bife de frango, grelhado"),
    ]},
    _dessert("Descafeinados"),
]}

LUNCH_MD = {"place": "", "blocks": [
    _TABLE,
    {"kind": "serve", "title": "Servir na mesa dos jogadores e staff (antes de iniciado o buffet)", "instruction": "",
     "items": [_i("Creme de batata-doce, curgete e cebola")]},
    {"kind": "buffet", "title": "Dispor em buffet, pela ordem disposta abaixo", "instruction": _PLATES, "items": _COLD + [
        _s("Guarnições"), _i("Massa fusilli"), _i("Puré de batata"), _i("Arroz basmati"), _i("Batata doce, assada, com sal e orégãos"),
    ] + _SAUCE + [
        _s("Peixe / Carne"), _BOLOGNESE, _i("Robalo, em filete, assado, c/limão e ervas aromáticas"), _i("Lombelo de porco, assado"),
        _i("Peitos, pernas e coxas de frango (divididas), assadas c/limão e ervas aromáticas (sem pele)"),
    ]},
    _dessert("Cafés expresso e descafeinados"),
]}

_FRUIT = [
    _i("Fruta da época laminada (incluir kiwi, laranja e ananás)"),
    _i("Fruta da época inteira (incluir bananas maduras, uvas, maçãs e peras)"),
]

SUPPER_MD1 = {"place": "Quarto do departamento médico", "blocks": [
    {"kind": "other", "title": "Dispor no quarto do departamento médico, numa mesa, pela ordem disposta abaixo",
     "instruction": "Tigelas grandes, pratos de sobremesa, copos, talheres, guardanapos. Arca para refrigeração (tipo mini bar) dos iogurtes e leites. Rechaud para panquecas.",
     "items": [
         _i("Sanduíches mistas (queijo fatiado light + fiambre de peru), em triângulos, aquecidas", "~20 un"),
         _i("Seleção de pão fresco: trigo, centeio e de cereais"),
         _i("Flocos de milho, tipo 'Corn Flakes'"),
         _i("Flocos de aveia (disponibilizar flocos finos e flocos grossos)"),
         _i("Cereais tipo 'Chocapic'"),
         _i("Cereais Cheerios de Aveia 90% (Nestlé®) ou Cereais Aveia Crunchy 85% (Hacendado®, Mercadona)", "ver anexo"),
         _i("Panquecas de aveia", "ver anexo"),
         _i("Leite de vaca, magro, sem lactose (quente e frio)"),
         _i("Leite achocolatado light, por ex.: marca Mimosa, com 40% redução de gordura (disponibilizar embalagens individuais)"),
         _i("Iogurte líquido, 0% adição de açúcar, de aromas, em embalagens individuais", "ver anexo"),
         _i("Iogurte sólido 0% adição de açúcar, de aromas, em embalagens individuais", "ver anexo"),
         _i("Queijo de barrar light", "ver anexo"),
         _i("Mel, em frasco grande tipo 'topdown'"),
         _i("Compotas com baixo teor de açúcar", "ver anexo"),
         _i("Compotas", "ver anexo"),
         _i("Fruta da época laminada (incluir kiwi, laranja, ananás, melão, meloa e melancia)"),
         _i("Fruta da época inteira (incluir bananas maduras, uvas, maçãs e peras)"),
         _i("Frutos silvestres (incluir amoras, morangos, mirtilos e framboesas)", "mínimo de 3 kg no total"),
         _i("Canela em pó"),
         _i("Água mineral com e sem gás"),
         _i("Água quente (num termo)"),
         _i("\"Chá\" de limão, camomila e valeriana"),
     ]},
]}

BREAKFAST_MD = {"place": "", "blocks": [
    {"kind": "buffet", "title": "Dispor em buffet, pela ordem disposta abaixo",
     "instruction": "Tigelas grandes, pratos rasos pequenos e pratos rasos grandes (diâmetro mínimo: 24 cm). Disponibilizar sanduicheira, torradeira, tábua, faca e guardanapo para cortar o pão.",
     "items": [
         _i("Azeite virgem extra (spray e \"normal\"), vinagre balsâmico, orégãos, sal, pimenta, limão (às rodelas e em metades)"),
         _i("Gelo, em cubos"),
         _i("Água mineral com e sem gás"),
         _i("Limonada sem adição de açúcar, com hortelã"),
         _i("Sumo de laranja 100% natural, espremido no dia"),
         _i("Compal® (disponibilizar vários sabores: Laranja, Maçã, Frutos tropicais e Maracujá)"),
         _i("Seleção de pão fresco: trigo, centeio, rústico, mistura e de água", "em cestos"),
         _i("Pão de forma integral para torrar"),
         _i("Baguete francesa"),
         _i("Flocos de milho, tipo 'Corn Flakes'"),
         _i("Flocos de aveia (disponibilizar flocos finos e flocos grossos)"),
         _i("Nestum (sabor Mel)"),
         _i("Cereais tipo 'Chocapic'"),
         _i("Cereais Cheerios de Aveia 90% (Nestlé®) ou Cereais Aveia Crunchy 85% (Hacendado®, Mercadona)", "ver anexo"),
         _i("Panquecas de aveia", "ver anexo"),
         _i("Papas de aveia (preparadas c/leite magro s/lactose e c/mel)"),
         _i("\"Chás\" e infusões variadas (incluir chá preto e verde e disponibilizar termo com água quente)"),
         _i("Café expresso e café em termos (para adicionar ao leite)", "por favor disponibilizar mais do que 2 máquinas para cápsulas"),
         _i("Leite de vaca, magro, sem lactose (quente e frio)"),
         _i("Iogurte líquido, 0% adição de açúcar, de aromas, em embalagens individuais", "ver anexo"),
         _i("Iogurte sólido 0% adição de açúcar, de aromas, em embalagens individuais", "ver anexo"),
         _i("Iogurte grego natural light, boião grande", "ver anexo"),
         _i("Queijo de barrar light", "ver anexo"),
         _i("Queijo magro, fatiado", "ver anexo"),
         _i("Queijo fresco magro", "ver anexo"),
         _i("Fiambre de frango ou peru"),
         _i("Ovos mexidos", "preparar na proporção de 1 ovo inteiro para 3 claras ou 100 g de claras líquidas"),
         _i("Pasta de amendoim 100%"),
         _i("Mel, em frasco grande tipo 'topdown' e em embalagens individuais"),
         _i("Compotas com baixo teor de açúcar", "ver anexo"),
         _i("Compotas", "ver anexo"),
     ] + _FRUIT + [
         _i("Frutos silvestres (incluir morangos, mirtilos e framboesas)", "mínimo de 3 kg no total"),
         _i("Canela em pó"),
     ]},
]}

COFFEE_MD = {"place": "Quarto do departamento médico", "blocks": [
    {"kind": "other", "title": "Dispor no quarto do departamento médico, numa mesa",
     "instruction": "Pratos de sobremesa, talheres, guardanapos e caixote do lixo. Rechaud para panquecas.",
     "items": [
         _i("Panquecas de aveia", "ver anexo"),
         _i("Sanduíches mistas (queijo fatiado light + fiambre de peru), em triângulos, aquecidas", "~20 un"),
         _i("Mel, em frasco grande tipo 'topdown' e em embalagens individuais"),
     ] + _FRUIT + [
         _i("Leite magro, s/lactose (disponibilizar quente e frio)"),
         _i("Iogurte líquido, sem adição de açúcar, de aromas, em embalagens individuais", "ver anexo"),
         _i("Iogurte sólido sem adição de açúcar, de aromas, em embalagens individuais", "ver anexo"),
         _i("Iogurte grego natural light, boião grande", "ver anexo"),
     ]},
]}

THE_MILE_MEALS = [
    ("Jantar MD-1", "dinner", DINNER_MD1),
    ("Ceia MD-1", "supper", SUPPER_MD1),
    ("Pequeno-almoço MD", "breakfast", BREAKFAST_MD),
    ("Snack da manhã MD", "coffee", COFFEE_MD),
    ("Almoço MD (pré-jogo)", "lunch", LUNCH_MD),
]

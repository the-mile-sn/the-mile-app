# THE MILE — Guia Visual Oficial do Backoffice

**Versão consolidada 2.0 · 17 novembro 2026**  
**Âmbito:** Backoffice administrativo The Mile, `admin.themile.pt`, branch `production/the-mile-admin`; desktop, tablet, mobile; modo claro e escuro.  
**Estado:** decisões aprovadas consolidadas; a uniformização visual de Biblioteca > Receitas continua **pendente de validação no produto**.  
**Arquivo integral anterior:** [Guia pré-consolidação de 17/11](historico/GUIA_VISUAL_BACKOFFICE_pre_consolidacao_2026-11-17.md). O arquivo preserva todas as decisões intermediárias, os diagnósticos, os testes e as referências técnicas históricas.

> **Fonte normativa para novas alterações visuais:** este guia. Os valores correntes do CSS podem divergir; a existência de uma regra documental não demonstra que tenha sido aplicada. Não interpretar este documento como autorização para modificar código da app ou o Admin.

## 1. Identidade, tipografia e hierarquia

- Direção: produto unificado, discreto, funcional, sem molduras decorativas, brilhos, sombras ou contornos excessivamente destacados. O contraste provém da hierarquia de superfícies e texto.
- Fonte principal **Inter Tight**, com SF Pro Text e Arial como alternativas. Texto base do sistema **Medium 500** quando previsto nos componentes; títulos podem ser semibold conforme hierarquia. **Exceção obrigatória: todas as pills são Regular 400**, sem negrito.
- Texto principal: **#1C2633** claro / **#F2F3F5** escuro; secundário: **#596675** claro / **#A2A7B0** escuro.
- Não alterar dados, modelos clínicos, publicação, permissões, nutrição, associações ou endpoints para corrigir apenas a apresentação.
- Contornos de foco, avisos clínicos, seleção, categorias nutricionais e drag-and-drop têm significado funcional: nunca os remover por regras globais.

### Superfícies (design tokens)

| Papel | Claro | Escuro | Token |
|---|---|---|---|
| Fundo geral | `#F5F6F8` | `#101114` | `--tm-ui-bg` |
| Card principal | `#FFFFFF` | `#15161A` | `--tm-ui-card` |
| Subcard | `#F0F2F6` | `#1E2025` | `--tm-ui-subcard` |
| Campo dentro de subcard | `#E5EBF2` | `#282B33` | `--tm-ui-search` |
| Hover neutro | `#E3E7EE` | `#303239` | `--tm-ui-hover` |

**Contexto obrigatório:** campo diretamente na página → fundo de card; campo num card → fundo de subcard; campo num subcard → fundo de terceiro nível. Não aplicar o azul subtil a todos os campos indiscriminadamente. Sem bordas decorativas ou sombras. Listas pendentes acompanham a hierarquia real.

## 2. Padrão universal de pills — decisão final de 17/11

**Vale para todas as etiquetas informativas**: classificação de Planos, estado de publicação, categorias de Receitas e Pratos, receita associada, Jogos/Treinos nos eventos, estados de jogadores e restantes bibliotecas. Não criar tratamentos especiais de geometria entre módulos nem entre desktop e mobile.

| Propriedade | Valor único |
|---|---|
| Altura | **26 px** |
| Tipo de letra | **Inter Tight Regular 400, 11 px** |
| Raio | **999 px** |
| Padding horizontal | **9 px** |
| Fundo | Cor do texto da própria pill com **7% de opacidade** |
| Contorno | **1 px**, cor do texto com **12% de opacidade** |
| Sombra | **nenhuma** |
| Temas/dispositivos | Mesma geometria e opacidades no claro, escuro, desktop e mobile; só a tinta cromática é adaptada ao tema |

CSS de referência para implementação futura (não aplicado nesta atualização documental): `background:color-mix(in srgb,var(--pill-ink) 7%,transparent)`; `border:1px solid color-mix(in srgb,var(--pill-ink) 12%,transparent)`. O texto deve manter uma cor legível, não receber opacidade de 7%.

**Atenção:** o padrão das pills **não se aplica** aos cards nutricionais preenchidos, aos seletores coloridos das refeições, a dropzones, aos botões interativos nem às molduras funcionais de foco/seleção. Estados e categorias partilham geometria, mas mantêm cor e significado próprios.

### 2.1. Estados — tinta cromática oficial

| Família | Exemplo | Claro | Escuro |
|---|---|---|---|
| Positivo | Publicado, Ativo, Registado | `#317154` | `#8ED0AB` |
| Pendente | Rascunho, Por guardar, Por publicar | `#8A6327` | `#E2C17E` |
| Neutro | Inativo, Oculto, Arquivado | `#607082` | `#AAB4C2` |
| Atenção | Rever, Incompleto | `#AF6544` | `#E2A188` |
| Erro | Erro, Falha | `#A65362` | `#E5A0AC` |

A tintura acima gera **também o fundo a 7% e o contorno a 12%**. Estado não é botão. Nunca depender apenas da cor. **Guardar ≠ Publicar**, **Por guardar ≠ Por publicar**, **Registado ≠ Publicado**. Eliminar apaga definitivamente (com confirmação); Remover desfaz associação; Desativar preserva dados; Arquivar conserva histórico.

### 2.2. Categorias de Receitas — famílias cromáticas existentes

Manter as famílias cromáticas **e a correspondência real de cada categoria** já existente no projeto; não reatribuir cores arbitrariamente por ordenação. O nome/categoria mantém a mesma família em lista, cartão mobile, filtro e leitura. Texto por tema:

| Família | Claro | Escuro |
|---|---|---|
| Rosa | `#9D426A` | `#F0A8C7` |
| Vermelho | `#AC3038` | `#EF999B` |
| Turquesa | `#186A62` | `#8EDBD2` |
| Azul | `#265C9D` | `#A4C9FC` |
| Âmbar | `#94601C` | `#F0CC85` |
| Violeta | `#75409C` | `#CFB2F3` |
| Menta | `#2F7544` | `#A9E1BD` |
| Laranja | `#A65728` | `#F6B993` |
| Índigo | `#4C56A1` | `#B9C1FF` |
| Ciano | `#226D88` | `#9BD8EB` |
| Lima | `#5C731F` | `#C8DF98` |
| Ardósia | `#526477` | `#CCD5E1` |

Todas seguem **a mesma geometria e opacidades da secção 2**; não usar os fundos sólidos antigos. O mapa exato nome de categoria → cor deve ser lido dos registos e da implementação antes de qualquer alteração de código.

### 2.3. Cores dos planos nutricionais — escala de hidratos (29/11)

**Paleta de referência do backoffice (07/12; atualização das tonalidades Verde e VP aprovada, apps a sincronizar separadamente)** (Guia Visual da app, secção 4; aprovada no canvas «Paleta — atual vs proposta»). Vale para **qualquer sítio onde a cor de um plano apareça** no backoffice: etiquetas/pills, cards de refeição preenchidos, seletores, pontos e células da semana de Menus, calendário e pré-visualização de planos.

A cor identifica o plano pelo nome que a equipa usa e ordena os hidratos, do **Vermelho** (menos, ocasional) ao **Verde preparação** (mais). Cada cliente usa no máximo 5 cores. O Verde preparação é o verde **mais intenso**; no tema escuro, os fundos dos cards sobem de intensidade com os hidratos.

**Distinguir três papéis:** (1) o **tom identificador** (forte: etiquetas, pontos, barras, amostras); (2) a **pill** translúcida conforme secção 2, gerada a partir do tom identificador; (3) o **card de refeição ou seletor preenchido**, que **não** é transparente e muda entre temas para legibilidade, sem mudar a identidade do plano.

| Plano | Tom identificador | Card claro fundo / texto | Card escuro fundo / texto | Interior escuro |
|---|---|---|---|---|
| Vermelho (ocasional) | `#FF453A` | `#FFDAD8` / `#731F1A` | `#341617` / `#FF867F` | `#471A1A` |
| Laranja | `#FF8A1F` | `#FFE8D2` / `#733E0E` | `#392413` / `#FFB36D` | `#4C2E14` |
| Amarelo | `#FFC800` | `#FFF4CC` / `#735A00` | `#392F0D` / `#FFDB59` | `#4C3E0C` |
| Azul | `#0A84FF` | `#CEE6FF` / `#043B73` | `#0C2745` / `#78BBFF` | `#0C3158` |
| Verde | `#80CB83` | `#E4F2E2` / `#315D31` | `#293E2B` / `#B1DDB0` | `#344A35` |
| Verde preparação (VP) | `#00D438` | `#B9F4C5` / `#07551B` | `#064719` / `#74F287` | `#0A5720` |

Contraste verificado: cards claros ≥ 6,0:1; cards escuros ≥ 5,7:1. **Peri-treino e Peri-jogo** conservam as suas regras próprias. Não criar outros HEX de planos.

**Estado da implementação (07/12):** novos verdes aplicados no backoffice; app dos jogadores e chefs mantêm temporariamente a paleta anterior. Ficheiros do backoffice (`admin-surface-palette.css`, `admin-microcycles.css`, `admin-plans-native.css`, `create-plan.css`, `nutrition-theme.css`, `tm-design-system.css`; tokens `--tm-plan-*` com o tom identificador e `--tm-nutrition-ink-*` com o texto escuro sobre cor sólida). Seletores e amostras de cor sólida usam o tom identificador com texto escuro em todos os planos, incluindo o VP. As cores das categorias da biblioteca de receitas/pratos e a escala das pregas não são cores de planos e não mudam.

## 3. Botões, ações, ícones e formulários

- **Ações não são pills**: principal 42–44 px, raio 12 px; secundário 38–40 px, raio 12 px; compacto com texto 32–36 px, raio 10 px; só ícone habitualmente 36 × 36 px, raio 10 px, com alvo móvel preferencial de 44 × 44 px. As dimensões especiais de seletores nutricionais não definem pills.
- Criar, Guardar, Publicar: botões com a cor semântica de ação aprovada; Cancelar/Voltar/Fechar: ação fantasma; Eliminar: perigo suave, com confirmação. Botões de criação: **Inter Tight Medium 500 / 13 px**, consistentes nos dois temas.
- Guardar pode dar feedback positivo transitório; não equivale a Publicar. No editor de Planos, o verde de confirmação após guardar é breve (1100 ms); Publicar só é ação positiva quando disponível.
- **Ícones oficiais das ações rápidas: Hugeicons** existentes no código; **PencilEdit01Icon** para editar, **TrashIcon** para eliminar. Outros ícones devem ser os próprios componentes Hugeicons aprovados, não desenhos improvisados, nem misturas arbitrárias com Lucide. Formato outline consistente, tipicamente ~18 px.
- Fechar modal: X pequeno e fino, **sem contorno nem preenchimento decorativo**, com foco de teclado acessível. O clique fora, Escape e proteção contra perda de dados dependem do formulário.
- Modais de criação/edição: card principal sem moldura ou sombra, raio habitual 18 px e backdrop preto de referência `rgba(0,0,0,.76)`; campos de duas linhas **etiqueta sobre valor**, com o mesmo recuo esquerdo, numa superfície de subcard única, sem input interno duplicado.
- Novo/Editar alimento: campos de pelo menos 72 px quando em cartão de duas linhas, controlo interno transparente; pesquisa em superfície dependente da sua profundidade real. Popups de Pratos seguem a estrutura do popup «Adicionar novo prato».
- Inputs editáveis no Safari/iPhone: pelo menos **16 px** quando recebem foco para evitar zoom. Preservar outline de foco funcional (normalmente 2 px) e rótulos acessíveis. Não abrir teclado mobile automaticamente sem necessidade.
- Um card clicável tem feedback discreto no próprio card e deve conservar ações internas independentes; não criar hover em linhas meramente informativas. Respeitar `prefers-reduced-motion`.

## 3A. Catálogo oficial de ícones Hugeicons — aprovado em 17/11

**Usar exclusivamente os ícones oficiais indicados pelos nomes de exportação abaixo**, sem redesenhar versões semelhantes nem trocar por Lucide ou emojis. O nome listado é a identidade normativa; a dimensão pode adaptar-se ao contexto sem alterar o desenho do ícone. No manual PDF visual, apresentar os SVG originais Hugeicons quando disponíveis.

### App dos jogadores

| Função | Hugeicons oficial |
|---|---|
| Pequeno-almoço | `Coffee03Icon` |
| Snack | `VegetarianFoodIcon` |
| Almoço / Jantar | `Restaurant02Icon` |
| Ceia | `Moon02Icon` |
| Jogo | `FootballIcon` |
| Treino | `FootballPitchIcon` |
| Pós-treino | `SoftDrink01Icon` |
| Pós-jogo | `SoftDrink01Icon` |
| Página inicial | `Home09Icon` |
| Planos | `Files01Icon` |
| Inserir novo | `AddCircleIcon` |
| Menus | `MenuRestaurantIcon` |
| Perfil | `User03Icon` |
| Formulário jogo | `FootballPitchIcon` |
| Formulário peso | `WeightScaleIcon` |

### Backoffice

| Função | Hugeicons oficial |
|---|---|
| Eliminar / caixote do lixo | `TrashIcon` |
| Editar | `PencilEdit01Icon` |
| Biblioteca | `LibraryBigIcon` |
| Criar planos | `ClipboardPlusIcon` |
| Alterações e execução (Chef) | `ChefHatIcon` |

**Nota:** esta lista documenta decisões aprovadas para duas interfaces diferentes. **Não autoriza alterações à app dos jogadores nem ao Backoffice.** A branch do Admin continua `production/the-mile-admin` e a da app `main`. O uso do `FootballIcon` em «Ajustes pós-jogo» no Admin mantém-se conforme a secção Modelo.

## 3B. Ações rápidas, hover desktop e microinterações mobile — 17/11

### Ações rápidas: geometria e semântica

- **Editar:** usar o componente Hugeicons `PencilEdit01Icon`, outline; botão compacto em **superfície neutra de subcard** (modo claro `#E6EBF1` como referência de ação neutra; escuro `#242830`), com cor de texto/ícone principal, sem borda ou sombra decorativa.
- **Eliminar:** usar **`TrashIcon` sempre dentro de um botão/card de ação vermelho suave**, não um ícone vermelho solto nem um botão neutro. Referência de botão destrutivo: **claro fundo `#F4E0E3`, ícone `#B15665`; escuro fundo `#3A2128`, ícone `#F0A3AF`**. O vermelho de fundo é uma superfície de ação, **não uma pill informativa** e não segue a regra de fundo a 7%.
- **Uniformização:** par Editar/Eliminar com a mesma dimensão, raio e alinhamento na mesma área. Referência para ações rápidas isoladas: **36 × 36 px, raio 12 px, ícone outline ~18 px**, alvo táctil alargado a ~44 × 44 px no mobile quando possível. Distinguir esta referência global de geometrias de editor específicas já existentes e validadas.
- Preservar `aria-label`, tooltip onde útil, foco de teclado e confirmação antes de eliminar. Se «Remover» significa apenas desassociar, a ação continua semanticamente destrutiva relativamente à ligação, sem eliminar o objeto de origem. Não propagar clique do botão para o card pai.

### Hover, rato e teclado (desktop)

- **Ações rápidas:** alterar **apenas o próprio botão** em hover; Editar passa para um neutro ligeiramente mais evidente (hover neutro `#E3E7EE` claro / `#303239` escuro como referência); Eliminar ganha vermelho suave um pouco mais marcado, sem sombras, deslocações, brilho ou contornos decorativos. Não alterar a cor do card completo ao passar o cursor sobre uma ação rápida.
- **Cards navegáveis:** quando o card inteiro abre detalhe, aplicar mudança **subtil da superfície do próprio card**, não sublinhar o título. A ação interna Editar/Eliminar continua independente.
- **Linhas informativas (ex.: Eventos do mês) e cartões informativos (ex.: coluna dos dias no Modelo):** **sem hover da linha/card**; hover só nos controlos realmente editáveis.
- **Seletores editáveis** no Modelo e Ajustes pós-jogo: hover discreto na superfície do seletor sem mudar a cor prescrita. Sidebar: expande por hover/foco com reflow do conteúdo, sem sobreposição.
- **Teclado:** `:focus-visible` com contorno funcional legível; não confundir contorno de acessibilidade com moldura decorativa.

### Microinterações (mobile e toque)

- Não usar comportamento de hover como principal sinal de interação. O **feedback táctil aparece na superfície do elemento realmente acionado** e mantém-se brevemente após o toque.
- **Cards navegáveis de Jogadores e Planos:** preenchimento de subcard e escala discreta `scale(.992)` durante cerca de **140 ms**, conforme decisão aprovada; não deslocar layout nem alterar dados. O botão interno acionado não deve também abrir o card.
- **Ações rápidas:** feedback breve no **fundo do próprio botão** neutro ou destrutivo, preservando a cor vermelha do lixo. Manter ícones centrados e alvos confortáveis; não animar a linha toda quando só se toca em Editar/Eliminar.
- **Ajustes pós-jogo:** feedback na própria superfície do card, **nunca overlay retangular dentro do `summary`**. Nas revisões históricas foi usada a classe `tm-mobile-card-press` e uma duração aproximada de **360 ms** no card principal para resistir a cancelamentos por scroll; não generalizar essa duração a todos os componentes sem validação.
- Seletores nativos preservam a abertura normal do picker e foco; evitar highlight retangular do Safari nos cards aprovados, sem retirar indicadores de foco acessível.
- **`prefers-reduced-motion`:** retirar/atenuar transições e escalas, mantendo feedback de estado e acessibilidade.

**Nota de verificação:** as cores e comportamentos acima foram recuperados das decisões previamente aprovadas e do histórico documental. Este guia define como a interface **deve** ser; não certifica que todos os módulos atuais já correspondam à regra. O PDF visual inclui exemplos estáticos de estado normal/hover/toque, não animações executáveis.

## 4. Navegação e estrutura partilhada

- **Branches separadas:** Admin = `production/the-mile-admin`; app dos jogadores = `main`. A uniformização do Admin não altera a app.
- Dashboard é a referência para o **início horizontal da área de conteúdo e recuos internos**. Desktop: área `#admin-workspace > .tm-admin-work-area` fluida, com `padding-inline:clamp(16px,2vw,34px)`; recuo interno base de cards 24 px. Mobile (até 830 px) preserva as margens dos cards de Início, uniformes entre bibliotecas.
- Sidebar desktop com cursor: **compacta por predefinição (72 px)**, expande automaticamente por hover/foco (aprox. 226 px), **refluindo a grelha e o conteúdo sem cobrir os cards**; submenus abrem automaticamente ao passar o cursor/foco. **Não há botão de colapso**. Desktop tátil sem hover mantém alternativa navegável. Mobile conserva barra de navegação própria.
- Desktop a partir de 831 px; mobile até 830 px, salvo disposições específicas de componente. Em janelas desktop estreitas, manter tabelas onde aprovado com scroll horizontal interno; no mobile usar cartões verdadeiros onde definidos.
- Comandos de regresso contextuais «‹ Início» / «‹ Planos» sem duplicação. Manter proteção de alterações por guardar ao sair do editor.
- Não confundir validação de sintaxe, testes, deploy Render e validação visual autenticada: são verificações diferentes.

## 5. Dashboard, Jogadores e Conta

- Dashboard: microciclo semanal sem scroll vertical próprio; a página faz scroll. Em largura estreita, sete dias podem deslizar horizontalmente.
- Dashboard → «Eventos e tarefas» (20/11/2026): ícones oficiais Hugeicons à esquerda, alinhados com nome e descrição, 24 × 24 px: **jogos `FootballIcon`**, **aniversários `CakeIcon`**, **avaliações `ChartEvaluationIcon`**, **viagens `Airplane01Icon`**, **outros eventos `Calendar03Icon`**. Aniversários deixam de usar emoji. Manter as cores existentes dos jogos (verde MD) e aniversários (âmbar), o mesmo comportamento de clique, responsividade e suporte a ambos os temas. `other` e `travel` são os únicos tipos de calendário comum apresentados neste bloco; treinos regulares continuam excluídos.
- Dashboard → **«Hoje» consolidado (20/11/2026)**: um único painel de duas colunas, aprovado visualmente. Coluna esquerda: cabeçalho sem título exterior redundante; subcard apresenta **«Hoje»** quando a data escolhida é a atual e **`21 novembro 2026`** (ou outra data correspondente) ao navegar; seletor **‹ Hoje ›** permanece à direita e regressa ao dia atual; sem calendário mensal nem legendas auxiliares; lista cronológica de consultas, avaliações agendadas, jogos, viagens, aniversários e outros eventos, com cores e Hugeicons próprios. Dados da coluna esquerda apenas para leitura: marcações vindas de Agendamentos (`/api/v2/admin/appointments/bookings`) e acontecimentos do jogador vindos de Planeamento/Clientes (`/api/v2/admin/dashboard/activity?date=`). «Nova marcação» abre o formulário de Agendamentos na data selecionada (`?date=AAAA-MM-DD&view=day&new=1`); «Ver agenda completa» abre a vista Dia. Coluna direita: «Formulários recentes» existentes e «Chat e pedidos» com estado futuro discreto, sem dados fictícios nem botões inativos. Registos clínicos em Avaliações continuam separados dos agendamentos. Estilos construídos com tokens de tema claro/escuro e responsive; sem segunda agenda nem duplicação das regras de marcação. Futuras contas de nutricionistas usam `admin.themile.pt` e devem ser filtradas por atribuições; clientes, jogadores e chefs usam `app.themile.pt`.
- Dashboard → **Mobile compacto (20/11/2026; ajustado após teste real)**: manter o desktop em duas colunas e os subcards mobile empilhados, sem altura mínima forçada no resumo diário. «Formulários recentes» usa lista de altura natural quando há até duas respostas; quando existem mais, apresenta **duas respostas completas** com scroll interno, sem botão «Ver mais», preservando todas as respostas e as suas ações originais. A altura máxima é medida a partir das linhas reais e do espaçamento, sem cortar conteúdos. No desktop, a lista segue o mesmo princípio até **quatro respostas completas**. O «Chat e pedidos», ainda sem backend, mantém uma nota breve sem scroll ou pedidos fictícios. Usar tokens dos dois temas, dimensões cómodas e scroll natural no iPhone.
- Dashboard → **Acontecimentos com altura máxima adaptativa (20/11/2026)**: lista diária até **3 cards inteiros no mobile** e **4 no desktop**, sem altura fixa em dias menos preenchidos. O limite é calculado a partir da altura real dos cards e do espaçamento, para evitar recortar texto ou cartões; scroll vertical apenas quando há mais acontecimentos. O cabeçalho/data e os atalhos «Nova marcação»/«Ver agenda completa» ficam fora da lista e sempre visíveis. Preservar o encadeamento natural do scroll no iPhone, snap suave por card, navegação por teclado, e reagir a redimensionamentos/mudanças de fonte. «Formulários recentes» segue o mesmo princípio adaptativo (2 mobile/4 desktop); «Chat e pedidos» permanece compacto sem scroll até existir integração.
- Dashboard → **Cards de acontecimentos «Hoje» (20/11/2026; novo padrão aprovado)**: uma única estrutura de card para desktop e mobile nos dois temas: ícone oficial no badge discreto à esquerda, **nome do cliente/jogador em destaque (14 px/600; 13 px/600 mobile)**, serviço ou tipo de evento na segunda linha (12 px/400), profissional na terceira linha apenas em marcações (11 px/400); se não existir pessoa associada, o título real do evento assume o primeiro nível. **Retirar todas as barras verticais cromáticas à esquerda**, preservando as superfícies/categorias existentes, incluindo jogo verde e aniversário âmbar, e respetivos Hugeicons. **Horário/momento à direita em texto simples 12 px/400**, sem coluna rígida, sem negrito nem pill de hora; as linhas podem quebrar sem truncar nomes. **Só as marcações (consultas e avaliações agendadas) mostram estado**, abaixo do horário, com o padrão universal da secção 2 (26 px, 11/400, raio 999, tinta legível, fundo 7%/contorno 12%). As etiquetas presentes conservam os estados reais existentes «Agendada» e «Confirmada»; «Por confirmar» fica preparada visualmente como pendente para quando houver um fluxo funcional real de confirmação, sem inventar confirmações, alterar endpoints ou aplicar estado a jogos, viagens, aniversários e outros eventos. Cliques, navegação, acessibilidade, scroll adaptativo e responsividade mantêm-se intactos.
- Dashboard → **Navegação compacta e indicação de mais conteúdo (20/11/2026)**: manter a superfície MD verde e o ícone de jogo, mas reduzir a intensidade da linha de contorno a **25% da tinta de contorno anterior** (30% no hover) em ambos os temas; a identidade visual do acontecimento é transmitida sobretudo pelo preenchimento. Em «Hoje» e «Formulários recentes», apresentar apenas quando há overflow um discreto **«Mais» com chevron descendente**, fora da lista e sem recortar cartões: o utilizador pode tocar/clicar para deslizar uma área completa, também com teclado; esconder o indicador no fim do scroll, reativando-o se o utilizador voltar acima. Manter os limites existentes de 3/4 acontecimentos e 2/4 formulários, respetivamente mobile/desktop. Substituir «Nova marcação» e «Ver agenda completa» por dois atalhos **redondos, apenas com ícones de calendário**, alinhados à direita, fundo neutro e sem pills: 40 × 40 px desktop, 42 × 42 px mobile; usar nome acessível, title, hover/foco e destinos originais com data selecionada. Não criar aqui um novo modelo de reuniões ou tarefas sem conceção e aprovação funcional; os bloqueios de disponibilidade e os acontecimentos de jogador não são equivalentes a esses futuros registos.
- Dashboard → **Agenda de trabalho e Tarefas (20/11/2026; circuito final aprovado)**: no «Hoje», o botão geral **+** abre **apenas Nova marcação/Novo evento** (registos com horário); o atalho da Agenda conserva o destino. **Tarefas são exclusivas do Dashboard**: no cabeçalho do card, um **+ próprio** abre diretamente o pop-up «Nova tarefa», e «Ver todas» em texto abre o pop-up apenas com título, três filtros horizontais discretos (Todas/Por fazer/Concluídas) e a lista, **sem texto explicativo, sem seletor em subcard e sem botão inferior de criação**. O card mantém até três linhas (prioridade às pendentes; reservar até uma concluída recente), com quadrado vazio em aberto, visto verde na concluída e opção de reabrir. **Uma tarefa concluída permanece no resumo apenas durante 24 horas desde completed_at**; depois sai apenas do resumo, nunca da base de dados nem do histórico «Ver todas». O filtro «Todas» é o inicial a cada abertura. Prazo continua a ser data opcional sem horário de reserva. Tipografia, fundo, botões e pop-ups usam o Guia Visual universal para desktop/mobile/temas; sem mudança na app de jogadores.
- Dashboard → **Pop-ups de tarefas (uniformização 20/11/2026)**: apresentação de criação/edição pela família universal de modais: card principal com raio 18 px sem sombra/borda, **um subcard de duas linhas por campo** (etiqueta em cima, valor em baixo, input interno transparente), tokens de superfície e ações dos temas claro/escuro, foco funcional à volta do subcard, fonte input 15 px desktop / 16 px mobile. Botões Guardar (ação principal 42 px/13 px Medium 500), Cancelar (fantasma) e Eliminar (vermelho suave) substituem texto sem superfície; X de fechar fino/sem decoração. Não mostrar «Erro desconhecido.» ao iniciar ou reabrir: limpar a mensagem sem criar uma mensagem nova. O mesmo padrão visual é partilhado com eventos internos; nenhuma alteração ao funcionamento ou dados.
- Dashboard → **Checklist de tarefas — estados (20/11/2026)**: pendente = quadrado vazio; concluída = visto verde e título riscado. O estado não equivale a apagar: uma concluída permanece **até 24h após completed_at** no card e continua sempre em «Ver todas» (filtro Todas/Concluídas), onde é possível reabrir. A atualização da lista respeita a passagem das 24h e apresenta a concluída mais recente quando houver espaço. Botões dos pop-ups mantêm a paleta aprovada do «Novo alimento», Eliminar não aparece na criação e os campos de duas linhas não possuem controlos brancos internos.
- Dashboard → **Hierarquia final do resumo e ações de Tarefas (20/11/2026)**: em **mobile**, a ordem real do DOM e visual é **Hoje → Tarefas → Formulários recentes → Chat e pedidos**; em **desktop**, Hoje permanece à esquerda e **Tarefas → Formulários recentes → Chat e pedidos** ocupam a coluna direita, nessa ordem. Dentro do card Tarefas, o **+** fica sozinho no canto superior direito, alinhado ao título, e «Ver todas» surge em texto discreto no **canto inferior direito**, abaixo da lista. O rodapé acompanha a altura natural do conteúdo (sem altura mínima artificial nem espaço vazio excessivo). Preservar criação via +, pop-up «Ver todas», check reversível, janela de 24 h, filtros, cores de claro/escuro, scroll adaptativo, acessibilidade e todas as restantes ações. Estrutura única para ambos os temas e tamanhos de ecrã.
- Dashboard → **Margens internas dos subcards «Hoje», «Tarefas», «Formulários recentes» e «Chat e pedidos» (20/11/2026)**: os quatro subcards partilham as mesmas margens internas já existentes, **19 px acima/abaixo e 17 px laterais no desktop; 14 px em todos os lados no mobile**. A aparente diferença de margem superior em «Hoje» e «Tarefas» não resulta do padding: os títulos estavam verticalmente centrados em cabeçalhos com botões mais altos que a linha de texto. **Alinhar estes dois títulos ao início (`align-self:flex-start`)**, mantendo os botões, listas, rodapés, alturas adaptativas, cores e ordem dos blocos. Não criar nova categoria de card nem novos espaçamentos.
- Jogadores: **um cartão individual por jogador**, sem linhas de tabela; fotografia, nome, utilizador, estado e renovação. Card inteiro abre perfil, com foco/teclado; «Entrar na app» é ação independente no canto superior direito. Sem botão de olho «Ver perfil». No mobile: identidade e app na primeira linha; renovação e estado na segunda.
- Filtros de jogadores: card principal com pesquisa e filtro em subcard, sem azul do terceiro nível nesse contexto. Pesquisa compacta com um só X. Não mostrar avatar vazio quando não existe jogador selecionado.
- Perfil: um único card principal com quatro secções irmãs: Dados pessoais, Permissões e definições da conta, Imagem App e Gerir acesso. Subcards internos só nos locais apropriados, não grandes contornos adicionais.
- Criar jogador: modal centrado, campos label/valor em subcard e ações Cancelar/Criar; layouts responsivos sem alterar validação e segurança.
- Clicar/tocar em cartões navegáveis tem feedback no card, não no texto nem em botões vizinhos; ícones acessíveis e ações independentes.

## 6. Planos

### Listagem

- Desktop: tabela com filtros Jogador e Tipo de plano, sem pesquisa redundante, com divisores e hover quase impercetíveis; linha clicável abre visualização; Editar e eliminação especial são ações independentes. Desktop estreito: scroll horizontal, sem cartões artificiais.
- Mobile: cartões `article` individuais; **pesquisa de jogador + Criar** na primeira linha do painel de filtros, Tipo de plano abaixo. O cartão abre a visualização; Editar no canto superior direito, estado e tipo na segunda linha. Não converter linhas de tabela em cartões apenas com CSS.
- Classificação e estado usam **pills universais secção 2**, mesmo onde a documentação histórica dizia 32 px / 13 px; proteger paletas nutricionais e estados reais.
- Cópias antigas mantêm aviso específico e confirmação de eliminação.

### Visualização

- Desktop: cabeçalho Jogador → Plano → Referência, quatro valores nutricionais alinhados, com cores e rácios preservados; remover títulos de classificação repetidos no segundo card. Edição por botão com lápis + «Editar», não ícone de olho.
- Mobile: conservar resumo nutricional em quatro colunas, título sem repetição, botão Editar compacto. A navegação contextual «‹ Planos» permanece disponível sem duplicação.

### Edição

- Novo plano no topo, não duplicado no rodapé. Resumo com seletores e quatro totais; kcal/proteína/hidratos/gordura preservam cores e cálculos. Seleção ativa muda discretamente a superfície da opção, sem barra lateral.
- Metadados e estado **fora do card nutricional**, em faixa contextual. Desktop: estado à esquerda, «Guardado em» e «Ref.» à direita. Mobile publicado: mostrar pill «Publicado» e ocultar referência/data de gravação nesse estado, sem eliminar informação dos cálculos.
- Refeições: ações independentes, sem sobreposições com macros ou seta. Mobile: duas linhas estáveis, nome e ações em cima, macros em baixo, seta na coluna lateral centrada; abrir/fechar sem saltos de layout. A região livre do cabeçalho também expande, sem interferir com botões.
- Macros da refeição e da opção alinhadas pela grelha nutricional real dos alimentos **em fluxo CSS, nunca com `position:absolute`**. Recalcular em resize. Conteúdo compacto do editor a partir do limite intermédio de 1240 px; em 831–1100 px reorganizar alimentos em duas linhas conforme espaço. Não alterar o breakpoint geral da navegação (830 px).
- Campos e ações de adicionar alimento e nota com 48 px; preservar opções, gramagens, estados e validações. Guardar neutro com feedback positivo transitório; Publicar conforme disponibilidade; Apagar destrutivo. Não empilhar novas regras responsivas contraditórias.

## 7. Bibliotecas

### Regras transversais

- Cards e filtros acompanham superfície contextual da secção 1. Em mobile, margens iguais às aprovadas em Início, **cards independentes por item**, sem contornos fortes.
- Ações rápidas editar/eliminar em posição e dimensões uniformes, normalmente no topo direito do cartão mobile; usar Hugeicons oficiais. Campo label/valor sem recuos internos divergentes. Fotografias sem fundo CSS opaco e com `object-fit:contain` onde aprovado.
- **Todas** as categorias, associações e estados em pills seguem secção 2 (26 px, 11 px/400, 7%/12%), sem exceções por biblioteca.

### Alimentos

- Filtros Pesquisa + Categoria num card principal; cada controlo em subcard de duas linhas, sem barra de input interna. «Novo alimento» fora do card de filtros.
- Desktop: tabela com scroll interno em janela estreita, dados nutricionais tabulares. Mobile: um card por alimento com quatro valores kcal/P/HC/G em subcards neutros; ações no topo direito.
- Novo/Editar alimento: campos label/valor com uma única superfície, sem bordas decorativas nem zoom Safari.

### Suplementos

- Manter os cards e formulários já aprovados, alinhamento dos botões «Novo» e das ações rápidas com as restantes bibliotecas; prescrições, doses e dados funcionais intocados. Estados informativos seguem pill universal.

### Porções Visuais

- Filtros Categoria/Pesquisar no mesmo card e superfícies de subcard, com disposição responsiva. Carregamento inicial de 16 cartões; «Ver mais (16)» e carregamento lazy de imagens. Ativa/Inativa é **controlo interativo**, mesmo que visualmente se pareça com etiqueta; preservar `aria-pressed`.
- Marcação VP com o tom identificador da paleta (secção 2.3, `#00D438`), mantendo o comportamento já aprovado, sem publicar porções por alterações cosméticas.

### Pratos

- Desktop: tabela e miniaturas sem fundo CSS opaco. Mobile: **um card por prato**; categoria e receita associada junto ao cabeçalho, ações topo direito; nome/descrição à esquerda e fotografia à direita; sem nome inglês na listagem mobile.
- Modal «Adicionar novo prato» é a referência para editar: Categoria → Nome PT → Nome EN opcional → Fotografia; upload e Guardar no mesmo fluxo, sem botão «Alterar fotografia».
- Associar receita: campo de pesquisa dentro de subcard, com lista vertical, uma receita por linha. Associação existente em subcard, nome clicável sem olho ou sublinhado; caixote independente para **desassociar**, sem eliminar a receita da biblioteca.

### Receitas — **pendente de QA visual final**

- Biblioteca > Receitas é distinta de Planeamento > Menus e receitas (gestão por jogador).
- Uniformizar categorias, estados, ações, cards mobile, fotografias e formulários pelo padrão acima. Pills no desktop **não podem voltar a ter contorno forte, peso bold ou dimensão maior que o padrão universal**. A conversa de 17/11 P2 reportou repetidas inconsistências apesar de correções; **não declarar resolvido sem validação visual**.
- A associação categoria → família cromática deve permanecer estável; a paleta textual está na secção 2.2.
- Modal Nova/Editar receita: manter estrutura e funcionalidades existentes; rever X, Cancelar, Guardar, campos, pesquisa e leitura segundo os componentes aprovados, sem modificação funcional nesta consolidação.

## 8. Planeamento

### Pesquisa de jogador

- Card principal com pesquisa em subcard e lista de resultados adequada; sem divisória decorativa entre pesquisa e abas. Sem avatar reservado quando vazio; X único discreto; subsecção ativa em preenchimento suave, sem azul intenso.

### Microciclos — calendário e eventos

- Correção após validação visual (09/12): remover também a superfície cinzenta na folha de paleta carregada posteriormente (desktop e mobile). O filtro de categoria do seletor de menus utiliza o componente comum `tm-select` em pílula, com painel de opções e fecho integrado no diálogo. Não alterar os restantes elementos do popup.

- Afinação visual dos Menus (09/12): retirar o fundo cinzento que agrupava o dia; datas e refeições coloridas diretamente no card principal. Vista diária e semanal sem quadrados redundantes, preservando a cor nutricional e os dias por definir; fotografias completas em `object-fit: contain`. Popup com lista de altura intrínseca (sem sobreposição), fotos maiores, filtros e rodapé com folga; no cabeçalho, pequeno indicador circular da cor. A publicação e o rascunho mantêm-se inalterados.

- Menus e receitas, 09/12: atribuições de almoço/jantar em rascunho local por jogador e semana; consulta diária e edição direta na vista semanal abrem o mesmo seletor (popup desktop, folha inferior mobile). Categoria, Prato completo e Texto livre; pesquisa e filtro, círculo preenchido, histórico por prato independentemente da refeição, indicação discreta de repetição na semana. Selecionar/Remover apenas alteram o rascunho; Guardar envia o lote e Retroceder repõe a versão guardada. Confirmação e indicador âmbar seguem o Planeamento; erros ficam visíveis. Histórico e acesso às receitas continuam separados.

- Afinação de 09/12: no desktop, a confirmação «Alterações guardadas» substitui temporariamente Guardar e Retroceder na mesma zona, alinhada à direita, sem fundo nem sombra, mantendo a altura útil da linha durante 3 segundos. Mobile conserva a confirmação flutuante aprovada; o temporizador e a limpeza na troca de jogador são partilhados.

- Afinação de 09/12: no calendário mensal mobile, usar «Por definir» nos dias sem classificação, mantendo o tracejado, e dar mais margem horizontal aos tiles; desktop mantém a legenda existente. Após guardar cores, apresentar «Alterações guardadas» numa confirmação flutuante de 3 segundos, em desktop e mobile, sem deslocar a página e limpa na troca de jogador. Erros continuam persistentes. Sem alterar a gravação ou o cálculo nutricional.

- Afinação de 08/12: opção B aprovada para as ações do card de refeição em desktop e mobile. Ver opções à esquerda e Repor modelo à direita, na mesma linha, sem fundo. Durante uma alteração de cor, Repor modelo mantém-se à direita; as opções da nova cor continuam indisponíveis até Guardar. Em cards excecionalmente estreitos, as ações podem quebrar linha para não sobrepor texto.

- Afinação de 08/12: durante uma alteração de cor, mostrar imediatamente a informação nutricional da cor selecionada, usando o mesmo resolvedor de planos publicados e seleções válidas, sem gravar. «Por guardar» fica sob o nome da refeição, com relógio e tonalidade âmbar independente do plano, como estado informativo sem fundo nem ação. Sem plano válido, mostrar «Valores por confirmar»; sem refeição, mostrar travessão. As opções e os resumos diário/semanal mantêm o comportamento guardado até confirmar. Repor modelo como texto e ícone de 18 px na cor da refeição em desktop e mobile, com maior destaque tipográfico. Padding desktop de 17 px, mantendo o mobile a 16 px.

- Afinação mobile de 08/12: ocultar legenda Microciclo (mantendo seletor e acessibilidade); aumentar padding dos cards de refeição para 16 px. Repor modelo como ação textual à esquerda com ícone e cor nutricional, sem fundo. Barra fixa de alterações sem contorno, fundo sólido com maior contraste, sombra suave, afastamento inferior de 24 px além da safe area e entrada por deslocamento/fade de 280 ms, respeitando redução de movimento. Desktop inalterado.

- Afinação mobile de 08/12: cabeçalho do dia com data e X na primeira linha, microciclo em pill compacto alinhado à esquerda na segunda. A barra Guardar/Retroceder é fixa no fundo exclusivamente no mobile enquanto existirem alterações pendentes, respeitando a safe area e reservando espaço para o conteúdo. Desktop mantém a barra inline. Todas as opções, incluindo a última, têm cantos de 16 px; botão de recolher circular. Ver opções mantém alinhamento à esquerda.

- Afinação de 08/12: seletores uniformes alinhados à direita, mesmo quando o nome e o seletor têm de ficar em linhas distintas. Seletores de 166 px com margem interna de 14 px à esquerda e 29 px à direita; mantêm a altura de 35 px (40 px no mobile). Ver opções sem fundo, alinhado à esquerda e com chevron em ambos os formatos; mantém área de toque e foco visível. No mobile, nome da refeição a 14 px. O painel único de opções abre imediatamente depois do card selecionado no mobile; no desktop mantém a largura total abaixo da grelha. A edição e publicação das opções não mudam.

- Revisão de 08/12: nos cards das refeições, eliminar o cabeçalho saturado interior; manter fundo nutricional suave e concentrar a cor exata do calendário no seletor pill. Seletores uniformes de 150 × 35 px (40 px de altura no mobile), à direita quando existe espaço suficiente; nos cards estreitos ficam abaixo do nome, sem comprimir o texto. «Sem refeição · Modelo» permanece numa linha. Ver opções em pill subtil na cor da refeição, com chevron que acompanha a expansão. No mobile até 680 px, uma refeição por linha. Não alterar a barra Guardar/Retroceder, calendário mensal, lógica de cor, opções e nutrição.

- Revisão de 07/12: a barra comum de alterações de cor é inline, depois dos cards das refeições/opções e antes da suplementação no detalhe do dia. Se nenhum dia estiver aberto, fica no rodapé do calendário; nunca flutua. Guardar usa pill verde suave, Retroceder pill âmbar suave, ambos com ícone. Repor modelo usa pill discreta na cor da refeição. No desktop o seletor de cor ocupa toda a largura do cabeçalho da refeição. Na vista mensal mobile com seleção individual ativa, os dias têm mais margem interna e altura; número no topo direito, classificação, pontos nutricionais e contagem no canto inferior esquerdo, abaixo dos pontos. Desktop mensal e restante navegação não mudam.

- Alterações individuais de cor: rascunho por jogador e por data/refeição, mantido ao navegar entre dias/semanas. Barra comum com aviso, total de alterações e dias, Retroceder e Guardar; confirmação ao sair da área ou mudar de jogador. Repor modelo remove a exceção individual apenas após Guardar. A pré-visualização não altera opções, médias ou publicação: valores da refeição em rascunho são atualizados depois de guardar.

- Mobile: data na primeira linha, switch Mensal/Semanal à esquerda e navegador Hoje à direita na segunda linha, sem alterar os restantes controlos. A vista semanal estica os cards por refeição à altura do maior conteúdo da linha, com estado no canto inferior direito. A vista mensal mantém sete colunas e contagem à esquerda na mesma linha do número do dia; classificação e pontos em linhas distintas. Aumentar a margem da legenda e de Adicionar evento nas duas vistas.

- **Layout atual aprovado por fotografia em 17/11 (prevalece sobre esquemas antigos):** na linha superior **«Novembro de 2026» à esquerda** e controlos **‹ Hoje › à direita**; **calendário abaixo**; botão **«+ Adicionar evento» no fundo, à direita do card do calendário**. Não mover o botão para a linha do mês nem para o topo.
- Calendário de sete colunas também no mobile; manter cores das refeições, MD/Off, hoje e seleção. Na vista semanal de Microciclos, sete colunas iguais sem coluna de refeições; nome de cada refeição discreto dentro do card acima do conteúdo, linhas com altura uniforme e adaptável, contagem de publicadas sem card, alinhada à esquerda de cada coluna. Cabeçalhos semanais de Microciclos e Menus e receitas: data à esquerda e classificação à direita, com padding lateral adaptável de 9–14 px. Nos calendários mensal e semanais, OFF mantém o vermelho suave anterior (`#FAECEE` claro / `#392427` escuro), independente das cores nutricionais e das etiquetas de eventos. No calendário mensal claro, dias comuns usam cinza neutro `#F3F3F4`, selecionados `#EFEFF1` e MD verde suave `#EAF5ED`; hoje mantém um contorno neutro de 2 px (`#89898F` claro / `#A2A2A9` escuro), sem preto ou branco puro. A seleção de outros dias, os fundos escuros e as barras nutricionais não mudam. **Geral por definir:** fundo transparente, contorno tracejado e barras nutricionais; dias definidos têm preenchimento de estado. Nas vistas semanais, o cabeçalho usa «Por definir» e o mesmo contorno tracejado; as refeições de Microciclos mantêm a cor do plano Geral com fundo suavizado e texto legível, e Menus e receitas suaviza a amostra nutricional sem alterar o card. A condição é a ausência da classificação do dia, independente da seleção individual.
- Detalhe do dia em card independente abaixo do calendário, com cartões de refeição nas cores de Planos, incluindo VP (cores da secção 2.3). Peri-treino/peri-jogo identificam o período real e mostram nutrientes sem duplicação. X do dia sem fundo nem contorno decorativo.
- **Eventos do mês — preservar imagem aprovada em 17/11:** card principal colapsável, título e contagem no cabeçalho, lista vertical simples com divisórias ténues; cada linha tem pill de evento, data/detalhe e Editar/Eliminar à direita. **Hover apenas nos botões reais**, nunca na linha informativa. Identidade de evento: Jogo verde, Treino azul, Folga rosa suave; restantes tipos com cores coerentes. Preservar a eliminação com confirmação e as regras existentes dos overrides de suplementação.
- Média semanal em card principal próprio, quatro indicadores e cálculos preservados.

### Modelo e Ajustes pós-jogo

- **Modelo — preservar a fotografia aprovada em 17/11:** matriz desktop com coluna esquerda «Dias do microciclo» em **cartões individuais por dia**, separados visualmente dos seletores coloridos de Pequeno-almoço, Almoço, Lanche, Jantar e Ceia. Sem faixa contínua a atravessar toda a linha. MD com cartão verde suave, Off rosa suave, restantes neutros; ponto de estado próprio. «Sem refeição» transparente com contorno funcional subtil; seletor com raio 12 px e chevron. No mobile manter os cartões expansíveis com cinco barras e campos, sem contagem redundante.
- Seletores nutricionais têm preenchimento cromático próprio (não são pills). As alterações de cor no Modelo são guardadas automaticamente, com herança e endpoint existentes.
- «Ajustes pós-jogo»: card principal colapsável, cenários em subcards; designação **«Igual ao modelo»**, sem «3 intervalos» redundante. Três linhas «0 min · Não jogou», «1–29 min», «30–59 min» sem barras ou indicadores adicionais.
- Ícone de cabeçalho: **Hugeicons FootballIcon**, substituindo apito desenhado à mão. Apenas o chevron roda. Feedback mobile na **superfície do próprio card** nos dois temas, não em pseudo-overlays retangulares; preservar scroll de abertura e foco. Desktop: hover nos seletores editáveis, não nos cartões informativos de dias.

### Menus e receitas (Planeamento)

- Menus diários e semanais conservam gravação automática e histórico por jogador. A semana tem sete dias (Seg–Dom) e refeições Almoço/Jantar, com nome completo, cores nutricionais e fotografias de pratos efetivos; categorias genéricas **não recebem fotografia placeholder**.
- Vista diária: controlos à esquerda, fotografia do prato à direita quando existe; apenas um X acessível na pesquisa. Cards e inputs usam superfícies contextualizadas.
- Histórico: desktop com **Data | Microciclo | Almoço | Jantar**. Mobile com **um cartão por data**. Pesquisa só por pratos completos realmente correspondentes, mostrando apenas almoço/jantar que coincide; sem resultados acessórios. Paginação por 12 datas e realce subtil das ocorrências; sem filtro repõe as duas refeições.
- Vista semanal no mobile com scroll horizontal e snap por dia; manter alturas e legibilidade. Em Planeamento > Receitas, o card colapsável e os filtros de categorias seguem as superfícies corretas; não confundir com a Biblioteca > Receitas.

### Registos

- Comparar consumo com prescrição guardada, respeitando a alternativa `option_index` efetivamente escolhida; não marcar alternativas não escolhidas como alimentos omitidos. «Parcial» quando há omissão ou redução; aumentos apenas com alimentos previstos consumidos podem ser «Consumido + Alterações». Preservar cautela quando o snapshot não permite comparação segura.
- Energia e totais de macros no resumo sem casas decimais **apenas na apresentação**; cálculos internos com precisão integral. Anéis kcal/proteína/hidratos/gordura; valores consumidos de proteína `#47B7F5`, hidratos `#FF9872`, gordura `#EED072`, com leve destaque semibold 600; objetivos neutros e mais discretos.

## 9. Acessibilidade, QA e manutenção

- Validar: desktop largo/estreito, tablet, mobile, temas claro/escuro, Safari/iPhone, teclado, foco e áreas de toque; não sacrificar acessibilidade para remover contornos decorativos.
- Distinguir **regra documentada**, **código alterado**, **testes aprovados**, **deploy Live** e **QA visual autenticado**. Nenhuma destas etapas substitui outra.
- Tokens principais: `static/admin-surface-palette.css`; estilos partilhados `static/tm-design-system.css`; Planos `static/admin-plans-native.css`; Receitas `static/admin-recipes.css`. Os pontos de entrada do Admin referenciam os assets com versões de cache: atualizar apenas quando houver alteração autorizada de código.
- Manter alterações visuais isoladas no Admin; nunca modificar o código da branch `main` para resolver questões estéticas do Backoffice.
- **Histórico:** [arquivo integral de decisões e correções anteriores](historico/GUIA_VISUAL_BACKOFFICE_pre_consolidacao_2026-11-17.md). Em caso de divergência entre uma regra histórica e este guia, prevalece a regra atual aqui registada.

## 10. Pendências documentais e de implementação

1. **Pills:** o padrão único 26/11/400, 7%/12% está **aprovado como documentação**, mas a aplicação real pode conter estilos legados; a uniformização de CSS necessita de autorização própria.
2. **Receitas no desktop:** o contorno e as dimensões das categorias ainda não tinham sido validados visualmente na conversa P2; não declarar concluído.
3. **Mapeamento de categorias:** as 12 famílias cromáticas estão documentadas, mas não declarar uma correspondência nome → cor como garantida sem verificar os registos reais.
4. **Peri-treino/Peri-jogo:** preservar os tokens cromáticos existentes; completar uma tabela de cores específicas apenas após a respetiva verificação.
5. **Guia vs CSS:** esta consolidação **não modifica nem audita exaustivamente a cascata CSS**. Corrigir divergências no código só mediante pedido explícito.

**Nota de edição:** esta versão retira do manual operativo cronologias e tentativas substituídas; elas permanecem no arquivo integral e nos commits GitHub. Nenhum comportamento do produto foi alterado pela edição deste documento.


## The Mile Select — listas e pesquisa de pessoas (18/11/2026)
**Decisão aprovada:** uma família visual de listas para Jogadores, Biblioteca (Alimentos, Porções Visuais, Pratos e Receitas), Planos, Planeamento, Avaliações e Formulários; desktop/mobile, temas claro/escuro.
- **Seleção simples:** campo com seta ChevronDown, superfície e borda suaves, painel com raio 14 px, opções com mínimo 44 px, selecionada com fundo neutro suave e visto; hover apenas em dispositivos com rato, foco visível, Escape para fechar. Listas longas (mais de 9 opções) têm pesquisa no painel; máximo 300–320 px com scroll.
- **Pesquisa + sugestões:** manter a barra de pesquisa *e* a lista suspensa dependente do texto; não substituir por um select simples. A lista usa a mesma superfície e linhas da seleção simples. O filtro e a seleção continuam associados ao ID interno da pessoa.
- **Pessoas:** avatar circular de 40 px com fotografia real quando existir; caso contrário, iniciais num círculo neutro; se não houver nome, ícone User03Icon. Nome completo sem username por defeito. Apenas quando existirem nomes iguais mostrar username como segunda linha, tanto nos resultados como no valor selecionado onde haja risco de ambiguidade. Não proibir nomes iguais; todas as operações usam o ID único do cliente, nunca o nome.
- **Performance:** miniaturas otimizadas quando disponíveis, lazy loading, cache e sem descarregar fotografias originais para avatares. Não criar URLs de imagens artificiais nem expor identificadores privados.
- **Implementação progressiva:** o select nativo continua a ser a fonte de verdade, e eventos input/change devem chegar aos handlers existentes; seletores já personalizados (Planeamento, Avaliações, Formulários, pesquisa de Jogadores) mantêm os handlers e precisam de verificação funcional antes de acrescentar avatar/username condicional. Não converter os selects ocultos usados como suporte desses componentes.
- **QA obrigatória:** verificar abertura, seleção, teclado, Escape, clique fora, scroll, filtros dependentes, criação/edição, temas e viewport; nenhuma alteração visual equivale a validação funcional concluída.

### Decisões de listas confirmadas (18/11/2026)
- Até 10 opções: abrir diretamente, sem pesquisa interna. Mais de 10: pesquisa interna com campo destacado, separação das opções e scroll.
- Seleção de pessoas: apenas uma barra de pesquisa com sugestões; nunca duplicar pesquisas.
- Manter a pesquisa geral ao lado do filtro Categoria nas bibliotecas, pois pesquisa o nome do alimento/prato/receita e não a categoria.
- Opção selecionada: destaque neutro de fundo, sem visto. Campos fechados preservam as duas linhas, cor e chevron originais. Não substituir o invólucro visual aprovado por um botão adicional.


## Registos de consumo — integração com a app (20/11/2026)

- A app de jogadores e o backoffice administrativo são publicados em **branches e serviços separados**. Os registos de Intra-jogo gravados por timing são disponibilizados numa tabela independente, `v2_consumption_timing_records`.
- A consulta de registos do backoffice é **exclusivamente de leitura**. Os registos antigos de `v2_consumption_records` têm precedência quando coexistem com um agregado de timing do mesmo atleta, dia e evento; não duplicar energia nem criar/migrar registos no serviço administrativo.
- Dentro de um único card **Jogo**, mostrar os momentos registados (Pré-aquecimento, Pós-aquecimento, Intervalo, etc.), cada um com estado, valores consumidos e lista dos alimentos. O resumo do dia soma cada parcela exatamente uma vez e os indicadores de alterações distinguem registos editados de confirmações completas.
- Os identificadores internos são traduzidos apenas na interface, mantendo os valores originais da API: `pre_training` → **Pré-treino**, `post_training` → **Pós-treino**, `pre_match` → **Pré-jogo**, `intra_match` → **Jogo**, `post_match` → **Pós-jogo**.
- Ao consultar um dia sem registos, apresentar «Sem registos» como atualmente. O seletor de data permanece independente: **20/11 e 21/11 não são intercambiáveis**. Se a tabela de timings ainda não existir num ambiente de teste, manter a leitura de registos legados, sem erro nem alterações à base de dados.
- O layout dos timings reutiliza a família de cards da área Registos e os tokens existentes. Não modificar o card universal da app nem a prescrição.

- **Intra-jogo — timing adicionado pelo jogador (20/11):** registo independente sinalizado por `prescription.origin='player_added'`; no detalhe do momento apresentar etiqueta neutra **«Adicionado pelo jogador»**, alimentos/gramagens da biblioteca, kcal calculadas e estado **Consumido** quando foram ingeridos. O estado técnico `partial` continua guardado para contabilização; não o interpretar como incumprimento de um alimento prescrito quando o timing inteiro foi acrescentado. Os momentos planeados permanecem inalterados; o resumo do dia agrega os consumos uma vez. Compatível apenas de leitura, sem editar prescrição ou criar dados no backoffice.

## 10. Paleta The Mile e novo Início — 26/11/2026

- **Superfícies passam à paleta da marca** (tokens em `admin-surface-palette.css`): escuro fundo `#141416`, card `#1E1E20`, subcard `#27272A`, campo `#333333`, hover `#3A3A3D`, texto `#F5F5F7`/`#939397`; claro fundo `#F5F5F7`, card `#FFFFFF`, subcard `#EDEDEF`, campo `#E2E2E5`, hover `#D9D9DC`, texto `#1E1E20`/`#636366`. Divisórias em cinzento neutro (sem azul).
- **Azul da marca** como destaque e ação principal: `--tm-brand` `#6E8DB0` (escuro) / `#3F526F` (claro); `--tm-action-main-*` usa-o. Não é estado: estados mantêm verde/âmbar/vermelho (secção 2.1).
- **Três camadas no máximo**: fundo → card → item. Listas simples usam divisórias, não cards dentro de cards.
- **Início**: data + «Bom dia/Boa tarde/Boa noite, Nome»; blocos assentam diretamente no fundo; «Hoje» é uma linha do tempo vertical com duas colunas, **Agenda** (marcações e reuniões, com agenda bloqueada às riscas) e **Jogadores** (jogos, aniversários, viagens), linha da hora atual e itens do dia todo no topo; no telemóvel um seletor Agenda | Jogadores. Microciclo semanal com a mesma leitura (classificação + pontos de cor das refeições), hoje em azul suave.
- As cores fixas antigas iguais aos tokens anteriores foram substituídas pelos novos valores nos CSS do Admin; outras cores funcionais (planos, categorias, MD/Off, estados) ficam iguais.

## Cantos aninhados (concêntricos) — regra aprovada a 29/11/2026

Aplica-se a **todas** as vistas (App de Jogadores, App de Chefs e Backoffice/Alva) sempre que um elemento arredondado (botão, imagem, ícone, campo, cartão interior, segmento) está dentro de outro elemento arredondado com superfície visível (fundo, borda ou sombra).

1. **Partilhar o centro:** raio interior = raio exterior − distância à aresta. Ex.: cartão 12 px com padding 4 px → elemento 8 px. A folga fica igual em toda a volta, incluindo no canto.
2. **Contar a borda:** a distância mede-se a partir da aresta **exterior** do contentor, por isso a borda (mesmo de 1 px) também se subtrai: raio interior = exterior − borda − padding.
3. **Exceção para espaçamentos grandes:** o raio interior nunca desce abaixo de **metade** do raio do contentor (nunca fica quadrado). A partir de uma distância igual ao raio do contentor, o elemento regressa gradualmente ao **seu próprio raio**, que recupera por completo quando a distância chega a **2×** o raio do contentor.

| Distância à aresta (d), contentor de raio R | Raio interior |
|---|---|
| d ≤ R/2 | R − d |
| R/2 < d ≤ R | R/2 |
| R < d < 2R | transição linear de R/2 até ao raio próprio |
| d ≥ 2R | raio próprio do elemento |

Exemplos com cartão de 13 px: padding 4 → 9 px; padding 6 → 7 px; padding 8 a 13 → 6,5 px; padding ≥ 26 → raio próprio.

**Implementação:** `static/tm-nested-corners.js`, carregado em todas as páginas, mede a posição real de cada elemento e aplica a regra canto a canto, incluindo conteúdo dinâmico (cartões abertos/fechados, folhas, listas). Só ajusta elementos que já têm cantos arredondados (nunca arredonda o que é quadrado) e ignora pills e círculos. Novos componentes ficam automaticamente conformes; não é preciso calcular raios interiores à mão no CSS.

## Planos — editor de criação/edição (29/11/2026)

Proposta aprovada no canvas «Editor de planos — backoffice». Implementação em `static/create-plan.js` e `static/create-plan-editor.css` (carregado depois das restantes folhas).

- **Desktop (≥ 1100 px):** refeições numa coluna fixa à esquerda, com «+ Adicionar refeição» sempre visível no fundo; a refeição escolhida abre à direita (há sempre uma aberta). As refeições reordenam-se arrastando ⠿ na coluna.
- **Tablet e mobile:** lista de refeições; ao abrir uma, ficam só as suas opções (refeição em foco). Barra fixa em baixo: «+ Refeição» (sem refeição aberta) ou «+ Adicionar alimento ou nota» (com refeição aberta).
- **Botões:** um só botão principal, **Adicionar**, num painel com a escolha Alimento | Nota. «+ Opção» é um separador junto às opções. «Duplicar opção», «Apagar opção» e «Apagar refeição» ficam em menus ⋯.
- **Folha «Adicionar» (mobile):** pesquisa com a nota do alimento em cada resultado (dose standard), nota destacada depois de escolher, botões −/+ de 10 g e atalhos de dose lidos da nota (ex.: «1 iogurte · 170 g»), que também preenchem a quantidade apresentada.
- **Reordenar alimentos e notas:** só a pega ⠿ à esquerda (sem texto de ajuda nem modo Organizar). Arrastar com rato ou dedo: as outras linhas afastam-se em tempo real, a página rola perto das margens e há vibração ao pegar e ao mudar de lugar; no mobile a pega tem 44 × 48 px. Teclado: pega focada + ↑/↓. As alternativas movem-se com o alimento principal.
- **Apagar opção / refeição:** confirmação no próprio menu ⋯ (o botão passa a «Confirmar: apagar …»), sem janelas do browser.
- **Notas do alimento:** sempre em cor neutra de baixo contraste (tokens do tema), em modo claro e escuro.
- Título da coluna: «Refeições» (sem maiúsculas).
- **Ajustes 29/11 (2):** «Opção N» e o título da opção na mesma linha e no mesmo tamanho; lápis de mudar o nome logo a seguir ao nome da refeição; um único menu ⋯ à direita dos separadores com Duplicar opção, Apagar opção e Apagar refeição; escolher a refeição a adicionar numa janela (folha de baixo em mobile), não no fundo da página; em mobile, «+ Adicionar refeição» é um botão no fim da lista de refeições (não fixo).
- **Ajustes 29/11 (3):** **Guardar** guarda e publica num só passo (o botão Publicar deixa de aparecer). O primeiro toque muda o botão para «Confirmar: guardar e publicar» (6 s); o segundo guarda e publica. Em mobile, «+ Adicionar alimento ou nota» é um botão no fim da refeição aberta, acima de Guardar/Apagar plano (sem barra fixa).
- **Ajustes 29/11 (4):** menus ⋯ por nível — um no fim da linha do nome da refeição (Duplicar refeição, Apagar refeição) e outro no fim da linha do título da opção (Duplicar opção, Apagar opção); o menu junto aos separadores deixou de existir. «Opção N» numa linha (13 px, Regular 400, cor secundária) e o título da opção por baixo (20 px, Semibold 600; 17 px em mobile), como as etiquetas sobre valor (secção 3).
- **Ajustes 29/11 (5):** ações do editor só com **Apagar plano** (preenchimento muito leve, cor de perigo) e **Guardar** (cor de contraste: `#6E8DB0` escuro / `#3F526F` claro) lado a lado à direita; sem estado «Guardado» (se nada mudou, Guardar apenas avisa que está tudo guardado e publicado). «+ Adicionar alimento ou nota» em mobile usa a mesma cor de contraste.
- **Ajustes 29/11 (6) — tudo pelo ⋯:** ⋯ da refeição: ✎ Editar refeição (mudar o nome), Duplicar refeição, Apagar refeição; ⋯ da opção: ✎ Editar opção (título), ⇅ Reordenar alimentos, Duplicar opção, Apagar opção — sempre ícone + texto. As pegas ⠿ só aparecem em **Reordenar alimentos** (como na Apple Music), com «Concluído» para sair; fora desse modo deslizar só faz scroll. Em mobile/tablet, tocar em qualquer sítio de um cartão de refeição fechado abre-o; aberto, fecha pela linha do nome.
- **Ajustes 29/11 (7) — mobile:** ⋯ e seta da refeição alinhados com o nome; «+ Opção» com texto centrado (altura mínima 48 px); fora de Reordenar, as linhas de alimentos/notas não reservam espaço para ⠿; mais espaço entre «+ Adicionar refeição» e Apagar plano/Guardar; título da opção usa a largura toda.
- **Ajustes 29/11 (8):** ⋯ e seta da refeição dentro da linha do nome (alinhados ao meio, sem posições fixas); ⋯ da opção ao meio da linha «Opção N». Notas com lápis (desktop) para editar. **Mobile:** cada alimento/nota tem só ⋯ (Equivalência, Editar, Apagar / Editar, Apagar) em vez de 3 ícones; Editar alimento e Editar nota abrem numa janela no topo do ecrã com campos de 16 px e Cancelar/Guardar de 52 px, para o teclado não tapar o conteúdo.
- **Ajustes 29/11 (9) — mobile:** ⋯ e seta dos cartões de refeição encostados à direita; «Editar refeição» abre os nomes numa janela própria (2 colunas, nome atual destacado, Cancelar).

### Planos — fluxo de criação e edição (30/11)
- Criar: «+ Criar plano» → editor vazio com «+ Adicionar refeição» → nome da refeição (folha) → Opção 1 criada sozinha com «+ Nota» e «+ Alimento» → folha com «‹» para voltar e «OK» → volta à opção (mais alimentos/notas ou «+ Opção») → «Terminar refeição» fecha o cartão → «+ Adicionar refeição» ou «Terminar plano».
- «Terminar plano» / «Terminar edição» abre uma folha com Jogador, Tipo de plano e o nome resultante, e os botões «Guardar rascunho» e «Publicar» («Publicar alterações» se já estava publicado). Jogador e tipo deixam de aparecer no topo do editor.
- O editor não mostra Guardar, Apagar plano nem «+ Novo plano». Apagar fica só na lista de planos, no ⋯ de cada plano (confirmação no próprio menu; planos publicados não podem ser apagados).
- Etiqueta de estado no topo: «Rascunho», «Alterações por publicar» ou «Publicado». Planos já guardados guardam-se sozinhos em rascunho; o cliente continua a ver a versão publicada até publicar.
- Nunca se pergunta «guardar alterações?». Ao voltar (‹ Planos) num plano novo por terminar aparece «Guardar antes de sair?» com «Sair sem guardar».
- Cada alimento mostra a nota de dose por baixo do nome (também em mobile) e o ⋯ à direita (Equivalência, Editar, Apagar).
- Todas as vistas têm retroceder: ‹ Planos no editor, ‹ nas folhas Adicionar e Terminar plano.
- Lista de planos (30/11): cada plano tem só o ⋯, com Editar, Gerar PDF e Apagar plano (vermelho, confirmação no menu). Sem lápis nem PDF soltos.
- Cantos aninhados — regra 4 (30/11): quando um canto de um elemento é ajustado por estar perto do canto do contentor, os quatro cantos desse elemento passam a ter o mesmo raio (só em elementos com os quatro cantos iguais).

### Barras de pesquisa (30/11) — estilo do campo de pesquisa do iOS, igual em todo o backoffice
- Uma linha, sem rótulo visível (rótulo só para leitores de ecrã). Lupa cheia de 15 px à esquerda (a 10 px), texto «Pesquisar <coisa>» sem reticências.
- Altura 36 px e texto 15 px no desktop; 40 px e texto 17 px no mobile. Largura fluida. Raio 10 px.
- Fundo cinzento translúcido como no iOS: escuro rgba(118,118,128,.24), claro rgba(118,118,128,.12). Sem borda e sem contorno de foco (só o cursor), como no iOS.
- Lupa e texto de ajuda: escuro rgba(235,235,245,.6), claro rgba(60,60,67,.6).
- × para limpar: círculo cheio cinzento de 17 px com × no centro, só quando há texto; um só × por campo.
- Lista de resultados: linha destacada com fundo suave; foto e subtítulo opcionais.
- Teclado: ↓ ↑ percorrem os resultados; Enter escolhe o destacado (ou o único); Esc fecha a lista, depois apaga o texto, depois sai do campo.
- Implementação: `static/tm-search.js` + `static/tm-search.css` em todas as páginas do backoffice; a lupa e o × são elementos reais (o Safari ignora imagens de fundo em campos de pesquisa). Qualquer `input` de pesquisa (type="search", inputmode="search", role="combobox" ou placeholder «Pesquisar…/Procurar…») fica assim automaticamente; um botão de limpar próprio é reaproveitado. Excluir: `data-tm-search-off` num antepassado.
- Cartões que só têm a barra de pesquisa (Suplementos, seletor de jogador de Avaliações e Formulários) não desenham cartão: a barra fica direta na página.
- Avaliações e Formulários (opção C, 30/11): o seletor de jogador fica na linha do «‹ Início» (desktop) — pesquisa ao centro (até 520 px), foto de 44 px encostada à direita, sem cartão. No mobile: pesquisa e foto de 40 px à direita, na mesma linha.

### Avaliações — gráfico e formulário (30/11)
- Gráfico de evolução: eixo vertical em unidades (valores inteiros, passos inteiros); média arredondada às unidades («Média 49 mm»).
- Linha do gráfico branca (#F5F5F7; no modo claro #1D2330), para não se confundir com o verde dos marcadores e rótulos.
- Nova avaliação (e Editar) abre em popup: centrado no desktop (até 920 px), folha a subir de baixo no mobile; fundo escurecido, Esc ou clique fora fecham (com a confirmação existente).

### Planos — macros na mesma linha (30/11)
- Desktop (≥ 831 px): refeição, opção e cada alimento mostram kcal · P · HC · G na mesma linha do nome, à direita, em colunas fixas (84/64/64/56 px, 16 px entre colunas) alinhadas entre os três níveis; um só ⋯ à direita dos números. Números sem unidades; uma legenda «kcal · P (g) · HC (g) · G (g)» por cima dos alimentos.
- A nota da biblioteca só aparece ao adicionar ou editar o alimento, nunca na lista. Editar alimento abre sempre em popup (desktop e mobile).
- Ações no ⋯: refeição (Editar, Duplicar, Apagar), opção (Editar, Reordenar, Duplicar, Apagar), alimento (Equivalência, Editar, Apagar), nota (Editar, Apagar).
- Separadores das opções: título + kcal e macros (P, HC, G).
- Mobile: kcal e macros na linha de baixo, ⋯ à direita do nome.

### Botões de ação (30/11) — regras iOS
- Um só botão cheio (principal) por ecrã; os restantes tingidos (fundo azul suave + texto azul) ou simples (só texto).
- Principal: escuro #4A6F99 / claro #3F526F, texto branco, semibold (contraste ≥ 4,5:1; o antigo #6E8DB0 ficava em 3,4:1).
- Tingido: escuro fundo rgba(110,141,176,.16) e texto #9DB8D6; claro fundo rgba(63,82,111,.10) e texto #3F526F.
- Ações grandes (Adicionar, Terminar refeição/plano): 50 px de altura, cantos 12 px, texto 17 px semibold.
- Estados: rato por cima ligeiramente mais claro; pressionado escurece e encolhe para 97% (0,12 s); desativado a 40%.
- Implementação: `static/tm-buttons.js` + `tm-buttons.css` em todas as páginas do backoffice. Botões com a cor antiga são reconhecidos sozinhos; para marcar à mão: `data-tm-btn="primary"` ou `data-tm-btn="tinted"`; excluir: `data-tm-btn-off` num antepassado.

## Navegação lateral por categorias (30/11/2026 — opção C)

- **Desktop (≥ 831 px):** Início · **Clientes** (Clientes, Avaliações) · **Nutrição** (Planos, Planeamento, Biblioteca) · **Marcações** (Consultas, Agendamentos) · **⋯ Mais** (Formulários, Traduções) · em baixo Definições e Minha conta.
- Títulos das categorias: sem maiúsculas, 13 px, peso 400, cinzento `#8E9097` (claro `#6B7280`). Com a barra fechada (só ícones) passam a um separador fino.
- **Biblioteca** e **Mais** abrem por **clique** um painel ao lado da barra (220 px, raio 14, itens de 40 px). Nunca abrem ao passar o rato. Fecham com clique fora, Esc, ao escolher uma opção ou ao sair da barra.
- **Mobile:** a navegação horizontal mantém-se como estava.
- **Topo do ecrã (iOS):** o fundo de `html` e a `meta theme-color` acompanham o fundo da página (e o tema), para não aparecer uma faixa escura à volta dos ícones da barra de estado.
- Ficheiros: `static/tm-nav.js`, `static/tm-nav.css`.

## Letra e ícones (01/12/2026)

**Letra:** Inter Tight em tudo (backoffice e app do cliente). Os SF da Apple não podem ser usados em sites, por isso fica a Inter Tight, a mais próxima.
- A fonte é servida pelo próprio site (`/tm-type.css` + `/fonts/inter-tight-*.woff2`, variável 100–900). O Google Fonts era bloqueado pela política de segurança e a página caía no Arial.
- Pilha única: `Inter Tight,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif`. Sem Arial. Campos, botões e menus herdam a letra.

**Ícones:** conjunto único `tm-symbols.js` / `.css`, desenhado pelas regras dos SF Symbols (não usa os desenhos da Apple — a licença só permite apps nativas).
- Grelha 24, traço redondo 1,8 (acompanha o texto regular), cor do texto. Contorno por defeito; preenchido para seleção; círculo para tamanhos pequenos; vermelho só para apagar.
- Nomes: chevron.down/up/right/left, xmark, xmark.circle.fill, trash, pencil, ellipsis, checkmark, plus, magnifyingglass, line.3.horizontal, arrow.triangle.2.circlepath, lock, lock.open, bell, calendar, eye, eye.slash, exclamationmark.triangle, square.and.arrow.down/up.
- Uso: `tmSymbol("trash")` devolve o `<svg>`; `<span data-tm-symbol="trash"></span>` é preenchido sozinho.
- Os caracteres usados como ícone (⋯ × ‹ › ⌄ ⌃ ✓ ⠿) são trocados automaticamente pelo desenho quando são o único conteúdo de um botão ou marcador. Não usar caracteres como ícone em código novo.
- Animação: `tm-symbol-bounce` ao confirmar; respeita «reduzir movimento».

## Ações das listas num único ⋯ (01/12/2026)

- Nas bibliotecas (Alimentos, Suplementos, Pratos, Receitas), em desktop e mobile, editar e apagar ficam num menu ⋯ por linha (`tm-row-menu.js/.css`): Editar primeiro, Apagar a vermelho em último. Os botões originais continuam escondidos e fazem a ação.
- No editor de planos, a refeição fechada mostra ⋯ e a seta de abrir (⌄); editar está dentro do ⋯. Os ícones do conjunto único não são trocados pelos antigos (Hugeicons).

## Agenda do Início (01/12/2026)

- A hora do eixo a menos de 20 min da hora atual esconde-se (ex.: às 14:15 não aparece 14:00), como no Calendário do iOS. A linha da hora atual atualiza-se a cada 30 s.

## Arredondamentos (01/12/2026)

- **Notas e alimentos com o mesmo tamanho de letra e a mesma margem esquerda** no editor de planos (13 px até 830 px, 12 px no desktop).
- **kcal sempre à unidade** em todo o backoffice (refeição, opção, alimento, cartões das opções, totais, Biblioteca). Proteína, hidratos e gordura com até 1 casa decimal.

## Retroceder, idioma e pré-visualização do plano (01/12/2026)

- **Retroceder:** em todas as páginas só a seta ‹ (área de toque 44 px), sem texto; o nome do destino fica no rótulo de acessibilidade («Voltar a Planos»).
- **Botão de idioma:** sempre com a mesma altura do botão ao lado («Editar», «+ Novo …»), raio 12, ícone 18 px; sem vizinho, 40 px.
- **Pré-visualização do plano:** só os cartões coloridos das refeições têm fundo; o resumo (cliente, plano, totais) e o grupo das refeições ficam sem cartão.
- **Editor do plano:** os totais também ficam sem cartão; a etiqueta de estado («Publicado») alinha por baixo do nome do cliente + tipo de plano.

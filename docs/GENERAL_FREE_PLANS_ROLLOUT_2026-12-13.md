# Plano geral e Plano livre — implementação faseada (13/12/2026)

Estado: **rascunhos técnicos apenas; não publicar nem fazer deploy desta fase isolada**.

- Geral: plano convencional cinzento, inclusive para Consulta sem microciclo e como alternativa explícita em refeições de jogadores. Não substituir silenciosamente cores antigas.
- Livre: branco, todas as refeições habituais opcionais; estimativa pelos alimentos/receitas ou manual, com flags independentes por refeição (alimentos ocultos, informação nutricional visível por defeito) e orientações gerais. Menus em texto livre continuam a servir as indicações por data.
- Estimativas integram o total **previsto**, mesmo quando ocultas no card; não constituem consumo efetivo. Macros manuais desconhecidos são nulos, não zero. Não misturar modos nem somar duas vezes.
- Rascunho e publicação continuam independentes. Nesta fase a publicação de Livre é bloqueada explicitamente até ambos os leitores suportarem o contrato.
- Próximos passos antes de qualquer merge: editor, cálculo/preview/PDF, resolução do calendário e alternativas, cliente Consulta sem microciclo, filtros e cores desktop/mobile, app de jogadores e chefs conforme aplicável, traduções PT-PT/EN-GB, registos de consumo, histórico e testes ponta a ponta. Verificar bases de produção e garantir que os novos tipos só ficam atribuíveis quando todos os leitores estiverem preparados. Sem alteração de dados existentes ou deploy.

Decisões confirmadas: um único Geral e um único Livre por cliente; o Geral da classificação do microciclo mantém-se intacto. O filtro da biblioteca continua dinâmico. A fase de rascunho inclui configuração no editor e cálculo manual no resumo; publicação permanece bloqueada. Antes do merge: confirmar UI nativa, PDF, traduções, modo de criação e validação em browser.

A integração do Geral no calendário e no resolver está em teste, com `MILE_GENERAL_PLAN_ENABLED=1` apenas no ambiente de validação. Por defeito permanece desativada em ambos os serviços. O início de vigência e o histórico de republicações devem ser validados antes de ativar a funcionalidade.

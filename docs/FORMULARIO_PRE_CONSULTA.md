# Formulário pré-consulta

Formulário próprio (substitui o Google Forms) que o cliente preenche antes da primeira consulta.

## Onde vive

- Página pública: `https://themile.pt/apps/the-mile-booking/formulario?t=<código>`.
  Passa pelo app proxy Shopify já instalado (**The Mile Booking**), que assina cada pedido.
  O backend só responde com assinatura válida (`verify_proxy_signature`). A página não abre no admin nem na app dos jogadores.
- Não fica indexada (`noindex`) e só abre com o código do link (aleatório, 43 caracteres).
- O link fica válido 120 dias. Se expirar, voltar a copiar o link no backoffice renova o prazo (o código mantém-se).

## Backoffice

- **Consultas → ficha do cliente → Formulário pré-consulta**: estado (link ainda não criado / por preencher / recebido), **Copiar link** e **Ver respostas**.
- **Modo consulta → passo Formulário** (só primeiras consultas, e é o passo inicial): respostas por secção, frequências alimentares e dia típico.
- **Nota → A ter em conta**: alergias, intolerâncias, medicação e patologias, vindas do formulário, mais as notas do perfil.

## Dados

- Tabela `consult_forms` (aditiva): um formulário por cliente, `answers_json`, estado `pending`/`submitted`, data do consentimento.
- As perguntas seguem o «Formulário The Mile» (Google Forms) e estão definidas uma só vez em `consult_forms_v2.STEPS` (página e backoffice usam a mesma definição). Lista completa: [FORMULARIO_PRE_CONSULTA_PERGUNTAS.md](FORMULARIO_PRE_CONSULTA_PERGUNTAS.md).
- Ao enviar, preenche no perfil **apenas os campos vazios**: data de nascimento, sexo e altura. Nunca substitui o que a equipa registou nem altera nomes, marcações ou pagamentos.
- Depois de enviado, o cliente pode rever e alterar as respostas pelo mesmo link; não pode retirar o consentimento.

## Ainda por fazer

- Incluir o link nos emails de marcação (hoje copia-se no backoffice e envia-se por email/WhatsApp).
- Versão em inglês.
- Envio da fotografia do cliente.
- Fotografias das porções (proteína e hidratos aparecem só em gramas).

## Link no email de confirmação da encomenda

O email da Shopify não conhece o token de cada cliente, por isso o botão aponta para
`https://themile.pt/apps/the-mile-booking/formulario/encomenda?o=<id da encomenda>&s=<assinatura>`.

- A assinatura é calculada no próprio modelo Liquid:
  `{%- assign form_sig = id | append: '' | hmac_sha256: '<MILE_FORM_EMAIL_SECRET>' -%}`.
- A mesma chave fica no Render em `MILE_FORM_EMAIL_SECRET` (mínimo 32 caracteres). Sem ela, o link mostra
  "Este link não está disponível" e nada mais muda.
- A rota passa pelo app proxy assinado (como o resto do formulário) e só existe no admin.
- Encontra a marcação paga dessa encomenda e o cliente de consulta ligado. Se ainda não houver ligação, corre a
  ligação automática (mesma regra do backoffice: 1 cliente com esse email → liga; nenhum → cria "por confirmar";
  vários ou sem email → fica para a equipa). Cria o formulário se faltar e redireciona para o link com token.
- Se o pagamento ainda não chegou ao backoffice, mostra "A preparar o teu formulário…" e tenta de novo a cada
  5 segundos durante 2 minutos.

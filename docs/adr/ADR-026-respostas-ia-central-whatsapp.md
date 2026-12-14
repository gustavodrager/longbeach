# ADR-026 — Respostas redigidas por IA na Central WhatsApp

> **Retirado em 14/12/2026** ([ADR-030](ADR-030-simplificacao-do-produto.md)): telas, rotas e tarefas desta área saíram do produto. O texto abaixo é histórico.

Data: 03/12/2026. Estado: implementação local; publicação, chave de IA e ativação dependem de operação aprovada.

Substitui no [ADR-020](ADR-020-central-whatsapp.md) apenas a regra de que a IA não escreve texto. As demais decisões continuam: transporte, permissões, confirmações, outbox, dados pessoais montados pelo servidor e auditoria sem conteúdo.

## Contexto

O proprietário pediu para trazer ao Long Beach os recursos de atendimento do Parsero: sugerir resposta, responder sozinho, alertar conversa sem resposta e usar respostas prontas e material de referência. O Long Beach continua standalone: os recursos foram reescritos neste repositório, sem código, API, banco, credencial ou runtime do Parsero (ADR-001).

## Decisão

- **Provedor.** Claude, pelo SDK oficial da Anthropic para .NET, no lugar da integração OpenAI que nunca foi ativada. `claude-opus-5-5` com esforço baixo classifica e redige; `claude-haiku-5-5` confere. Chave própria do Long Beach, por ambiente.
- **Fonte dos fatos.** Somente respostas aprovadas e materiais de referência aprovados pela gestão. Sem material, nada é redigido. Não há busca vetorial nem upload de arquivo: todo o material aprovado (até 60 mil caracteres) vai em cada solicitação, em bloco marcado para cache.
- **Sugestão.** A IA preenche o rascunho; o atendente revisa e envia. Nada é gravado.
- **Resposta automática.** Opção separada (`AiRepliesEnabled`), desligada por padrão; ligar o bot não a ativa. Só vale para perguntas gerais. Agenda, conta do bar, confirmação, cancelamento, remarcação, reserva e pagamento seguem as regras anteriores.
- **Dois controles antes de enviar.** Regras determinísticas (valor ou percentual fora do material, afirmação de algo feito, dado de pagamento, link) e um segundo modelo que vê apenas o texto e o material, nunca a conversa. Dúvida, recusa, falha, tempo esgotado ou bloqueio passam a conversa para a equipe. O texto barrado não é enviado nem guardado.
- **Limites.** Até 6 respostas redigidas por conversa por hora; mensagem mais nova do cliente descarta a resposta em preparação; mudança no material ou desativação antes do envio cancela a mensagem.
- **Pedido de atendente.** Reconhecido por expressões fixas, antes de qualquer chamada ao modelo.
- **Espera.** A conversa guarda desde quando o cliente aguarda. Lembretes, convites e o aviso de passagem para a equipe não contam como resposta. O alerta aparece dentro do app (padrão: 15 minutos); não há aviso por WhatsApp ou push para a equipe.

## Dados enviados ao provedor

Material aprovado, as últimas 20 mensagens de texto da conversa e a última mensagem recebida. Na redação, sequências longas de números são ocultadas e ficam fora os extratos, lembretes, convites e respostas com agenda ou confirmação; nome e telefone do contato não são anexados. A classificação, como no ADR-020, recebe a mensagem inteira, as perguntas aprovadas e os próximos encontros do contato, com o nome da pessoa e a quadra. Textos que o cliente ou a equipe digitarem podem conter dados pessoais: a ativação transfere esse conteúdo à Anthropic e deve ser aceita pelo responsável. O responsável aceitou essa transferência em 04/12/2026; o aceite não ativa a integração.

As chamadas ao `claude-opus-5-5` (classificação e redação) usam o fallback do provedor para recusas de política, que pode repetir a solicitação em outro modelo Claude.

## Esquema

Migration aditiva `MessagingAiReplies`: tabela `messaging_knowledge`, duas colunas em `messaging_settings` e duas em `messaging_conversations`. O Down recusa apagar material cadastrado. O gate de release passa a exigir 38 migrations. A tabela nova não precisa de concessão própria: os privilégios padrão do papel migrador (`deploy/google/database-isolation.sql`) já dão ao runtime SELECT, INSERT, UPDATE e DELETE, sem DDL. Conferir isso no banco durante a publicação.

A auditoria registra quem altera as opções de automação, inclusive a resposta sem revisão, sem copiar texto de mensagem ou material.

## Consequências

Há custo por mensagem e dependência de um serviço externo; sem ele, atendimento manual e respostas aprovadas continuam. Os controles reduzem, mas não eliminam, o risco de resposta incorreta: acompanhar as conversas no piloto antes de ampliar. O processamento das mensagens recebidas é sequencial e os envios do mesmo ciclo esperam por ele. No pior caso, cada mensagem consome cerca de 35 segundos de chamadas (12 + 15 + 8), com até 10 mensagens por ciclo.

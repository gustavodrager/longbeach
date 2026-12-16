# ADR-031 — Site público da arena (área sem login)

Data: 15/12/2026. Status: **aceito**. Relação com o [ADR-030](ADR-030-simplificacao-do-produto.md): o ADR-030 retirou o cardápio digital, o portal do cliente e o pedido por QR. Esta decisão não os recupera: não usa a tabela `bar_menu`, não há editor, publicação nem conta de cliente. É uma leitura nova, mínima e sem login, a pedido do proprietário.

## Decisão

1. A página `/visitante` (também `/arena`) passa a ser o site da Long Beach Arena. A raiz `/` sem sessão continua levando a `/visitante`; quem tem sessão segue para sua área como antes. O botão Entrar fica no cabeçalho.
2. O site mostra: horários livres e agenda da quadra por dia (7 dias), aulas da semana com vagas e preços do Bar.
3. Três rotas anônimas, somente GET, em `/api/v1/public/`: `agenda`, `classes` e `bar-menu`. Limite de 240 consultas por minuto por IP (`public-site`) e cache de 30 a 120 segundos. Não reaproveitam a demonstração pública nem as rotas internas, que continuam exigindo sessão.
4. A redução dos dados fica em `PublicSiteProjection` (funções puras, com testes). Só sai o que está listado em `LongBeach.Contracts/Public`.

## O que sai e o que nunca sai

| Sai | Nunca sai |
| --- | --- |
| Nome e esporte da quadra, horário de funcionamento, trechos `free`, `class`, `reserved`, `blocked` | Nome, telefone, valor ou observação de quem reservou; identificadores; motivo de bloqueio |
| Aula: dia, horário, esporte, quadra, se é personal, vagas (limite menos matrículas ativas) | Nome da turma, professor, alunos, matrículas, mensalidades |
| Bar: nome, categoria, preço de venda e unidade dos produtos ativos e à venda | Custo, estoque, fornecedor, código, código de barras, produto indisponível |

- Quadra com agenda não conferida (`scheduleConfirmed` falso) aparece como "em conferência", nunca como livre. Quadra em manutenção não tem horários.
- Mensalistas: o horário fixo de grupo ativo (dentro da vigência) conta como reservado mesmo que a gestão ainda não tenha gerado os encontros do mês; encontro existente, mesmo cancelado, não é duplicado.
- Hoje, só aparece o que ainda não passou (arredondado ao próximo quarto de hora, fuso de São Paulo).
- O personal é reconhecido pela palavra "personal" no nome interno da turma; o nome em si não sai.

## Valores publicados (16/12/2026, a pedido do dono)

- **Locação:** valor por hora, pacote de fim de semana (valor, horas e limite de saída) lidos do cadastro da quadra, em `rental` na rota `agenda`. Só aparecem os campos preenchidos; o pacote só vale com valor e duração. Mudou no cadastro, muda no site.
- **Aulas:** R$ 150 por mês (turma) e R$ 250 por mês (personal), os dois por aluno, uma aula por semana, em `siteContent.ts` (`classPrices`). É um texto do site, não vem do cadastro: mudou o preço, muda o arquivo.
- O esporte "A confirmar" do cadastro da quadra não é mostrado.

## Fora desta entrega (decisões do dono)

- Contato: `frontend/src/features/public/siteContent.ts` fica vazio (WhatsApp, Instagram, endereço, mapa). Preenchido, aparecem os botões "Reservar" por horário livre e "Pedir uma aula experimental".
- Domínio próprio do site e indexação (o site é uma SPA; título e descrição são trocados ao abrir a página).
- Não há reserva nem matrícula online: o contato continua com a equipe.

## Como voltar

Remover o `MapPublicSiteEndpoints` e as rotas `visitante`/`arena` do `App.tsx` (a entrada antiga está no commit anterior). Nenhum dado, tabela ou migration foi criado.

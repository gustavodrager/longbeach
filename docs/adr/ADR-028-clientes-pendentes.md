# ADR-028 — Clientes pendentes (contatos para trabalhar como leads)

Data: 09/12/2026. Implementação em código; publicação e carga dos dados são etapas separadas.

## Decisão

O cadastro de clientes ganha a situação **Pendente**, para contatos que ainda não são clientes. Uma pessoa pendente:

- aparece em Clientes com o filtro "Pendente" e pode ser editada como qualquer cliente;
- **não** aparece nas buscas de venda, comanda, matrícula ou mensalista, e não pode receber vínculos nem conta de acesso até passar para "Ativo";
- pode não ter telefone nem e-mail, ficando marcada como cadastro incompleto;
- pode ser unificada a um cliente ativo pela revisão de duplicados existente.

## Importação

Clientes → Opções administrativas → Importar contatos pendentes lê um CSV `referencia;nome;telefone;email`, com a origem digitada (até 20 caracteres), e mostra a conferência antes de gravar:

- **Novo contato**: será criado como Pendente, com a origem `<origem> · <referência>`, que guarda a proveniência;
- **Já é cliente**: o telefone (ignorando máscara e +55) já pertence a um cadastro; nada é criado;
- **Já importado**: a mesma referência já entrou antes; reenviar o arquivo não repete contatos.

Só donos/gestão com permissão de escrita em clientes usam a importação (até 200 contatos por envio). Nomes parecidos não são unificados automaticamente: a decisão é humana, antes de gerar o arquivo. Arquivos com dados reais ficam em `dados-locais/` e não entram no Git.

## Banco e publicação

A regra `CK_customer_status` passa a aceitar `Pendente` (migration `20261209120000_CustomerLeadStatus`, schema 40). A mudança é aditiva; o retorno converte pendentes em inativos. Publicar o banco antes da API, e a API antes do site; uma API anterior não grava a situação nova.

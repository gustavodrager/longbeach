# Acesso individual e primeiro acesso

A página de login oferece somente Google desde 10/10/2026. A API preserva os endpoints de senha e primeiro acesso por compatibilidade; os procedimentos legados abaixo não são oferecidos na página de entrada atual. Para contas da equipe ainda sem Google, confirmar a identidade e preparar o acesso individual antes da adoção da nova página, preservando o usuário, o histórico e os papéis existentes.

Entrar pelo Google não associa automaticamente a pessoa a um aluno, grupo mensalista ou reserva. A gestão confere a identidade e usa **Solicitações de clientes → Vincular cliente a aluno, grupo ou reserva**. Os identificadores exibidos ajudam a distinguir cadastros; nomes iguais não comprovam identidade. O vínculo operacional não concede funções da equipe, não transfere cobranças e não cria dívida. Um cadastro já associado a outro cliente ou responsável financeiro exige resolução do conflito, sem substituição silenciosa.

## Cadastro público de clientes

O fluxo descrito abaixo continua destinado à equipe e a contas provisionadas. O cadastro de novos clientes pelo Google é separado, fica desligado por padrão e concede somente o perfil de cliente. Configuração, validação e rollback estão no [ADR-006](../adr/ADR-006-cadastro-cliente-google.md). O frontend consulta as opções da API; não é necessário informar o Client ID por variável de build do frontend.

## Provisionamento explícito

1. Publique a API e execute a migration `IndividualFirstAccess` pelo pre-deploy único. Mantenha os bootstraps e migrations de startup desativados.
2. Rode `dotnet LongBeach.Api.dll --provision-first-access --provision-from-stdin` uma única vez no serviço da API. Forneça JSON pela entrada padrão, nunca pela linha de comando ou Git. Não use um terminal que ecoe o conteúdo.
3. O JSON contém `Bootstrap.FirstAccess.Accounts` (lista de `Name`, `Username`, `Role`), `TemporaryPassword` e `ExpiresAtUtc` (UTC, no futuro e no máximo sete dias). O papel deve existir e cada alvo deve estar autorizado. Use um canal privado para entregar a credencial inicial.
4. Confira as contagens de criação e as auditorias. O comando não inicia servidor ou workers. Repetir os mesmos alvos não recria contas, não altera papéis nem redefine senhas, inclusive após a ativação. Conflitos com identidade existente interrompem a transação inteira.

O provisionador mantém somente o hash da senha. Sem e-mail conhecido, usa internamente um endereço aleatório reservado em `.invalid`, omitido das respostas de autenticação. Ele nunca é destinatário de mensagens. `Username` tem índice único sem distinção de caixa.

## Primeiro acesso

### E-mail Google confirmado posteriormente pelo proprietário

Para uma conta individual ainda pendente cujo e-mail foi autorizado explicitamente, acrescente somente esse e-mail à allowlist Google existente, preservando os demais. Execute `dotnet LongBeach.Api.dll --authorize-google-access --provision-from-stdin` com JSON privado contendo `Bootstrap.GoogleAccess.Username`, `Email` e `Role`. Não versione os alvos nem passe dados privados por argumentos que possam aparecer em logs. O comando exige Google habilitado, e-mail permitido, usuário ativo já existente e papel já concedido. Não cria usuários nem atribui permissões.

O comando aceita somente a identidade provisória `.invalid`, substitui o hash da senha inicial por um segredo aleatório descartado, revoga sessões temporárias, conclui o primeiro acesso e audita `GoogleAccessAuthorized`. A conta pode então usar o fluxo Google já validado por assinatura, audiência e e-mail verificado. Repetir o mesmo alvo é idempotente; trocar uma identidade já ativada ou usar e-mail de outra conta é rejeitado. Não associe um `sub` inventado e não autentique como a pessoa para simular seu primeiro login. Execute separadamente para cada conta autorizada, usando o mesmo usuário e preservando seu histórico.

A senha temporária concede uma sessão de até quinze minutos, limitada à tela de primeiro acesso, `/auth/me`, troca de senha, vinculação Google e encerramento. Nenhum papel ou permissão operacional é emitido. A API verifica também o estado e a validade da conta ao receber o JWT temporário. A renovação preserva essa limitação e não transforma uma sessão temporária em acesso completo.

- **Nova senha:** confirme a senha inicial, informe e repita uma senha de pelo menos 14 caracteres, com maiúscula, minúscula, número e símbolo. As sessões temporárias são revogadas; entre novamente com usuário e nova senha.
- **Google:** a sessão interna identifica a conta que está sendo ativada. Um segundo token Google é validado por assinatura, emissor, audiência, expiração, `email_verified` e `sub`. A conta Google não pode pertencer a outro usuário. A associação é única pelo `sub`; a senha temporária é destruída e uma nova sessão completa é emitida. Os logins seguintes pela identidade vinculada dispensam edição da allowlist.

A allowlist permanece válida para contas Google legadas. Vincular Google não cria usuários nem amplia papéis. Conclusões concorrentes usam a senha armazenada como controle de concorrência; o índice único impede vinculação dupla. Auditorias ocultam hashes e tokens.

Após a correção de persistência do vínculo Google (preparada depois da publicação do bar de 11/10/2026), uma conta legada ativa e autorizada na allowlist grava sua identificação Google no próximo login válido, preservando papéis e histórico. Isso também permite encontrá-la como responsável de comanda: a busca do bar continua exigindo uma conta ativa, com Google vinculado e sem primeiro acesso pendente. Renovar a sessão existente não realiza o vínculo; é necessário entrar novamente pelo botão Google depois de publicar a correção. Não editar subjects manualmente nem ampliar a busca para cadastros sem vínculo.

Homologar com identidade fictícia em banco isolado: antes do login a busca exata não encontra a conta; depois encontra o mesmo identificador, com e-mail mascarado. Conferir `googleLinked`, papéis, auditoria, repetição sem duplicidade, login com cadastro público desligado e bloqueio de token inválido, conta inativa/pendente e subject conflitante. Dois primeiros logins concorrentes podem resultar em 409 para um deles; repetir o login deve preservar o vínculo vencedor. O controle de concorrência não exige nova coluna ou migration física. Na produção, a conferência deve ser feita após o próprio titular entrar novamente, sem criar comanda ou cobrança de teste.

Validação local desta correção: 195 testes unitários e 260 testes de integração aprovados, sem falhas ou ignorados; API compilada e build da interface concluído. Banco exclusivo `longbeach_google_binding_20261012_test`, separado da prévia e de produção. O teste integrado cobre o caminho HTTP Google → sessão → busca de responsável para Owner e Administrator, com token assinado por chave exclusivamente de teste; também comprova rollback de sessão e auditoria na tentativa concorrente que perde. Modelo sem alterações de esquema pendentes. Estes resultados não representam login real das contas administrativas em produção. Correção ainda não publicada nesta rodada.

Se a credencial inicial expirar, o provisionador não a redefine silenciosamente. O responsável deverá tratar a recuperação de forma direcionada, após confirmar a identidade. Não é um cadastro público.

## Verificação e retorno

Teste em banco isolado: login por usuário com Google ativo, ambas as conclusões, credenciais Google inválidas, bloqueio de endpoints operacionais, rejeição de JWT/refresh temporário após ativação, idempotência, unicidade e auditoria sem segredos. Na produção, confira login temporário, `/auth/me`, bloqueio dos dados e logout sem concluir a ativação das pessoas.

A migration é aditiva. Mantenha a API nova enquanto houver contas aguardando ativação: a API antiga não conhece a restrição de primeiro acesso. Para retornar a uma API anterior, primeiro desative as contas pendentes e revogue suas sessões em uma operação direcionada e auditada. A web anterior pode ser restaurada sem remover os novos campos, mas não oferece primeiro acesso.

Referência: [validação de ID tokens do Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

## Indicadores do dashboard

Os controles financeiros e de escola/quadras aparecem no início do painel, identificados pelo mês de origem. Cartões operacionais sem nenhum cadastro ficam indisponíveis e indicam o dado necessário. Com registros carregados, uma contagem zero após aplicar o filtro continua sendo exibida como zero. Uma lista vazia de quadras não representa zero horas livres; o cálculo exige cadastro e horário de funcionamento de todas as quadras consultadas.

Pagamentos mensais não viram contas vencidas ou reservas atuais automaticamente. A grade histórica precisa de confirmação de vigência e identificação das quadras antes de gerar agenda operacional. Estoque esportivo, projetos e manutenção exigem seus próprios cadastros.

### Funcionamento das quadras

A Long Beach funciona todos os dias da semana. Listas antigas de `operatingDays` não fecham a quadra nem impedem aulas, reservas ou encontros de mensalistas. O campo permanece aceito por compatibilidade e novas gravações válidas de quadra usam os sete dias; a interface não oferece seleção de dias de abertura. Horários, manutenção e conflitos continuam sendo conferidos, inclusive em grupos semanais.

O fechamento `24:00` representa o fim da data selecionada. Abertura e início de reserva/aula ficam entre `00:00` e `23:59`; somente os horários de término aceitam `24:00`. Reduzir o horário de funcionamento não pode deixar reservas futuras ou turmas ativas fora desse intervalo.

Uma quadra nova inicia com `scheduleConfirmed=false`. O cadastro e a agenda mostram suas horas de funcionamento, mas a disponibilidade retorna `null` até o responsável conferir as reservas e aulas atuais e marcar **Agenda atual conferida**. Manutenção continua com zero horas disponíveis. Registros anteriores sem os novos campos preservam seu contrato: funcionamento diário e agenda já conferida. Os campos são aditivos no registro operacional e dispensam migration. O indicador `closedForDay` permanece no contrato, sempre falso, para clientes compatíveis.

Publique API e web compatíveis com o funcionamento diário e com horários até `24:00`. Uma API anterior pode reintroduzir o fechamento por listas legadas de dias e não deve ser usada para gravar ou calcular essa agenda. Para correções, prefira avançar a versão preservando os registros e sua auditoria.

## Lista de compras do Bar

A lista de compras e serviços do Bar não tem menu próprio: toda a equipe (Gestor e Operação) pode usá-la, seja qual for o tipo de acesso, e ela não é desligada em Equipe. Ver `bar-lista-de-compras.md`.

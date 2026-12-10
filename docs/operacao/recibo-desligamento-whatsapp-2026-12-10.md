# Recibo — desligamento do bridge do WhatsApp

Data: 10/12/2026, 18:17 (Brasília). Autorizado pelo proprietário; executado pelo Claude Code com a conta operacional, via IAP. Decisão 1 pendente no [recibo da conferência](recibo-remocao-pr1-2026-12-10.md). Saídas em `../evidencias/desligar-whatsapp-2026-12-10/`.

## O que mudou

1. No `/etc/longbeach/runtime.env`, `WHATSAPP_ENABLED=true` passou a `false`. Nenhuma outra linha mudou; a imagem do bridge continua configurada.
2. O contêiner `longbeach-whatsapp-bridge-1` foi parado (código de saída 0). Não foi removido.

## O que foi preservado

- Sessão pareada, schema `whatsapp_transport` e histórico de conversas e anexos no banco. A conta não foi desconectada pelo lado do WhatsApp.
- API, PostgreSQL e Caddy não foram reiniciados (mesmos contêineres e horários de início).
- `appsettings.Production.json` e o certificado da SEFAZ inalterados.

## Verificações

- `preflight.py --host-only` pronto; `preflight.py` com `api_start_permitted=true` e sem prova de schema do bridge.
- `check-health.py` saudável com três serviços.
- API (`/health/ready`) e site respondendo 200.
- Logs da API depois da parada: nenhuma linha de erro nem exceção.

Não foi testado um reinício da VM. A tela do WhatsApp no sistema não foi aberta; pelo código, ela passa a indicar que a conexão está indisponível, e o histórico continua consultável.

## Efeitos

- O WhatsApp do celular continua funcionando. O sistema deixa de receber cópia das mensagens novas.
- A mensagem que estava em `Queued` não será enviada.
- O celular ainda lista o aparelho conectado. Pode ser removido em WhatsApp → Aparelhos conectados; se for, religar exigirá novo pareamento.

## Como religar

1. Voltar `WHATSAPP_ENABLED=true` no `runtime.env`.
2. `systemctl start longbeach-sefaz-secrets.service`. Essa unit encadeia as três etapas de segredos na ordem certa. **Não** iniciar só a `longbeach-whatsapp-secrets`: ela dispara a `longbeach-secrets`, que regenera o `appsettings` sem a SEFAZ.
3. Subir o bridge pelo caminho controlado do [runbook do runtime](../../deploy/google/vm/runtime/README.md) e conferir a conexão.

## Para a próxima publicação

Os scripts de release usados até aqui exigem o contêiner `whatsapp-bridge` saudável e passam o overlay `compose.whatsapp.yaml`. É preciso tirar os dois antes de reutilizá-los.

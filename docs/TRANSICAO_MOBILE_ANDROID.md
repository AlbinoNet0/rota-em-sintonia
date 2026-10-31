# Preparação da transição para Android

## Estado observado

O frontend atual é React/TanStack Start + TypeScript. A tela src/routes/_authenticated/mobile.tsx usa StoreProvider e simulação no navegador. A migration drizzle/migrations/0002_operational_sync.sql define o backend operacional Supabase e as RPCs. O vínculo da conta ao colaborador é explícito por user_id → collaborator_id.

## Base nativa preparada

O diretório android/ contém uma aplicação Kotlin/Compose, cache Room separado por usuário, sessão cifrada por Android Keystore, fila de eventos idempotente e sincronização WorkManager condicionada à rede. Inclui login, desafio TOTP quando há fator verificado, lista/detalhe da rota, início, marcadores, ocorrências, finalização, alterações de rota e sincronização manual.

| Ação | Contrato do servidor |
|---|---|
| Carregar dados | mobile_pull(_since: null) |
| Enviar eventos | mobile_push_events(_events), até 200 itens |
| Responder alteração | mobile_respond_change(_change_id, _accept) |

O app envia a chave publishable e o JWT do usuário. Não inclui service_role.

## O que falta antes de uso operacional

A web administrativa ainda usa o estado local do navegador. A base Android fala com o banco/RPC existente, mas o painel não lê esses registros até a próxima etapa Lovable. Nessa etapa também devem ser migrados CRUD, relatórios, indicadores, eventos e solicitações de alteração para as tabelas comuns; removido o seletor fictício do /mobile; preservados RLS e admin+MFA; e importados dados locais sem duplicação.

A primeira sincronização exige internet e vínculo conta-colaborador. A outbox preserva UUID em retries e o WorkManager tenta enviar quando o Android detectar rede; o ciclo periódico é de 15 minutos, sujeito às condições do sistema. Responder alteração de rota requer internet para que a RPC valide a versão e aplique a decisão no servidor.

## Compilação

O workflow .github/workflows/android.yml compila APK debug em pull_request, push na main e execução manual. Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY em Settings → Secrets and variables → Actions. Sem esses valores o build compila em modo sem backend; o app informa que falta configuração.

APK debug é para validação interna, sem assinatura de distribuição Play Store. Release exige uma keystore controlada pelo responsável, secrets de assinatura e validação em aparelho/ambiente real.

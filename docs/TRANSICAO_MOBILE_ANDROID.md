# Preparação da transição para Android

## Estado observado

O frontend é React/TanStack Start + TypeScript. A tela `src/routes/_authenticated/mobile.tsx` usa StoreProvider e simulação no navegador. A migration `drizzle/migrations/0002_operational_sync.sql` define o backend operacional Supabase e as RPCs. O vínculo mobile usa `user_id → collaborator_id`.

## Acesso definido para colaboradores

- Login: matrícula cadastrada no sistema administrativo.
- Senha padrão inicial: `123456`.
- Só colaboradores com status `ativo` podem acessar.
- A área administrativa mostra a matrícula e a senha padrão.
- O Android converte a matrícula para o e-mail interno `<matricula-em-minúsculas>@auth.rotaemsintonia.example.com` antes de autenticar no Supabase Auth.
- A migration `0003_collaborator_active_access.sql` faz `my_collaborator_id()` retornar somente colaboradores ativos. O APK chama `mobile_pull` antes de persistir a sessão, e as RPCs e políticas RLS continuam bloqueando contas inativas.
- Não guardar senha em texto no banco ou no aparelho. A senha padrão deve ser definida pela função de provisionamento no servidor; a tela administrativa mostra o valor padrão informado pelo projeto.

## Base nativa preparada

O diretório `android/` contém uma aplicação Kotlin/Compose, cache Room separado por usuário, sessão cifrada com Android Keystore, fila idempotente e sincronização WorkManager condicionada à rede. Inclui login, desafio TOTP quando há fator verificado, lista e detalhe de rota, início, marcadores, ocorrências, finalização, alterações de rota e sincronização manual.

| Ação | Contrato do servidor |
|---|---|
| Carregar dados | `mobile_pull(_since: null)` |
| Enviar eventos | `mobile_push_events(_events)`, até 200 itens |
| Responder alteração | `mobile_respond_change(_change_id, _accept)` |

O app envia a chave publishable e o JWT do usuário. Não inclui `service_role`.

## O que falta antes de uso operacional

A tela administrativa ainda usa o estado local do navegador. A próxima etapa Lovable precisa conectar o CRUD de colaboradores à tabela `public.collaborators`, criar ou atualizar a conta Auth a partir da matrícula por uma função de servidor, fazer o vínculo em `collaborator_accounts` e aplicar a migration `0003`. A função de provisionamento deve usar `service_role) apenas no servidor. Sem essas etapas, trocar o campo de e-mail por matrícula no APK não cria a conta necessária para entrar.

A web administrativa também precisa migrar rotas, veículos, relatórios, indicadores, eventos e solicitações de alteração para as tabelas comuns, remover o seletor fictício de `/mobile), e preservar as políticas RLS e MFA do administrador. Os dados demonstrativos locais devem ser importados sem duplicação.

A primeira sincronização exige internet e vínculo conta-colaborador. A outbox preserva UUID em retries e o WorkManager tenta enviar quando o Android detectar rede; o ciclo periódico é de 15 minutos, sujeito às condições do sistema. Responder alteração de rota requer internet para a RPC validar a versão e aplicar a decisão no servidor.

## Compilação

O workflow `.github/workflows/android.yml` compila APK debug em pull_request, push na `main) e execução manual. Configure `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` em Settings → Secrets and variables → Actions. Sem esses valores o build compila em modo sem backend; o app informa que falta configuração.

APK debug é para validação interna, sem assinatura de distribuição Play Store. Release exige uma keystore controlada pelo responsável, secrets de assinatura e validação em aparelho e ambiente real.

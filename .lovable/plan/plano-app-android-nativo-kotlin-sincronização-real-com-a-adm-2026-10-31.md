# Plano: app Android nativo (Kotlin) + sincronização real com a administração web

Este é só um plano. Nesta etapa nada é alterado no banco, nada é publicado e nenhum arquivo de código é editado.

## 1. Visão geral

```text
 Admin web (TanStack)  ──server fns (requireSecondFactor+admin)──┐
                                                                  ├── Lovable Cloud (Postgres + RLS + RPC)
 App Android (Kotlin) ──Supabase Auth + PostgREST/RPC (JWT)──────┘
        │
   Room (SQLite) local: rotas em cache + fila de eventos (outbox)
```

- A fonte única passa a ser o banco compartilhado. O `localStorage` da web deixa de ser a fonte dos dados operacionais.
- O app Android é nativo (Kotlin, Jetpack Compose, Room, WorkManager). Não usa WebView para a operação: ele chama o mesmo backend direto.
- A `/mobile` web fica como cliente secundário de demonstração, usando os mesmos endpoints.

## 2. Modelo de dados (migração futura)

Todas as tabelas novas ficam em `public`, com GRANT, RLS e `user_id`/`collaborator_id` como uuid simples. Nenhuma tem chave estrangeira para `auth.users`.

| Tabela | Conteúdo principal | Quem lê / escreve |
|---|---|---|
| `collaborators` | nome, matrícula (única), telefone, status | admin lê e escreve; o colaborador vinculado lê só a própria linha |
| `collaborator_accounts` | `user_id` único, `collaborator_id` único, `linked_by`, `linked_at` | só admin escreve, via RPC; o usuário lê o próprio vínculo |
| `vehicles` | placa normalizada (única), modelo, status | admin escreve; o colaborador lê só o veículo da sua rota |
| `routes` | código, nome, `collaborator_id`, `vehicle_id`, status, `version` int, datas | admin escreve; o colaborador lê as rotas atribuídas a ele |
| `route_points` | `route_id`, `route_version`, ordem, nome, endereço, lat/lng | o mesmo que `routes` |
| `route_events` | `id` uuid **gerado no aparelho**, `client_event_id` único, tipo, ponto, nota, categoria, coordenadas, `occurred_at`, `received_at`, `device_id` | insert só por RPC; admin lê tudo; o colaborador lê os próprios eventos |
| `route_changes` | `route_id`, `base_version`, novos pontos (jsonb), status (`pendente/recebida/aplicada/recusada/expirada`), `expires_at` | admin cria; o colaborador responde por RPC |
| `devices` (opcional) | `user_id`, `device_id`, `last_sync_at` | o próprio usuário |

Regras extras:
- Histórico imutável: não haverá UPDATE nem DELETE em `route_events`. A rota só muda de versão quando o app confirma uma alteração.
- As regras que dependem de horário (expiração, rota aberta) ficam em triggers ou RPC, nunca em CHECK.

## 3. Funções seguras (RPC)

Todas usam `SECURITY DEFINER` com `search_path` fixo e verificam `auth.uid()`, `has_role` e `account_mfa_satisfied()` no próprio corpo.

- `admin_link_collaborator(_user_id, _collaborator_id)` e `admin_unlink_collaborator(...)`: só admin, gravam em `security_events`.
- `mobile_pull(_since timestamptz)`: devolve as rotas atribuídas, os pontos da versão vigente, as alterações pendentes e o status dos próprios eventos depois de `_since`. Tudo é derivado do vínculo `auth.uid() → collaborator_id`.
- `mobile_push_events(_events jsonb)`: recebe até 200 eventos por vez. Valida tipo, rota atribuída, rota aberta, ponto existente na versão e limites dos campos. Inserção idempotente por `client_event_id` (`ON CONFLICT DO NOTHING`). Devolve, para cada evento, `confirmado` ou `rejeitado` com o motivo.
- `mobile_finalize_route(_route_id, _client_event_id)`: idempotente. Na repetição, reaproveita o mesmo evento de finalização, como já acontece hoje.
- `mobile_respond_change(_change_id, _accept)`: aplica a nova versão dos pontos de forma atômica ou recusa. Rejeita respostas depois de `expires_at`.
- Escritas do admin (rotas, pontos, veículos, colaboradores, alterações): server functions em `src/lib/operations.functions.ts`, com middleware `requireSecondFactor` + admin e Zod estrito. O RLS continua valendo como segunda camada.

## 4. Vínculo conta ↔ colaborador

- Nova tela admin, `/admin/contas` (já existe), ganha a ação "Vincular colaborador".
- A relação é 1:1 e explícita. Nunca é derivada do e-mail nem de metadados do usuário.
- Conta sem vínculo: o app e a `/mobile` mostram "Conta sem colaborador vinculado". Nenhum dado é exibido.
- A escolha de "personagem" fictício na `/mobile` sai do fluxo real e fica apenas no modo demonstração.

## 5. Fluxo de sincronização

**Mobile (Android):**
1. Login por e-mail e senha no Supabase Auth, com o token guardado em EncryptedSharedPreferences. Se o fator TOTP for exigido, o app pede o código.
2. Na primeira entrada (exige internet), o app chama `mobile_pull` e grava rotas e pontos no Room.
3. Offline, cada ação grava um evento em `outbox` com uuid e `occurred_at` do aparelho. A tela mostra os estados Registrado localmente / Enviado / Confirmado / Falha.
4. O WorkManager roda com restrição de rede e backoff exponencial: `push_events`, depois `pull`. Eventos rejeitados ficam marcados como falha, com o motivo.
5. Alterações de rota só são aplicadas no Room depois do sucesso de `mobile_respond_change`.

**Admin web:**
- Consultas com React Query sobre as server functions.
- Realtime no `route_events`, `routes` e `route_changes` para atualizar o acompanhamento, com canal por página e RLS valendo.
- Relatórios e o panorama passam a ler do banco. As funções puras de `features/dashboard` continuam iguais e recebem os dados novos.

## 6. Migração dos dados demonstrativos

- Uma seed na própria migração insere os colaboradores, veículos, rotas e pontos fictícios atuais com IDs fixos, para a tela inicial não ficar vazia.
- Um botão admin "Importar meus dados locais" lê o `localStorage` ou a cópia em `prototype_workspaces`, valida com o `workspaceSchema` existente e envia por uma server function de importação. Ela evita duplicar placa e matrícula.
- `prototype_workspaces` fica mantida, só para leitura, e é marcada como DEPRECATED depois.
- O `StoreProvider` vira uma camada fina sobre React Query. `operation-rules.ts` continua puro e é usado no cliente e nos testes.

## 7. App Android: estrutura e APK por GitHub Actions

Novo diretório `android/` no repositório:
- `settings.gradle.kts`, `build.gradle.kts`, `gradle/wrapper/*`, `app/build.gradle.kts` (minSdk 26, targetSdk 35).
- `app/src/main/java/.../`
  - `data/remote`: cliente supabase-kt (auth + postgrest) ou Retrofit
  - `data/local`: Room com `RouteEntity`, `PointEntity`, `OutboxEvent`, `ChangeEntity`
  - `sync/SyncWorker`
  - `ui/`: Compose para login, rotas, rota, envios e dispositivo
  - `location/`: FusedLocation, com permissão em tempo de execução
- A URL e a chave publicável do backend entram via `BuildConfig`, a partir de secrets do GitHub. Nenhuma chave secreta vai no app.

Workflow novo `.github/workflows/android.yml`:
- Dispara em `push` em `android/**` e manualmente.
- `actions/setup-java@v4` (Temurin 17), `gradle/actions/setup-gradle`, depois `./gradlew testDebugUnitTest lint assembleDebug`.
- Release: decodifica o keystore de `ANDROID_KEYSTORE_BASE64` + senhas (secrets) e roda `assembleRelease`/`bundleRelease`.
- Publica o APK/AAB como artifact. O APK de debug pode ser instalado direto para testes.

O `ci.yml` atual continua cuidando só da web.

## 8. Arquivos afetados

- **Novos (web):** `drizzle/migrations/0002_operational_sync.sql`, `src/lib/operations.functions.ts`, `src/lib/operations-schema.ts`, `src/lib/use-operations.ts` (queries + realtime), `src/test/operations-schema.test.ts`, `src/test/sync-rules.test.ts`.
- **Alterados:** `src/lib/store.tsx`, `src/lib/operation-rules.ts` (somente para expor helpers compartilhados), `src/routes/_authenticated/mobile.tsx`, `admin.index.tsx`, `admin.rotas.index.tsx`, `admin.rotas.$id.tsx`, `admin.colaboradores.tsx`, `admin.veiculos.tsx`, `admin.relatorios.tsx`, `admin.contas.tsx`, `cloud.tsx` (importação), `src/features/dashboard/*` (entrada de dados), `src/integrations/supabase/types.ts` (regenerado automaticamente).
- **Novos (Android/CI):** `android/**`, `.github/workflows/android.yml`.
- **Docs:** `docs/ARQUITETURA.md`, `README.md`, `AGENTS.md`, `roadmap.md`.

## 9. Ordem de execução e verificação

1. Migração do esquema, RLS, RPC e seed. Conferência das policies, depois testes SQL com usuário admin, usuário vinculado e usuário sem vínculo, usando `read_query` com papéis simulados.
2. Server functions do admin + testes Vitest dos schemas e regras (idempotência, versão, expiração).
3. Troca da fonte de dados das telas admin e da `/mobile` web. Teste E2E com Playwright: admin cria e atribui uma rota → `/mobile` registra eventos → o admin vê a atualização.
4. Importação dos dados locais.
5. Projeto Android + workflow. A verificação acontece só no GitHub Actions (build, testes unitários, lint), porque este ambiente não tem SDK. Depois vem a instalação manual do APK artifact em um aparelho.
6. Lint, testes e build da web pelo pipeline existente.

## 10. Limitações e decisões em aberto

- Aqui não dá para compilar nem testar o Android. O APK sai do GitHub Actions, e para isso o projeto precisa estar conectado ao GitHub.
- A publicação na Play Store (conta de desenvolvedor, assinatura, política de localização em segundo plano, ficha da loja) fica por conta do usuário.
- A ativação da verificação em duas etapas ainda falha no serviço. O app vai suportar o desafio, mas enquanto isso não for resolvido, contas com fator exigido não conseguem usá-lo.
- Conflitos: o servidor é a fonte da verdade da versão da rota. Eventos de uma versão antiga são aceitos como histórico, mas marcadores de pontos que não existem mais são rejeitados.
- Por padrão, a localização será só sob demanda (sem rastreamento em segundo plano).
- Os dados continuam sendo fictícios e de demonstração. Não há SLA nem backup de produção além do que o serviço já oferece.

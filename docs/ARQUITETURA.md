# Arquitetura atual

## Aplicações

- **Administração em desktop:** aplicação web Lovable com React, TypeScript e TanStack Start. Autenticação e autorização são verificadas no servidor; operações administrativas usam server functions protegidas por administrador/MFA.
- **Operação em Android:** app nativo Kotlin/Jetpack Compose com Room para cache e fila offline e WorkManager para sincronização. O código está na [PR #4](https://github.com/AlbinoNet0/rota-em-sintonia/pull/4), ainda em rascunho.
- **`/mobile` no navegador:** demonstração interativa separada. Não é o APK e não comprova a sincronização nativa.

## Fonte de dados e fluxo

O PostgreSQL do Supabase é a fonte compartilhada para colaboradores, veículos, rotas, pontos versionados, eventos de execução e solicitações de alteração. O painel usa funções administrativas e RLS; rotas e pontos são salvos atomicamente por `admin_save_route`, e atribuições são validadas no servidor por `admin_assign_route`.

O Android autentica o colaborador vinculado e usa as RPCs `mobile_pull`, `mobile_push_events` e `mobile_respond_change`. O APK baixa rotas atribuídas/em andamento, guarda definições e eventos localmente quando está offline e envia eventos com identificadores idempotentes. A execução só é considerada confirmada no painel quando o evento aparece em `route_events` e o servidor atualiza o status da rota.

O dashboard, o acompanhamento e os relatórios leem o banco compartilhado. Realtime invalida as consultas quando chegam eventos, rotas ou alterações; uma atualização periódica de 30 segundos serve de fallback.

## Segurança e histórico

- Server functions do painel exigem o middleware administrativo existente e validam os dados com Zod.
- RLS limita a administração a contas autorizadas e o app a rotas vinculadas ao colaborador autenticado.
- A chave `service_role` permanece no servidor. Senhas e segredos MFA não ficam no estado da aplicação.
- Editar uma rota cria uma versão nova dos pontos; eventos operacionais são mantidos como histórico.
- `prototype_workspaces` guarda snapshots privados separados da base operacional e não é fonte de verdade nem mecanismo de sincronização.

## Validação

A integração web com a base e o contrato das RPCs podem ser verificados no backend. O fluxo nativo completo ainda depende de uma conta móvel de teste e de instalar/executar o APK em aparelho ou emulador; a rota web `/mobile` não substitui essa validação.

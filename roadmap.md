# Development roadmap

## Acessos e auditoria (11/11/2026)
- [ ] Separar convite, usuários unificados e logs em abas; preservar ações e credenciais efêmeras.
- [ ] Aplicar auditoria incremental com ator/alvo/resultado, consultas paginadas e proteção administrativa.
- [ ] Verificar testes, telas autenticadas e registros; documentar cobertura real de autenticação.

## Rotas-mãe e numeração operacional (10/11/2026)
- [ ] Agrupar cards, histórico e contagens da Visão geral por rota-mãe, incluindo legadas.
- [ ] Corrigir códigos existentes e identificadores com alocação transacional 0001..9999, sem alterar chaves ou histórico.
- [ ] Alinhar leituras, formulários, relatórios e contrato móvel; testar e conferir banco e tela autenticada.

## Integração operacional web ↔ Android (02/11/2026)

- [x] Persistir rotas e versões de pontos pela RPC administrativa atômica e validar atribuições no servidor.
- [x] Conectar telas admin de rotas, veículos, acompanhamento, visão geral e relatórios às tabelas compartilhadas do Supabase.
- [x] Separar a lista administrativa de colaboradores do StoreProvider/localStorage.
- [x] Documentar o contrato compartilhado e manter `/mobile` web identificada como demonstração.
- [ ] Executar o fluxo com conta móvel de teste e APK instalado em aparelho/emulador; a simulação web não substitui essa verificação.

- [x] Implement mobile Auth provisioning/reset with administrator/MFA authorization and conflict-safe linking.
- [x] Persist collaborator registrations/status in Cloud and expose the explicit mobile access action.
- [x] Apply active-collaborator access migration; verify grants, rule tests and signed-in save/read.
- [ ] Complete OP-1057 provisioning and Android login verification — Cloud Auth rejects the required initial password with weak_password (422); requires an approved compatible product password, without weakening account security.

- [ ] Remove source comments from app-owned editable code, preserving generated files.
- [ ] Draft PR #4 contains the native Android app and APK workflow; validate the current head build and install the artifact on a device.

- [ ] Add validated username profiles, email verification and secure password recovery.
- [ ] Protect administration with explicit roles and server-side checks; add role management.
- [ ] Offer optional TOTP MFA and session revocation.
- [ ] Harden saved-data validation and safe errors; verify security flows and regression tests.
- [ ] Authorize the initial administrator — requires the user's designated account.

- [x] Connect Cloud login without additional profiles.
- [x] Add private Cloud save/load for prototype data with conflict protection.
- [ ] Verify signed-in save/load and logout end-to-end — waiting for the first Cloud account; public views, schema validation and owner policies verified.

- [x] Polish filtered reports for printing and saving as PDF.
- [x] Polish existing registration masks and validation without adding personal-document storage.
- [x] Add opt-in simulated automatic change expiration and verify safeguards.
- [x] Verify polished flows and existing regression tests.

- [x] Continue development by resolving preview failures and verifying the integrated demonstration.
- [x] Finish route creation, ordered points and assignments.
- [x] Finish route monitoring and mobile-confirmed change requests.
- [x] Finish operational demonstration access, execution, passage markers, incidents and simulated location.
- [x] Finish offline and synchronization states, with central-confirmed finalization.
- [x] Finish execution reports and filters.
- [x] Verify business safeguards, navigation and desktop/mobile flows.
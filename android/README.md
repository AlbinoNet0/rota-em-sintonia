# App Android — Rota em Sintonia

Cliente Android nativo em Kotlin/Jetpack Compose. Usa Room para cache local e WorkManager para sincronização quando há rede. Não é uma WebView.

## Build local

Configure as variáveis públicas do projeto Supabase antes de compilar:

~~~bash
export SUPABASE_URL="https://seu-projeto.supabase.co"
export SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
cd android
./gradlew assembleDebug
~~~

No PowerShell:

~~~powershell
$env:SUPABASE_URL="https://seu-projeto.supabase.co"
$env:SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
cd android
.\\gradlew.bat assembleDebug
~~~

O APK de depuração fica em app/build/outputs/apk/debug/app-debug.apk. Nunca inclua service_role no aplicativo. A chave publishable é pública; a autorização depende do JWT da conta, RLS e RPCs.

## Acesso do colaborador

- O app recebe a matrícula completa no formato `OP-XXXX` (prefixo e hífen obrigatórios; quatro dígitos). Letras minúsculas são aceitas e normalizadas. A matrícula é convertida internamente para o e-mail Auth `<matricula-em-minúsculas>@auth.rotaemsintonia.example.com`.
- A senha inicial configurada é `Lab12345!`. A tela administrativa mostra a senha inicial; o app não grava a senha localmente.
- A conta Auth correspondente e o vínculo em `collaborator_accounts` ainda precisam ser provisionados no servidor pela etapa Lovable.
- A migration `0003_collaborator_active_access.sql` limita o vínculo mobile a colaboradores com status `ativo`. O app valida o acesso no servidor antes de salvar a sessão.
- O primeiro acesso exige internet. O TOTP continua sendo solicitado quando a conta tiver um fator verificado.

## Contrato de sincronização

- Leitura: `mobile_pull` com `_since` nulo.
- Envio: `mobile_push_events` em lotes de até 200. O UUID nasce no aparelho e é preservado nas tentativas.
- Mudança de rota: `mobile_respond_change` com `_change_id` e `_accept`.

O Android mantém rotas e outbox separados por `user_id`. Eventos offline ficam pendentes; rejeições do servidor aparecem na interface.

## GitHub Actions

O workflow compila assembleDebug e publica app-debug.apk como artifact por 14 dias. Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY em Settings → Secrets and variables → Actions. Sem os valores, o APK compila, mas o login não conecta.

O APK debug serve para testes por instalação direta. Distribuição pública exige keystore própria e assinatura configurada em secrets, além de revisão do fluxo MFA.

## Etapa Lovable posterior

A tela `admin.colaboradores` ainda usa o StoreProvider local; os dados exibidos nela ainda não são a fonte compartilhada do APK. No Lovable, conecte cadastro, edição, ativação e desativação à tabela `public.collaborators`; crie uma função de servidor para provisionar a conta Auth usando a matrícula e a senha padrão, e vincule-a em `collaborator_accounts`. A chave `service_role` deve permanecer no servidor.

Aplique a migration `0003_collaborator_active_access.sql` antes de liberar o acesso. A tela administrativa já mostra matrícula e senha padrão como informação do acesso móvel, mas o cadastro e a autenticação ainda precisam ser ligados ao backend. A integração das rotas, veículos, relatórios, indicadores, eventos e solicitações de alteração permanece pendente.

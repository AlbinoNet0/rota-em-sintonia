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

- A matrícula é gerada automaticamente no cadastro administrativo no padrão `OP-WXYZ`: prefixo `OP-`, hífen e quatro dígitos, sendo o primeiro de 1 a 9 (por exemplo, `OP-1057`). O APK aceita minúsculas e normaliza para maiúsculas; informe a matrícula completa com hífen.
- A senha inicial é `Lab12345!`. O administrador a informa ao colaborador; o app não grava a senha localmente.
- Ao salvar um colaborador ativo, a aplicação web cria o registro compartilhado e provisiona/vincula a conta Auth no servidor. Colaboradores inativos não recebem acesso.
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

## Estado da integração

O código do painel administrativo em `main` salva colaboradores na tabela compartilhada, gera matrículas únicas `OP-1XXX` a `OP-9XXX` e provisiona automaticamente a conta Auth para cadastros ativos. O acesso permanece no servidor; a chave `service_role` nunca deve ser incluída no APK.

Esta PR Android ainda está em rascunho e não foi integrada à `main`; um APK novo depende de uma compilação após essa revisão. A integração completa das rotas, veículos, relatórios, indicadores, eventos e solicitações de alteração do painel web com o fluxo mobile continua pendente.


## Configuração do APK

No build do GitHub Actions, os valores configurados em Actions variables/secrets têm prioridade. Se estiverem ausentes, Gradle lê `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` do `.env` na raiz do repositório. A chave publishable pode estar no APK; nunca inclua `service_role`.

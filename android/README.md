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
- O administrador gera ou repõe a senha provisória na página **Acessos → Colaboradores do transporte**. Não há senha fixa; o app não grava a senha localmente.
- No login, **Esqueci minha senha** explica como pedir uma nova senha ao administrador. Matrículas não recebem link de redefinição por e-mail.
- A senha provisória deve ser entregue por um canal seguro. O cadastro e o acesso móvel compartilham o vínculo no servidor; contas inativas não entram.
- A migration `0003_collaborator_active_access.sql` limita o vínculo mobile a colaboradores com status `ativo`. O app valida o acesso no servidor antes de salvar a sessão.
- O primeiro acesso exige internet. O TOTP continua sendo solicitado quando a conta tiver um fator verificado.

## Contrato de sincronização

- Leitura: `mobile_pull` com `_since` nulo.
- Envio: `mobile_push_events` em lotes de até 200. O UUID nasce no aparelho e é preservado nas tentativas.
- Mudança de rota: `mobile_respond_change` com `_change_id` e `_accept`.

O Android mantém rotas e outbox separados por `user_id`. Eventos offline ficam pendentes; rejeições do servidor aparecem na interface.

## GitHub Actions

O workflow compila assembleDebug e publica app-debug.apk como artifact por 14 dias. Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY em Settings → Secrets and variables → Actions. O build falha se a URL HTTPS ou a chave pública estiver ausente, para impedir a distribuição de um APK desconectado.

O APK debug serve para testes por instalação direta. Distribuição pública exige keystore própria e assinatura configurada em secrets, além de revisão do fluxo MFA.

## Estado da integração

O painel administrativo mantém os colaboradores no banco compartilhado. A geração ou reposição da senha móvel ocorre em **Acessos → Colaboradores do transporte**; o servidor mantém as credenciais e vincula a conta à matrícula. A chave `service_role` nunca deve ser incluída no APK.

Esta implementação Android permanece em uma PR de rascunho, separada da `main`. O APK debug é distribuído para validação por instalação direta; a integração completa de rotas, veículos, relatórios, indicadores, eventos e solicitações de alteração do painel web com o fluxo mobile continua pendente.


## Configuração do APK

No build do GitHub Actions, os valores configurados em Actions variables/secrets têm prioridade. Se estiverem ausentes, Gradle lê `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` do `.env` na raiz do repositório. A chave publishable pode estar no APK; nunca inclua `service_role`.

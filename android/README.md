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

## Contrato atual

- Login: Supabase Auth por e-mail/senha; se houver TOTP verificado, o app solicita o desafio MFA.
- Leitura: mobile_pull com _since nulo.
- Envio: mobile_push_events em lotes de até 200. O UUID nasce no aparelho e é preservado em retries.
- Mudança de rota: mobile_respond_change com _change_id e _accept.
- O primeiro acesso exige internet e vínculo explícito entre usuário e colaborador.

O Android mantém rotas e outbox separados por user_id. Eventos offline ficam pendentes; rejeições do servidor exibem o motivo e não são escondidas.

## GitHub Actions

O workflow compila assembleDebug e publica app-debug.apk como artifact por 14 dias. Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY em Settings → Secrets and variables → Actions. Sem os valores, o APK compila, mas o login não conecta.

O APK debug serve para testes por instalação direta. Distribuição pública exige keystore própria e assinatura configurada em secrets, além de revisão do fluxo MFA.

## Etapa Lovable posterior

O StoreProvider e as telas administrativas/web ainda usam dados locais demonstrativos. Então este módulo prepara o cliente Android e a ligação com o backend existente, mas ainda não faz os eventos aparecerem no painel web. A integração administrativa às tabelas operacionais, a retirada do seletor fictício de /mobile e o teste ponta a ponta continuam pendentes para quando o Lovable estiver disponível.

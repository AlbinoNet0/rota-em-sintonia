# Distribuição segura do Android — Rota em Sintonia

**Escopo:** aplicativo móvel do colaborador. O painel administrativo é web e não precisa ser instalado.

## Antes de distribuir

- A versão de distribuição é o **APK release** assinado, nunca `app-debug.apk`.
- O pacote Android é `br.com.lacmar.rotaemsintonia` e o aplicativo suporta Android 8.0 (API 26) ou superior. Confirme os testes práticos no modelo do dispositivo da equipe.
- O APK acessa a localização precisa durante a execução de rotas, utiliza serviço de primeiro plano com notificação, sincroniza dados por HTTPS e mantém eventos offline no armazenamento privado do aplicativo. Informe os colaboradores dessa finalidade.
- A configuração de produção contém apenas a URL HTTPS do Supabase e sua chave *publishable*. Nunca inclua `service_role`, `sb_secret_*`, senhas, refresh tokens ou o keystore no arquivo distribuído.
- A sessão é protegida por Android Keystore (AES-GCM). O cache Room de rotas, eventos e localização **não tem criptografia própria por aplicativo**; é protegido pelo sandbox e pela criptografia do dispositivo. Exija bloqueio de tela e criptografia do aparelho, restrinja aparelhos comprometidos e evite compartilhá-los entre colaboradores.
- Verifique se o desenvolvedor e o pacote estão registrados para o canal de distribuição escolhido. A verificação de desenvolvedor Android já afeta instalações em lojas participantes no Brasil desde 30/09/2026, com expansão prevista.

## 1. Criar e preservar a identidade de assinatura

Use somente uma chave de release de longo prazo. Gere **fora do repositório**, em computador administrado pela organização:

```bash
keytool -genkeypair -v -keystore rota-em-sintonia-release.jks -alias rota-em-sintonia -keyalg RSA -keysize 3072 -validity 10000
```

Escolha senhas fortes e diferentes, armazene backup criptografado do `.jks` no cofre da empresa e registre quem é responsável por sua custódia. Perder a chave impede atualizar diretamente as instalações APK feitas com esse certificado. Não compartilhe o arquivo, Base64 ou senhas por mensagens.

## 2. Configurar GitHub Actions

Em **GitHub → rota-em-sintonia → Settings → Secrets and variables → Actions**, cadastrar os segredos:

- `ANDROID_RELEASE_KEYSTORE_BASE64`: conteúdo do keystore codificado como Base64 (somente transporte, não criptografia).
- `ANDROID_RELEASE_STORE_PASSWORD`
- `ANDROID_RELEASE_KEY_ALIAS`
- `ANDROID_RELEASE_KEY_PASSWORD`

A URL do servidor e a chave pública são `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`, via Variables ou Secrets. **Nunca** configurar a chave secreta de serviço.

Em **Actions → Android release APK assinado → Run workflow → main**, o fluxo executa o lint, gera `app-release.apk`, verifica a assinatura e o pacote e publica o arquivo com `SHA256SUMS.txt` dentro do artifact `rota-em-sintonia-release-apk`. Também gera e verifica o `app-release.aab` no artifact `rota-em-sintonia-play-aab` para a Play Console.

Se o workflow falhar ou os segredos de assinatura estiverem ausentes, **não distribua nenhum APK** como substituto. Corrija primeiro o erro.

## 3. Conferir a integridade

Baixe o artifact no GitHub Actions. Descompacte o arquivo e confira `SHA256SUMS.txt`:

```bash
sha256sum -c SHA256SUMS.txt
```

O resultado esperado é `app-release.apk: OK` (Linux/macOS; no Windows, use `Get-FileHash -Algorithm SHA256 app-release.apk` e compare com o checksum).

O certificado público também é mostrado pelo `apksigner verify --verbose --print-certs` no log da execução. Anote o fingerprint SHA-256 do certificado e confirme que **permanece idêntico** em cada atualização.

Antes de liberar, teste instalação e atualização em um aparelho limpo, Android 8+, Android 13+ e, se possível, Android 15/16. Faça login com conta de colaborador de teste, permissões GPS/notification, rota ativa, registro offline, sincronização e logout. Verifique também o status do Play Protect, inclusive nos aparelhos Samsung.

## 4. Como enviar ao colaborador

**Preferencial: distribuição gerenciada.** Para uma organização, use Google Play (teste interno/fechado) ou Managed Google Play com identidade de desenvolvedor verificada, oferecendo instalação e atualizações controladas. O mesmo workflow também gera o artifact **`rota-em-sintonia-play-aab`**, com `app-release.aab` assinado e checksum SHA-256, para envio ao Google Play Console. **AAB não instala diretamente no celular**: a Google Play gera e entrega os APKs. O upload/cadastro na Play Console e a aprovação não são automáticos.

**APK direto, após validação:**
1. Coloque **somente** `app-release.apk` assinado em armazenamento corporativo de acesso restrito (não um repositório público de links sem controle).
2. Compartilhe o link de download por canal interno e o SHA-256 por canal confiável. Não envie a chave de assinatura. Para poucos aparelhos, também é possível transferir o APK por cabo USB.
3. O colaborador abre o arquivo. O Android pode solicitar autorização específica para instalar arquivos provenientes da fonte utilizada (navegador/gerenciador de arquivos). **Não peça para desligar o Play Protect** e nunca ignore um alerta de app malicioso/bloqueado; verifique o alerta e faça a correção ou contestação pelos canais oficiais.
4. Confirme no aparelho o nome `Rota em Sintonia`, o pacote quando possível, as permissões solicitadas e a abertura da tela de login. A matrícula/senha são individuais e cadastradas em **Acessos** do painel administrativo; primeiro login precisa de conexão.

**Samsung Galaxy:** em aparelhos com One UI 6.0 ou mais recente, o **Bloqueador automático** pode barrar arquivos externos mesmo quando o APK é legítimo e assinado. A solução recomendada para a empresa é distribuir por loja/MDM compatível, sem pedir aos colaboradores que desativem a proteção. Se aparecer `App bloqueado para proteger seu dispositivo`, identifique a origem exata do alerta (Play Protect, verificador de desenvolvedor ou Samsung) antes de tentar outra instalação.

## 5. Atualizações sem perda de dados

- O pacote, certificado de assinatura e `versionCode` precisam permanecer coerentes; aumente `versionCode` a cada nova release.
- **Instalações debug antigas têm assinatura diferente** da release: pode ser necessário desinstalar o debug. Isso **apaga todo o cache local e eventos/posições ainda pendentes**. Antes de migrar: finalize rotas, sincronize, confira que não há pendências e valide o histórico no painel administrativo.
- Uma release assinada com a mesma chave pode atualizar a anterior sem desinstalar; teste primeiro em aparelho de homologação.
- Não distribua um APK com `debuggable=true`, assinatura diferente, checksum divergente ou diagnóstico Play Protect de aplicativo potencialmente nocivo.

## 6. Limites desta verificação

O código-fonte e o workflow permitem **auditoria estática**. A liberação definitiva depende de: build release assinado com a chave da empresa, verificação real da assinatura, análise do APK final, testes nos dispositivos escolhidos e cadastro do desenvolvedor no canal apropriado. Assinatura release é requisito de integridade e atualizações, não um certificado de que o Google aprovou o software.

Referências:
- https://developer.android.com/studio/publish/app-signing
- https://developer.android.com/developer-verification/guides
- https://developers.google.com/android/play-protect/warning-dev-guidance?hl=pt-br

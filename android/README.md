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

## Rotas, sub-rotas e visitas às unidades

- No painel, cada rota principal (identificador RT e apelido) pode conter várias sub-rotas. A atribuição da rota vira o padrão para as sub-rotas; uma sub-rota pode receber um colaborador próprio. Alterar a rota atualiza somente as sub-rotas que herdam essa atribuição.
- Cada sub-rota define os dias de segunda a sábado, período de validade, unidades em ordem e horários previstos. A primeira unidade tem só horário de saída, a última só horário de chegada e as intermediárias têm chegada e saída.
- O servidor materializa as próximas duas semanas como execuções datadas, com IDs próprios. O APK agrupa as sub-rotas por dia e só permite iniciar a execução na data programada. Uma execução que já começou permanece disponível para continuar, inclusive se passar da meia-noite.
- Na sub-rota, **Iniciar rota** registra a saída da primeira unidade. Nas unidades intermediárias, o colaborador marca chegada e saída. Na unidade final, marca somente a chegada. Para finalizar, todas as marcações previstas devem estar registradas.
- Rotas periódicas antigas continuam usando chegada e saída em cada unidade. O Android registra as marcações no outbox local com coordenadas, precisão e horário; o servidor valida a ordem e confirma os eventos.
- Alterações de unidades, sequência e horários criam novas versões somente para execuções futuras ainda sem eventos; rotas iniciadas ou finalizadas preservam seus pontos de auditoria.

O painel e o APK compartilham as mesmas rotas e eventos no Supabase. A chave `service_role` nunca deve ser incluída no aplicativo. O código Android está integrado à branch `main`. Para compilar manualmente, abra **Actions → Android debug APK → Run workflow**, selecione `main` e baixe o artifact `rota-em-sintonia-debug-apk` ao concluir.

## Traçado GPS da rota

- Ao iniciar uma rota, o app exige localização precisa e mantém um serviço de localização em primeiro plano, com notificação visível. Ele solicita uma posição a cada 10 segundos.
- A marcação de chegada pausa a coleta contínua; a marcação de saída retoma. As coordenadas das marcações continuam registradas como âncoras do percurso.
- A duração limite é de 8 horas desde o início, contando as pausas nas unidades. Ao ultrapassar o limite, o serviço encerra a coleta e o app não mostra o traçado final.
- As posições ficam no Room local sem envio por ponto. Após a finalização, o sincronizador combina os eventos e as posições em blocos de até 200. Cada posição mantém seu UUID e estado local, permitindo retomar o envio após falha de rede sem duplicá-la no servidor.
- Depois de finalizar, a rota sai da lista operacional e abre a aba **Histórico**, acessível pelo ícone quadrado de documento no canto inferior esquerdo. O histórico mostra somente a contagem de rotas finalizadas e, para cada uma, o identificador RT e o nome.
- O painel administrativo reconstrói o mapa a partir dos pontos GPS sincronizados e apresenta duração, distância GNSS estimada, qualidade das posições, permanência por unidade e marcações além de 50 m do ponto previsto. As posições são carregadas sob demanda, em páginas de até 1.000 registros, ao abrir uma rota finalizada; isso evita aumentar a carga inicial do painel com os trajetos de todas as rotas. Não depende de um PNG enviado pelo celular; os pontos estruturados continuam sendo a fonte dos indicadores.
- A visualização do percurso só é exibida em rotas finalizadas com duração de até 8 horas. O mapa usa os pontos observados e não faz ajuste automático para a rua mais próxima, então o traçado é uma estimativa e pode refletir oscilações do GPS.


## Configuração do APK

No build do GitHub Actions, os valores configurados em Actions variables/secrets têm prioridade. Se estiverem ausentes, Gradle lê `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` do `.env` na raiz do repositório. A chave publishable pode estar no APK; nunca inclua `service_role`.



## Distribuição aos colaboradores

O passo a passo de assinatura, verificação de SHA-256, instalação, atualizações sem perda de dados e cadastro do desenvolvedor está em [DISTRIBUICAO_SEGURA.md](DISTRIBUICAO_SEGURA.md). Use esse guia antes de enviar o APK para qualquer dispositivo.

## APK de produção assinado (release)

**O build debug é apenas para desenvolvimento.** Para entregar o APK aos colaboradores, use o workflow **Android release APK assinado**, que só pode ser executado manualmente na branch `main`.

1. Crie uma **única chave de assinatura de produção**, de propriedade da equipe responsável pelo Rota em Sintonia. Não gere outra para cada versão. Em uma máquina segura com JDK:

   ```bash
   keytool -genkeypair -v -keystore rota-em-sintonia-release.jks -alias rota-em-sintonia -keyalg RSA -keysize 3072 -validity 10000
   ```

   Defina senhas fortes, guarde backup criptografado do `.jks` fora do GitHub e preserve a mesma chave para futuras atualizações. **Não coloque o keystore, senhas ou chave de serviço do Supabase no repositório ou no chat.**

2. Codifique o arquivo de assinatura em Base64 para cadastrar como segredo do GitHub Actions. Em Linux, `base64 -w 0 rota-em-sintonia-release.jks > release-keystore.base64`; no macOS, `base64 -i rota-em-sintonia-release.jks | tr -d '\\n' > release-keystore.base64`. Base64 é somente um formato de transporte, **não criptografia**.
3. Em **GitHub → Settings → Secrets and variables → Actions**, configure os segredos `ANDROID_RELEASE_KEYSTORE_BASE64`, `ANDROID_RELEASE_STORE_PASSWORD`, `ANDROID_RELEASE_KEY_ALIAS`, `ANDROID_RELEASE_KEY_PASSWORD`. O primeiro é o conteúdo Base64 do arquivo `.jks`; o alias deve coincidir com a chave criada. Mantenha `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` como configurações de build existentes.
4. Abra **Actions → Android release APK assinado → Run workflow** na branch `main`. O processo executa `assembleRelease`, valida a assinatura com `apksigner verify` e só publica o artefato `rota-em-sintonia-release-apk` se a assinatura for válida.
5. Antes de disponibilizar aos colaboradores, teste o APK em dispositivos reais, verifique o pacote e o certificado de assinatura e faça testes de instalação, login, permissões, GPS e sincronização. Para produção e atualizações futuras, mantenha o mesmo certificado.

**Importante:** aplicativos debug e release assinados com chaves diferentes não são atualizações compatíveis entre si. Uma instalação debug anterior pode exigir desinstalação antes da release, **o que pode apagar eventos e posições ainda não sincronizados**. Sincronize e valide todos os registros pendentes antes de migrar os celulares.

**Avisos Android/Play Protect:** compilar `release` e assinar corretamente **não removem automaticamente** alertas de apps instalados por arquivo externo. Para uma distribuição sem o aviso habitual de fonte desconhecida, avalie um canal gerenciado da Google Play (teste fechado ou Managed Google Play, conforme a empresa). Se o Play Protect bloquear a instalação, faça o diagnóstico do alerta exato, verifique o APK e, se for um falso positivo, use os canais oficiais de contestação; nunca peça aos colaboradores para desativar a proteção.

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

## Rotas periódicas e visitas às unidades

- O administrador configura a periodicidade diária ou os dias da semana, a data inicial/final e o horário na definição da rota.
- O servidor materializa as próximas duas semanas como execuções datadas, com IDs próprios; a criação é idempotente e ocorre quando o painel atualiza ou o aplicativo sincroniza.
- O APK recebe as execuções atribuídas ao colaborador e mostra a data e o horário previstos.
- Em cada unidade, o colaborador usa o mesmo botão: primeiro **Marcar chegada**, depois **Marcar saída**. A próxima unidade só fica disponível depois da saída anterior.
- O Android pede permissão de localização no momento da primeira marcação. Cada chegada e saída grava coordenadas, precisão e horário no outbox local; o servidor valida a ordem e só confirma os eventos com posição recebida.
- A rota só pode ser finalizada depois que todas as unidades tiverem chegada e saída. O painel mostra os dois eventos separados, com horário, coordenadas e atalho para o mapa.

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


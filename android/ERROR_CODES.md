# Diagnósticos do aplicativo Android

As mensagens de falha começam com um identificador entre colchetes. Informe esse identificador, o HTTP e o endpoint ao relatar um problema. O aplicativo não registra nem exibe senha ou token de sessão.

| Identificador | Significado e correção inicial |
| --- | --- |
| `AUTH_LOGIN_INVALID_CREDENTIALS` | O Auth recusou matrícula/senha. Use a matrícula completa `OP-WXYZ`; confirme se o colaborador está ativo e use **Criar/Repor acesso móvel** no cadastro administrativo. |
| `AUTH_LOGIN_HTTP_400` | O Auth recusou o pedido com HTTP 400. A mensagem também mostra `error_code`, `msg`/`message` e o endpoint quando o servidor os fornece. |
| `AUTH_MFA_STATUS_METHOD_NOT_ALLOWED` | Método HTTP incompatível ao consultar o estado do MFA. Conferir endpoint e método apresentados. |
| `MOBILE_COLLABORATOR_NOT_LINKED` | Login Auth ocorreu, mas falta vínculo com um colaborador ativo. Provisionar o acesso no painel administrativo. |
| `SYNC_PULL_HTTP_<status>` | Erro ao baixar rotas e dados do colaborador; conferir o código e o detalhe devolvidos pela RPC `mobile_pull`. |
| `SYNC_PUSH_HTTP_<status>` | Erro ao enviar eventos pendentes; conferir o detalhe da RPC `mobile_push_events`. |
| `SYNC_RESPOND_CHANGE_HTTP_<status>` | Erro ao responder uma alteração de rota; conferir a RPC `mobile_respond_change`. |
| `<OPERAÇÃO>_METHOD_NOT_ALLOWED` | O servidor rejeitou o método; a mensagem informa método, endpoint e, se enviado, cabeçalho `Allow`. |
| `<OPERAÇÃO>_NETWORK_TIMEOUT` | O servidor não respondeu dentro do limite de tempo. |
| `<OPERAÇÃO>_NETWORK_DNS` | O endereço não foi localizado; verificar `SUPABASE_URL` e a conexão. |
| `<OPERAÇÃO>_NETWORK_TLS` | Falha ao estabelecer HTTPS. |
| `<OPERAÇÃO>_NETWORK_CONNECT` / `<OPERAÇÃO>_NETWORK_IO` | Falha de conexão ou leitura da resposta. |
| `CONFIG_BACKEND_NAO_CONFIGURADO` / `CONFIG_SUPABASE_URL_INVALIDA` | Configuração ausente ou URL inválida no build. |
| `BACKEND_RESPONSE_INVALID_JSON` | O servidor respondeu em formato diferente do JSON esperado. |

Para um HTTP 400 ao entrar, verifique primeiro se a matrícula está no formato `OP-WXYZ`, se o status está ativo e se existe conta Auth vinculada. A mensagem inclui o identificador da operação, por exemplo `AUTH_LOGIN_HTTP_400`, seguido do endpoint e do código/motivo do servidor quando disponíveis.

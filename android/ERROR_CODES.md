# Diagnósticos do aplicativo Android

O app apresenta primeiro uma mensagem simples, com a ação recomendada. Quando necessário, a pessoa pode tocar em **Detalhes para suporte** para mostrar apenas o código de diagnóstico. A interface não exibe endpoint, resposta bruta do servidor, senha ou token.

| Código | Orientação ao usuário |
| --- | --- |
| `AUTH_LOGIN_INVALID_CREDENTIALS` / `AUTH_LOGIN_HTTP_400` | Confira matrícula e senha. Se estiverem corretas, peça ao administrador para gerar ou repor seu acesso na página **Acessos**. |
| `AUTH_MATRICULA_FORMATO_INVALIDO` | Informe a matrícula no formato `OP-1000`: prefixo OP, hífen e quatro números. |
| `AUTH_SENHA_VAZIA` | Digite a senha para continuar. |
| `MOBILE_COLLABORATOR_NOT_LINKED` | Peça ao administrador para conferir se o acesso está vinculado a um colaborador ativo em **Acessos**. |
| `AUTH_MFA_VERIFY_HTTP_400` | Confira o código atual do aplicativo autenticador e tente novamente. |
| `<OPERAÇÃO>_NETWORK_TIMEOUT`, `_NETWORK_DNS`, `_NETWORK_TLS`, `_NETWORK_CONNECT`, `_NETWORK_IO` | Confira a internet e tente novamente. A tela mantém os dados locais. |
| `<OPERAÇÃO>_HTTP_429` | Aguarde alguns minutos antes de tentar de novo. |
| `<OPERAÇÃO>_HTTP_5xx` | O serviço está temporariamente indisponível; tente mais tarde. |
| `SYNC_PULL_HTTP_<status>` / `SYNC_PUSH_HTTP_<status>` | A sincronização não foi concluída. Os registros locais permanecem guardados; tente novamente. |
| `SYNC_RESPOND_CHANGE_HTTP_<status>` | A resposta não foi confirmada. Confira a conexão e tente novamente. |
| `CONFIG_BACKEND_NAO_CONFIGURADO` / `CONFIG_SUPABASE_URL_INVALIDA` | Peça ao administrador uma versão conectada do APK. |
| `BACKEND_RESPONSE_INVALID_JSON` | O serviço respondeu de forma inesperada. Tente novamente e, se persistir, informe o código de diagnóstico ao administrador. |
| `LOCATION_PERMISSION_REQUIRED` / `LOCATION_PROVIDER_DISABLED` | Permita a localização do celular e ative o GPS para registrar chegada ou saída. |
| `LOCATION_FIX_UNAVAILABLE` / `LOCATION_FIX_TIMEOUT` / `LOCATION_FIX_STALE` | Confira o GPS; se estiver em local fechado, tente novamente em um local aberto. |
| `ROUTE_UNITS_NOT_COMPLETE` | Registre chegada e saída em todas as unidades antes de finalizar a rota. |
| `unidades_pendentes` / `chegada_fora_de_sequencia` / `saida_unidade_divergente` | Sincronize a rota e siga a ordem das unidades, marcando chegada e saída em cada uma. |

O aplicativo não oferece redefinição por e-mail porque a matrícula é associada a um endereço interno sem caixa postal. O administrador gera ou repõe a senha provisória pela página **Acessos → Colaboradores do transporte** e deve entregá-la por um canal seguro. Nunca informe a senha ou o token ao suporte.

# Correção crítica: materialização das rotas e tempestade de Realtime (19/11/2026)

## Evidências e causa

- A função `admin_materialize_route_occurrences()` estava sendo executada em dois endpoints de **leitura** (`loadOperations` e `loadSubrouteAdminData`).
- `_materialize_route_subroute_occurrences` atualizava toda ocorrência existente no conflito, inclusive quando nenhum atributo mudava. `updated_at = now()` gerava um evento UPDATE efetivo.
- `routes` faz parte da publicação `supabase_realtime`; `useOperationsRealtime` invalidava a query `operations` após eventos UPDATE, acionando um novo endpoint de leitura e, antes do hotfix, outra rodada de gravações.
- Em 19/11, `pg_stat_statements` indicava 13.864 chamadas acumuladas à função pública e `pg_stat_user_tables` 785.528 UPDATEs acumulados em `routes`. Estatísticas são cumulativas, não um contador diário.
- A hospedagem foi reportada como indisponível em várias redes. Essas evidências demonstram o defeito de realimentação, mas não provam, sozinhas, que todas as causas externas da indisponibilidade se resumam a ele.

## Correções no aplicativo

- Consultas operacionais e de sub-rotas passam a ser somente leitura.
- Geração imediata ocorre **depois** de salvar agendamentos, sub-rotas ou suas atribuições; qualquer falha ao materializar é sinalizada como `materializationPending` sem declarar que a gravação anterior foi desfeita.
- Realtime invalida dados no máximo uma vez por intervalo mínimo de 5 segundos, agregando eventos recebidos dentro de 750 ms.
- Fallback de atualização passa a ser de 120 segundos, apenas com a página ativa. O Realtime continua funcionando.
- Testes em `src/test/realtime-refresh.test.ts` verificam rajadas, intervalo mínimo e desmontagem.

## Banco e agendamento

Aplicar **uma única vez** o SQL idempotente em `drizzle/migrations/0016_materialization_noop_guard_and_cron.sql` no **mesmo PostgreSQL do Lovable Cloud**.

O SQL:

1. instala `pg_cron` caso ainda não esteja ativo;
2. substitui **somente** a função `_materialize_route_subroute_occurrences`, preservando as regras existentes, mas sem UPDATE quando os valores não mudaram;
3. mantém a recuperação de pontos de rotas antigas;
4. agenda a materialização do horizonte de 14 dias diariamente às 04:00 UTC (01:00 em Fortaleza).
5. não exclui rotas, paradas, acessos, históricos ou eventos operacionais.

**Importante:** esta migração foi preparada para aplicação manual, porque o journal do Drizzle existente termina em 0012 e a aplicação já tem arquivos 0013–0015 não inseridos no journal. Não reescrever o histórico do Drizzle automaticamente.

## Pós-aplicação

Consultas de confirmação, sem dados pessoais:

```sql
SELECT jobid, jobname, schedule, active
FROM cron.job WHERE jobname = 'rota-em-sintonia-materialize-14d';

SELECT pg_get_functiondef('public._materialize_route_subroute_occurrences(integer)'::regprocedure)
  LIKE '%IS DISTINCT FROM%' AS noop_update_guard_active;

SELECT now(), n_tup_upd FROM pg_stat_user_tables
 WHERE schemaname = 'public' AND relname = 'routes';

SELECT calls FROM pg_stat_statements
 WHERE query ILIKE '%admin_materialize_route_occurrences%' ORDER BY calls DESC LIMIT 1;
```

Comparar deltas de UPDATE e chamadas entre duas medições. Confirmar manualmente login admin, atribuir uma rota, cadastrar acesso de colaborador, visualizar painel, entrar no APK e abrir a navegação em várias abas.

## Reversão segura

- Se o frontend falhar, reverter o commit de aplicativo via GitHub/PR ou rollback da publicação. **Não apagar rotas ou dados**.
- O guard de não-op é compatível com a versão anterior do frontend e é seguro mantê-lo mesmo se o frontend for revertido.
- Se for necessário desativar o job diário após garantir outra forma de criar ocorrências:
  `SELECT cron.unschedule('rota-em-sintonia-materialize-14d');`
- Não executar um rollback que reintroduza o UPDATE incondicional. Se necessário, restaurar função a partir de backup revisado, com análise do impacto.
- Validar saldo e disponibilidade do Lovable Cloud separadamente: créditos do assistente não comprovam suspensão do backend.

## Falha de integridade reproduzida e corrigida (19/11, complemento)

Durante o teste de execução real da função, foi reproduzido o erro PostgreSQL
`23514 routes_schedule_occurrence_fields_check`: um modelo de sub-rota
ativo e atribuído tinha a primeira parada sem horário de saída. Isso gerava
`scheduled_at = NULL` e falhava toda a materialização. Como a aplicação
anterior chamava a rotina ao abrir o painel, o problema também interrompia
a abertura do dashboard mesmo depois de autenticar.

Foram identificados **cinco modelos ativos com horários obrigatórios
incompletos**, sendo um sem horário de saída na primeira parada. Esses
modelos **não são apagados, desativados nem alterados automaticamente**.

A migração complementar
`drizzle/migrations/0017_skip_incomplete_subroute_templates.sql`
filtra somente templates que tenham pelo menos duas paradas e horários
obrigatórios consistentes. Os demais continuam editáveis no painel e só
gerarão ocorrências quando forem completados.

Validação executada no PostgreSQL:
- A função `_materialize_route_subroute_occurrences(14)` terminou sem erro e
  processou 332 datas de ocorrência elegíveis.
- Foram geradas 58 novas ocorrências futuras (406 → 464 rotas, com 4.112 →
  4.540 pontos), sem exclusões.
- Segunda chamada consecutiva: **0 novas rotas, 0 novos pontos e 0 UPDATEs**
  adicionais em `routes`, segundo `pg_stat_user_tables`.
- Job diário ativo e guard `IS DISTINCT FROM` preservado.

Operadores devem concluir horários de saída, chegada e paradas intermediárias
dos modelos pendentes antes de esperar sua materialização automática.

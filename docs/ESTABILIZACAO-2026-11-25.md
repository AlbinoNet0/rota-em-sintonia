# Estabilização operacional — 25/11/2026

- Branch de revisão, sem publicação nem aplicação automática de SQL.
- A migração 0018 usa as definições reais do banco consultadas em 25/11. Executar somente após comparar as definições atuais, fazer backup e validar em cópia isolada. O journal anterior termina em 0012: seguir procedimento manual revisado, sem editar o histórico existente.
- Geofence: chegada/saída e início de sub-rota na origem; distância Haversine <=50 m e precisão informada <=50 m, sem ampliar o raio pela margem de erro. Não é prova contra GPS falsificado. A finalização não exige nova visita se destino já confirmado.
- Oito horas limitam amostras GPS, não a jornada operacional. Amostra coletada legitimamente offline dentro da janela pode chegar após finalização. Horário da finalização vem do evento, não do recebimento. Não recalcular histórico.
- Sincronização: mutex da instância compartilhada, renovação 401 uma vez, retry para rede/408/429/5xx, fila preservada; sem retry automático TLS. Reautenticação após falha definitiva.
- Coordenadas coincidentes: LACMAR (unidade Olho d’Água dentro do Natus Lumine) e NATUS LUMINE (hospital), ambos Av. dos Holandeses 69. CNES/DATASUS confirma estabelecimentos distintos: [LACMAR Olho d’Água (4000781)](https://cnes2.datasus.gov.br/Mod_Conjunto.asp?VCo_Unidade=2111304000781) e [Natus Lumine Maternidade e Hospital (9170111)](https://cnes2.datasus.gov.br/Mod_Conjunto.asp?VCo_Unidade=2111309170111), ambos no nº 69. Preservar ambos; validar o ponto físico de coleta em campo.

## Validação antes do deploy

1. Executar lint, typecheck, testes web e build; corrigir formatação existente (não remover regras).
2. Executar Android :app:testDebugUnitTest, :app:lintDebug, :app:assembleDebug com configuração de homologação.
3. Em cópia isolada do banco, verificar permissões das RPCs e executar mobile_push_events com conta sintética: chegada a 44m aceita, 56m rejeitada, precisão 51m rejeitada, ponto sem coordenadas rejeitado, finalização offline preserva occurred_at, início duplicado rejeitado, evento antes do início rejeitado, GPS após 8h rejeitado, GPS atrasado dentro da janela aceito, reenvio idempotente, acesso cruzado negado. Confirmar mobile_pull não altera contadores nem linhas; cron segue ativo.
4. Confirmar backup do banco e política de retenção no Lovable Cloud. Exportar backup autorizado e cifrado fora do Git (incluindo esquema e dados necessários; verificar separadamente Auth e Storage). Em ambiente isolado, restaurar e comparar tabelas, restrições, RLS, grants, RPCs, contagens e amostras anonimizadas, registrar RPO/RTO. Nunca restaurar em produção como teste.
5. Antes da migração, guardar pg_get_functiondef das duas RPCs, ownership/grants e backup; rollback revisado em docs/rollback. Não voltar a uma função vulnerável sem decisão explícita. Não publicar sem aprovação.

## Limites
O workflow PostgreSQL também exercita pg_dump/pg_restore em bases sintéticas separadas; isso não valida backup da produção. Não há evidência de backup real restaurável nem teste físico, release assinado ou teste de carga. Não afirmar homologação até as evidências existirem. A migração não foi aplicada em produção.

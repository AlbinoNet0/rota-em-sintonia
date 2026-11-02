# Visão Geral administrativa

A tela `/admin` usa dados consultados no Supabase por funções administrativas protegidas. Os indicadores e cards são calculados sobre as rotas, colaboradores, veículos e eventos existentes na base operacional; não usa as rotas fictícias do StoreProvider como substituto em caso de falha.

A barra mostra rotas em andamento, colaboradores disponíveis, ocorrências confirmadas e dados pendentes de validação. Os cards exibem rotas não encerradas com status, ID, pontos vigentes, colaborador, veículo e marcadores recebidos. O histórico apresenta execuções encerradas e eventos confirmados.

Os marcadores e ocorrências só aparecem como confirmados depois de o Android enviar o evento e o Supabase aceitá-lo em `route_events`. A finalização depende da confirmação do servidor. O relatório usa esses mesmos dados e permite filtrar, imprimir e exportar CSV.

As consultas são atualizadas por Supabase Realtime e por uma nova leitura a cada 30 segundos como fallback. Em caso de erro, a tela informa a falha; dados locais da demonstração não são apresentados como se fossem registros oficiais.

A experiência `/mobile` no navegador continua sendo uma demonstração. A operação de colaboradores é feita no APK Android nativo.

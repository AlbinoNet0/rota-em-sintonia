# Visão Geral administrativa

A tela \`/admin\` mantém **uma barra horizontal compacta** com quatro indicadores, calculados por \`src/features/dashboard/overview-indicators.ts\`: rotas em andamento, colaboradores disponíveis, ocorrências e dados a validar (número de rotas distintas com pendências).

Abaixo da barra, o painel apresenta **cards das rotas não encerradas**, ordenados por status: em andamento, atribuída, disponível e rascunho. Cada card usa campos do estado original, sem gerar informações falsas:

- Código e nome da rota, status, ID real da rota;
- Número de pontos de passagem;
- Colaborador associado e veículo (placa e modelo), com indicação quando não atribuídos;
- Marcadores de passagem já conhecidos pelo ambiente central simulado;
- Link para a tela de acompanhamento.

Ao fim da página, um **Histórico recolhível** apresenta rotas finalizadas/incompletas e atividades recentes recebidas. Essa separação é feita por \`src/features/dashboard/dashboard-routes.ts\`.

A barra e os cards são responsivos e têm bordas finas e discretas. Os dados de execução e confirmação seguem simulados e locais, conforme a arquitetura original do protótipo.

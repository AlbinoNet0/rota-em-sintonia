# Arquitetura do protótipo

O Rota Em Sintonia é um protótipo web com TanStack Start, React, TypeScript e Tailwind. Autenticação e cópias privadas utilizam Supabase. A execução de rotas, os eventos de operação e as confirmações continuam demonstrativos.

## Estrutura existente (preservada)

- \`src/routes\`: páginas vinculadas à convenção do TanStack Router. Em particular, \`_authenticated\` contém as áreas protegidas. Não mover páginas sem atualizar o roteamento gerado.
- \`src/components\`: interface compartilhada.
- \`src/lib\`: controle de acesso, modelo e estado demonstrativo, regras operacionais.
- \`src/features/dashboard\`: funções puras de cálculo dos indicadores. Separadas de apresentação e autenticação.
- \`src/test\`: testes Vitest.
- \`src/integrations\`: autenticação Supabase, serviços.
- \`drizzle\` e \`supabase\`: esquema e configuração dos serviços.
- \`.github/workflows\`: pipeline de verificações.
- \`scripts\`: operações manuais, como backup independente do histórico.

## Fluxos

A entrada \`/\` redireciona conforme autenticação Supabase e permissões conferidas no servidor. Administradores seguem para \`/admin\`, e usuários comuns para \`/mobile\` após eventual MFA. A seleção de colaborador fictício no mobile não equivale à identidade autenticada; não permite elevar permissões.

## Indicadores

O Panorama geral mostra rotas em andamento, colaboradores ativos sem rota aberta, ocorrências conhecidas e número de rotas distintas aguardando confirmação/validação simulada. Card abaixo mostra quantidade de marcadores conhecidos, separando confirmados dos enviados.

**Limitação:** dados operacionais não são compartilhados em tempo real entre dispositivos por um backend de produção. O sistema final JavaFX, Kotlin, Spring Boot e MariaDB não está implementado neste projeto web.

# Rota Em Sintonia

> **Atualização da arquitetura (30/10/2026):** a entrada do protótipo utiliza login central e permissões verificadas no Supabase, em vez da antiga escolha pública de perfil descrita nos requisitos históricos abaixo. A Visão Geral atualizada oferece quatro indicadores no Panorama geral e um card separado de marcadores. Consulte [Arquitetura](docs/ARQUITETURA.md) e [Backups](docs/BACKUP_E_RECUPERACAO.md).


Crie um protótipo web navegável, funcional e visualmente refinado para o Sistema de Gerenciamento de Rotas, usando os requisitos abaixo como fonte de verdade.

## 1. Conceito principal: duas aplicações integradas

O sistema é composto por DUAS APLICAÇÕES DISTINTAS, integradas ao mesmo ambiente central:

1. **Aplicação Desktop Administrativa:** destinada aos administradores do setor de transporte.
2. **Aplicação Mobile Operacional:** destinada aos colaboradores que executam as rotas em dispositivos Android.

Não apresente isso como uma única interface que apenas muda de tamanho. Crie duas experiências próprias, com navegação e prioridades adequadas a cada perfil, dentro de um único produto integrado. As duas aplicações devem representar os mesmos dados compartilhados: colaboradores, veículos, rotas, atribuições, execuções, ocorrências, marcadores de passagem e estados de sincronização.

Como este protótipo será criado no Lovable, represente as aplicações como áreas navegáveis distintas do protótipo, por exemplo, `/admin` e `/mobile`. Inclua uma entrada de demonstração que permita escolher ou alternar entre os perfis **Administrador** e **Colaborador**.

A arquitetura prevista para a solução final é cliente-servidor: clientes integrados a um backend central, com API REST protegida por HTTPS. Java e JavaFX são previstos para a aplicação desktop; Java e Spring Boot, para o backend; Kotlin e Android SDK, para o aplicativo Android; MariaDB, para a persistência central; Room sobre SQLite, para dados locais no Android.

O protótipo do Lovable deve servir como referência visual e funcional. Não afirme que ele já é a aplicação nativa JavaFX ou Android, nem que implementa um backend real. Use dados demonstrativos compartilhados entre as duas áreas e organize a interface de modo que possa ser conectada futuramente à API central.

## 2. Identidade visual

Crie uma interface profissional, acolhedora, clara e apropriada a uma operação de transporte.

Use uma paleta suave e harmoniosa:

- **Azul-turquesa:** cor principal para navegação, destaques e ações primárias. Referência: `#35AFA6`.
- **Terracota:** cor de apoio para detalhes, ações secundárias e realces pontuais. Referência: `#C77459`.
- **Branco:** cor dominante para superfícies e áreas de conteúdo. Referência: `#FFFFFF`.
- **Preto ou quase preto:** cor preferencial para textos e títulos. Referência: `#171717`.
- Use tons muito claros de cinza e azul-turquesa para fundos secundários, divisórias e cartões.

Mantenha o turquesa e o terracota em equilíbrio, sem saturar a tela. Garanta contraste suficiente entre texto, fundo, botões e estados. Não use terracota como única forma de indicar erro, nem dependa apenas de cores para comunicar um status.

Use tipografia simples e legível, ícones consistentes, espaçamento generoso e hierarquia visual clara. A interface deve funcionar bem em desktop e em telas estreitas de celular. Inclua estados visíveis de foco, navegação por teclado e rótulos claros nos campos.

## 3. Aplicação Desktop Administrativa

Crie uma experiência otimizada para desktop, com menu lateral, cabeçalho com perfil do usuário e área principal de trabalho.

### Visão geral

Apresente um painel de acompanhamento com informações demonstrativas, como:

- Rotas em andamento.
- Rotas disponíveis ou atribuídas.
- Ocorrências registradas.
- Marcadores de passagem recebidos.
- Registros aguardando sincronização ou confirmação.
- Tempos de execução e atividades recentes.

Identifique os dados como demonstrativos. Não apresente métricas inventadas como indicadores oficiais do sistema. Diferencie dados recebidos e confirmados pelo ambiente central de eventos que ainda estejam pendentes.

### Colaboradores

Permita consultar, cadastrar, editar e visualizar o estado dos colaboradores. Mostre dados operacionais necessários à gestão, como nome, situação e rotas atribuídas, usando informações fictícias.

As contas são individuais. O administrador pode gerenciar colaboradores; o colaborador não pode administrar cadastros. Se um registro possuir histórico vinculado, evite simular sua exclusão física: apresente uma opção de desativação ou um aviso para preservar a rastreabilidade.

### Veículos

Crie uma área para consultar, cadastrar, editar e acompanhar veículos utilizados nas operações. Use informações fictícias e permita visualizar vínculos com rotas quando houver.

### Rotas e atribuições

Permita ao administrador:

- Consultar rotas e seu estado.
- Criar e editar a definição administrativa de uma rota.
- Organizar unidades ou pontos operacionais em uma sequência.
- Atribuir uma rota a um colaborador e, quando aplicável, associar um veículo.
- Consultar a execução, ocorrências e marcadores recebidos.

Não crie mapas próprios nem imagens cartográficas. Represente o percurso por uma lista clara de unidades ou pontos operacionais. Não trate uma amostra de localização como confirmação de passagem.

### Acompanhamento e alteração de rota

Na tela de uma rota em andamento, exiba a rota, o colaborador responsável, o estado conhecido e o histórico de eventos. Se houver uma função demonstrativa de solicitação de alteração, mostre seus estados separadamente:

- Solicitação criada.
- Transmitida ao dispositivo.
- Recebida.
- Aplicada e confirmada pelo aplicativo.
- Recusada, expirada ou não concluída.

A alteração só deve aparecer como concluída após confirmação do aplicativo mobile. Caso não haja confirmação, mostre que continua pendente ou que falhou. O critério de 15 minutos citado como hipótese na documentação ainda não foi aprovado: não o implemente como regra definitiva. Se necessário para o protótipo, mostre-o como configuração pendente de validação.

### Relatórios

Crie uma área de relatórios com filtros demonstrativos por período, rota e colaborador. Apresente informações relacionadas ao tempo de execução e sinalize execuções incompletas. Não invente fórmulas de negócio que não estejam definidas.

## 4. Aplicação Mobile Operacional

Crie uma experiência própria para celular Android, simples de usar durante a execução de uma rota. Priorize leitura rápida, botões grandes, poucos passos por tarefa e estados operacionais sempre visíveis.

### Acesso e rotas atribuídas

Apresente uma tela de autenticação demonstrativa para o colaborador. Na aplicação real, a autenticação inicial depende de conexão com o ambiente central. Depois do acesso, mostre somente as rotas atribuídas àquele colaborador.

O colaborador deve poder consultar os dados de rota já carregados no dispositivo, inclusive durante uma perda de conexão, respeitando o estado de atualização apresentado.

### Execução da rota

Permita ao colaborador:

- Consultar os detalhes da rota atribuída e sua sequência de unidades ou pontos.
- Iniciar a execução.
- Registrar explicitamente a passagem por uma unidade ou ponto definido.
- Registrar uma ocorrência durante a rota.
- Consultar o estado de sincronização dos registros.
- Receber uma notificação visual quando uma alteração de rota for aplicada.

O colaborador não pode criar, excluir ou modificar autonomamente a definição da rota.

Mantenha separados:

- **Marcador de passagem:** evento explícito informado pelo colaborador sobre uma unidade ou ponto.
- **Amostra de localização:** coordenada coletada pelo dispositivo, sujeita a permissão, disponibilidade e precisão.

Não trate localização como prova automática de passagem. Não simule rastreamento contínuo real. Se a interface apresentar uma coleta demonstrativa, identifique-a como simulação e inclua um estado de permissão ou indisponibilidade.

### Offline e sincronização

Inclua um modo demonstrativo para alternar entre conectado e offline. Quando estiver offline:

- Mostre claramente que a conexão está indisponível.
- Permita consultar apenas os dados já carregados e executar ações previamente autorizadas.
- Mantenha eventos locais como pendentes de envio.
- Não apresente um evento local como se já estivesse confirmado no ambiente central.
- Não permita finalizar definitivamente uma rota.

Mostre os estados de persistência com nomes compreensíveis:

- **Disponível no dispositivo:** dados carregados e consultáveis localmente; podem estar desatualizados.
- **Registrado localmente:** evento salvo no dispositivo e pendente de transmissão.
- **Enviado:** transmitido, aguardando confirmação central.
- **Confirmado pelo ambiente central:** aceito e persistido conforme resposta demonstrativa do backend.
- **Falha ou pendência:** não confirmado; continua disponível para nova tentativa ou diagnóstico.
- **Rota finalizada:** somente após conexão e confirmação central.

Ao voltar a ficar conectado, permita simular o envio dos itens pendentes e atualize cada estado de acordo com a resposta demonstrativa. Não remova registros pendentes antes de uma confirmação correspondente.

A autenticação offline, a duração da sessão local, a retenção de dados e as condições detalhadas de finalização ainda dependem de definição. Não apresente essas políticas como aprovadas.

## 5. Regras de negócio que devem ser respeitadas

- A administração de colaboradores, veículos e rotas é feita por administradores autorizados.
- O colaborador consulta e executa apenas as rotas atribuídas à sua conta.
- O colaborador não altera por iniciativa própria a definição da rota.
- Operações offline são limitadas aos dados e ações previamente autorizados no dispositivo.
- Um registro salvo localmente não equivale a sincronização ou confirmação central.
- A finalização definitiva exige conectividade e confirmação do ambiente central.
- A localização depende de permissões e condições do dispositivo; não invente coordenadas quando ela estiver indisponível.
- Uma amostra de localização e um marcador de passagem são registros diferentes.
- Alterações administrativas em rotas em andamento só são concluídas após confirmação do aplicativo.
- Preserve a rastreabilidade de registros históricos.
- Não transforme propostas, hipóteses ou decisões pendentes da documentação em regras definitivas.

## 6. Interações e estados necessários

Faça os controles principais funcionarem no protótipo: navegação, busca, filtros, abertura de detalhes, formulários, validação de campos e ações demonstrativas de criação ou atualização. Use avisos claros de sucesso, erro, pendência, carregamento, lista vazia e falta de conexão.

Os dados de demonstração devem ser fictícios e consistentes entre as áreas administrativa e mobile. Uma alteração demonstrativa feita na área administrativa deve refletir-se na experiência mobile quando o fluxo indicar que foi recebida e confirmada.

Não mostre mensagens como “salvo no servidor” ou “sincronizado” sem que a ação demonstrativa tenha passado pelo estado correspondente. Não armazene nem exiba senhas reais, tokens ou dados pessoais reais.

## 7. Critérios de entrega do protótipo

Antes de concluir, verifique se:

1. Existem duas experiências distintas: Desktop Administrativa e Mobile Operacional.
2. Ambas pertencem a um único sistema integrado e demonstram dados compartilhados.
3. As funcionalidades e permissões mudam conforme o perfil.
4. As regras de operação offline e finalização estão representadas corretamente.
5. Os estados local, enviado, confirmado e pendente não são confundidos.
6. A identidade visual usa azul-turquesa, terracota, branco e textos preferencialmente pretos, com contraste legível.
7. O protótipo é navegável, responsivo e apresenta estados de erro, carregamento e vazio.
8. Propostas e decisões pendentes não são exibidas como regras aprovadas.

Construa a interface com aparência de produto real, conteúdo em português do Brasil e rótulos simples e claros. Priorize uma experiência organizada, coerente e pronta para demonstração.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://rota-em-sintonia.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/55c32cb5-63ff-437d-95fc-bda7e17d754f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

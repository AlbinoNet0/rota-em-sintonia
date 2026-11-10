# Integração Google Maps para unidades

A pesquisa de endereços e locais do Google Maps foi integrada ao formulário Administração > Unidades > Nova unidade / Editar unidade.

## Habilitação (obrigatória para busca online)

O projeto não tinha uma chave Google configurada na última inspeção. Para habilitar:

1. No Google Cloud, habilite faturamento e ative Maps JavaScript API e Places API (New).
2. Crie uma chave de API de navegador com restrição de origem HTTP referrer. Inclua os domínios reais do projeto, por exemplo https://rota-em-sintonia.lovable.app/* e https://id-preview--55c32cb5-63ff-437d-95fc-bda7e17d754f.lovable.app/*, além de outros domínios usados pelo aplicativo.
3. Restrinja a chave a Maps JavaScript API e Places API (New). Configure limites de uso, alertas de cobrança e orçamento.
4. Configure VITE_GOOGLE_MAPS_API_KEY como variável de ambiente da aplicação na Lovable e faça novo build. Esta é uma chave pública de navegador e deve ser protegida pelas restrições acima; nunca use chave de servidor ou service_role.
5. Crie um Map ID para JavaScript no Google Cloud e configure VITE_GOOGLE_MAPS_MAP_ID em produção. DEMO_MAP_ID é usado apenas como fallback de testes quando o ID não está configurado.

## Funcionamento

- A API Google é carregada sob demanda, só ao abrir o formulário de unidade.
- O campo Place Autocomplete (New) oferece sugestões de nomes de locais e endereços no Brasil.
- Selecionar uma sugestão centraliza o mapa Google, preenche endereço e coloca o marcador nas coordenadas.
- O administrador pode arrastar o marcador ou clicar em outro local para corrigir a posição. Ajustes manuais não substituem o endereço digitado.
- O campo nome da unidade não muda automaticamente e o endereço pode ser editado livremente.
- O botão Salvar unidade continua enviando endereço e latitude/longitude ao RPC administrativo existente, sem alteração de schema ou registros.
- Sem chave ou se o Google não carregar, o mapa OpenStreetMap existente segue funcionando para marcação manual.
- Nenhum resultado Google é exibido sobre o mapa OpenStreetMap.

## Documentação de referência

- https://developers.google.com/maps/documentation/javascript/load-maps-js-api
- https://developers.google.com/maps/documentation/javascript/place-autocomplete-new
- https://developers.google.com/maps/documentation/javascript/advanced-markers/draggable-markers

## Testes

A compilação e testes unitários validam tipos e coordenadas. A consulta real Google depende de chave válida, faturamento e testes manuais no navegador autenticado.

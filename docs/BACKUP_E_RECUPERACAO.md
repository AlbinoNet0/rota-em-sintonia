# Plano de backup e recuperação

O Git protege versões do **código**, não o banco Supabase e nem os dados de operação que estão no navegador.

1. Mantenha o repositório privado e use branches e Pull Requests para preservar a \`main\`. Não force push sobre commits já sincronizados com Lovable.
2. Num clone local com histórico completo, rode \`bash scripts/backup-code.sh\`. Isso gera um \`.bundle\` do Git.
3. Copie o \`.bundle\` para armazenamento **independente** do GitHub e do computador.
4. Teste a restauração: \`git bundle verify backups/arquivo.bundle\` e \`git clone backups/arquivo.bundle ../restauracao-teste\`.
5. Configure backups e restauração de banco e storage no Supabase separadamente, conforme recursos do plano. O repositório Git não guarda contas de login nem registros de produção.
6. Não versione segredos, \`.env\` com chaves privadas ou tokens de serviço. **Atenção:** havia \`.env\` rastreado no projeto original. Adicionar ao \`.gitignore\` não o remove do histórico; examine se contém algum segredo antes de decidir por remoção ou rotação.

A automação \`.github/workflows/ci.yml\` executa lint, testes e build ao abrir PRs; os checks não substituem testes de recuperação de backups.

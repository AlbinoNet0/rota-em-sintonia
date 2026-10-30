#!/usr/bin/env bash
set -euo pipefail
git rev-parse --is-inside-work-tree >/dev/null || {
  echo "Execute dentro de um clone do repositório Git." >&2
  exit 1
}
cd "$(git rev-parse --show-toplevel)"
mkdir -p backups
OUTPUT="backups/rota-em-sintonia-$(date +%Y-%m-%d_%H%M%S).bundle"
git bundle create "$OUTPUT" --all
git bundle verify "$OUTPUT"
echo "Backup do histórico criado: $OUTPUT"
echo "Copie o bundle para armazenamento independente e faça backup separado do Supabase."

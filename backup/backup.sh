#!/usr/bin/env bash
# Резервная копия: база (pg_dump) + все файлы документов, одним зашифрованным архивом.
# Нужно: SUPABASE_DB_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BACKUP_PASSPHRASE.
# Необязательно: RCLONE_REMOTE (например "b2:bayanaul-backups") — тогда архив уйдёт туда и старше 30 дней удалится.
# Запуск: ./backup/backup.sh   (нужны pg_dump 15+, python3, gpg; для выгрузки ещё rclone)
set -euo pipefail
: "${SUPABASE_DB_URL:?не задан SUPABASE_DB_URL}" "${SUPABASE_URL:?}" "${SUPABASE_SERVICE_ROLE_KEY:?}" "${BACKUP_PASSPHRASE:?}"
HERE="$(cd "$(dirname "$0")" && pwd)"
STAMP="$(date -u +%Y-%m-%d_%H%M)"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
OUT="${BACKUP_DIR:-$PWD/backups}"; mkdir -p "$OUT"

echo "1/4 База данных…"
pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges --schema=public --schema=auth --schema=storage -Fc -f "$WORK/db.dump"
echo "2/4 Файлы документов…"
python3 "$HERE/export_storage.py" "$WORK/files" documents
echo "3/4 Архив и шифрование…"
( cd "$WORK" && sha256sum db.dump > SHA256SUMS && find files -type f -print0 | xargs -0 -r sha256sum >> SHA256SUMS && tar -czf - db.dump files SHA256SUMS ) \
  | gpg --batch --yes --pinentry-mode loopback --passphrase "$BACKUP_PASSPHRASE" --symmetric --cipher-algo AES256 -o "$OUT/bayanaul_$STAMP.tar.gz.gpg"
ls -lh "$OUT/bayanaul_$STAMP.tar.gz.gpg"
if [ -n "${RCLONE_REMOTE:-}" ]; then
  echo "4/4 Загрузка во внешнее хранилище…"
  rclone copy "$OUT/bayanaul_$STAMP.tar.gz.gpg" "$RCLONE_REMOTE"
  rclone delete "$RCLONE_REMOTE" --min-age 30d
else
  echo "4/4 Внешнее хранилище не задано, копия лежит только в $OUT"
fi
# локально хранить 14 последних
ls -1t "$OUT"/bayanaul_*.tar.gz.gpg | tail -n +15 | xargs -r rm -f
echo "Готово: $STAMP"

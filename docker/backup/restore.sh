#!/bin/sh
# Puts a backup back. It REPLACES the database and adds the backed-up documents.
#   restore.sh claimtrack-YYYYMMDD-HHMMSS.tar.gpg --yes
set -eu
umask 077

file="/backups/${1:-}"
if [ -z "${1:-}" ] || [ ! -f "$file" ] || [ "${2:-}" != "--yes" ]; then
  echo "Usage: restore.sh <file in /backups> --yes   (this replaces the current database)" >&2
  ls -1 /backups >&2
  exit 1
fi

uploads="${RESTORE_UPLOAD_DIR:-/data/uploads}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
printf '%s' "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}" >"$work/pass"
# Decrypted completely before anything is touched, so a wrong passphrase changes nothing.
gpg --homedir "$work" --batch --quiet --pinentry-mode loopback --passphrase-file "$work/pass" \
  --decrypt --output "$work/all.tar" "$file"
tar -C "$work" -xf "$work/all.tar"

pg_restore --clean --if-exists --no-owner --single-transaction --dbname="$PGDATABASE" "$work/db.dump"
tar -C "$uploads" -xf "$work/uploads.tar"
# The app runs as user 1000.
chown -R 1000:1000 "$uploads"
echo "Restored $1. Restart the app: docker compose restart app"

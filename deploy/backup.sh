#!/usr/bin/env bash
set -euo pipefail
umask 077
dir=/var/backups/mews
mkdir -p "$dir"
exec 9>"$dir/.lock"
flock -n 9
db() { docker compose exec -T db sh -ec 'export MYSQL_PWD="$MARIADB_ROOT_PASSWORD"; exec "$@"' sh "$@"; }
name=$(db printenv MARIADB_DATABASE)
[[ "$name" =~ ^[a-zA-Z0-9_]+$ ]]
size=$(db mariadb -uroot -N "$name" -e 'SELECT SUM(data_length+index_length) FROM information_schema.tables WHERE table_schema=DATABASE()')
[[ "$size" =~ ^[0-9]+$ ]]
(( $(df -B1 --output=avail "$dir" | tail -1) > 3*size+314572800 )) || { echo "Insufficient space"; exit 1; }
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp "$dir/.dump.XXXXXXXX")
check=mews_verify_${stamp}_$$
created=0
cleanup() {
  rm -f -- "$tmp"
  if (( created )); then db mariadb -uroot -e "DROP DATABASE $check"; fi
}
trap cleanup EXIT
db mariadb-dump -uroot --single-transaction --quick --skip-lock-tables --no-tablespaces "$name" | gzip > "$tmp"
gzip -t "$tmp"
db mariadb -uroot -e "CREATE DATABASE $check CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
created=1
gzip -dc "$tmp" | db mariadb -uroot "$check"
tables() { db mariadb -uroot -N "$1" -e 'SHOW TABLES'; }
expected=$(tables "$name")
actual=$(tables "$check")
[[ -n "$expected" && "$actual" == "$expected" ]]
db mariadb-check -uroot --check "$check"
db mariadb -uroot "$check" -e 'SELECT COUNT(*) AS restored_articles FROM articles; SELECT 1 FROM users LIMIT 0'
mv "$tmp" "$dir/$stamp.sql.gz"
# Rotate only verified, timestamped dumps.
find "$dir" -maxdepth 1 -type f -name '????????T??????Z.sql.gz' -printf '%f\n' | sort -r | tail -n +8 | while read -r file; do
  [[ "$file" =~ ^[0-9]{8}T[0-9]{6}Z.sql.gz$ ]] && rm -- "$dir/$file"
done

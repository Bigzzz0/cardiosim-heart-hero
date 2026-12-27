#!/usr/bin/env bash
# Only upload encrypted files to a dedicated, private R2 bucket.
set -euo pipefail
umask 077
: "${AWS_ACCESS_KEY_ID:?Missing R2 access key}" "${AWS_SECRET_ACCESS_KEY:?Missing R2 secret key}"
[[ "${CLOUDFLARE_ACCOUNT_ID:-}" =~ ^[a-f0-9]{32}$ ]] || { echo 'Invalid Cloudflare account ID' >&2; exit 1; }
[[ "${R2_BUCKET:-}" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] || { echo 'Invalid R2 bucket' >&2; exit 1; }
[[ "${DB_NAME:-}" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$ ]] || exit 1
export AWS_DEFAULT_REGION=auto AWS_PAGER='' AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
endpoint="https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com"
r2() { aws --endpoint-url "$endpoint" s3api "$@" --bucket "$R2_BUCKET" >/dev/null; }
if [[ "${1:-}" == --check ]]; then
  r2 head-bucket
  exit 0
fi
cd "${BACKUP_DIR:?Missing output directory}"
shopt -s nullglob
files=(cardiosim-d1-backup-*.sql.enc)
[[ ${#files[@]} == 1 ]] || { echo 'Expected one encrypted backup' >&2; exit 1; }
file=${files[0]}
[[ $(head -c5 "$file") == CSBK1 && -s "$file.sha256" ]]
[[ "$(sha256sum "$file")" == "$(cat "$file.sha256")" ]]
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
for part in "$file" "$file.sha256"; do
  key="d1/$DB_NAME/$part"
  r2 put-object --key "$key" --body "$part" --if-none-match '*'
  r2 get-object --key "$key" "$scratch/$part"
  cmp -s "$part" "$scratch/$part" || { echo 'R2 read-back verification failed' >&2; exit 1; }
done
echo "Private R2 read-back verified: $file"

#!/usr/bin/env bash
# Idempotent Linux host bootstrap for CardioSim Heart Hero Staging (Ubuntu 24.04 LTS).
# Prepares dedicated non-root user, private 0700/0600 directories, systemd service,
# hourly SQLite WAL backup timer, and logrotate. Does NOT enable real accounts or
# overwrite existing secrets in /etc/cardiosim/staging.env.
#
# Usage (from extracted staging folder, e.g. /opt/cardiosim):
#   sudo bash scripts/setup-staging-linux.sh
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Run this script with sudo: sudo bash scripts/setup-staging-linux.sh" >&2
  exit 1
fi

APP_DIR="${CARDIOSIM_APP_DIR:-/opt/cardiosim}"
SERVICE_USER="cardiosim"
DATA_DIR="/var/lib/cardiosim"
BACKUP_DIR="/var/backups/cardiosim"
LOG_DIR="/var/log/cardiosim"
ENV_DIR="/etc/cardiosim"
ENV_FILE="${ENV_DIR}/staging.env"

echo "[1/6] Checking Node.js 24 and Caddy..."
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node is not installed. Install Node.js 24.x first (see docs/phase5d-oracle-free-staging-guide.md)." >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "${NODE_MAJOR}" -lt 24 ]]; then
  echo "ERROR: Node.js 24+ is required (found $(node -v))." >&2
  exit 1
fi
echo "  Node.js $(node -v) OK"
if command -v caddy >/dev/null 2>&1; then
  echo "  Caddy $(caddy version) OK"
else
  echo "  WARNING: caddy is not installed yet. Install Caddy before exposing HTTPS."
fi

echo "[2/6] Creating dedicated non-root system user (${SERVICE_USER})..."
if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir "${APP_DIR}" --shell /usr/sbin/nologin "${SERVICE_USER}"
fi

echo "[3/6] Creating private directories (mode 0700)..."
for dir in "${DATA_DIR}" "${BACKUP_DIR}" "${LOG_DIR}"; do
  install -d -m 0700 -o "${SERVICE_USER}" -g "${SERVICE_USER}" "${dir}"
done
install -d -m 0750 -o root -g "${SERVICE_USER}" "${ENV_DIR}"
touch "${LOG_DIR}/audit.jsonl"
chown "${SERVICE_USER}:${SERVICE_USER}" "${LOG_DIR}/audit.jsonl"
chmod 0600 "${LOG_DIR}/audit.jsonl"

echo "[4/6] Installing staging environment template (without overwriting existing secrets)..."
if [[ ! -f "${ENV_FILE}" ]]; then
  cp "${APP_DIR}/config/backend-staging.env.example" "${ENV_FILE}"
  chown root:"${SERVICE_USER}" "${ENV_FILE}"
  chmod 0640 "${ENV_FILE}"
  echo "  Created ${ENV_FILE} (CARDIOSIM_ENABLE_REAL_ACCOUNTS=0 — fill values before starting)."
else
  chown root:"${SERVICE_USER}" "${ENV_FILE}"
  chmod 0640 "${ENV_FILE}"
  echo "  Preserved existing ${ENV_FILE}."
fi

echo "[5/6] Installing systemd units and logrotate..."
install -m 0644 "${APP_DIR}/config/cardiosim.service" /etc/systemd/system/cardiosim.service
install -m 0644 "${APP_DIR}/config/cardiosim-backup.service" /etc/systemd/system/cardiosim-backup.service
install -m 0644 "${APP_DIR}/config/cardiosim-backup.timer" /etc/systemd/system/cardiosim-backup.timer
if [[ -d /etc/logrotate.d ]]; then
  install -m 0644 "${APP_DIR}/config/cardiosim-logrotate.conf" /etc/logrotate.d/cardiosim
fi
systemctl daemon-reload
systemctl enable cardiosim-backup.timer

echo "[6/6] Ensuring app ownership and verifying read-only checks..."
chown -R root:"${SERVICE_USER}" "${APP_DIR}"
chmod -R u=rwX,g=rX,o= "${APP_DIR}"

echo ""
echo "Bootstrap complete! Next steps (do NOT enable real accounts until preflight passes):"
echo "  1. Run Linux rehearsals as ${SERVICE_USER}:"
echo "     sudo -u ${SERVICE_USER} node ${APP_DIR}/scripts/test-backend-startup.mjs"
echo "     sudo -u ${SERVICE_USER} node ${APP_DIR}/scripts/test-backend-restore.mjs"
echo "  2. Edit ${ENV_FILE} with HTTPS origin, Google OAuth credentials, CARDIOSIM_ADMIN_SUBJECTS, and 64-hex CARDIOSIM_AUDIT_KEY."
echo "  3. Configure /etc/caddy/Caddyfile from ${APP_DIR}/config/Caddyfile.example and reload caddy."
echo "  4. Start service + backup timer:"
echo "     sudo systemctl enable --now cardiosim.service cardiosim-backup.timer"
echo "  5. Verify live HTTPS staging:"
echo "     node ${APP_DIR}/scripts/verify-staging-live.mjs --origin https://<your-domain>"

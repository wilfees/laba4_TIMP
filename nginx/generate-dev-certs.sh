#!/usr/bin/env bash
# Генерация self-signed сертификата для учебного HTTPS-запуска через Nginx.
# Создаёт nginx/certs/localhost.crt и nginx/certs/localhost.key.
set -euo pipefail

# В Git Bash (MSYS) на Windows аргумент "/CN=localhost" иначе превращается в путь.
# Исключаем из конвертации только его — пути к файлам конвертируются как обычно.
# На Linux/macOS переменная просто игнорируется.
export MSYS2_ARG_CONV_EXCL="/CN="

# Папка certs рядом со скриптом (работает из любой текущей директории).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERTS_DIR="${SCRIPT_DIR}/certs"

mkdir -p "${CERTS_DIR}"

openssl req -x509 -nodes \
  -newkey rsa:2048 \
  -keyout "${CERTS_DIR}/localhost.key" \
  -out "${CERTS_DIR}/localhost.crt" \
  -days 365 \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

echo "Готово:"
echo "  ${CERTS_DIR}/localhost.crt"
echo "  ${CERTS_DIR}/localhost.key"

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
curl --fail --location --retry 3 --silent --show-error \
  https://github.com/Sushantak17/TermsAnalyzer/releases/download/browser-models-v1/terms-models-v1.tar.gz \
  -o "$archive"
echo "f0e79ec6fa85d98bef48b065b8faee42e5e8f91375801a4ebc6471a476910d9f  $archive" | shasum -a 256 -c -
mkdir -p frontend/public/models
tar -xzf "$archive" -C frontend/public/models

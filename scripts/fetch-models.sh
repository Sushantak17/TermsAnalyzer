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

# Use the release candidate when testing the export before its first publication.
reader=output/reader/terms-reader-v1.tar.gz
if [[ ! -f "$reader" ]]; then
  curl --fail --location --retry 3 --silent --show-error \
    https://github.com/Sushantak17/TermsAnalyzer/releases/download/browser-reader-v1/terms-reader-v1.tar.gz \
    -o "$archive"
  reader=$archive
fi
echo "7f4e8dc553a66bf0a00b77ffded7b3a4e7a4e6f15e277ad2a0bfd3aedfaaa51a  $reader" | shasum -a 256 -c -
tar -xzf "$reader" -C frontend/public/models reader.json reader.onnx

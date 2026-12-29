#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist/server dist/.openai
python3 scripts/build.py
cp .openai/hosting.json dist/.openai/hosting.json
cp -r drizzle dist/

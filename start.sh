#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-3000}"
export PORT
BUILD_DIR="$PROJECT_DIR/dist"

# This is a dependency-free static project. Keep package install/build support
# for a package manifest if one is added in the future.
if [[ -f package.json ]]; then
  if [[ -f package-lock.json ]]; then
    /usr/bin/time -p npm ci
  else
    /usr/bin/time -p npm install
  fi
  if node -e "process.exit(require('./package.json').scripts?.build ? 0 : 1)"; then
    /usr/bin/time -p npm run build
  else
    /usr/bin/time -p mkdir -p "$BUILD_DIR"
    /usr/bin/time -p cp -a app/. "$BUILD_DIR/"
  fi
else
  /usr/bin/time -p test -f app/index.html
  /usr/bin/time -p mkdir -p "$BUILD_DIR"
  /usr/bin/time -p cp -a app/. "$BUILD_DIR/"
fi

/usr/bin/time -p env PROJECT_DIR="$PROJECT_DIR" python3 -c 'import json,os; p=os.environ["PROJECT_DIR"]; d=os.path.join(p,"dist"); out="/home/runner/work/_temp/omgithub-web/deployment-output.json"; os.makedirs(os.path.dirname(out),exist_ok=True); json.dump({"project":p,"directory":d},open(out,"w"))'
/usr/bin/time -p test -f "$BUILD_DIR/index.html"
printf 'Serving %s on port %s\n' "$BUILD_DIR" "$PORT"
exec /usr/bin/time -p python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$BUILD_DIR"

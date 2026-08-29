#!/usr/bin/env bash
#
# Build, package, and SCP an App View .zip to a NetOps Portal host.
# Run from the project root (the directory containing package.json).
#
# Set SCP_TARGET to your portal host before running, or use "none" for
# a local build+zip only.
#
# Examples:
#   SCP_TARGET=user@portal-host:~/. ./deploy-app-view.sh
#   SCP_TARGET=none ./deploy-app-view.sh     # build + zip only, skip scp
#
# NOTE: public/da-proxy.properties must be populated with real DA credentials
# before running (copy from da-proxy.properties.example and fill in values).

set -euo pipefail

SCP_TARGET="${SCP_TARGET:-none}"

if [[ ! -f package.json ]]; then
    echo "Error: no package.json found in $(pwd)" >&2
    exit 1
fi

if [[ ! -f public/da-proxy.properties ]] || grep -q 'CHANGE_ME' public/da-proxy.properties; then
    echo "Error: public/da-proxy.properties still has placeholder values." >&2
    echo "Run the sed command in that file to populate credentials from .da_access." >&2
    exit 1
fi

APP_NAME="${APP_NAME:-$(node -p "require('./package.json').name")}"

echo "→ Building with Vite..."
npm run build

echo "→ Cleaning previous package..."
rm -rf "$APP_NAME" "$APP_NAME.zip"

echo "→ Renaming dist/ to $APP_NAME/..."
mv dist "$APP_NAME"

echo "→ Zipping $APP_NAME/..."
zip -rq "$APP_NAME.zip" "$APP_NAME"

if [[ "$SCP_TARGET" == "none" ]]; then
    echo "→ Skipping scp (SCP_TARGET=none)."
else
    echo "→ SCP to $SCP_TARGET ..."
    scp "$APP_NAME.zip" "$SCP_TARGET"
fi

echo ""
echo "✓ Done. Built $(du -h "$APP_NAME.zip" | cut -f1) — $APP_NAME.zip"
echo "  Upload via Administration → Configuration Settings → App Deployment."

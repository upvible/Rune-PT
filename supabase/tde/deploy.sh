#!/bin/sh
# tde 함수를 올려요. AI 지시문(~/.tde/brain.mjs)은 올리는 동안만 함수 폴더에 복사합니다.
set -e
cd "$(dirname "$0")/../.."
ref=$(sed -n 's|.*https://\([a-z0-9]*\)\.supabase\.co.*|\1|p' wlp/config.js | head -1)
cli=${SUPABASE_CLI:-$HOME/.local/supabase-cli/supabase}
dir=supabase/functions/tde/private
mkdir -p "$dir"
trap 'rm -rf "$dir" supabase/.temp' EXIT
cp "${TDE_BRAIN:-$HOME/.tde/brain.mjs}" "$dir/brain.mjs"
"$cli" functions deploy tde --use-api --no-verify-jwt --project-ref "$ref" --yes

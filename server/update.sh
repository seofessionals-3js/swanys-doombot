#!/bin/sh
# Holt neue Fassungen vom Zweig main und startet den Bot nur dann neu, wenn sich etwas geändert hat.
set -e
cd /opt/discord-bot
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && exit 0
git reset -q --hard origin/main
npm ci --omit=dev --no-fund --no-audit
systemctl restart discord-bot

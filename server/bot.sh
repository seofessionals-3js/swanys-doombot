#!/bin/bash
# Richtet den Bot auf einem Server mit Docker ein und hält ihn aktuell. Läuft getrennt von allem anderen dort.
#   Erstes Mal:  curl -fsSL https://raw.githubusercontent.com/seofessionals-3js/swanys-doombot/main/server/bot.sh -o b && bash b
#   Danach von selbst alle 10 Minuten (cron, mit „neu?“): nur neu bauen, wenn sich auf GitHub etwas geändert hat.
set -euo pipefail
ordner=/opt/swanys-doombot
env=/etc/swanys-doombot.env
[ -d "$ordner/.git" ] || git clone -q https://github.com/seofessionals-3js/swanys-doombot "$ordner"
cd "$ordner"
git fetch -q origin main
if [ "${1:-}" = "neu?" ] && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then exit 0; fi
git reset -q --hard origin/main
docker build -q -t swanys-doombot . >/dev/null
if [ ! -s "$env" ]; then
  while true; do
    read -rsp 'Bot-Token einfuegen, dann Enter: ' token < /dev/tty; echo
    [[ "$token" =~ ^[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{20,}$ ]] && break
    echo "Das sieht nicht nach einem Bot-Token aus (${#token} Zeichen). Bitte nochmal."
  done
  read -rsp 'Claude-Schluessel einfuegen, dann Enter (leer = ohne /ask): ' claude < /dev/tty; echo
  (umask 077; printf 'DISCORD_TOKEN=%s\nANTHROPIC_API_KEY=%s\n' "$token" "$claude" > "$env")
fi
docker rm -f swanys-doombot >/dev/null 2>&1 || true
docker run -d --name swanys-doombot --restart unless-stopped --memory 512m --cap-drop ALL --security-opt no-new-privileges \
  --log-opt max-size=5m --env-file "$env" swanys-doombot >/dev/null
echo "*/10 * * * * root PATH=/usr/sbin:/usr/bin:/sbin:/bin $ordner/server/bot.sh 'neu?'" > /etc/cron.d/swanys-doombot
sleep 8; docker logs --tail 5 swanys-doombot

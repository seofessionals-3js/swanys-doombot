# Discord-Bot

Ein kleiner Bot für einen Discord-Server. Er beantwortet Fragen, spielt eigene Töne und Musik im Sprachkanal
und zeigt, was bei `bee-hive-oss` auf GitHub wartet.

| Befehl | Was passiert |
|---|---|
| `/ask` | Beantwortet eine Frage mit der KI Claude |
| von selbst | Alle 5 Minuten: neue und übernommene Pull Requests im `updates`-Kanal des Projekts, neue „good first issues“, freitags ab 18:15 der Wochenrückblick |
| von selbst | Fortschrittskarte in `progress`, stündlich aus den Testzahlen der README-Dateien |
| von selbst | Begrüßt neue Mitglieder; Knöpfe in `pick-your-projects` geben und nehmen die 🔔-Rollen |
| `@Bot Frage` in `#ask-the-bot` oder im Chat-Thread | Dasselbe als Gespräch. Der Bot kennt die letzten 6 Nachrichten daraus |
| `/status` | Offene Issues und Pull Requests ohne `accepted` oder `ok-to-test`, fehlgeschlagene Prüfungen, in den letzten 24 Stunden Übernommenes. Mit `repo` nur ein Projekt |
| `/project` | Erklärt ein Projekt in einfachen Worten (auf Deutsch, wenn Discord auf Deutsch steht) und zeigt, was offen ist. Die Antwort sieht nur, wer fragt |
| `/sounds` | Zeigt die Töne aus dem Ordner `sounds` als Knöpfe |
| `/play` | Spielt ein Stück aus dem Ordner `music`. Läuft schon eins, kommt es in die Warteschlange |
| `/stop` | Hält an und verlässt den Sprachkanal |

Ein Ton unterbricht die Musik kurz, danach geht sie weiter. Der Bot geht von selbst, wenn niemand mehr im
Kanal ist oder 5 Minuten nichts lief.

## Feste Regel

**Der Bot liest und schreibt Nachrichten, mehr nicht.** Er gibt nie etwas frei, vergibt keine Labels, führt nichts
zusammen und startet nichts. Er hat keinen Zugang zu GitHub oder Forgejo, `/status` nutzt nur die öffentliche Suche.
Auch `/ask` kann nichts auslösen, weil die KI keine Werkzeuge bekommt. `npm test` prüft das am Code.

Sicherheitsfunde und neue Abstürze aus Darkcomb gehören nie in einen öffentlichen Kanal. Der Bot schreibt dazu
nichts von selbst, `/ask` verweist auf eine private Nachricht an Bee, und `/status` blendet solche Titel aus.

## Start auf Windows

1. **Bot einladen:**
   https://discord.com/oauth2/authorize?client_id=1588000392430751826&scope=bot%20applications.commands&permissions=274881170432
2. **IDs sichtbar machen:** in Discord unter Einstellungen → Erweitert den Entwicklermodus einschalten. Danach gibt es
   bei Rechtsklick auf den Server „Server-ID kopieren“ und auf einen Thread „Thread-ID kopieren“.
3. **`start.bat` doppelklicken.** Fehlen Node.js oder ffmpeg, installiert sie das nach einem Tastendruck. Danach das Fenster
   schließen und noch einmal doppelklicken.
4. **Einstellungen eintragen:** Beim ersten Mal öffnet sich die Datei `.env`. Was wohin gehört, steht dort. Speichern,
   schließen, fertig.

Der Bot läuft, solange das schwarze Fenster offen ist. Beim Start steht dort, was noch fehlt. Ohne Claude-Schlüssel
läuft er ohne `/ask`, ohne ffmpeg ohne Ton.

**Der Token ist wie ein Passwort.** Er steht nur in `.env`. Diese Datei nie verschicken oder hochladen. Benutzt n8n
denselben Bot, dann denselben Token eintragen: „Reset Token“ macht den alten sofort ungültig.

## Eigene Töne

Dateien (mp3, wav, ogg, opus, flac, m4a) in `sounds` oder `music` legen, ein Neustart ist nicht nötig. Der Dateiname ist
der Name in Discord. Nur Dateien nehmen, die ihr abspielen dürft. YouTube und Spotify kann der Bot absichtlich nicht,
das verstößt gegen deren Regeln. Die drei mitgelieferten Töne sind selbst erzeugt und frei.

## Was es kostet

- **Discord, Soundboard, Musik, `/status`:** nichts.
- **Fragen:** Modell Claude Haiku 5.5, 0,10 $ je Million Tokens Eingabe und 0,50 $ je Million Ausgabe
  ([Preisliste](https://platform.claude.com/docs/en/about-claude/pricing), Stand 31.12.2026). Geschätzt etwa 3 US-Cent für
  100 normale Fragen, rund 10 US-Cent, wenn alle Fragen und Antworten so lang wie erlaubt sind. Dazu kommen Steuern.
- **Bremse:** 20 Fragen je Person und 100 insgesamt am Tag, in `.env` änderbar. Ein Neustart setzt die Zähler zurück.
- Das Guthaben für die Schnittstelle ist getrennt vom Claude-Abo und
  [verfällt nach einem Jahr](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage).

Die Fragen gehen an Anthropic. Die KI kennt nichts aus dem Internet und weiß nichts Privates über euch.

## Was der Rechner können muss

Windows 10 oder 11 und eine normale Internetverbindung. Der Bot braucht wenig Arbeitsspeicher (rund 120 MB) und kaum
Rechenleistung. Ist der Rechner aus oder im Ruhezustand, ist auch der Bot aus.

## Dauerhaft auf einem Server

Läuft Tag und Nacht, auch wenn der eigene Rechner aus ist. Den Bot dann nicht zusätzlich auf dem Rechner starten, sonst
antwortet er doppelt. Der Server braucht Docker und Git. Als root:

```
curl -fsSL https://raw.githubusercontent.com/seofessionals-3js/swanys-doombot/main/server/bot.sh -o b && bash b
```

Das fragt einmal nach dem Bot-Token und dem Claude-Schlüssel (nur auf dem Server gespeichert, `/etc/swanys-doombot.env`).
Der Bot läuft in einem eigenen Behälter mit höchstens 512 MB Arbeitsspeicher, getrennt von allem anderen. Neue Fassungen und
Töne holt er sich alle 10 Minuten von GitHub. Meldungen ansehen: `docker logs --tail 50 swanys-doombot`.

## Rechte in Discord

Der Bot braucht Manage Roles (für die 🔔-Rollen), View Channels, Send Messages in Threads, Read Message History, Connect und Speak. Die Einladung enthält
dazu Send Messages, Embed Links und Attach Files. Private Threads und private Sprachkanäle sieht er erst, wenn man ihn
dort hinzufügt. Besondere Freigaben („Privileged Gateway Intents“) sind nicht nötig: Discord liefert den Text von
Nachrichten, die den Bot erwähnen, [auch so](https://docs.discord.com/developers/gateway/you-might-not-need-a-privileged-intent).

## Prüfen (für Entwickler)

`npm test` prüft alles ohne Discord, GitHub und Claude, ffmpeg muss installiert sein.

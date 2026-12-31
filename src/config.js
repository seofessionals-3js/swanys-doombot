const DISCORD_ID = /^\d{17,20}$/;

/** Finds the one server the bot works on. Without GUILD_ID that is the only server it was invited to. */
export function pickGuild(guilds, guildId) {
  if (guildId) {
    if (!guilds.has(guildId)) throw new Error('Der Bot ist nicht auf dem Server aus GUILD_ID. Bitte ID prüfen oder den Bot einladen.');
    return guilds.get(guildId);
  }
  if (guilds.size !== 1) throw new Error(`Der Bot ist auf ${guilds.size} Servern. ${guilds.size ? 'Bitte GUILD_ID eintragen.' : 'Bitte erst einladen.'}`);
  return guilds.values().next().value;
}

/** Reads the settings. `errors` stop the start, `notes` name the parts that stay off. Values are never repeated. */
export function readConfig(env, hasFfmpeg) {
  const errors = [];
  const notes = [];
  // „HIER_…“ is the text of the template that nobody has replaced yet.
  const get = (name) => env[name]?.trim().replace(/^HIER_.*/, '') || undefined;

  const secret = (name) => {
    const value = get(name);
    if (value && !/^[\x21-\x7e]+$/.test(value))
      errors.push(`${name} enthält Leerzeichen oder Sonderzeichen. Bitte neu kopieren.`);
    return value;
  };
  const id = (name) => {
    const value = get(name);
    if (value && !DISCORD_ID.test(value))
      errors.push(`${name} ist keine Discord-ID. Sie besteht nur aus 17 bis 20 Ziffern.`);
    return value;
  };
  const limit = (name, fallback) => {
    const value = get(name) ?? String(fallback);
    if (!/^[1-9]\d{0,5}$/.test(value)) errors.push(`${name} muss eine ganze Zahl ab 1 sein.`);
    return Number(value);
  };

  const config = {
    token: secret('DISCORD_TOKEN'),
    guildId: id('GUILD_ID'),
    anthropicKey: secret('ANTHROPIC_API_KEY'),
    chatThreadId: id('CHAT_THREAD_ID'),
    perUser: limit('ASK_PER_USER_PER_DAY', 20),
    perDay: limit('ASK_PER_DAY', 100),
    sound: hasFfmpeg,
  };
  if (!config.token) errors.push('DISCORD_TOKEN fehlt. Ohne Token kann sich der Bot nicht anmelden.');
  if (!config.anthropicKey) notes.push('ANTHROPIC_API_KEY fehlt: Der Bot läuft ohne /ask.');
  else if (!config.chatThreadId) notes.push('CHAT_THREAD_ID fehlt: Der Bot antwortet nur auf /ask, nicht auf Erwähnungen.');
  if (!hasFfmpeg) notes.push('ffmpeg fehlt: Der Bot läuft ohne Soundboard und Musik.');
  return { config, errors, notes };
}

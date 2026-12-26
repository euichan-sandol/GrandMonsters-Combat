// 캐릭터별 소리 설정. 같은 저장 파일이라 보관 코드·자동 백업에 함께 들어간다.
export function createPrefs(db) {
  db.exec('CREATE TABLE IF NOT EXISTS character_prefs (character_id TEXT PRIMARY KEY, bgm_volume INTEGER NOT NULL, bgm_muted INTEGER NOT NULL)');
  const find = db.prepare('SELECT bgm_volume,bgm_muted FROM character_prefs WHERE character_id=?');
  const put = db.prepare('INSERT INTO character_prefs (character_id,bgm_volume,bgm_muted) VALUES (?,?,?) ON CONFLICT(character_id) DO UPDATE SET bgm_volume=excluded.bgm_volume, bgm_muted=excluded.bgm_muted');
  return {
    get(id) { const row = find.get(id); return row ? { bgmVolume: row.bgm_volume, bgmMuted: Boolean(row.bgm_muted) } : null; },
    set(id, { bgmVolume, bgmMuted } = {}) {
      if (!Number.isInteger(bgmVolume) || bgmVolume < 0 || bgmVolume > 100 || typeof bgmMuted !== 'boolean') return { ok: false, reason: 'invalid' };
      put.run(id, bgmVolume, Number(bgmMuted));
      return { ok: true };
    },
  };
}

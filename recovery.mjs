// 캐릭터 보관 코드: 만료 없이 몇 번이든 쓸 수 있는 코드. 브라우저 데이터가 지워지거나 기기를 바꿔도 되찾는 용도.
import { randomInt } from 'node:crypto';
import { normalizeCode } from './transfer.mjs';

export const RECOVERY_LENGTH = 16;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createRecovery(db) {
  db.exec('CREATE TABLE IF NOT EXISTS character_codes (token TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)');
  const byToken = db.prepare('SELECT code FROM character_codes WHERE token=?');
  const byCode = db.prepare('SELECT token FROM character_codes WHERE code=?');
  const insert = db.prepare('INSERT INTO character_codes (token,code) VALUES (?,?)');
  return {
    // 캐릭터마다 하나, 처음 볼 때 만든다.
    get(token) {
      const saved = byToken.get(token)?.code;
      if (saved) return saved;
      const code = Array.from({ length: RECOVERY_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
      insert.run(token, code);
      return code;
    },
    find(code) {
      const n = normalizeCode(code);
      return n.length === RECOVERY_LENGTH ? byCode.get(n)?.token ?? null : null;
    },
  };
}

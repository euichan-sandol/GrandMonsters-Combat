// 내 캐릭터 목록을 위한 가벼운 계정. 비밀번호 없이, 브라우저마다 서버가 발급한 계정 키로 구분한다.
// 캐릭터 토큰을 가진 브라우저만 그 캐릭터를 계정에 연결할 수 있고, 목록에서 고를 때는 연결된 캐릭터인지 서버가 확인한다.
// 다른 기기에서는 계정 코드(20자)로 같은 목록을 불러온다.
import { randomInt, randomUUID } from 'node:crypto';
import { normalizeCode } from './transfer.mjs';

export const ACCOUNT_CODE_LENGTH = 20;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CLAIM_MAX = 12;

export function createAccounts(db) {
  db.exec('CREATE TABLE IF NOT EXISTS accounts (key TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE)');
  db.exec('CREATE TABLE IF NOT EXISTS account_characters (account TEXT NOT NULL, token TEXT NOT NULL, PRIMARY KEY (account,token))');
  db.exec('CREATE TABLE IF NOT EXISTS character_seen (token TEXT PRIMARY KEY, at INTEGER NOT NULL)');
  const byKey = db.prepare('SELECT key,code FROM accounts WHERE key=?');
  const byCode = db.prepare('SELECT key FROM accounts WHERE code=?');
  const insert = db.prepare('INSERT INTO accounts (key,code) VALUES (?,?)');
  const insertLink = db.prepare('INSERT OR IGNORE INTO account_characters (account,token) VALUES (?,?)');
  const exists = db.prepare('SELECT 1 FROM characters WHERE token=?');
  const owned = db.prepare('SELECT c.token FROM account_characters a JOIN characters c ON c.token=a.token WHERE a.account=? AND c.id=?');
  const list = db.prepare('SELECT c.token,c.id,c.name,c.species,c.zone,s.at AS updatedAt FROM account_characters a JOIN characters c ON c.token=a.token LEFT JOIN character_seen s ON s.token=c.token WHERE a.account=? ORDER BY s.at DESC, c.name');
  const putSeen = db.prepare('INSERT INTO character_seen (token,at) VALUES (?,?) ON CONFLICT(token) DO UPDATE SET at=excluded.at');

  const find = key => typeof key === 'string' && key ? byKey.get(key) ?? null : null;
  function create() {
    const key = randomUUID();
    const code = Array.from({ length: ACCOUNT_CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    insert.run(key, code);
    return { key, code };
  }
  const link = (key, token) => { if (typeof token === 'string' && exists.get(token)) insertLink.run(key, token); };
  return {
    find,
    create,
    // 있는 계정이면 그대로, 없으면 새로 만든다
    ensure: key => find(key) ?? create(),
    byCode(code) { const n = normalizeCode(code); return n.length === ACCOUNT_CODE_LENGTH ? find(byCode.get(n)?.key) : null; },
    link,
    claim(key, tokens) { for (const token of (Array.isArray(tokens) ? tokens : []).slice(0, CLAIM_MAX)) link(key, token); },
    // 그 계정에 연결된 캐릭터일 때만 토큰을 돌려준다
    tokenFor: (key, characterId) => typeof key === 'string' && typeof characterId === 'string' ? owned.get(key, characterId)?.token ?? null : null,
    characters: key => list.all(key),
    seen(token, at = Date.now()) { putSeen.run(token, at); },
  };
}

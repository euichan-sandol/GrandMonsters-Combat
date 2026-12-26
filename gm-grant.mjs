// 서버 PC 에서만 실행:  node gm-grant.mjs <닉네임>        (해제: node gm-grant.mjs <닉네임> --remove)
import { openDatabase } from './db-guard.mjs';
import { createGm } from './gm.mjs';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
const path = process.env.GM_DB || (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'GrandMonsters', 'grand-monsters.sqlite') : 'grand-monsters.sqlite');
let [name, option] = process.argv.slice(2);
if (!name) {   // 더블클릭(grant-gm.bat)으로 실행하면 여기서 묻는다
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  name = (await ask.question('GM 으로 지정할 캐릭터 닉네임: ')).trim();
  ask.close();
}
if (!name) { console.log('사용법: node gm-grant.mjs <닉네임> [--remove]'); process.exit(1); }
if (!existsSync(path)) { console.log('DB 파일이 없어요: ' + path); process.exit(1); }
const db = openDatabase(path);
createGm(db);
const found = db.prepare('SELECT id, name FROM characters WHERE name=?').all(name.normalize('NFKC').trim());
if (found.length !== 1) { console.log(found.length ? '같은 닉네임이 여러 개예요.' : '그 닉네임의 캐릭터가 없어요: ' + name); process.exit(1); }
if (option === '--remove') db.prepare('DELETE FROM gm_admins WHERE character_id=?').run(found[0].id);
else db.prepare('INSERT OR IGNORE INTO gm_admins (character_id) VALUES (?)').run(found[0].id);
console.log((option === '--remove' ? 'GM 해제: ' : 'GM 지정: ') + found[0].name);

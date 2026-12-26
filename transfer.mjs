// 이어하기 코드: 다른 기기·홈 화면 앱에서 같은 캐릭터를 불러오는 1회용 코드.
// 캐릭터 토큰을 직접 보여 주지 않는다. 코드는 메모리에만 두므로 서버를 재시작하면 사라진다.
import { randomInt } from 'node:crypto';

export const CODE_TTL_MS = 10 * 60 * 1000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0·O·1·I 제외
export const normalizeCode = code => typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';

export function createTransfer() {
  const codes = new Map(); // code -> { token, expires }
  const sweep = now => { for (const [code, v] of codes) if (v.expires <= now) codes.delete(code); };
  return {
    // 캐릭터마다 가장 최근 코드 하나만 살아 있다.
    issue(token, now) {
      sweep(now);
      for (const [code, v] of codes) if (v.token === token) codes.delete(code);
      let code;
      do code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); while (codes.has(code));
      codes.set(code, { token, expires: now + CODE_TTL_MS });
      return code;
    },
    peek(code, now) { sweep(now); return codes.get(normalizeCode(code))?.token ?? null; },
    consume(code) { codes.delete(normalizeCode(code)); },
  };
}

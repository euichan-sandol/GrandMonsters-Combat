// 전체 접속자 상단 공지 배너. 서버 메모리에만 두므로 서버를 다시 켜면 사라진다.
export const NOTICE_MAX = 100;            // 글자
export const NOTICE_MAX_SEC = 86400;
export const NOTICE_HELP = 'notice [초] 메시지 · notice --sec 초 메시지 · notice clear';

export function createSiteNotice() {
  let current = null;
  return {
    set(message, seconds, now) {
      current = { message, startedAt: now, endsAt: seconds ? now + seconds * 1000 : null };
      return current;
    },
    clear() { const had = Boolean(current); current = null; return had; },
    get: () => current,
    // 화면에 보낼 모양. 기기 시계가 달라도 맞도록 남은 시간(left)을 같이 보낸다
    view: now => current && { ...current, left: current.endsAt === null ? null : Math.max(0, current.endsAt - now) },
    // "/gm notice" 뒤의 글자를 해석해 적용하고 운영자에게 보일 결과를 돌려준다
    command(arg, now) {
      let text = String(arg ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
      if (/^(clear|off)$/i.test(text)) return this.clear() ? '공지 배너를 내렸어요' : '떠 있는 공지가 없어요';
      let seconds = 0;
      const timed = /^--sec(?:=|\s+)(\S+)(?:\s+|$)/i.exec(text) ?? /^(\d+)(?:\s+|$)/.exec(text);
      if (timed) {
        seconds = Number(timed[1]);
        if (!Number.isInteger(seconds) || seconds < 0 || seconds > NOTICE_MAX_SEC) return '시간은 0~' + NOTICE_MAX_SEC + '초';
        text = text.slice(timed[0].length).trim();
      }
      if (!text && seconds) text = '서버 점검/재시작 안내';
      if (!text) return NOTICE_HELP;
      if ([...text].length > NOTICE_MAX) return '공지는 ' + NOTICE_MAX + '자까지예요';
      this.set(text, seconds, now);
      return '공지 송출' + (seconds ? ' · ' + seconds + '초 카운트다운' : '') + ': ' + text;
    },
  };
}

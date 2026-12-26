// 구역별 파일 배경음악: /bgm/<구역>.ogg|mp3|wav 를 무한 반복하고 크로스페이드한다.
// 파일이 없거나 읽지 못한 구역은 조용히 기존 합성 배경음악(sound.mjs)에 맡긴다.
// 음소거·볼륨은 sound.mjs 의 배경음악 설정을 그대로 따른다.
export const BGM_EXTENSIONS = ['ogg', 'mp3', 'wav'];   // 같은 구역에 여러 개면 앞쪽 우선
export const CROSSFADE = 1.0;                           // 초
export const FILE_GAIN = 0.28;                          // 설정 볼륨 70(기본)일 때의 크기
const DEFAULT_VOLUME = 70;
const KEEP_BUFFERS = 3;                                 // 풀어 둔 곡은 메모리를 많이 써서 최근 것만 둔다
// 게임 구역 → 곡. 여기에 없는 구역은 같은 이름의 곡을 찾는다. 'boss' 는 구역 안에서 보스와 싸울 때도 쓴다.
export const ZONE_TRACKS = {
  village: 'village', inn: 'village', shore: 'village',
  field: 'field', dark: 'dark', volcano: 'volcano', snow: 'snow',
  desert: 'desert', oasis: 'desert', canyon: 'desert', sphinx: 'desert',
  abyssal_sanctum: 'abyssal',
  sky_citadel: 'boss',
  boss: 'boss', mushroom: 'boss', altar: 'boss', throne: 'boss', anubis: 'boss', abyssal_lair: 'boss',
};

export function bgmFiles(names) {
  const out = {};
  for (const ext of BGM_EXTENSIONS) for (const name of Array.isArray(names) ? names : []) {
    const m = /^([a-z0-9_]+)\.([a-z0-9]+)$/i.exec(String(name));
    if (m && m[2].toLowerCase() === ext) out[m[1]] ??= '/bgm/' + name;
  }
  return out;
}

export function fileGain(volume, muted = false) {
  const v = Number(volume);
  if (muted || !Number.isFinite(v)) return 0;
  return FILE_GAIN * Math.max(0, Math.min(100, v)) / DEFAULT_VOLUME;
}

export function createBgm(win = typeof window !== 'undefined' ? window : undefined, sound = null) {
  const Context = win?.AudioContext ?? win?.webkitAudioContext;
  let ctx = null, files = null, zone = null, spare = null, voice = null;   // spare: 파일이 없을 때의 합성 곡, voice: { url, source, gain, level }
  const buffers = new Map(), loading = new Set(), failed = new Set();

  function urlFor(z) {
    if (!Context || !files || !z) return null;
    const url = files[ZONE_TRACKS[z] ?? z];
    return url && !failed.has(url) ? url : null;
  }

  async function load(url) {
    if (loading.has(url)) return;
    loading.add(url);
    try {
      const res = await win.fetch(url);
      if (!res.ok) throw new Error('bgm ' + res.status);
      buffers.set(url, await ctx.decodeAudioData(await res.arrayBuffer()));
      for (const old of buffers.keys()) {
        if (buffers.size <= KEEP_BUFFERS) break;
        if (old !== voice?.url && old !== url) buffers.delete(old);
      }
    } catch { failed.add(url); }
    loading.delete(url);
    apply();
  }

  function fade(gain, to) {
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues?.(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(to, now + CROSSFADE);
  }

  function stopVoice() {
    if (!voice) return;
    const { source, gain } = voice;
    voice = null;
    fade(gain, 0);
    source.stop(ctx.currentTime + CROSSFADE + 0.05);
    source.onended = () => gain.disconnect?.();
  }

  // 지금 설정에 맞춰 곡을 켜고 끄고 크기를 맞춘다.
  function sync() {
    if (!ctx) return;
    const url = urlFor(zone);
    const level = fileGain(sound?.bgmVolume ?? DEFAULT_VOLUME, Boolean(sound?.bgmMuted));
    const want = level > 0 ? url : null;
    if (voice && !want) stopVoice();
    if (!want || ctx.state !== 'running') return;
    if (voice?.url !== want) {
      const buffer = buffers.get(want);
      if (!buffer) { load(want); return; }   // 받는 동안은 앞 곡을 이어서 튼다
      stopVoice();                            // 앞 곡은 줄이고 새 곡은 키워 겹친다
      buffers.delete(want); buffers.set(want, buffer);
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();
      voice = { url: want, source, gain, level };
      fade(gain, level);
    } else if (voice.level !== level) {
      voice.level = level;
      const now = ctx.currentTime;
      voice.gain.gain.cancelScheduledValues?.(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(level, now + 0.1);
    }
  }

  // 파일이 맡는 구역이면 합성 곡은 끄고, 아니면 합성 곡에 넘긴다.
  function apply() {
    if (files === null) return;       // 목록을 받기 전에는 어느 쪽인지 모른다
    try {
      sound?.setZone(urlFor(zone) ? null : spare);
      sync();
    } catch { /* 소리 때문에 게임이 멈추면 안 된다 */ }
  }

  // 모바일은 터치·클릭·키 입력 안에서만 소리를 켤 수 있다.
  function unlock() {
    if (!Context || !files || !Object.keys(files).length) return;
    try {
      ctx ??= new Context();
      if (ctx.state !== 'running' && !win.document?.hidden) ctx.resume()?.then?.(apply)?.catch?.(() => {});
      else apply();
    } catch { ctx = null; }
  }

  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) win?.addEventListener?.(type, unlock, true);
  win?.document?.addEventListener?.('visibilitychange', () => {
    if (!ctx) return;
    if (win.document.hidden) ctx.suspend?.()?.catch?.(() => {});
    else ctx.resume?.()?.then?.(apply)?.catch?.(() => {});
  });
  win?.setInterval?.(() => { try { sync(); } catch { /* 다음 번에 */ } }, 100);

  const ready = Promise.resolve()
    .then(() => win?.fetch?.('/bgm/list.json'))
    .then(res => (res?.ok ? res.json() : []))
    .catch(() => [])
    .then(names => { files = bgmFiles(names); apply(); });

  return {
    ready,
    // zone: 게임 구역 이름('boss' 는 보스전). synth: 파일이 없을 때 sound.mjs 에 넘길 곡 이름
    setZone(value, synth = value) {
      if (value === zone && synth === spare && files !== null) return;
      zone = value ?? null; spare = synth ?? null; apply();
    },
    get zone() { return zone; },
    get playing() { return voice?.url ?? null; },
    get level() { return voice?.level ?? 0; },
  };
}

#!/usr/bin/env python3
"""초보자 마을 BGM(assets/audio/bgm/village.wav)을 numpy 로 합성한다.

110 BPM · F장조 · 16마디(약 34.9초) · 피아노 아르페지오 + 플루트 + 베이스 + 현 패드 + 리버브.
곡은 직접 지은 것이다. 음과 잔향을 고리 모양 버퍼에 더해서 끝과 처음이 끊기지 않는다.
사용: python3 tools/make_village_bgm.py [출력.wav]
"""
import sys
import wave
from pathlib import Path

import numpy as np

RATE = 32000
BPM = 110
BEAT = 60 / BPM
BARS = 16
LENGTH = round(BARS * 4 * BEAT * RATE)
RNG = np.random.default_rng(1225)

NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'Bb': 10, 'B': 11}


def midi(name):
    return NOTE[name[:-1]] + 12 * (int(name[-1]) + 1)


def hz(n):
    return 440.0 * 2 ** ((n - 69) / 12)


# 마디마다 (베이스, 아르페지오에 쓰는 화음 4음)
CHORDS = [
    ('F2', 'F3 C4 F4 A4'), ('E2', 'E3 C4 E4 G4'), ('D2', 'D3 A3 D4 F4'), ('A1', 'A2 E3 A3 C4'),
    ('Bb1', 'Bb2 F3 Bb3 D4'), ('A1', 'A2 F3 A3 C4'), ('G2', 'G3 D4 F4 Bb4'), ('C2', 'C3 G3 C4 E4'),
    ('Bb1', 'Bb2 F3 A3 D4'), ('C2', 'C3 G3 C4 E4'), ('A1', 'A2 E3 G3 C4'), ('D2', 'D3 A3 D4 F4'),
    ('G1', 'G2 D3 F3 Bb3'), ('C2', 'C3 G3 Bb3 E4'), ('F2', 'F3 C4 F4 A4'), ('C2', 'C3 G3 C4 F4'),
]
# 마디마다 플루트 (음, 박). '-' 는 쉼표
MELODY = [
    'A5 1.5, G5 .5, F5 1, C5 1', 'E5 1.5, F5 .5, G5 2', 'F5 1, A5 1, D6 1.5, C6 .5', 'C6 2, - .5, A5 .5, G5 1',
    'D5 1.5, F5 .5, Bb5 1, A5 1', 'A5 1, F5 1, C5 2', 'Bb4 .5, D5 .5, F5 1, G5 1.5, A5 .5', 'G5 3, - 1',
    'A5 1, Bb5 .5, A5 .5, F5 2', 'G5 1, A5 .5, G5 .5, E5 2', 'C6 1.5, A5 .5, G5 1, E5 1', 'F5 1.5, E5 .5, D5 2',
    'G5 1, Bb5 1, D6 1, C6 1', 'Bb5 1, G5 1, E5 1, G5 1', 'F5 1.5, G5 .5, A5 1, C6 1', 'G5 2, - 1, C5 .5, E5 .5',
]


def add(bus, start, sig, gain=1.0, pan=0.0):
    """고리 버퍼(2 x LENGTH)에 더한다. 끝을 넘는 꼬리는 처음으로 돌아온다."""
    at = (round(start * RATE) + np.arange(len(sig))) % LENGTH
    angle = (pan + 1) * np.pi / 4
    for ch, g in enumerate((np.cos(angle), np.sin(angle))):
        np.add.at(bus[ch], at, sig * gain * g)


def times(sec):
    return np.arange(round(sec * RATE)) / RATE


def release(sig, sec):
    n = min(len(sig), round(sec * RATE))
    sig[-n:] *= np.linspace(1, 0, n) ** 1.5
    return sig


def piano(n, dur, vel):
    """배음마다 감쇠가 다른 가산 합성 + 부드러운 해머 소리."""
    f, t = hz(n), times(dur + .5)
    out = np.zeros_like(t)
    for k, amp in enumerate((1, .52, .27, .15, .09, .05, .03), 1):
        fk = f * k * np.sqrt(1 + .00035 * k * k)
        if fk > RATE * .42:
            break
        decay = np.exp(-t * (1.5 + .75 * k + f / 900))
        for detune in (.9993, 1.0007):   # 두 줄
            out += amp * .5 * decay * np.sin(2 * np.pi * fk * detune * t + RNG.random() * 6.28)
    hammer = np.convolve(RNG.standard_normal(len(t)), np.ones(14) / 14, 'same') * np.exp(-t * 180)
    out += hammer * .18
    out *= np.minimum(1, t / .006)
    return release(out * vel, .25)


def flute(n, dur):
    f, t = hz(n), times(dur + .12)
    vib = .0055 * np.clip((t - .22) / .3, 0, 1) * np.sin(2 * np.pi * 5.1 * t)
    phase = 2 * np.pi * np.cumsum(f * (1 + vib)) / RATE
    out = np.sin(phase) + .22 * np.sin(2 * phase) + .07 * np.sin(3 * phase) + .02 * np.sin(4 * phase)
    noise = RNG.standard_normal(len(t))   # 숨소리: 음높이 둘레의 좁은 잡음
    spec = np.fft.rfft(noise)
    freq = np.fft.rfftfreq(len(t), 1 / RATE)
    breath = np.fft.irfft(spec * np.exp(-((freq - f * 2) / (f * .7)) ** 2), len(t))
    out += breath / (np.abs(breath).max() + 1e-9) * (.10 + .18 * np.exp(-t * 18))
    env = np.minimum(1, t / .07) ** 1.4 * (.86 + .14 * np.exp(-t * 3))
    return release(out * env, .14)


def bass(n, dur):
    f, t = hz(n), times(dur)
    out = np.sin(2 * np.pi * f * t) + .38 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3) + .12 * np.sin(6 * np.pi * f * t) * np.exp(-t * 6)
    out *= np.minimum(1, t / .015) * np.exp(-t * 1.1)
    return release(out, .12)


def pad(n, dur):
    f, t = hz(n), times(dur + .5)
    out = sum(np.sin(2 * np.pi * f * d * t * k + RNG.random() * 6.28) / k ** 1.8 for d in (.996, 1.0, 1.004) for k in (1, 2, 3))
    env = np.minimum(1, t / .6) * np.clip((dur + .5 - t) / .7, 0, 1)
    return out / 3 * env


def bell(n):
    f, t = hz(n), times(1.4)
    out = np.sin(2 * np.pi * f * t) + .35 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 6)
    return release(out * np.exp(-t * 4) * np.minimum(1, t / .003), .2)


def reverb(bus, seconds=1.8):
    """감쇠하는 잡음을 임펄스로 쓰는 원형 합성곱(루프 경계에서도 잔향이 이어진다)."""
    t = times(seconds)
    wet = np.zeros_like(bus)
    for ch in range(2):
        ir = RNG.standard_normal(len(t)) * np.exp(-t * 3.6)
        ir = np.convolve(ir, np.ones(5) / 5, 'same')   # 높은 소리를 깎아 따뜻하게
        ir[:round(.022 * RATE)] = 0                     # 초기 지연
        ir /= np.sqrt((ir ** 2).sum())
        wet[ch] = np.fft.irfft(np.fft.rfft(bus[ch]) * np.fft.rfft(ir, LENGTH), LENGTH)
    return wet


def render():
    dry = {name: np.zeros((2, LENGTH)) for name in ('piano', 'flute', 'bass', 'pad', 'bell')}
    for bar, ((low, chord), line) in enumerate(zip(CHORDS, MELODY)):
        start = bar * 4 * BEAT
        tones = [midi(x) for x in chord.split()]
        # 피아노: 8분음표 아르페지오, 마디 첫 음을 조금 세게
        for i, k in enumerate((0, 1, 2, 3, 2, 1, 2, 3)):
            human = RNG.uniform(-.004, .004)
            add(dry['piano'], start + i * BEAT / 2 + human, piano(tones[k], BEAT * 1.6, .95 if i == 0 else .62 + .12 * (i == 4)), pan=-.22 + .1 * k)
        # 베이스: 1박과 3박, 3박은 5도
        root = midi(low)
        add(dry['bass'], start, bass(root, BEAT * 2))
        add(dry['bass'], start + 2 * BEAT, bass(root + 7, BEAT * 1.5), .8)
        add(dry['bass'], start + 3.5 * BEAT, bass(root + 12, BEAT * .5), .45)
        for x in tones[1:]:
            add(dry['pad'], start, pad(x, 4 * BEAT), pan=RNG.uniform(-.5, .5))
        beat = 0.0
        for item in line.split(','):
            name, length = item.split()
            length = float(length)
            if name != '-':
                add(dry['flute'], start + beat * BEAT, flute(midi(name), length * BEAT * .97), pan=.14)
            beat += length
        assert abs(beat - 4) < 1e-9, f'{bar + 1}마디 박 수 {beat}'
        if bar >= 8 and bar % 2 == 1:   # 뒷부분에만 맑은 종
            add(dry['bell'], start + 2 * BEAT, bell(tones[2] + 24), pan=.45)
            add(dry['bell'], start + 2.5 * BEAT, bell(tones[3] + 24), .7, pan=-.4)
    level = {'piano': .34, 'flute': .30, 'bass': .34, 'pad': .035, 'bell': .06}
    send = {'piano': .30, 'flute': .42, 'bass': .06, 'pad': .5, 'bell': .6}
    mix = sum(dry[n] * level[n] for n in dry)
    mix += reverb(sum(dry[n] * level[n] * send[n] for n in dry)) * .9
    mix -= mix.mean(axis=1, keepdims=True)
    return mix * (10 ** (-1.5 / 20) / np.abs(mix).max())


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'assets/audio/bgm/village.wav'
    out.parent.mkdir(parents=True, exist_ok=True)
    mix = render()
    pcm = np.round(mix.T * 32767).astype('<i2')
    with wave.open(str(out), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())
    rms = 20 * np.log10(np.sqrt((mix ** 2).mean()))
    step = np.abs(np.diff(mix, axis=1)).max()
    seam = np.abs(mix[:, 0] - mix[:, -1]).max()
    print(f'{out} {LENGTH / RATE:.2f}s RMS {rms:.1f}dBFS seam {seam:.4f} (곡 안 최대 샘플 차 {step:.4f}) {out.stat().st_size // 1024}KB')


if __name__ == '__main__':
    main()

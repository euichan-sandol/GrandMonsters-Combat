#!/usr/bin/env python3
"""마을 이외 구역의 BGM 7곡(assets/audio/bgm/*.wav)을 numpy 로 합성하고 음량을 마을 곡에 맞춘다.

곡은 모두 직접 지은 것이다. 마을 곡(make_village_bgm.py)의 악기를 같이 쓰며 village.wav 는 건드리지 않는다.
음과 잔향을 고리 모양 버퍼에 더해서 끝과 처음이 이어진다.
사용: python3 tools/make_all_bgm.py [곡 이름 ...]
"""
import sys
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_village_bgm import RATE, bass, flute, piano, release, times  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / 'assets/audio/bgm'
CEILING = 10 ** (-1.5 / 20)
TAU = 2 * np.pi
RNG = np.random.default_rng(20261225)
STEP = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11}


def midi(name):
    return STEP[name[:-1]] + 12 * (int(name[-1]) + 1)


def hz(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def noise(t, smooth=1):
    x = RNG.standard_normal(len(t))
    return np.convolve(x, np.ones(smooth) / smooth, 'same') if smooth > 1 else x


def partials(f, t, table, decay=0.0):
    """(배수, 크기, 감쇠) 목록을 더한다."""
    out = np.zeros_like(t)
    for ratio, amp, d in table:
        if f * ratio < RATE * .45:
            out += amp * np.exp(-t * (d + decay)) * np.sin(TAU * f * ratio * t + RNG.random() * TAU)
    return out


# ── 악기 ──
def harp(n, dur, vel=1.0):
    f, t = hz(n), times(dur + .7)
    out = partials(f, t, [(k, 1 / k ** 1.7, 1.6 + 1.1 * k + f / 1200) for k in range(1, 9)])
    out += noise(t, 6) * np.exp(-t * 260) * .1
    return release(out * np.minimum(1, t / .003) * vel, .3)


def pizz(n, dur, vel=1.0):
    f, t = hz(n), times(.45)
    out = partials(f, t, [(k, 1 / k, 7 + 3.5 * k) for k in range(1, 9)])
    out += noise(t, 10) * np.exp(-t * 90) * .25
    return release(out * np.minimum(1, t / .004) * vel, .1)


def strings(n, dur, vel=1.0, attack=.25, bright=1.0, tail=.35):
    """살짝 어긋난 세 대의 현: 배음 합성 + 비브라토 + ADSR."""
    f, t = hz(n), times(dur + tail)
    out = np.zeros_like(t)
    for detune, rate in ((.997, 4.6), (1.0, 5.3), (1.0035, 5.9)):
        vib = .004 * np.clip((t - .15) / .3, 0, 1) * np.sin(TAU * rate * t + RNG.random() * TAU)
        phase = TAU * np.cumsum(f * detune * (1 + vib)) / RATE + RNG.random() * TAU
        for k in range(1, 11):
            if f * k > RATE * .42:
                break
            out += np.sin(k * phase) / k ** (1.0 + .7 / bright) / (1 + (f * k / (2600 * bright)) ** 2)
    env = np.minimum(1, t / attack) * (.82 + .18 * np.exp(-t * 3)) * np.clip((dur + tail - t) / tail, 0, 1)
    return out / 3 * env * vel


def cello(n, dur, vel=1.0):
    return strings(n, dur, vel, attack=.45, bright=.55, tail=.6)


def brass(n, dur, vel=1.0):
    """음이 세질 때 밝아지는 금관."""
    f, t = hz(n), times(dur + .2)
    env = np.minimum(1, t / .07) * (.75 + .25 * np.exp(-t * 4)) * np.clip((dur + .2 - t) / .2, 0, 1)
    out = np.zeros_like(t)
    for k in range(1, 12):
        if f * k > RATE * .42:
            break
        out += np.sin(TAU * f * k * t * (1 + .0006 * (k % 3 - 1))) * env ** (1 + .22 * k) / k ** .95
    return out * vel


def glock(n, vel=1.0):
    t = times(1.6)
    out = partials(hz(n), t, [(1, 1, 2.6), (2.76, .32, 7), (5.4, .12, 14)])
    return release(out * np.minimum(1, t / .002) * vel, .3)


def musicbox(n, vel=1.0):
    t = times(1.8)
    out = partials(hz(n), t, [(1, 1, 2.2), (2.0, .18, 3.5), (3.0, .09, 5), (6.27, .11, 16)])
    out += noise(t, 3) * np.exp(-t * 600) * .05   # 빗살 튕기는 소리
    return release(out * np.minimum(1, t / .002) * vel, .3)


def chime(n, vel=1.0):
    t = times(3.0)
    out = partials(hz(n), t, [(.5, .3, 1.1), (1, 1, 1.4), (1.19, .35, 2.2), (1.5, .25, 2.6), (2.0, .3, 2.4), (2.74, .15, 4)])
    return release(out * np.minimum(1, t / .003) * vel, .6)


def synth(n, dur, vel=1.0):
    """천천히 일렁이는 신스 패드."""
    f, t = hz(n), times(dur + 1.0)
    out = np.zeros_like(t)
    for detune in (.994, 1.0, 1.006):
        for k, amp in ((1, 1), (2, .3), (3, .16), (4, .07)):
            lfo = .65 + .35 * np.sin(TAU * (.11 + .05 * k) * t + RNG.random() * TAU)
            out += amp * lfo * np.sin(TAU * f * detune * k * t + RNG.random() * TAU)
    env = np.minimum(1, t / .9) * np.clip((dur + 1.0 - t) / 1.1, 0, 1)
    return out / 3 * env * vel


def drop(n, vel=1.0):
    """물방울: 음높이가 솟는 짧은 소리."""
    f, t = hz(n), times(.55)
    phase = TAU * np.cumsum(f * (1 + .55 * (1 - np.exp(-t * 28)))) / RATE
    return release(np.sin(phase) * np.exp(-t * 11) * np.minimum(1, t / .004) * vel, .1)


def timpani(n, vel=1.0):
    f, t = hz(n), times(1.1)
    bend = 1 + .06 * np.exp(-t * 18)
    out = sum(a * np.exp(-t * d) * np.sin(TAU * np.cumsum(f * r * bend) / RATE) for r, a, d in ((1, 1, 3.5), (1.5, .4, 6), (1.98, .25, 8)))
    out += noise(t, 24) * np.exp(-t * 45) * 1.2
    return release(out * np.minimum(1, t / .003) * vel, .2)


def taiko(vel=1.0):
    t = times(.6)
    out = np.sin(TAU * np.cumsum(52 + 75 * np.exp(-t * 28)) / RATE) * np.exp(-t * 7) + noise(t, 30) * np.exp(-t * 35) * 1.1
    return release(out * np.minimum(1, t / .002) * vel, .1)


def snare(vel=1.0):
    t = times(.25)
    out = noise(t, 3) * np.exp(-t * 24) * .7 + np.sin(TAU * 185 * t) * np.exp(-t * 30) * .5
    return release(out * np.minimum(1, t / .002) * vel, .05)


def shaker(vel=1.0):
    t = times(.09)
    x = noise(t)
    return release((x - np.convolve(x, np.ones(6) / 6, 'same')) * np.minimum(1, t / .012) * np.exp(-t * 45) * vel, .02)


def bayan(vel=1.0, up=True):
    """타블라의 낮은 북: 손바닥으로 눌러 음이 휜다."""
    t = times(.5)
    bend = 68 + (48 * (1 - np.exp(-t * 14)) if up else 38 * np.exp(-t * 16))
    out = np.sin(TAU * np.cumsum(bend) / RATE) * np.exp(-t * 7) + noise(t, 14) * np.exp(-t * 80) * .6
    return release(out * np.minimum(1, t / .003) * vel, .08)


def dayan(n, vel=1.0, ring=True):
    """타블라의 높은 북."""
    t = times(.35 if ring else .1)
    out = partials(hz(n), t, [(1, 1, 11), (2.0, .55, 14), (3.0, .3, 20), (4.1, .15, 30)], 0 if ring else 30)
    out += noise(t, 3) * np.exp(-t * 180) * .5
    return release(out * np.minimum(1, t / .001) * vel, .03)


def cymbal(seconds, vel=1.0):
    t = times(seconds)
    x = noise(t)
    x -= np.convolve(x, np.ones(4) / 4, 'same')
    return release(x * (t / seconds) ** 2.5 * vel, .06)


# ── 곡 틀 ──
class Song:
    def __init__(self, bpm, chords):
        self.beat = 60 / bpm
        self.bars = [([midi(x) for x in notes.split()], midi(low)) for low, notes in chords]
        self.length = round(len(self.bars) * 4 * self.beat * RATE)
        self.buses = {}

    def add(self, name, beat, sig, gain=1.0, pan=0.0, level=.3, send=.3):
        bus = self.buses.setdefault(name, [np.zeros((2, self.length)), level, send])[0]
        at = (round(beat * self.beat * RATE) + np.arange(len(sig))) % self.length
        angle = (pan + 1) * np.pi / 4
        for ch, g in enumerate((np.cos(angle), np.sin(angle))):
            np.add.at(bus[ch], at, sig * gain * g)

    def melody(self, lines, play):
        assert len(lines) == len(self.bars), f'선율 {len(lines)}마디, 화음 {len(self.bars)}마디'
        for bar, line in enumerate(lines):
            beat = 0.0
            for item in line.split(','):
                name, length = item.split()
                if name != '-':
                    play(bar * 4 + beat, midi(name), float(length))
                beat += float(length)
            assert abs(beat - 4) < 1e-9, f'{bar + 1}마디 박 수 {beat}'

    def mix(self, seconds, decay, wet):
        """악기마다 크기를 정해 섞고, 원형 합성곱 리버브를 더한다."""
        dry, feed = np.zeros((2, self.length)), np.zeros((2, self.length))
        for bus, level, send in self.buses.values():
            bus = bus * (level / (np.abs(bus).max() + 1e-9))
            dry += bus
            feed += bus * send
        t = times(seconds)
        for ch in range(2):
            ir = noise(t) * np.exp(-t * decay)
            ir = np.convolve(ir, np.ones(5) / 5, 'same')
            ir[:round(.022 * RATE)] = 0
            ir /= np.sqrt((ir ** 2).sum())
            dry[ch] += np.fft.irfft(np.fft.rfft(feed[ch]) * np.fft.rfft(ir, self.length), self.length) * wet
        return dry - dry.mean(axis=1, keepdims=True)


# ── 곡 ──
def field():
    s = Song(104, [
        ('G2', 'G3 B3 D4 G4'), ('F#2', 'F#3 A3 D4 F#4'), ('E2', 'E3 G3 B3 E4'), ('C2', 'C3 E3 G3 C4'),
        ('G2', 'G3 B3 D4 G4'), ('D2', 'D3 F#3 A3 D4'), ('C2', 'C3 E3 G3 C4'), ('D2', 'D3 F#3 A3 D4'),
        ('E2', 'E3 G3 B3 E4'), ('C2', 'C3 E3 G3 C4'), ('G2', 'G3 B3 D4 G4'), ('D2', 'D3 F#3 A3 D4'),
        ('A1', 'A2 C3 E3 A3'), ('C2', 'C3 E3 G3 C4'), ('D2', 'D3 G3 A3 D4'), ('D2', 'D3 F#3 A3 C4')])
    s.melody([
        'B5 1, D6 .5, B5 .5, G5 1, A5 1', 'A5 1.5, F#5 .5, D5 2', 'G5 .5, A5 .5, B5 1, E6 1, D6 1', 'C6 1.5, B5 .5, G5 2',
        'D5 .5, G5 .5, B5 1, A5 .5, B5 .5, D6 1', 'A5 2, - 1, F#5 1', 'E5 .5, G5 .5, C6 1, B5 1, G5 1', 'A5 3, - 1',
        'E6 1.5, D6 .5, B5 1, G5 1', 'E5 1, G5 1, C6 2', 'D6 .5, B5 .5, G5 1, B5 1, D6 1', 'D6 1.5, C6 .5, A5 2',
        'C6 1, B5 .5, A5 .5, E5 2', 'G5 .5, A5 .5, C6 1, E6 2', 'D6 1, A5 1, G5 1, A5 1', 'F#5 2, - 1, D5 .5, G5 .5'],
        lambda b, n, d: s.add('flute', b, flute(n, d * s.beat * .96), pan=.15, level=.27, send=.4))
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        for i, k in enumerate((0, 1, 2, 3, 2, 3, 1, 2)):
            s.add('harp', at + i * .5, harp(tones[k] + 12, s.beat), 1 if i == 0 else .75, pan=-.45 + .2 * k, level=.3, send=.35)
        for beat, k in ((1, 1), (1.5, 2), (3, 3), (3.5, 2)):
            s.add('pizz', at + beat, pizz(tones[k], s.beat), pan=.4, level=.17, send=.25)
        s.add('bass', at, bass(root, s.beat * 1.8), level=.3, send=.05)
        s.add('bass', at + 2, bass(root + 7, s.beat * 1.5), .8, level=.3, send=.05)
        for n in tones[1:]:
            s.add('pad', at, strings(n + 12, 4 * s.beat, attack=.7), pan=RNG.uniform(-.5, .5), level=.07, send=.5)
        for i in range(8):
            s.add('shaker', at + i * .5, shaker(), 1 if i % 2 else .5, pan=.3, level=.035, send=.2)
    return s.mix(1.8, 3.6, .9)


def dark():
    s = Song(94, [
        ('E2', 'E3 G3 B3'), ('C2', 'C3 E3 G3'), ('A1', 'A2 C3 E3'), ('B1', 'B2 Eb3 F#3'),
        ('E2', 'E3 G3 B3'), ('G2', 'G2 B2 D3'), ('A1', 'A2 C3 E3'), ('B1', 'B2 Eb3 F#3'),
        ('C2', 'C3 E3 G3'), ('D2', 'D3 F#3 A3'), ('E2', 'E3 G3 B3'), ('E2', 'E3 G3 B3'),
        ('A1', 'A2 C3 E3'), ('C2', 'C3 E3 G3'), ('B1', 'B2 E3 F#3'), ('B1', 'B2 Eb3 F#3')])
    s.melody([
        'B5 1.5, G5 .5, E5 2', '- 1, G5 1, C6 1.5, B5 .5', 'A5 2, E5 2', 'F#5 3, - 1',
        'E6 1.5, B5 .5, G5 2', '- 1, B5 1, D6 1, B5 1', 'C6 1.5, A5 .5, E5 2', 'Eb6 2, B5 2',
        'G5 1, C6 1, E6 2', 'D6 1.5, A5 .5, F#5 2', 'G5 .5, A5 .5, B5 1, E6 2', '- 4',
        'E5 1, A5 1, C6 1, B5 1', 'G5 2, E5 2', 'F#5 1, B5 1, E6 2', 'Eb6 3, - 1'],
        lambda b, n, d: s.add('glock', b, glock(n), pan=.25, level=.2, send=.65))
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        s.add('cello', at, cello(root + 12, 4 * s.beat), pan=-.2, level=.3, send=.35)
        for n in tones[1:]:
            s.add('cello', at, cello(n, 4 * s.beat), .55, pan=RNG.uniform(-.4, .4), level=.3, send=.35)
        order = (0, 1, 2, 1, 0, 1, 2, 1)
        for i, k in enumerate(order):
            s.add('piano', at + i * .5, piano(tones[k] + 12 + (12 if i == 6 else 0), s.beat, .8 if i % 4 == 0 else .55),
                  pan=-.3 + .2 * k, level=.22, send=.45)
        s.add('bass', at, bass(root, s.beat * 3), level=.22, send=.1)
        for n in (tones[0] + 24, tones[2] + 12):
            s.add('air', at, strings(n + 12, 4 * s.beat, attack=1.4, bright=.6), pan=RNG.uniform(-.7, .7), level=.05, send=.7)
    return s.mix(2.6, 2.6, 1.0)


def volcano():
    s = Song(124, [
        ('D2', 'D3 F3 A3'), ('D2', 'D3 F3 A3'), ('Bb1', 'Bb2 D3 F3'), ('C2', 'C3 E3 G3'),
        ('D2', 'D3 F3 A3'), ('D2', 'D3 F3 A3'), ('Bb1', 'Bb2 D3 F3'), ('A1', 'A2 C#3 E3'),
        ('G1', 'G2 Bb2 D3'), ('G1', 'G2 Bb2 D3'), ('D2', 'D3 F3 A3'), ('D2', 'D3 F3 A3'),
        ('Bb1', 'Bb2 D3 F3'), ('C2', 'C3 E3 G3'), ('D2', 'D3 F3 A3'), ('A1', 'A2 C#3 E3'),
        ('D2', 'D3 F3 A3'), ('Bb1', 'Bb2 D3 F3'), ('G1', 'G2 Bb2 D3'), ('A1', 'A2 C#3 E3')])
    s.melody([
        '- 4', '- 2, A3 1, D4 1', 'F4 2, D4 1, Bb3 1', 'E4 3, - 1',
        'D4 1.5, E4 .5, F4 1, A4 1', 'D4 3, - 1', 'Bb4 2, A4 1, F4 1', 'E4 2, C#4 2',
        'G4 1.5, A4 .5, Bb4 2', 'D5 2, Bb4 2', 'A4 3, F4 1', 'D4 3, - 1',
        'F4 1, Bb4 1, D5 2', 'C5 1.5, Bb4 .5, G4 2', 'A4 1, F4 1, D4 2', 'E4 2, C#4 1, A3 1',
        'D4 1, A4 1, D5 2', 'Bb4 2, F4 2', 'G4 1, Bb4 1, D5 1, G4 1', 'A4 2, C#5 2'],
        lambda b, n, d: s.add('brass', b, brass(n, d * s.beat * .95), pan=.1, level=.27, send=.35))
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        for i, up in enumerate((0, 0, 12, 0, 0, 7, 12, 7)):
            s.add('bass', at + i * .5, bass(root + up, s.beat * .48), 1 if i % 4 == 0 else .7, level=.34, send=.05)
        for n in tones:
            s.add('low', at, brass(n - 12 if n > midi('C3') else n, 4 * s.beat * .9, .8), pan=RNG.uniform(-.35, .35), level=.13, send=.3)
            s.add('pad', at, cello(n + 12, 4 * s.beat), pan=RNG.uniform(-.5, .5), level=.08, send=.4)
        for beat, v in ((0, 1), (1.5, .6), (2, .9), (3.5, .5)):
            s.add('taiko', at + beat, taiko(v), pan=-.1, level=.4, send=.22)
        for beat in (1, 3):
            s.add('snare', at + beat, snare(), pan=.2, level=.13, send=.3)
        for i in range(8):
            s.add('shaker', at + i * .5, shaker(), .9 if i % 2 else .5, pan=.35, level=.05, send=.15)
        if bar % 4 == 3:
            for i in range(4):
                s.add('taiko', at + 3 + i * .25, taiko(.45 + .15 * i), pan=.3, level=.4, send=.22)
    return s.mix(1.6, 4.0, .8)


def snow():
    s = Song(88, [
        ('A2', 'A4 C#5 E5'), ('F#2', 'F#4 A4 C#5'), ('D2', 'D4 F#4 A4'), ('E2', 'E4 G#4 B4'),
        ('A2', 'A4 C#5 E5'), ('C#2', 'C#4 E4 G#4'), ('D2', 'D4 F#4 A4'), ('E2', 'E4 G#4 B4'),
        ('F#2', 'F#4 A4 C#5'), ('C#2', 'C#4 E4 G#4'), ('D2', 'D4 F#4 A4'), ('A2', 'A4 C#5 E5'),
        ('B1', 'B3 D4 F#4'), ('D2', 'D4 F#4 A4'), ('E2', 'E4 A4 B4'), ('E2', 'E4 G#4 B4')])
    s.melody([
        'E6 1.5, C#6 .5, A5 1, B5 1', 'C#6 2, A5 2', 'D6 1, F#6 1, E6 1, D6 1', 'B5 3, - 1',
        'C#6 1, E6 1, A6 1.5, G#6 .5', 'G#6 2, E6 2', 'F#6 1.5, E6 .5, D6 1, A5 1', 'B5 3, E5 1',
        'A5 1, C#6 1, F#6 2', 'E6 1.5, C#6 .5, G#5 2', 'A5 1, D6 1, F#6 1, A6 1', 'E6 3, - 1',
        'D6 1, F#6 1, B5 2', 'A5 .5, D6 .5, F#6 1, A6 2', 'B6 1.5, A6 .5, E6 2', 'G#6 2, - 1, B5 1'],
        lambda b, n, d: s.add('box', b, musicbox(n), pan=.15, level=.34, send=.55))
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        for i, k in enumerate((0, 1, 2, 1, 0, 1, 2, 1)):
            s.add('boxlow', at + i * .5, musicbox(tones[k], .8 if i % 4 == 0 else .55), pan=-.35 + .2 * k, level=.18, send=.45)
        for n in tones:
            s.add('pad', at, strings(n + 12, 4 * s.beat, attack=1.1, bright=.75), pan=RNG.uniform(-.7, .7), level=.11, send=.65)
        s.add('cello', at, cello(root + 12, 4 * s.beat), pan=-.15, level=.17, send=.3)
        s.add('bass', at, bass(root, s.beat * 3), level=.2, send=.05)
        if bar % 2 == 0:
            s.add('chime', at, chime(tones[0]), pan=-.5, level=.13, send=.7)
        if bar % 4 == 3:
            for i, n in enumerate((tones[0] + 24, tones[1] + 24, tones[2] + 24, tones[0] + 36)):
                s.add('sparkle', at + 3 + i * .25, glock(n, .6 + .1 * i), pan=-.4 + .27 * i, level=.09, send=.7)
    return s.mix(2.8, 2.4, 1.0)


def desert():
    s = Song(112, [
        ('D2', 'D3 A3 D4'), ('Eb2', 'Eb3 Bb3 Eb4'), ('D2', 'D3 A3 D4'), ('C2', 'C3 G3 C4'),
        ('D2', 'D3 A3 D4'), ('Eb2', 'Eb3 Bb3 Eb4'), ('C2', 'C3 G3 C4'), ('D2', 'D3 A3 D4'),
        ('G2', 'G3 Bb3 D4'), ('F2', 'F3 A3 C4'), ('Eb2', 'Eb3 G3 Bb3'), ('D2', 'D3 A3 D4'),
        ('Bb1', 'Bb2 F3 Bb3'), ('C2', 'C3 Eb3 G3'), ('Eb2', 'Eb3 G3 Bb3'), ('D2', 'D3 A3 D4')])
    lines = [
        'D5 1, Eb5 .25, D5 .25, C5 .5, D5 2', 'Eb5 1, G5 1, F5 .5, Eb5 .5, D5 1', 'A5 1.5, Bb5 .25, A5 .25, G5 1, F5 1', 'Eb5 2, C5 2',
        'D5 .5, F5 .5, A5 1, D6 1.5, C6 .5', 'Bb5 1, G5 1, Eb5 2', 'G5 .5, F5 .5, Eb5 .5, F5 .5, G5 1, C5 1', 'D5 3, - 1',
        'Bb5 1.5, C6 .25, Bb5 .25, G5 2', 'A5 1, C6 1, A5 1, F5 1', 'G5 1.5, F5 .5, Eb5 1, G5 1', 'A5 3, - 1',
        'F5 1, Bb5 1, D6 2', 'C6 1, Bb5 .5, C6 .5, G5 2', 'Bb5 .5, A5 .5, G5 .5, F5 .5, Eb5 2', 'D5 3, A4 .5, C5 .5']

    def lead(b, n, d):
        s.add('lead', b, strings(n, d * s.beat * .9, attack=.06, bright=1.3, tail=.18), pan=.15, level=.25, send=.4)
    s.melody(lines, lead)
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        s.add('drone', at, cello(midi('D2'), 4 * s.beat), pan=-.2, level=.12, send=.3)
        for n in tones:
            s.add('pad', at, strings(n, 4 * s.beat, attack=.4), pan=RNG.uniform(-.5, .5), level=.1, send=.4)
        for i, k in enumerate((0, 1, 2, 1, 0, 2)):
            beat = (0, .75, 1.5, 2, 2.75, 3.5)[i]
            s.add('oud', at + beat, harp(tones[k] + 12, s.beat * .6), pan=-.35, level=.2, send=.3)
        s.add('bass', at, bass(root, s.beat * 1.4), level=.3, send=.05)
        s.add('bass', at + 2.5, bass(root, s.beat), .75, level=.3, send=.05)
        for beat, up, v in ((0, True, 1), (1.5, False, .7), (2.5, True, .8)):
            s.add('bayan', at + beat, bayan(v, up), pan=-.15, level=.34, send=.2)
        for beat, v, ring in ((.5, .8, True), (1, .5, False), (1.75, .5, False), (2, .9, True), (3, .8, True),
                              (3.25, .45, False), (3.5, .6, False), (3.75, .5, False)):
            s.add('dayan', at + beat, dayan(midi('D5'), v, ring), pan=.25, level=.19, send=.25)
        for i in range(16):
            s.add('shaker', at + i * .25, shaker(), 1 if i % 4 == 2 else .4, pan=.45, level=.035, send=.2)
    return s.mix(1.8, 3.5, .85)


def abyssal():
    s = Song(90, [
        ('C2', 'C3 G3 Eb4'), ('Ab1', 'Ab2 Eb3 C4'), ('F2', 'F3 C4 Ab4'), ('G1', 'G2 D3 B3'),
        ('C2', 'C3 G3 Eb4'), ('Eb2', 'Eb3 Bb3 G4'), ('Ab1', 'Ab2 Eb3 C4'), ('Bb1', 'Bb2 F3 D4'),
        ('F2', 'F3 C4 Ab4'), ('C2', 'C3 G3 Eb4'), ('Ab1', 'Ab2 Eb3 C4'), ('Eb2', 'Eb3 Bb3 G4'),
        ('F2', 'F3 C4 Ab4'), ('Ab1', 'Ab2 Eb3 C4'), ('G1', 'G2 D3 C4'), ('G1', 'G2 D3 B3')])
    s.melody([
        'G4 2, Eb5 2', 'D5 1, C5 3', '- 1, Ab4 1, C5 1, F5 1', 'D5 3, - 1',
        'Eb5 1.5, F5 .5, G5 2', 'Bb5 2, G5 2', 'Eb5 1, C5 1, Ab4 2', 'D5 3, - 1',
        'C5 1, F5 1, Ab5 2', 'G5 3, Eb5 1', 'C6 2, Ab5 2', 'Bb5 3, - 1',
        'Ab5 1.5, G5 .5, F5 2', 'Eb5 2, C5 2', 'G5 2, D5 2', 'D5 3, - 1'],
        lambda b, n, d: s.add('piano', b, piano(n, d * s.beat, .85), pan=.1, level=.32, send=.55))
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        for n in tones:
            s.add('synth', at, synth(n, 4 * s.beat), pan=RNG.uniform(-.7, .7), level=.2, send=.55)
        for i, k in enumerate((0, 1, 2)):
            s.add('low', at + i * .75, piano(tones[k], s.beat * 2.5, .6), pan=-.3, level=.17, send=.45)
        for i, k in enumerate((0, 1, 2, 1, 2, 0)):
            beat = (.5, 1.25, 1.75, 2.5, 3.0, 3.5)[i]
            s.add('drop', at + beat, drop(tones[k] + 24, RNG.uniform(.5, 1)), pan=RNG.uniform(-.8, .8), level=.12, send=.85)
        s.add('bass', at, bass(root, s.beat * 3.5), level=.27, send=.05)
    return s.mix(3.0, 2.2, 1.1)


def boss():
    s = Song(140, [
        ('C2', 'C3 Eb3 G3'), ('C2', 'C3 Eb3 G3'), ('Ab1', 'Ab2 C3 Eb3'), ('Bb1', 'Bb2 D3 F3'),
        ('C2', 'C3 Eb3 G3'), ('C2', 'C3 Eb3 G3'), ('Ab1', 'Ab2 C3 Eb3'), ('G1', 'G2 B2 D3'),
        ('F2', 'F3 Ab3 C4'), ('F2', 'F3 Ab3 C4'), ('C2', 'C3 Eb3 G3'), ('C2', 'C3 Eb3 G3'),
        ('Ab1', 'Ab2 C3 Eb3'), ('Bb1', 'Bb2 D3 F3'), ('G1', 'G2 B2 D3'), ('G1', 'G2 B2 D3'),
        ('C2', 'C3 Eb3 G3'), ('Eb2', 'Eb3 G3 Bb3'), ('F2', 'F3 Ab3 C4'), ('G1', 'G2 B2 D3'),
        ('Ab1', 'Ab2 C3 Eb3'), ('F2', 'F3 Ab3 C4'), ('G1', 'G2 C3 D3'), ('G1', 'G2 B2 D3')])
    s.melody([
        '- 4', '- 4', '- 2, C4 1, Eb4 1', 'F4 3, D4 1',
        'G4 2, Eb4 1, C4 1', 'G4 1.5, Ab4 .5, G4 2', 'C5 2, Ab4 2', 'B4 3, - 1',
        'C5 1.5, Ab4 .5, F4 2', 'Ab4 1, C5 1, F5 2', 'Eb5 2, C5 1, G4 1', 'C5 3, - 1',
        'Eb5 2, C5 2', 'D5 2, F5 2', 'G5 3, D5 1', 'B4 2, D5 1, G4 1',
        'C5 1, Eb5 1, G5 2', 'Bb5 2, G5 2', 'Ab5 1.5, G5 .5, F5 2', 'D5 2, G5 2',
        'Eb5 1, C5 1, Ab4 2', 'F5 1, C5 1, Ab4 2', 'G5 2, D5 2', 'B4 1, D5 1, G5 2'],
        lambda b, n, d: s.add('brass', b, brass(n, d * s.beat * .93), pan=.1, level=.25, send=.35))
    for bar, (tones, root) in enumerate(s.bars):
        at = bar * 4
        for i, k in enumerate((0, 0, 1, 0, 2, 0, 1, 0, 0, 0, 1, 0, 2, 1, 2, 1)):
            s.add('ost', at + i * .25, strings(tones[k] + 12, s.beat * .17, attack=.012, bright=1.4, tail=.07),
                  1 if i % 4 == 0 else .65, pan=-.3, level=.24, send=.22)
        for i in range(8):
            s.add('bass', at + i * .5, bass(root + (12 if i in (3, 7) else 0), s.beat * .48), 1 if i % 2 == 0 else .75, level=.38, send=.03)
        for n in tones:
            s.add('pad', at, strings(n + 24, 4 * s.beat, attack=.2), pan=RNG.uniform(-.6, .6), level=.08, send=.45)
        for beat, v in ((0, 1), (1.5, .6), (2, .85)):
            s.add('timp', at + beat, timpani(root + 12, v), pan=-.1, level=.34, send=.25)
        for beat in (0, 2, 2.5):
            s.add('taiko', at + beat, taiko(), pan=.05, level=.3, send=.18)
        for beat in (1, 3):
            s.add('snare', at + beat, snare(), pan=.2, level=.17, send=.25)
        for i in range(8):
            s.add('shaker', at + i * .5, shaker(), .9 if i % 2 else .5, pan=.4, level=.06, send=.12)
        if bar % 8 == 7:
            for i in range(8):
                s.add('timp', at + 2 + i * .25, timpani(root + 12, .35 + .09 * i), pan=-.1, level=.34, send=.25)
            s.add('cymbal', at + 2, cymbal(2 * s.beat), level=.12, send=.3)
    return s.mix(1.5, 4.2, .75)


# ── 음량 맞추기 ──
def loudness(mix):
    """BS.1770 K 가중을 주파수 영역에서 근사한 평균 음량(dB). 게이트는 쓰지 않는다."""
    n = mix.shape[1]
    f = np.fft.rfftfreq(n, 1 / RATE)
    shelf = 10 ** ((4 / 20) * (f ** 2 / (f ** 2 + 1500 ** 2)))
    highpass = (f / 60) ** 2 / np.sqrt(1 + (f / 60) ** 4)
    weighted = np.fft.irfft(np.fft.rfft(mix, axis=1) * shelf * highpass, n, axis=1)
    return 10 * np.log10((weighted ** 2).mean(axis=1).sum() + 1e-12)


def limit(mix, block=64):
    """봉우리를 CEILING 아래로 누르는 원형 리미터."""
    n = mix.shape[1]
    peaks = np.maximum.reduceat(np.abs(mix).max(axis=0), np.arange(0, n, block))
    need = np.minimum(1, CEILING / (peaks + 1e-9))
    held = np.min([np.roll(need, k) for k in range(-3, 4)], axis=0)
    smooth = np.mean([np.roll(held, k) for k in range(-2, 3)], axis=0)
    centers = np.arange(len(need)) * block + block / 2
    return mix * np.interp(np.arange(n), centers, smooth, period=n)


def level_to(mix, target):
    gain = 10 ** ((target - loudness(mix)) / 20)
    for _ in range(4):
        out = limit(mix * gain)
        gain *= 10 ** ((target - loudness(out)) / 20)
    return np.clip(limit(mix * gain), -CEILING, CEILING)


def read(path):
    with wave.open(str(path), 'rb') as w:
        return np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, 2).T / 32767


SONGS = {f.__name__: f for f in (field, dark, volcano, snow, desert, abyssal, boss)}


def main():
    target = loudness(read(OUT / 'village.wav'))
    print(f'기준(village) {target:.2f}dB')
    for name in sys.argv[1:] or SONGS:
        mix = level_to(SONGS[name](), target)
        path = OUT / f'{name}.wav'
        with wave.open(str(path), 'wb') as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(np.round(mix.T * 32767).astype('<i2').tobytes())
        print(f'{name:8} {mix.shape[1] / RATE:6.2f}s loud {loudness(mix):.2f} peak {20 * np.log10(np.abs(mix).max()):.2f} '
              f'seam {np.abs(mix[:, 0] - mix[:, -1]).max():.3f}/{np.abs(np.diff(mix, axis=1)).max():.3f} {path.stat().st_size // 1024}KB')


if __name__ == '__main__':
    main()

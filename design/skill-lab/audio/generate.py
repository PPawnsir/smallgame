#!/usr/bin/env python3
"""Deterministic, standard-library-only audio candidate synthesizer.

No samples, network access, wall-clock values, or third-party Python packages.
The only external tools used are the local ffmpeg and ffprobe executables.
"""
from __future__ import annotations

import hashlib
import json
import math
import random
import re
import shutil
import struct
import subprocess
import sys
from array import array
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SAMPLE_RATE = 22050
CHANNELS = 1
MASTER_SEED = 20261120
TAU = math.tau


@dataclass(frozen=True)
class Asset:
    id: str
    group: str
    name_zh: str
    style: str
    duration: float
    bpm: int | None
    loop: bool
    synth: str


ASSETS = (
    Asset("bgm-floating-morning", "bgm", "浮岛晨息", "柔和木琴、暖色和声垫、晨间、可循环", 24.0, 80, True, "morning"),
    Asset("bgm-forest-memory", "bgm", "林间记忆", "轻拨弦、明朗分解和弦、林间、可循环", 25.0, 96, True, "forest"),
    Asset("bgm-starlit-echo", "bgm", "星夜回响", "玻璃铃、稀疏星点、安静氛围、可循环", 24.0, 60, True, "starlit"),
    Asset("ui-tap", "sfx-basic", "界面轻点", "短促柔和正弦敲击", 0.14, None, False, "ui_tap"),
    Asset("card-flip", "sfx-basic", "翻牌", "滤波噪声纸面滑动与轻触", 0.34, None, False, "card_flip"),
    Asset("match", "sfx-basic", "配对成功", "三音上行柔和木琴", 0.78, None, False, "match"),
    Asset("mismatch", "sfx-basic", "配对未中", "两音下行圆润低鸣", 0.58, None, False, "mismatch"),
    Asset("win", "sfx-basic", "关卡胜利", "五音上行琶音与明亮收束", 2.10, None, False, "win"),
    Asset("redeem", "sfx-basic", "宠物兑换", "玻璃铃分解和弦与星光尾音", 2.45, None, False, "redeem"),
    Asset("putong-cast", "sfx-pet", "蒲瞳·施放", "柔和上行扫频与灵视脉冲", 0.82, None, False, "putong_cast"),
    Asset("putong-active", "sfx-pet", "蒲瞳·生效", "候选星点三连铃与轻回响", 1.55, None, False, "putong_active"),
    Asset("douhaowei-cast", "sfx-pet", "逗号尾·施放", "轻快拨弦与方向滑行", 0.76, None, False, "douhaowei_cast"),
    Asset("douhaowei-active", "sfx-pet", "逗号尾·生效", "八向脚步式短音与定位轻响", 1.65, None, False, "douhaowei_active"),
    Asset("tuanyizai-cast", "sfx-pet", "团翼仔·施放", "羽翼气流与上扬短音", 0.90, None, False, "tuanyizai_cast"),
    Asset("tuanyizai-active", "sfx-pet", "团翼仔·生效", "精准揭示双铃与温暖尾音", 1.85, None, False, "tuanyizai_active"),
)

assert len(ASSETS) == 15 and len({item.id for item in ASSETS}) == 15


def seeded(asset: Asset) -> random.Random:
    digest = hashlib.sha256(f"{MASTER_SEED}:{asset.id}".encode("ascii")).digest()
    return random.Random(int.from_bytes(digest[:8], "big"))


def midi(note: float) -> float:
    return 440.0 * (2.0 ** ((note - 69.0) / 12.0))


def count_frames(seconds: float) -> int:
    return int(round(seconds * SAMPLE_RATE))


def mix(buffer: array, start_seconds: float, samples: list[float], loop: bool = False, gain: float = 1.0) -> None:
    start = count_frames(start_seconds)
    size = len(buffer)
    for offset, value in enumerate(samples):
        index = start + offset
        if loop:
            index %= size
        elif index >= size:
            break
        buffer[index] += value * gain


def marimba(frequency: float, duration: float) -> list[float]:
    result = []
    for index in range(count_frames(duration)):
        t = index / SAMPLE_RATE
        edge = max(0.0, min(1.0, t / 0.007, (duration - t) / 0.035))
        body = math.sin(TAU * frequency * t) * math.exp(-4.8 * t / duration)
        body += 0.28 * math.sin(TAU * frequency * 4.0 * t) * math.exp(-11.0 * t / duration)
        body += 0.10 * math.sin(TAU * frequency * 9.9 * t) * math.exp(-18.0 * t / duration)
        result.append(body * edge * (1.0 - math.exp(-t / 0.004)))
    return result


def bell(frequency: float, duration: float) -> list[float]:
    result = []
    for index in range(count_frames(duration)):
        t = index / SAMPLE_RATE
        edge = max(0.0, min(1.0, (duration - t) / 0.06))
        value = math.sin(TAU * frequency * t) * math.exp(-3.8 * t / duration)
        if frequency * 2.756 < SAMPLE_RATE / 2:
            value += 0.32 * math.sin(TAU * frequency * 2.756 * t) * math.exp(-7.0 * t / duration)
        if frequency * 5.404 < SAMPLE_RATE / 2:
            value += 0.12 * math.sin(TAU * frequency * 5.404 * t) * math.exp(-11.0 * t / duration)
        result.append(value * edge * (1.0 - math.exp(-t / 0.009)))
    return result


def pluck(frequency: float, duration: float, rng: random.Random) -> list[float]:
    period = max(2, round(SAMPLE_RATE / frequency))
    ring = [rng.uniform(-1.0, 1.0) for _ in range(period)]
    result = []
    cursor = 0
    total = count_frames(duration)
    for index in range(total):
        following = (cursor + 1) % period
        value = ring[cursor]
        ring[cursor] = 0.997 * 0.5 * (value + ring[following])
        t = index / SAMPLE_RATE
        attack = min(1.0, index / (0.006 * SAMPLE_RATE))
        release = max(0.0, min(1.0, (total - index) / (0.04 * SAMPLE_RATE)))
        result.append(value * attack * release)
        cursor = following
    return result


def pad(duration: float, notes: tuple[int, ...], gain: float = 1.0) -> list[float]:
    # Quantize to complete cycles over the loop: both value and phase wrap cleanly.
    frequencies = [round(midi(note) * duration) / duration for note in notes]
    result = []
    for index in range(count_frames(duration)):
        t = index / SAMPLE_RATE
        breathe = 0.72 - 0.28 * math.cos(TAU * t / duration)
        value = sum(math.sin(TAU * frequency * t) for frequency in frequencies)
        result.append(gain * breathe * value / max(1, len(frequencies)))
    return result


def sweep(start_frequency: float, end_frequency: float, duration: float) -> list[float]:
    result = []
    phase = 0.0
    for index in range(count_frames(duration)):
        t = index / SAMPLE_RATE
        fraction = index / max(1, count_frames(duration) - 1)
        frequency = start_frequency * ((end_frequency / start_frequency) ** fraction)
        phase += TAU * frequency / SAMPLE_RATE
        envelope = math.sin(math.pi * fraction) ** 2
        result.append((math.sin(phase) + 0.18 * math.sin(phase * 2.01)) * envelope)
    return result


def filtered_noise(duration: float, rng: random.Random, brightness: float = 0.16) -> list[float]:
    result = []
    smooth = 0.0
    for index in range(count_frames(duration)):
        fraction = index / max(1, count_frames(duration) - 1)
        smooth += brightness * (rng.uniform(-1.0, 1.0) - smooth)
        envelope = math.sin(math.pi * fraction) ** 2
        result.append(smooth * envelope)
    return result


def build_morning(asset: Asset, rng: random.Random) -> array:
    buffer = array("f", [0.0]) * count_frames(asset.duration)
    beat = 60.0 / asset.bpm
    chords = (
        (60, 64, 67, 71), (57, 60, 64, 67), (53, 57, 60, 64), (55, 60, 62, 67),
        (60, 64, 67, 71), (57, 60, 64, 69), (53, 57, 60, 65), (55, 59, 62, 67),
    )
    pattern = (0, 2, 1, 3, 2, 1, 3, 2)
    for bar, chord in enumerate(chords):
        start = bar * 4 * beat
        mix(buffer, start, pad(4 * beat, chord), True, 0.055)
        mix(buffer, start, marimba(midi(chord[0] - 12), 1.8), True, 0.09)
        for step, chord_index in enumerate(pattern):
            note = chord[chord_index] + 12
            mix(buffer, start + step * beat / 2, marimba(midi(note), 1.15), True, 0.14)
    return buffer


def build_forest(asset: Asset, rng: random.Random) -> array:
    buffer = array("f", [0.0]) * count_frames(asset.duration)
    beat = 60.0 / asset.bpm
    chords = (
        (62, 66, 69, 74), (59, 62, 66, 71), (55, 59, 62, 67), (57, 61, 64, 69), (62, 66, 69, 74),
        (59, 62, 66, 71), (55, 59, 62, 67), (57, 61, 64, 69), (55, 59, 62, 67), (62, 66, 69, 74),
    )
    pattern = (0, 2, 1, 3, 1, 2, 3, 2)
    for bar, chord in enumerate(chords):
        start = bar * 4 * beat
        mix(buffer, start, pad(4 * beat, chord), True, 0.025)
        for step, chord_index in enumerate(pattern):
            note = chord[chord_index] + (12 if step in (3, 6) else 0)
            tone = pluck(midi(note), 1.25, rng)
            mix(buffer, start + step * beat / 2, tone, True, 0.19)
        mix(buffer, start, pluck(midi(chord[0] - 12), 1.8, rng), True, 0.12)
    return buffer


def build_starlit(asset: Asset, rng: random.Random) -> array:
    buffer = array("f", [0.0]) * count_frames(asset.duration)
    beat = 60.0 / asset.bpm
    chords = (
        (50, 57, 62, 66), (46, 53, 58, 62), (43, 50, 55, 59),
        (45, 52, 57, 61), (46, 53, 58, 62), (50, 57, 62, 66),
    )
    melody = ((74, 81, 78), (70, 77, 74), (67, 74, 71), (69, 76, 73), (70, 77, 74), (74, 81, 86))
    for bar, chord in enumerate(chords):
        start = bar * 4 * beat
        mix(buffer, start, pad(4 * beat, chord), True, 0.065)
        for pulse, note in zip((0.5, 2.0, 3.25), melody[bar]):
            tone = bell(midi(note), 3.6)
            mix(buffer, start + pulse * beat, tone, True, 0.16)
            mix(buffer, start + (pulse + 0.5) * beat, tone, True, 0.035)
    return buffer


def build_sfx(asset: Asset, rng: random.Random) -> array:
    buffer = array("f", [0.0]) * count_frames(asset.duration)
    kind = asset.synth
    if kind == "ui_tap":
        mix(buffer, 0.0, marimba(920.0, 0.14), gain=0.85)
        mix(buffer, 0.0, sweep(1280.0, 740.0, 0.10), gain=0.16)
    elif kind == "card_flip":
        mix(buffer, 0.0, filtered_noise(0.34, rng, 0.30), gain=2.8)
        mix(buffer, 0.245, marimba(680.0, 0.09), gain=0.23)
    elif kind == "match":
        for start, note in zip((0.0, 0.105, 0.21), (72, 76, 79)):
            mix(buffer, start, marimba(midi(note), 0.55), gain=0.48)
    elif kind == "mismatch":
        for start, note in zip((0.0, 0.18), (67, 63)):
            mix(buffer, start, marimba(midi(note), 0.39), gain=0.55)
        mix(buffer, 0.0, sweep(210.0, 150.0, 0.52), gain=0.11)
    elif kind == "win":
        for start, note in zip((0.0, 0.13, 0.26, 0.39, 0.56), (72, 76, 79, 84, 88)):
            mix(buffer, start, marimba(midi(note), 1.35), gain=0.34)
        for note in (72, 76, 79):
            mix(buffer, 0.80, bell(midi(note), 1.25), gain=0.15)
    elif kind == "redeem":
        for start, note in zip((0.0, 0.15, 0.30, 0.47, 0.66, 0.88), (72, 76, 79, 84, 88, 91)):
            mix(buffer, start, bell(midi(note), 1.50), gain=0.32)
        mix(buffer, 0.92, pad(1.5, (72, 76, 79)), gain=0.13)
    elif kind == "putong_cast":
        mix(buffer, 0.0, sweep(330.0, 1320.0, 0.75), gain=0.52)
        mix(buffer, 0.43, bell(midi(81), 0.38), gain=0.30)
    elif kind == "putong_active":
        for start, note in zip((0.0, 0.18, 0.38), (81, 85, 88)):
            tone = bell(midi(note), 1.05)
            mix(buffer, start, tone, gain=0.40)
            mix(buffer, start + 0.19, tone, gain=0.08)
    elif kind == "douhaowei_cast":
        mix(buffer, 0.0, filtered_noise(0.70, rng, 0.22), gain=1.25)
        mix(buffer, 0.0, sweep(410.0, 820.0, 0.60), gain=0.26)
        mix(buffer, 0.42, pluck(midi(79), 0.32, rng), gain=0.60)
    elif kind == "douhaowei_active":
        for step in range(8):
            note = (74, 77, 81, 79, 76, 81, 84, 79)[step]
            mix(buffer, step * 0.105, pluck(midi(note), 0.42, rng), gain=0.29)
        mix(buffer, 0.92, bell(midi(86), 0.68), gain=0.32)
    elif kind == "tuanyizai_cast":
        mix(buffer, 0.0, filtered_noise(0.86, rng, 0.12), gain=2.2)
        mix(buffer, 0.08, sweep(280.0, 980.0, 0.73), gain=0.39)
        mix(buffer, 0.51, marimba(midi(79), 0.37), gain=0.25)
    elif kind == "tuanyizai_active":
        for start, note in zip((0.0, 0.22), (79, 86)):
            tone = bell(midi(note), 1.45)
            mix(buffer, start, tone, gain=0.48)
            mix(buffer, start + 0.31, tone, gain=0.10)
        mix(buffer, 0.36, pad(1.45, (67, 74, 79)), gain=0.12)
    else:
        raise ValueError(f"unknown synth: {kind}")
    return buffer


def run(command: list[str], *, input_bytes: bytes | None = None) -> subprocess.CompletedProcess:
    completed = subprocess.run(command, input=input_bytes, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if completed.returncode != 0:
        detail = completed.stderr.decode("utf-8", "replace")
        raise RuntimeError(f"command failed ({completed.returncode}): {' '.join(command)}\n{detail}")
    return completed


def pcm_bytes(buffer: array, loop: bool, target_peak: float) -> bytes:
    if not loop:
        fade = min(count_frames(0.012), len(buffer) // 2)
        for index in range(fade):
            factor = index / fade
            buffer[index] *= factor
            buffer[-1 - index] *= factor
    peak = max(abs(value) for value in buffer)
    if not math.isfinite(peak) or peak <= 0:
        raise ValueError("synthesized buffer is silent or non-finite")
    scale = target_peak / peak
    pcm = array("h", (round(max(-1.0, min(1.0, value * scale)) * 32767) for value in buffer))
    if sys.byteorder != "little":
        pcm.byteswap()
    return pcm.tobytes()


def encode_mp3(ffmpeg: str, asset: Asset, pcm: bytes) -> Path:
    destination = ROOT / f"{asset.id}.mp3"
    command = [
        ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-y",
        "-f", "s16le", "-ar", str(SAMPLE_RATE), "-ac", "1", "-i", "pipe:0",
        "-map_metadata", "-1", "-vn", "-c:a", "libmp3lame", "-b:a", "96k",
        "-ar", str(SAMPLE_RATE), "-ac", "1", "-threads", "1",
        "-fflags", "+bitexact", "-flags:a", "+bitexact", "-write_xing", "1",
        "-id3v2_version", "3", "-f", "mp3", str(destination),
    ]
    run(command, input_bytes=pcm)
    return destination


def measure(ffmpeg: str, ffprobe: str, path: Path) -> tuple[dict, dict]:
    probe = json.loads(run([
        ffprobe, "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=codec_name,sample_rate,channels:format=duration",
        "-of", "json", str(path),
    ]).stdout)["streams"][0]
    decoded = run([
        ffmpeg, "-hide_banner", "-nostdin", "-v", "error", "-i", str(path),
        "-map", "0:a:0", "-f", "s16le", "-acodec", "pcm_s16le",
        "-ar", str(SAMPLE_RATE), "-ac", "1", "pipe:1",
    ]).stdout
    if len(decoded) % 2 or not decoded:
        raise ValueError(f"invalid decoded PCM for {path.name}")
    levels = run([
        ffmpeg, "-hide_banner", "-nostdin", "-i", str(path), "-map", "0:a:0",
        "-af", "volumedetect", "-f", "null", "-",
    ]).stderr.decode("utf-8", "replace")
    mean = re.search(r"mean_volume:\s*(-?[0-9.]+) dB", levels)
    maximum = re.search(r"max_volume:\s*(-?[0-9.]+) dB", levels)
    if not mean or not maximum:
        raise ValueError(f"volumedetect gave no measurements for {path.name}:\n{levels}")
    decoded_frames = len(decoded) // 2
    metadata = {
        "codec": probe["codec_name"],
        "duration_seconds": decoded_frames / SAMPLE_RATE,
        "decoded_frames": decoded_frames,
        "sample_rate": int(probe["sample_rate"]),
        "channels": int(probe["channels"]),
    }
    evidence = {
        "tool": "ffmpeg",
        "filter": "volumedetect",
        "mean_volume_db": float(mean.group(1)),
        "max_volume_db": float(maximum.group(1)),
        "decoded_frames": decoded_frames,
    }
    return metadata, evidence


BUILDERS = {"morning": build_morning, "forest": build_forest, "starlit": build_starlit}


def main() -> None:
    ffmpeg = shutil.which("ffmpeg")
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        raise SystemExit("local ffmpeg and ffprobe are required; no downloads are attempted")
    entries = []
    for asset in ASSETS:
        rng = seeded(asset)
        builder = BUILDERS.get(asset.synth, build_sfx)
        buffer = builder(asset, rng)
        target_peak = {"morning": 0.48, "forest": 0.46, "starlit": 0.38}.get(asset.synth, 0.70)
        path = encode_mp3(ffmpeg, asset, pcm_bytes(buffer, asset.loop, target_peak))
        measured, evidence = measure(ffmpeg, ffprobe, path)
        if measured["sample_rate"] != SAMPLE_RATE or measured["channels"] != CHANNELS:
            raise ValueError(f"unexpected output format for {asset.id}: {measured}")
        entry = {
            "id": asset.id,
            "file": path.name,
            "group": asset.group,
            "name_zh": asset.name_zh,
            "style": asset.style,
            **measured,
            "bpm": asset.bpm,
            "loop": asset.loop,
            "ffmpeg": evidence,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        }
        entries.append(entry)
        print(f"{asset.id}: {entry['duration_seconds']:.6f}s, peak {evidence['max_volume_db']:.2f} dB, {entry['sha256'][:12]}")
    document = {
        "schema": "memory-match.audio-candidates.v1",
        "seed": MASTER_SEED,
        "generator": "generate.py",
        "generator_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "source_policy": "standard-library oscillators/noise only; no downloaded or third-party audio",
        "status": {
            "original_candidates": True,
            "professional_master": False,
            "final_score": False,
            "human_listening_approved": False,
        },
        "assets": entries,
    }
    (ROOT / "manifest.json").write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Generated {len(entries)} deterministic original audio candidates; no listening approval claimed.")


if __name__ == "__main__":
    main()


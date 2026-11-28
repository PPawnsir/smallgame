import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.dirname(fileURLToPath(import.meta.url));
const expected = [
  'bgm-floating-morning', 'bgm-forest-memory', 'bgm-starlit-echo',
  'ui-tap', 'card-flip', 'match', 'mismatch', 'win', 'redeem',
  'putong-cast', 'putong-active', 'douhaowei-cast', 'douhaowei-active',
  'tuanyizai-cast', 'tuanyizai-active',
];
const bgm = new Map([
  ['bgm-floating-morning', { name: '浮岛晨息', bpm: 80, style: '木琴' }],
  ['bgm-forest-memory', { name: '林间记忆', bpm: 96, style: '拨弦' }],
  ['bgm-starlit-echo', { name: '星夜回响', bpm: 60, style: '玻璃铃' }],
]);
const petNames = new Map([
  ['putong-cast', '蒲瞳·施放'], ['putong-active', '蒲瞳·生效'],
  ['douhaowei-cast', '逗号尾·施放'], ['douhaowei-active', '逗号尾·生效'],
  ['tuanyizai-cast', '团翼仔·施放'], ['tuanyizai-active', '团翼仔·生效'],
]);
const hashFile = (file) => createHash('sha256').update(readFileSync(path.join(root, file))).digest('hex');
const manifestBefore = readFileSync(path.join(root, 'manifest.json'), 'utf8');
const hashesBefore = new Map(expected.map((id) => [id, hashFile(`${id}.mp3`)]));
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const regenerated = spawnSync(python, ['generate.py'], {
  cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024, windowsHide: true,
});
const manifestText = readFileSync(path.join(root, 'manifest.json'), 'utf8');
const manifest = JSON.parse(manifestText);
const decodeCache = new Map();

function executable(command, args, encoding = null) {
  const result = spawnSync(command, args, {
    cwd: root, encoding, timeout: 60000, maxBuffer: 64 * 1024 * 1024, windowsHide: true,
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stderr?.toString()}`);
  return result;
}

function decode(entry) {
  if (decodeCache.has(entry.id)) return decodeCache.get(entry.id);
  const probeResult = executable('ffprobe', [
    '-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=codec_name,sample_rate,channels,duration:format=duration',
    '-of', 'json', entry.file,
  ], 'utf8');
  const probe = JSON.parse(probeResult.stdout);
  const result = executable('ffmpeg', [
    '-hide_banner', '-nostdin', '-i', entry.file, '-map', '0:a:0', '-af', 'volumedetect',
    '-f', 's16le', '-acodec', 'pcm_s16le', '-ar', '22050', '-ac', '1', 'pipe:1',
  ]);
  assert.ok(result.stdout.length > 0 && result.stdout.length % 2 === 0, `${entry.id}: invalid PCM byte count`);
  const samples = new Int16Array(result.stdout.buffer, result.stdout.byteOffset, result.stdout.length / 2);
  const levels = result.stderr.toString('utf8');
  const mean = /mean_volume:\s*(-?[0-9.]+) dB/.exec(levels);
  const maximum = /max_volume:\s*(-?[0-9.]+) dB/.exec(levels);
  assert.ok(mean && maximum, `${entry.id}: ffmpeg volumedetect evidence missing\n${levels}`);
  const decoded = { probe, samples, mean: Number(mean[1]), maximum: Number(maximum[1]) };
  decodeCache.set(entry.id, decoded);
  return decoded;
}

test('重新生成保持 manifest 与全部 15 个 MP3 的 SHA-256 逐字节确定', () => {
  assert.equal(regenerated.error, undefined, regenerated.error?.message);
  assert.equal(regenerated.status, 0, regenerated.stderr);
  assert.match(regenerated.stdout, /Generated 15 deterministic original audio candidates/);
  assert.equal(manifestText, manifestBefore, 'manifest must be byte-for-byte stable after regeneration');
  assert.equal(manifest.generator_sha256, hashFile('generate.py'));
  for (const entry of manifest.assets) {
    assert.equal(hashFile(entry.file), hashesBefore.get(entry.id), `${entry.id}: MP3 hash changed after regeneration`);
    assert.equal(entry.sha256, hashesBefore.get(entry.id), `${entry.id}: manifest hash changed after regeneration`);
  }
});

test('精确 15 个稳定 ID、文件名与三组数量，不多不少', () => {
  assert.equal(manifest.schema, 'memory-match.audio-candidates.v1');
  assert.equal(manifest.seed, 20261120);
  assert.equal(manifest.generator, 'generate.py');
  assert.ok(Array.isArray(manifest.assets));
  assert.equal(manifest.assets.length, 15);
  assert.deepEqual(manifest.assets.map((entry) => entry.id), expected);
  assert.equal(new Set(manifest.assets.map((entry) => entry.id)).size, 15);
  assert.deepEqual(readdirSync(root).filter((file) => file.endsWith('.mp3')).sort(), expected.map((id) => `${id}.mp3`).sort());
  for (const entry of manifest.assets) assert.equal(entry.file, `${entry.id}.mp3`);
  const counts = manifest.assets.reduce((groups, entry) => {
    (groups[entry.group] ||= []).push(entry);
    return groups;
  }, {});
  assert.equal(counts.bgm?.length, 3);
  assert.equal(counts['sfx-basic']?.length, 6);
  assert.equal(counts['sfx-pet']?.length, 6);
  assert.deepEqual(counts['sfx-pet'].map((entry) => entry.id), [...petNames.keys()]);
});

test('manifest 逐条字段、中文名、风格、BPM、时长、循环与实测峰值完整', () => {
  for (const entry of manifest.assets) {
    for (const field of [
      'id', 'file', 'group', 'name_zh', 'style', 'codec', 'duration_seconds',
      'decoded_frames', 'sample_rate', 'channels', 'bpm', 'loop', 'ffmpeg', 'sha256',
    ]) assert.ok(Object.hasOwn(entry, field), `${entry.id}: missing ${field}`);
    assert.match(entry.name_zh, /[\p{Script=Han}]/u, `${entry.id}: Chinese name required`);
    assert.ok(entry.style.length >= 4, `${entry.id}: style required`);
    assert.equal(entry.codec, 'mp3');
    assert.equal(entry.sample_rate, 22050);
    assert.equal(entry.channels, 1);
    assert.ok(Number.isInteger(entry.decoded_frames) && entry.decoded_frames > 0);
    assert.ok(Math.abs(entry.duration_seconds - entry.decoded_frames / entry.sample_rate) < 1e-12);
    assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    assert.equal(entry.ffmpeg.tool, 'ffmpeg');
    assert.equal(entry.ffmpeg.filter, 'volumedetect');
    assert.equal(entry.ffmpeg.decoded_frames, entry.decoded_frames);
    assert.ok(Number.isFinite(entry.ffmpeg.mean_volume_db) && entry.ffmpeg.mean_volume_db <= 0);
    assert.ok(Number.isFinite(entry.ffmpeg.max_volume_db) && entry.ffmpeg.max_volume_db <= 0);
    assert.ok(entry.ffmpeg.max_volume_db > -60, `${entry.id}: unexpectedly silent`);
    if (bgm.has(entry.id)) {
      const specification = bgm.get(entry.id);
      assert.equal(entry.group, 'bgm');
      assert.equal(entry.name_zh, specification.name);
      assert.match(entry.style, new RegExp(specification.style));
      assert.ok(entry.duration_seconds >= 20 && entry.duration_seconds <= 30, `${entry.id}: BGM duration outside 20–30s`);
      assert.equal(entry.bpm, specification.bpm);
      assert.equal(entry.loop, true);
    } else {
      assert.ok(entry.duration_seconds > 0 && entry.duration_seconds <= 3);
      assert.equal(entry.bpm, null, `${entry.id}: non-rhythmic SFX BPM must be null`);
      assert.equal(entry.loop, false);
      if (petNames.has(entry.id)) assert.equal(entry.name_zh, petNames.get(entry.id));
    }
  }
  assert.deepEqual(manifest.status, {
    original_candidates: true, professional_master: false, final_score: false, human_listening_approved: false,
  });
});

test('本地 ffprobe/ffmpeg 独立核对 15 条 MP3、完整 PCM 解码与 volumedetect 数值', () => {
  for (const entry of manifest.assets) {
    const { probe, samples, mean, maximum } = decode(entry);
    assert.equal(probe.streams.length, 1, `${entry.id}: expected exactly one audio stream`);
    const stream = probe.streams[0];
    assert.equal(stream.codec_name, 'mp3');
    assert.equal(Number(stream.sample_rate), entry.sample_rate);
    assert.equal(stream.channels, entry.channels);
    const probeDuration = Number(stream.duration ?? probe.format.duration);
    assert.ok(Number.isFinite(probeDuration));
    assert.ok(Math.abs(probeDuration - entry.duration_seconds) < 0.08,
      `${entry.id}: probe ${probeDuration}s vs decoded ${entry.duration_seconds}s`);
    assert.equal(samples.length, entry.decoded_frames, `${entry.id}: decoded frame count differs from manifest`);
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    assert.ok(peak > 500 && peak <= 32768, `${entry.id}: silent or invalid PCM peak ${peak}`);
    assert.ok(Math.abs(mean - entry.ffmpeg.mean_volume_db) <= 0.11,
      `${entry.id}: mean volume ${mean} vs manifest ${entry.ffmpeg.mean_volume_db}`);
    assert.ok(Math.abs(maximum - entry.ffmpeg.max_volume_db) <= 0.11,
      `${entry.id}: max volume ${maximum} vs manifest ${entry.ffmpeg.max_volume_db}`);
  }
});

test('3 条 BGM 首尾非静音、能量连续且循环边界无异常硬跳变', (t) => {
  for (const entry of manifest.assets.filter((item) => item.group === 'bgm')) {
    const { samples } = decode(entry);
    const width = Math.min(Math.round(entry.sample_rate * 0.08), Math.floor(samples.length / 4));
    const rms = (offset) => {
      let squares = 0;
      for (let index = offset; index < offset + width; index += 1) squares += samples[index] * samples[index];
      return Math.sqrt(squares / width);
    };
    const first = rms(0);
    const last = rms(samples.length - width);
    assert.ok(first > 100 && last > 100, `${entry.id}: loop boundary is silent`);
    const energyRatio = Math.max(first, last) / Math.min(first, last);
    assert.ok(energyRatio < 8, `${entry.id}: loop edge energy ratio ${energyRatio}`);
    const steps = new Array(samples.length - 1);
    for (let index = 1; index < samples.length; index += 1) steps[index - 1] = Math.abs(samples[index] - samples[index - 1]);
    steps.sort((left, right) => left - right);
    const p99 = steps[Math.floor(steps.length * 0.99)];
    const seam = Math.abs(samples[0] - samples[samples.length - 1]);
    const limit = Math.max(6000, p99 * 3);
    assert.ok(seam <= limit, `${entry.id}: loop seam ${seam} exceeds ${limit} (p99 step ${p99})`);
    t.diagnostic(`${entry.id}: edge RMS ${first.toFixed(1)}/${last.toFixed(1)}, seam ${seam}, p99 step ${p99}`);
  }
});

test('原创/依赖/非母带/非最终配乐/未人工听感验收边界可追溯', () => {
  const source = readFileSync(path.join(root, 'generate.py'), 'utf8');
  const notes = readFileSync(path.join(root, 'ORIGINALITY.md'), 'utf8');
  assert.match(source, /MASTER_SEED = 20261120/);
  assert.match(source, /shutil\.which\("ffmpeg"\)/);
  assert.match(source, /libmp3lame/);
  assert.doesNotMatch(source, /\b(?:requests|urllib|socket|urlopen)\b/);
  for (const phrase of ['原创候选', '非专业母带', '非最终配乐', '人工听感验收', '20261120', 'ffmpeg', '不访问网络']) {
    assert.ok(notes.includes(phrase), `ORIGINALITY.md missing boundary: ${phrase}`);
  }
  assert.match(notes, /不能把测试通过解释为[\s\S]*人工试听已经通过/);
  assert.equal(manifest.status.human_listening_approved, false);
});


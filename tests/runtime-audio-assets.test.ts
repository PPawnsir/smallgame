// @ts-expect-error -- node:crypto 仅在 Vitest 进程使用
import { createHash } from 'node:crypto';
// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUDIO_ASSETS,
  AUDIO_ASSET_IDS,
  AUDIO_MANIFEST_SCHEMA,
  AUDIO_SOURCE_MANIFEST,
  getAudioAsset,
  type AudioAssetId,
} from '../miniprogram/assets/audio/manifest';

const EXPECTED_IDS = [
  'bgm-floating-morning',
  'ui-tap',
  'card-flip',
  'match',
  'mismatch',
  'win',
  'redeem',
  'putong-cast',
  'putong-active',
  'douhaowei-cast',
  'douhaowei-active',
  'tuanyizai-cast',
  'tuanyizai-active',
] as const;

const EXPECTED_SHA256: Readonly<Record<AudioAssetId, string>> = {
  'bgm-floating-morning': '61e9cccb892e8b99b1e5b4ea3de4322bbfe760b979dd4f23f9c061a2cd43b708',
  'ui-tap': '6c7e0d3642eeeec30dc1ac622e7a7a8f1138310b7d0a4829536d3355316ecece',
  'card-flip': '3c5248ca1f82f83c09c4bc38ad33769130a7492cfc1215c6c369a68f4b1e94fb',
  match: '64d8c0d9fa779a36e4a0cbbba0e4f51db4fd5afc5ae89fe23db94801391aa324',
  mismatch: '51f19b6e9e5b4d744848969d7b34f46ee50f7a84a338256734adf7a721544571',
  win: '40421d1398c3f76bb4b111658044d34fdf0c90afb1b1f1148add5eb74548e3d2',
  redeem: '761ba264206dfde12162c44e37c51e69639b0940cf59957396b3055bf0882ad2',
  'putong-cast': 'bfd40064666e5e735a4748bc9fd7784ed8db5b20eec56b6ee7caf3cf94105ebe',
  'putong-active': 'e545c30ecd224840e34e1308895301db6834f2c5b0ea210930c6e17439876837',
  'douhaowei-cast': '92ba5fc07866c8cfc367276b8286c4c75465c982e94193035dab12af88b5a5b5',
  'douhaowei-active': '24b25d107e14ee4a6d4e9329cc2b7ddd1c634c714a0c237660f02002982deece',
  'tuanyizai-cast': '6779ad4c91bbd319eea0d64e1d7c48ca0ed3258a32d610152e37264739900f2d',
  'tuanyizai-active': 'cbc7d250185b1edb0019b637f11c5d5c2e6fc211b82a29b223ff37ea4d0d9b25',
};

interface AudioMetadata {
  readonly id: AudioAssetId;
  readonly file: string;
  readonly group: 'bgm' | 'sfx-basic' | 'sfx-pet';
  readonly duration_seconds: number;
  readonly decoded_frames: number;
  readonly sample_rate: number;
  readonly channels: number;
  readonly bpm: number | null;
  readonly loop: boolean;
  readonly sha256: string;
}

interface AudioManifest {
  readonly schema: string;
  readonly source_manifest: string;
  readonly source_schema: string;
  readonly source_generator_sha256: string;
  readonly generator_sha256?: string;
  readonly status: Record<string, boolean>;
  readonly assets: readonly AudioMetadata[];
}

const audioRoot = path.resolve('miniprogram/assets/audio');
const sourceRoot = path.resolve('design/skill-lab/audio');

function readJson(file: string): AudioManifest {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as AudioManifest;
}

function sha256(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex') as string;
}

const source = readJson(path.join(sourceRoot, 'manifest.json'));
const production = readJson(path.join(audioRoot, 'manifest.json'));

describe('生产音频精确集合与来源边界', () => {
  it('目录、JSON 与 TS 映射都只含选定 13 条，另外两首 BGM 零投放', () => {
    expect(EXPECTED_IDS).toHaveLength(13);
    expect(AUDIO_ASSET_IDS).toEqual(EXPECTED_IDS);
    expect(AUDIO_ASSETS.map((asset) => asset.id)).toEqual(EXPECTED_IDS);
    expect(production.assets.map((asset) => asset.id)).toEqual(EXPECTED_IDS);
    expect(new Set(production.assets.map((asset) => asset.id)).size).toBe(13);
    expect(fs.readdirSync(audioRoot).filter((file: string) => file.endsWith('.mp3')).sort()).toEqual(
      EXPECTED_IDS.map((id) => `${id}.mp3`).sort(),
    );
    expect(production.assets.filter((asset) => asset.group === 'bgm')).toHaveLength(1);
    expect(production.assets.filter((asset) => asset.group === 'sfx-basic')).toHaveLength(6);
    expect(production.assets.filter((asset) => asset.group === 'sfx-pet')).toHaveLength(6);
    expect(getAudioAsset('bgm-forest-memory')).toBeNull();
    expect(getAudioAsset('bgm-starlit-echo')).toBeNull();
    expect(fs.existsSync(path.join(audioRoot, 'bgm-forest-memory.mp3'))).toBe(false);
    expect(fs.existsSync(path.join(audioRoot, 'bgm-starlit-echo.mp3'))).toBe(false);
  });

  it('生产清单保留源引用和原创候选/非母带/未人工听感验收状态', () => {
    expect(production.schema).toBe(AUDIO_MANIFEST_SCHEMA);
    expect(production.source_manifest).toBe(AUDIO_SOURCE_MANIFEST);
    expect(production.source_manifest).toBe('design/skill-lab/audio/manifest.json');
    expect(production.source_schema).toBe('memory-match.audio-candidates.v1');
    expect(production.source_generator_sha256).toBe(source.generator_sha256);
    expect(production.status).toEqual({
      original_candidates: true,
      professional_master: false,
      final_score: false,
      human_listening_approved: false,
    });
    const notes = fs.readFileSync(path.join(audioRoot, 'ORIGINALITY.md'), 'utf8') as string;
    for (const phrase of ['原创候选', '非专业母带', '非最终配乐', '未人工听感验收', '13 条 MP3', '可解码不等于听感通过']) {
      expect(notes).toContain(phrase);
    }
    expect(notes).toContain('bgm-forest-memory');
    expect(notes).toContain('bgm-starlit-echo');
  });
});

describe('13 条生产音频逐条字节与元数据核对', () => {
  it('每条源/生产 MP3 都匹配锁定 SHA-256，元数据与源清单逐项一致', () => {
    for (const id of EXPECTED_IDS) {
      const sourceEntry = source.assets.find((asset) => asset.id === id);
      const productionEntry = production.assets.find((asset) => asset.id === id);
      expect(productionEntry, `${id}: production manifest entry`).toBeDefined();
      expect(sourceEntry, `${id}: source manifest entry`).toBeDefined();
      expect(productionEntry).toEqual(sourceEntry);
      expect(productionEntry?.file).toBe(`${id}.mp3`);
      expect(productionEntry?.sha256).toBe(EXPECTED_SHA256[id]);
      expect(sha256(path.join(sourceRoot, `${id}.mp3`)), `${id}: source SHA`).toBe(EXPECTED_SHA256[id]);
      expect(sha256(path.join(audioRoot, `${id}.mp3`)), `${id}: production SHA`).toBe(EXPECTED_SHA256[id]);
      expect(productionEntry?.sample_rate).toBe(22050);
      expect(productionEntry?.channels).toBe(1);
      expect(productionEntry?.duration_seconds).toBeCloseTo(
        (productionEntry?.decoded_frames ?? 0) / 22050,
        10,
      );
      const runtime = getAudioAsset(id);
      expect(runtime?.src).toBe(`/assets/audio/${id}.mp3`);
      expect(runtime?.group).toBe(productionEntry?.group);
      expect(runtime?.loop).toBe(productionEntry?.loop);
    }
  });
});

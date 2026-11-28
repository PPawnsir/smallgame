import {
  getAudioAsset,
  type AudioAssetId,
  type RuntimeAudioAsset,
} from '../assets/audio/manifest';
import type { PetId } from './pets';

/** 页面与组件只表达语义，不散写 MP3 文件或 petId → 文件映射。 */
export const BASIC_AUDIO_CUES = [
  'ui.tap',
  'card.flip',
  'card.match',
  'card.mismatch',
  'level.win',
  'pet.redeem',
] as const;
export const PET_AUDIO_CUES = ['pet.cast', 'pet.active'] as const;

export type BasicAudioCue = (typeof BASIC_AUDIO_CUES)[number];
export type PetAudioCue = (typeof PET_AUDIO_CUES)[number];
export type SemanticAudioCue = BasicAudioCue | PetAudioCue;
export type PetAudioPhase = 'cast' | 'active';

export const BASIC_AUDIO_CUE_ASSET_IDS: Readonly<Record<BasicAudioCue, AudioAssetId>> = {
  'ui.tap': 'ui-tap',
  'card.flip': 'card-flip',
  'card.match': 'match',
  'card.mismatch': 'mismatch',
  'level.win': 'win',
  'pet.redeem': 'redeem',
};

/** 三宠施放/生效音频唯一映射；新增宠物时只能在这里与生产清单同步扩展。 */
export const PET_AUDIO_ASSET_IDS: Readonly<
  Record<PetId, Readonly<Record<PetAudioPhase, AudioAssetId>>>
> = {
  'pu-tong': { cast: 'putong-cast', active: 'putong-active' },
  'dou-hao-wei': { cast: 'douhaowei-cast', active: 'douhaowei-active' },
  'tuan-yi-zai': { cast: 'tuanyizai-cast', active: 'tuanyizai-active' },
};

export function isPetAudioCue(cue: SemanticAudioCue): cue is PetAudioCue {
  return cue === 'pet.cast' || cue === 'pet.active';
}

/** 宠物 cue 必须显式携带当前 PetId；基础 cue 不读取也不接受宠物分支。 */
export function resolveAudioCue(
  cue: SemanticAudioCue,
  petId?: PetId,
): RuntimeAudioAsset | null {
  let assetId: AudioAssetId;
  if (isPetAudioCue(cue)) {
    if (petId === undefined) return null;
    const phases = PET_AUDIO_ASSET_IDS[petId] as
      | Readonly<Record<PetAudioPhase, AudioAssetId>>
      | undefined;
    if (phases === undefined) return null;
    assetId = phases[cue === 'pet.cast' ? 'cast' : 'active'];
  } else {
    assetId = BASIC_AUDIO_CUE_ASSET_IDS[cue];
  }
  return getAudioAsset(assetId);
}

export const AUDIO_SETTINGS_STORAGE_KEY = 'memory-match:audio:v1';
export const AUDIO_SETTINGS_VERSION = 1 as const;

export interface AudioChannelSettings {
  readonly enabled: boolean;
  readonly volume: number;
}

export interface AudioSettings {
  readonly version: typeof AUDIO_SETTINGS_VERSION;
  readonly music: AudioChannelSettings;
  readonly sfx: AudioChannelSettings;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  version: AUDIO_SETTINGS_VERSION,
  music: { enabled: true, volume: 0.45 },
  sfx: { enabled: true, volume: 0.8 },
};

function defaultSettings(): AudioSettings {
  return {
    version: AUDIO_SETTINGS_VERSION,
    music: { ...DEFAULT_AUDIO_SETTINGS.music },
    sfx: { ...DEFAULT_AUDIO_SETTINGS.sfx },
  };
}

function toRecord(value: unknown): Record<string, unknown> | null {
  let unwrapped = value;
  if (typeof unwrapped === 'string') {
    try {
      unwrapped = JSON.parse(unwrapped) as unknown;
    } catch {
      return null;
    }
  }
  return typeof unwrapped === 'object' && unwrapped !== null && !Array.isArray(unwrapped)
    ? (unwrapped as Record<string, unknown>)
    : null;
}

function channel(
  value: unknown,
  fallback: AudioChannelSettings,
): AudioChannelSettings {
  const record = toRecord(value);
  if (record === null) return { ...fallback };
  const enabled = typeof record.enabled === 'boolean' ? record.enabled : fallback.enabled;
  const volume =
    typeof record.volume === 'number' && Number.isFinite(record.volume)
      ? Math.min(1, Math.max(0, record.volume))
      : fallback.volume;
  return { enabled, volume };
}

/** 坏 JSON/显式其他版本回默认；合法频道独立保留，未知字段被丢弃。 */
export function parseAudioSettings(value: unknown): AudioSettings {
  const record = toRecord(value);
  if (
    record === null ||
    (record.version !== undefined && record.version !== AUDIO_SETTINGS_VERSION)
  ) {
    return defaultSettings();
  }
  return {
    version: AUDIO_SETTINGS_VERSION,
    music: channel(record.music, DEFAULT_AUDIO_SETTINGS.music),
    sfx: channel(record.sfx, DEFAULT_AUDIO_SETTINGS.sfx),
  };
}

export function serializeAudioSettings(value: unknown): string {
  return JSON.stringify(parseAudioSettings(value));
}

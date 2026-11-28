// 生产音频唯一运行映射：精确 13 条；完整源元数据与 SHA-256 见同目录 manifest.json。
// 源清单：design/skill-lab/audio/manifest.json（15 条候选中选定 13 条）。

export const AUDIO_MANIFEST_SCHEMA = 'memory-match.audio-runtime.v1' as const;
export const AUDIO_SOURCE_MANIFEST = 'design/skill-lab/audio/manifest.json';

export const AUDIO_ASSET_IDS = [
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

export type AudioAssetId = (typeof AUDIO_ASSET_IDS)[number];
export type AudioAssetGroup = 'bgm' | 'sfx-basic' | 'sfx-pet';

export interface RuntimeAudioAsset {
  readonly id: AudioAssetId;
  readonly src: string;
  readonly group: AudioAssetGroup;
  readonly loop: boolean;
}

/** 小程序包内绝对路径；另外两首候选 BGM 不在生产清单。 */
export const AUDIO_ASSETS: readonly RuntimeAudioAsset[] = [
  { id: 'bgm-floating-morning', src: '/assets/audio/bgm-floating-morning.mp3', group: 'bgm', loop: true },
  { id: 'ui-tap', src: '/assets/audio/ui-tap.mp3', group: 'sfx-basic', loop: false },
  { id: 'card-flip', src: '/assets/audio/card-flip.mp3', group: 'sfx-basic', loop: false },
  { id: 'match', src: '/assets/audio/match.mp3', group: 'sfx-basic', loop: false },
  { id: 'mismatch', src: '/assets/audio/mismatch.mp3', group: 'sfx-basic', loop: false },
  { id: 'win', src: '/assets/audio/win.mp3', group: 'sfx-basic', loop: false },
  { id: 'redeem', src: '/assets/audio/redeem.mp3', group: 'sfx-basic', loop: false },
  { id: 'putong-cast', src: '/assets/audio/putong-cast.mp3', group: 'sfx-pet', loop: false },
  { id: 'putong-active', src: '/assets/audio/putong-active.mp3', group: 'sfx-pet', loop: false },
  { id: 'douhaowei-cast', src: '/assets/audio/douhaowei-cast.mp3', group: 'sfx-pet', loop: false },
  { id: 'douhaowei-active', src: '/assets/audio/douhaowei-active.mp3', group: 'sfx-pet', loop: false },
  { id: 'tuanyizai-cast', src: '/assets/audio/tuanyizai-cast.mp3', group: 'sfx-pet', loop: false },
  { id: 'tuanyizai-active', src: '/assets/audio/tuanyizai-active.mp3', group: 'sfx-pet', loop: false },
];

export const BACKGROUND_MUSIC_ASSET_ID: AudioAssetId = 'bgm-floating-morning';

export function getAudioAsset(id: string): RuntimeAudioAsset | null {
  return AUDIO_ASSETS.find((asset) => asset.id === id) ?? null;
}

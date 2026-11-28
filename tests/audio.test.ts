// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AUDIO_SETTINGS_STORAGE_KEY,
  BASIC_AUDIO_CUE_ASSET_IDS,
  DEFAULT_AUDIO_SETTINGS,
  PET_AUDIO_ASSET_IDS,
  parseAudioSettings,
  resolveAudioCue,
  serializeAudioSettings,
} from '../miniprogram/utils/audio';
import { WechatAudio, type WechatAudioOptions } from '../miniprogram/utils/wechat-audio';

class MockInnerAudioContext {
  autoplay = false;
  obeyMuteSwitch = false;
  loop = false;
  src = '';
  volume = 1;
  paused = true;
  playCalls = 0;
  pauseCalls = 0;
  stopCalls = 0;
  destroyCalls = 0;
  readonly endedListeners = new Set<() => void>();
  readonly stopListeners = new Set<() => void>();
  readonly errorListeners = new Set<() => void>();

  play(): void {
    this.playCalls += 1;
    this.paused = false;
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }

  stop(): void {
    this.stopCalls += 1;
    this.paused = true;
  }

  destroy(): void {
    this.destroyCalls += 1;
  }

  onEnded(listener: () => void): void { this.endedListeners.add(listener); }
  offEnded(listener: () => void): void { this.endedListeners.delete(listener); }
  onStop(listener: () => void): void { this.stopListeners.add(listener); }
  offStop(listener: () => void): void { this.stopListeners.delete(listener); }
  onError(listener: () => void): void { this.errorListeners.add(listener); }
  offError(listener: () => void): void { this.errorListeners.delete(listener); }

  emitEnded(): void {
    for (const listener of [...this.endedListeners]) listener();
  }

  emitError(): void {
    for (const listener of [...this.errorListeners]) listener();
  }
}

interface MockHost {
  readonly contexts: MockInnerAudioContext[];
  readonly storage: Record<string, unknown>;
  readonly audioOptions: Array<{ obeyMuteSwitch: boolean; mixWithOther: boolean }>;
}

const scope = globalThis as Record<string, unknown>;
let originalWx: unknown;
let host: MockHost;
let nowValue: number;

function installWx(seedStorage: Record<string, unknown> = {}): void {
  const contexts: MockInnerAudioContext[] = [];
  const audioOptions: Array<{ obeyMuteSwitch: boolean; mixWithOther: boolean }> = [];
  const storage = { ...seedStorage };
  scope.wx = {
    createInnerAudioContext: (): MockInnerAudioContext => {
      const context = new MockInnerAudioContext();
      contexts.push(context);
      return context;
    },
    getStorageSync: (key: string): unknown => storage[key] ?? '',
    setStorageSync: (key: string, value: unknown): void => { storage[key] = value; },
    setInnerAudioOption: (options: { obeyMuteSwitch: boolean; mixWithOther: boolean }): void => {
      audioOptions.push(options);
    },
  };
  host = { contexts, storage, audioOptions };
}

function createAudio(options: Partial<WechatAudioOptions> = {}): WechatAudio {
  return new WechatAudio({ now: () => nowValue, ...options });
}

function bgmContext(): MockInnerAudioContext {
  const context = host.contexts.find((item) => item.loop);
  expect(context).toBeDefined();
  return context as MockInnerAudioContext;
}

function sfxContexts(): MockInnerAudioContext[] {
  return host.contexts.filter((item) => !item.loop);
}

beforeEach(() => {
  originalWx = scope.wx;
  nowValue = 1000;
  installWx();
});

afterEach(() => {
  if (originalWx === undefined) delete scope.wx;
  else scope.wx = originalWx;
});

describe('纯语义 cue 与独立设置解析', () => {
  it('基础 cue 与三宠 cast/active 只经集中映射解析到生产资产', () => {
    expect(BASIC_AUDIO_CUE_ASSET_IDS).toEqual({
      'ui.tap': 'ui-tap',
      'card.flip': 'card-flip',
      'card.match': 'match',
      'card.mismatch': 'mismatch',
      'level.win': 'win',
      'pet.redeem': 'redeem',
    });
    expect(PET_AUDIO_ASSET_IDS).toEqual({
      'pu-tong': { cast: 'putong-cast', active: 'putong-active' },
      'dou-hao-wei': { cast: 'douhaowei-cast', active: 'douhaowei-active' },
      'tuan-yi-zai': { cast: 'tuanyizai-cast', active: 'tuanyizai-active' },
    });
    expect(resolveAudioCue('card.flip')?.src).toBe('/assets/audio/card-flip.mp3');
    expect(resolveAudioCue('pet.cast', 'pu-tong')?.id).toBe('putong-cast');
    expect(resolveAudioCue('pet.active', 'dou-hao-wei')?.id).toBe('douhaowei-active');
    expect(resolveAudioCue('pet.active', 'tuan-yi-zai')?.id).toBe('tuanyizai-active');
    expect(resolveAudioCue('pet.cast')).toBeNull();
  });

  it('坏存档安全回默认，音乐与音效字段独立清洗并规范化序列化', () => {
    expect(parseAudioSettings('{bad json')).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(parseAudioSettings({ version: 99, music: { enabled: false } })).toEqual(
      DEFAULT_AUDIO_SETTINGS,
    );
    const parsed = parseAudioSettings({
      version: 1,
      music: { enabled: false, volume: 0.25 },
      sfx: { enabled: true, volume: 4 },
      ignored: 'value',
    });
    expect(parsed.music).toEqual({ enabled: false, volume: 0.25 });
    expect(parsed.sfx).toEqual({ enabled: true, volume: 1 });
    expect(parseAudioSettings({ music: { volume: -2 }, sfx: { enabled: false } })).toEqual({
      version: 1,
      music: { enabled: true, volume: 0 },
      sfx: { enabled: false, volume: 0.8 },
    });
    expect(JSON.parse(serializeAudioSettings(parsed))).toEqual(parsed);
    expect(JSON.parse(serializeAudioSettings(parsed)).ignored).toBeUndefined();
    expect(AUDIO_SETTINGS_STORAGE_KEY).toBe('memory-match:audio:v1');
  });
});

describe('微信首次手势、BGM 与 SFX 实例控制', () => {
  it('手势前零实例且不补播，首次手势只建一个 loop BGM，重复解锁不增实例', () => {
    const audio = createAudio();
    expect(host.contexts).toHaveLength(0);
    expect(audio.playCue('ui.tap')).toBe(false);
    expect(audio.startMusic()).toBe(false);
    expect(host.contexts).toHaveLength(0);
    expect(audio.unlockFromUserGesture()).toBe(true);
    expect(host.contexts).toHaveLength(1);
    const bgm = bgmContext();
    expect(bgm.src).toBe('/assets/audio/bgm-floating-morning.mp3');
    expect(bgm.loop).toBe(true);
    expect(bgm.autoplay).toBe(false);
    expect(bgm.obeyMuteSwitch).toBe(true);
    expect(bgm.volume).toBe(0.45);
    expect(bgm.playCalls).toBe(1);
    expect(audio.unlockFromUserGesture()).toBe(true);
    expect(host.contexts).toHaveLength(1);
    expect(bgm.playCalls).toBe(1);
    expect(host.audioOptions).toEqual([
      { obeyMuteSwitch: true, mixWithOther: true },
      { obeyMuteSwitch: true, mixWithOther: true },
    ]);
    expect(audio.playCue('ui.tap')).toBe(true);
    expect(host.contexts).toHaveLength(2);
    expect(sfxContexts()[0].loop).toBe(false);
    expect(sfxContexts()[0].obeyMuteSwitch).toBe(true);
  });

  it('同 cue 活跃期与时间窗去重，结束后复用原实例', () => {
    const audio = createAudio({ sameCueDedupMs: 90 });
    audio.unlockFromUserGesture();
    expect(audio.playCue('card.flip')).toBe(true);
    expect(audio.playCue('card.flip')).toBe(false);
    expect(sfxContexts()).toHaveLength(1);
    nowValue = 1010;
    expect(audio.playCue('card.flip')).toBe(false);
    const sfx = sfxContexts()[0];
    expect(sfx.playCalls).toBe(1);
    sfx.emitEnded();
    nowValue = 1050;
    expect(audio.playCue('card.flip')).toBe(false);
    nowValue = 1091;
    expect(audio.playCue('card.flip')).toBe(true);
    expect(sfxContexts()).toHaveLength(1);
    expect(sfx.playCalls).toBe(2);
  });

  it('SFX 池实例总数有界，满载回收最旧实例且 error 后仍可复用', () => {
    const audio = createAudio({ maxConcurrentSfx: 2, sameCueDedupMs: 0 });
    audio.unlockFromUserGesture();
    expect(audio.playCue('ui.tap')).toBe(true);
    nowValue += 1;
    expect(audio.playCue('card.flip')).toBe(true);
    nowValue += 1;
    expect(audio.playCue('card.match')).toBe(true);
    expect(host.contexts).toHaveLength(3);
    expect(sfxContexts()).toHaveLength(2);
    expect(sfxContexts()[0].stopCalls).toBe(1);
    expect(sfxContexts().map((context) => context.src)).toEqual([
      '/assets/audio/match.mp3',
      '/assets/audio/card-flip.mp3',
    ]);
    sfxContexts()[1].emitError();
    nowValue += 1;
    expect(audio.playCue('card.mismatch')).toBe(true);
    expect(host.contexts).toHaveLength(3);
    expect(sfxContexts()[1].src).toBe('/assets/audio/mismatch.mp3');
  });

  it('音乐/音效开关与音量互不影响，设置持久化并可重新读取', () => {
    installWx({
      [AUDIO_SETTINGS_STORAGE_KEY]: JSON.stringify({
        version: 1,
        music: { enabled: true, volume: 0.2 },
        sfx: { enabled: true, volume: 0.3 },
      }),
    });
    const audio = createAudio();
    expect(audio.getSettings().music.volume).toBe(0.2);
    expect(audio.getSettings().sfx.volume).toBe(0.3);
    audio.unlockFromUserGesture();
    audio.playCue('ui.tap');
    const bgm = bgmContext();
    const sfx = sfxContexts()[0];
    audio.setMusicVolume(0.6);
    expect(bgm.volume).toBe(0.6);
    expect(sfx.volume).toBe(0.3);
    audio.setSfxVolume(0.55);
    expect(sfx.volume).toBe(0.55);
    expect(bgm.volume).toBe(0.6);
    audio.setSfxEnabled(false);
    expect(sfx.stopCalls).toBe(1);
    expect(audio.playCue('card.flip')).toBe(false);
    expect(bgm.pauseCalls).toBe(0);
    audio.setMusicEnabled(false);
    expect(bgm.pauseCalls).toBe(1);
    audio.setMusicEnabled(true);
    expect(bgm.playCalls).toBe(2);
    const stored = host.storage[AUDIO_SETTINGS_STORAGE_KEY];
    expect(typeof stored).toBe('string');
    expect(JSON.parse(stored as string)).toEqual({
      version: 1,
      music: { enabled: true, volume: 0.6 },
      sfx: { enabled: false, volume: 0.55 },
    });
    const restored = createAudio();
    expect(restored.getSettings()).toEqual(JSON.parse(stored as string));
    restored.unlockFromUserGesture();
    expect(restored.playCue('level.win')).toBe(false);
  });

  it('pause/resume/stop/destroy 覆盖 BGM 与 SFX，销毁幂等并清空监听', () => {
    const audio = createAudio();
    audio.unlockFromUserGesture();
    audio.playCue('ui.tap');
    const bgm = bgmContext();
    const sfx = sfxContexts()[0];
    audio.pause();
    expect(bgm.pauseCalls).toBe(1);
    expect(sfx.pauseCalls).toBe(1);
    expect(audio.playCue('card.flip')).toBe(false);
    expect(audio.resume()).toBe(true);
    expect(bgm.playCalls).toBe(2);
    expect(sfx.playCalls).toBe(2);
    expect(audio.resume()).toBe(false);
    audio.stop();
    expect(bgm.stopCalls).toBe(1);
    expect(sfx.stopCalls).toBe(1);
    expect(audio.startMusic()).toBe(true);
    expect(bgm.playCalls).toBe(3);
    expect(audio.playCue('card.flip')).toBe(true);
    audio.destroy();
    expect(host.contexts).toHaveLength(2);
    for (const context of host.contexts) {
      expect(context.destroyCalls).toBe(1);
      expect(context.endedListeners.size).toBe(0);
      expect(context.stopListeners.size).toBe(0);
      expect(context.errorListeners.size).toBe(0);
    }
    audio.destroy();
    audio.stop();
    audio.pause();
    for (const context of host.contexts) expect(context.destroyCalls).toBe(1);
    expect(audio.playCue('level.win')).toBe(false);
    expect(audio.startMusic()).toBe(false);
    expect(audio.unlockFromUserGesture()).toBe(false);
    expect(audio.resume()).toBe(false);
  });
});

describe('音频生产边界静态约束', () => {
  it('只有 wechat-audio.ts 创建微信音频实例，game.json 不声明后台播放', () => {
    const root = path.resolve('miniprogram');
    const walk = (directory: string): string[] =>
      fs.readdirSync(directory, { withFileTypes: true }).flatMap(
        (entry: { name: string; isDirectory(): boolean }): string[] => {
          const fullPath = path.join(directory, entry.name);
          if (entry.isDirectory()) return walk(fullPath);
          return entry.name.endsWith('.ts') ? [fullPath] : [];
        },
      ) as string[];
    const files = walk(root);
    const audioCreators = files.filter((file: string) =>
      (fs.readFileSync(file, 'utf8') as string).includes('createInnerAudioContext'),
    );
    expect(audioCreators.map((file: string) => path.relative(root, file).replace(/\\/g, '/'))).toEqual([
      'utils/wechat-audio.ts',
    ]);
    const presentationFiles = files.filter((file: string) => {
      const relative = path.relative(root, file).replace(/\\/g, '/');
      return relative.startsWith('pages/') || relative.startsWith('components/');
    });
    for (const file of presentationFiles) {
      const source = fs.readFileSync(file, 'utf8') as string;
      expect(source).not.toContain('createInnerAudioContext');
      expect(source).not.toContain('PET_AUDIO_ASSET_IDS');
      expect(source).not.toMatch(/['"][^'"]+\.mp3['"]/);
    }
    const gameConfig = JSON.parse(fs.readFileSync(path.join(root, 'game.json'), 'utf8')) as Record<string, unknown>;
    expect(gameConfig.requiredBackgroundModes).toBeUndefined();
    const adapter = fs.readFileSync(path.join(root, 'utils/wechat-audio.ts'), 'utf8') as string;
    expect(adapter).not.toContain('getBackgroundAudioManager');
    expect(adapter).toContain('obeyMuteSwitch: true');
    expect(adapter).toContain('unlockFromUserGesture');
  });
});


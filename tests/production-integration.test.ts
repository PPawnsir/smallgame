// 生产集成总验收（跨切片回归）：Canvas/GameController 总装后的资产、语义音频与运行边界。
// 原生 Page/WXML 已退役；共享 VM/Renderer 与控制器行为继续由对应专项测试覆盖。
// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PET_IMAGE_MAP,
  PUTONG_LEAF_GAZE_SEQUENCE,
  PUTONG_LEAF_SCAN_SEQUENCE,
  PUTONG_MOTION_IMAGE_MAP,
} from '../miniprogram/assets/manifest';
import {
  AUDIO_ASSET_IDS,
  BACKGROUND_MUSIC_ASSET_ID,
  getAudioAsset,
} from '../miniprogram/assets/audio/manifest';
import {
  AUDIO_SETTINGS_STORAGE_KEY,
  BASIC_AUDIO_CUES,
  BASIC_AUDIO_CUE_ASSET_IDS,
  DEFAULT_AUDIO_SETTINGS,
  PET_AUDIO_ASSET_IDS,
  PET_AUDIO_CUES,
  resolveAudioCue,
} from '../miniprogram/utils/audio';
import { PET_CATALOG, type PetId } from '../miniprogram/utils/pets';
import { SKILL_PRESENTATION_REGISTRY } from '../miniprogram/components/shared/skill-presentation';
import { PUTONG_CANVAS_IMAGE_SOURCES } from '../miniprogram/components/canvas-stage/putong-renderer';

const root = path.resolve('miniprogram');
function readMiniprogramFile(relativePath: string): string {
  return fs.readFileSync(path.join(root, relativePath), 'utf8') as string;
}
const controllerSource = readMiniprogramFile('game/game-controller.ts');
const roundSource = readMiniprogramFile('game/round-controller.ts');
const sessionSource = readMiniprogramFile('game/canvas-session.ts');
const skillRendererSource = readMiniprogramFile('components/canvas-stage/skill-renderer.ts');
const mainSource = readMiniprogramFile('game/main.ts');

function walk(directory: string, extensions: readonly string[]): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full, extensions));
    else if (extensions.includes(path.extname(entry.name))) files.push(full);
  }
  return files;
}
function stripComments(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
}
interface PngFacts { readonly bytes: Uint8Array; readonly width: number; readonly height: number }
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function readPng(runtimePath: string): PngFacts {
  const file = path.join(root, runtimePath);
  expect(fs.existsSync(file), `${runtimePath}: 文件存在`).toBe(true);
  const bytes = new Uint8Array(fs.readFileSync(file));
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    expect(bytes[index], `${runtimePath}: PNG 签名第 ${index} 字节`).toBe(PNG_SIGNATURE[index]);
  }
  const width = ((bytes[16]! << 24) | (bytes[17]! << 16) | (bytes[18]! << 8) | bytes[19]!) >>> 0;
  const height = ((bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]!) >>> 0;
  return { bytes, width, height };
}

describe('跨切片：演出 token → 共享 VM/Canvas Renderer → 本地 PNG', () => {
  it('三宠注册 token 均由统一会话交给共享 VM，SkillRenderer 分派三类真实 effect', () => {
    expect(sessionSource).toContain('buildCompanionGuide(input.game, input.layout, input.petMeta, input.phase)');
    expect(sessionSource).toContain('buildMemoryBoard(input.game, input.layout, input.phase)');
    for (const pet of PET_CATALOG) {
      const definition = SKILL_PRESENTATION_REGISTRY[pet.id];
      expect(definition, `${pet.id}: 演出注册`).toBeDefined();
      expect(definition.petMotion).not.toBe('');
      expect(definition.boardTheme).not.toBe('');
      expect(definition.staticFallback.petMotion).not.toBe('');
      expect(definition.staticFallback.boardTheme).not.toBe('');
    }
    for (const [kind, renderer] of [
      ['candidates', 'renderPutongSkill'],
      ['direction', 'renderDirectionSkill'],
      ['reveal', 'renderWingSkill'],
    ] as const) {
      expect(skillRendererSource).toContain(`case '${kind}':`);
      expect(skillRendererSource).toContain(renderer);
    }
  });

  it('蒲瞳七张分镜全部为真实包内 PNG，序列与 Canvas 预加载源逐项一致', () => {
    expect(PUTONG_LEAF_GAZE_SEQUENCE).toEqual([
      PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-1'],
      PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-2'],
      PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-3'],
    ]);
    expect(PUTONG_LEAF_SCAN_SEQUENCE).toEqual([
      PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-1'],
      PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-2'],
      PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-3'],
      PUTONG_MOTION_IMAGE_MAP['leaf-print'],
    ]);
    const expected = [...PUTONG_LEAF_GAZE_SEQUENCE, ...PUTONG_LEAF_SCAN_SEQUENCE];
    expect(new Set(expected).size).toBe(7);
    expect([...PUTONG_CANVAS_IMAGE_SOURCES].sort()).toEqual([...expected].sort());
    for (const runtimePath of expected) {
      const png = readPng(runtimePath);
      expect(png.width, `${runtimePath}: 宽`).toBeGreaterThan(0);
      expect(png.height, `${runtimePath}: 高`).toBeGreaterThan(0);
      expect(runtimePath.startsWith('/assets/motion/putong/')).toBe(true);
    }
  });

  it('三宠 PNG 与 Canvas 图片源都指向真实存在的包内 PNG，零外部路径', () => {
    for (const [petId, runtimePath] of Object.entries(PET_IMAGE_MAP)) {
      const png = readPng(runtimePath);
      expect(png.width, `${petId} PNG 宽`).toBeGreaterThan(0);
      expect(png.height, `${petId} PNG 高`).toBeGreaterThan(0);
    }
    for (const runtimePath of PUTONG_CANVAS_IMAGE_SOURCES) {
      expect(runtimePath.startsWith('/assets/')).toBe(true);
      expect(runtimePath).not.toMatch(/^https?:/);
      expect(readPng(runtimePath).width).toBeGreaterThan(0);
    }
  });
});

describe('跨切片：13 条生产资产 → 语义 cue → GameController/RoundController', () => {
  const reachableAssets = new Set<string>([BACKGROUND_MUSIC_ASSET_ID]);
  for (const cue of BASIC_AUDIO_CUES) reachableAssets.add(BASIC_AUDIO_CUE_ASSET_IDS[cue]);
  for (const pet of PET_CATALOG) {
    reachableAssets.add(PET_AUDIO_ASSET_IDS[pet.id].cast);
    reachableAssets.add(PET_AUDIO_ASSET_IDS[pet.id].active);
  }

  it('13 条资产恰好经 1 条 BGM + 6 基础 cue + 6 宠物 cue 全覆盖', () => {
    expect(AUDIO_ASSET_IDS).toHaveLength(13);
    expect([...reachableAssets].sort()).toEqual([...AUDIO_ASSET_IDS].sort());
    for (const cue of BASIC_AUDIO_CUES) {
      const asset = resolveAudioCue(cue);
      expect(asset?.id).toBe(BASIC_AUDIO_CUE_ASSET_IDS[cue]);
      expect(asset?.src).toBe(`/assets/audio/${BASIC_AUDIO_CUE_ASSET_IDS[cue]}.mp3`);
      expect(asset?.loop).toBe(false);
    }
    for (const pet of PET_CATALOG) {
      expect(resolveAudioCue('pet.cast', pet.id)?.id).toBe(PET_AUDIO_ASSET_IDS[pet.id].cast);
      expect(resolveAudioCue('pet.active', pet.id)?.id).toBe(PET_AUDIO_ASSET_IDS[pet.id].active);
    }
    expect(resolveAudioCue('pet.cast')).toBeNull();
    expect(resolveAudioCue('pet.active')).toBeNull();
    expect(resolveAudioCue('pet.cast', 'not-a-pet' as PetId)).toBeNull();
    expect(BACKGROUND_MUSIC_ASSET_ID).toBe('bgm-floating-morning');
    expect(getAudioAsset(BACKGROUND_MUSIC_ASSET_ID)?.loop).toBe(true);
  });

  it('真实 RoundEvent 差分驱动基础 cue，胜利与营地兑换只发一次', () => {
    for (const eventType of ['card.flip', 'card.match', 'card.mismatch']) {
      expect(roundSource).toContain(`type: '${eventType}'`);
    }
    expect(roundSource).toContain('const matched =');
    expect(roundSource).toContain('const mismatched =');
    expect(controllerSource).toContain("this.playCue('level.win')");
    expect(controllerSource).toContain("this.playCue('pet.redeem')");
    expect(controllerSource).toContain("if (events.some((event) => event.type === 'level.won')) this.settleWin()");
    expect(controllerSource).toContain('this.playCue(event.type)');
  });

  it('宠物 cue 挂在 casting/active 相位与注册表时长，后台补相位不可发声', () => {
    expect(roundSource).toContain("this.emit([{ type: 'pet.cast', petId }])");
    expect(roundSource).toContain("this.emit([{ type: 'pet.active', petId: this.skillPetId, audible }])");
    expect(roundSource).toContain("this.skillPhase = 'casting'");
    expect(roundSource).toContain("this.skillPhase = 'active'");
    expect(roundSource).toContain('presentation.castingDurationMs');
    expect(roundSource).toContain('presentation.resolveAfterMs');
    expect(roundSource).toContain('this.game = resolvePetSkill(this.game)');
    expect(controllerSource).toContain("if (event.type === 'pet.active' && !event.audible) continue");
    expect(controllerSource).toContain('this.playCue(event.type, event.petId)');
  });

  it('控制器全部字面 cue 都在语义集合内，无私有/未知 cue', () => {
    const allowed = new Set<string>([...BASIC_AUDIO_CUES, ...PET_AUDIO_CUES]);
    const called: string[] = [];
    for (const match of controllerSource.matchAll(/this\.playCue\('([^']+)'/g)) called.push(match[1]!);
    expect(called.length).toBeGreaterThanOrEqual(3);
    for (const cue of called) expect(allowed.has(cue), `${cue}: 非法 cue`).toBe(true);
    for (const eventCue of ['card.flip', 'card.match', 'card.mismatch', 'pet.cast', 'pet.active']) {
      expect(allowed.has(eventCue)).toBe(true);
    }
  });

  it('音频入口唯一：InnerAudioContext 只在 wechat-audio.ts，设置键由适配器独占', () => {
    for (const file of walk(root, ['.ts'])) {
      const source = fs.readFileSync(file, 'utf8') as string;
      const mentionsInnerAudio = source.includes('createInnerAudioContext');
      const isAdapter = path.relative(root, file).replace(/\\/g, '/') === 'utils/wechat-audio.ts';
      if (mentionsInnerAudio) expect(isAdapter, `${file}: 非唯一音频入口`).toBe(true);
    }
    expect(controllerSource).not.toContain('createInnerAudioContext');
    expect(mainSource).toContain('unlockAudio');
    expect(AUDIO_SETTINGS_STORAGE_KEY).toBe('memory-match:audio:v1');
    expect(controllerSource).not.toContain('memory-match:audio:v1');
    expect(DEFAULT_AUDIO_SETTINGS).toEqual({
      version: 1,
      music: { enabled: true, volume: 0.45 },
      sfx: { enabled: true, volume: 0.8 },
    });
  });

  it('生命周期：销毁、前后台暂停恢复、绝对时钟 reconciliation 与隐藏守卫', () => {
    expect(controllerSource).toContain('this.audio?.destroy?.()');
    expect(controllerSource).toContain('this.audio?.pause?.()');
    expect(controllerSource).toContain('this.audio?.startMusic?.()');
    expect(controllerSource).toContain('this.audio?.resume?.()');
    expect(controllerSource).toContain('resetAudioForEpoch');
    expect(controllerSource).toContain('this.round.reconcile()');
    expect(controllerSource).toContain('this.hidden || this.destroyed');
    expect(roundSource).toContain('runEpoch !== this.epoch || this.destroyed || this.hidden');
  });
});

describe('跨切片：未选 BGM 与 design/ 运行引用边界', () => {
  it('两首未选 BGM 在生产代码与配置零出现、文件零投放', () => {
    for (const file of walk(root, ['.ts', '.wxml', '.wxss', '.json'])) {
      const source = fs.readFileSync(file, 'utf8') as string;
      const relative = path.relative(root, file).replace(/\\/g, '/');
      for (const rejected of ['bgm-forest-memory', 'bgm-starlit-echo']) {
        expect(source.includes(rejected), `${relative}: 不得出现 ${rejected}`).toBe(false);
      }
    }
    expect(fs.existsSync(path.join(root, 'assets/audio/bgm-forest-memory.mp3'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'assets/audio/bgm-starlit-echo.mp3'))).toBe(false);
  });

  it('生产运行代码零 design/ 路径引用：仅音频清单保留溯源常量', () => {
    for (const file of walk(root, ['.wxml', '.wxss', '.json'])) {
      const source = stripComments(fs.readFileSync(file, 'utf8') as string);
      const relative = path.relative(root, file).replace(/\\/g, '/');
      if (!source.includes('design/')) continue;
      expect(relative).toBe('assets/audio/manifest.json');
      expect(source).toContain('"source_manifest": "design/skill-lab/audio/manifest.json"');
      expect(source.split('design/').length - 1).toBe(1);
    }
    for (const file of walk(root, ['.ts'])) {
      const code = stripComments(fs.readFileSync(file, 'utf8') as string);
      const relative = path.relative(root, file).replace(/\\/g, '/');
      if (!code.includes('design/')) continue;
      expect(relative).toBe('assets/audio/manifest.ts');
      expect(code).toContain("export const AUDIO_SOURCE_MANIFEST = 'design/skill-lab/audio/manifest.json';");
      expect(code.split('design/').length - 1).toBe(1);
    }
    for (const file of walk(root, ['.ts'])) {
      const code = stripComments(fs.readFileSync(file, 'utf8') as string);
      const relative = path.relative(root, file).replace(/\\/g, '/');
      for (const match of code.matchAll(/(?:import|require)\s*\(?[^;'"]*['"]([^'"]+)['"]/g)) {
        expect(match[1]!.includes('design/'), `${relative}: 模块加载不得指向 design/`).toBe(false);
      }
    }
  });
});

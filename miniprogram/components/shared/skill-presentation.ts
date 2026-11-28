// 技能演出唯一注册表与纯 VM。
// 领域 effect 只描述“发生了什么”；这里集中描述“如何演出、演出多久”。
// 页面只推进 phase，组件/H5 只消费 token，不各自维护 petId 分支或时长表。

import type { PetId } from '../../utils/pets';

export type SkillPhase = 'idle' | 'casting' | 'active' | 'resolve';
export type PetMotion = 'idle' | 'leaf-gaze' | 'trail-leap' | 'wing-pulse';
export type BoardTheme = 'none' | 'leaf-scan' | 'footprint-compass' | 'wing-link';
export type StaticPetMotion =
  | 'idle'
  | 'leaf-gaze-static'
  | 'trail-leap-static'
  | 'wing-pulse-static';
export type StaticBoardTheme =
  | 'none'
  | 'leaf-scan-static'
  | 'footprint-compass-static'
  | 'wing-link-static';

export interface SkillStaticFallback {
  readonly petMotion: StaticPetMotion;
  readonly boardTheme: StaticBoardTheme;
}

export interface SkillPresentationDefinition {
  readonly petMotion: Exclude<PetMotion, 'idle'>;
  readonly boardTheme: Exclude<BoardTheme, 'none'>;
  readonly castingDurationMs: number;
  /** 从真实 usePetSkill 成功起算，保持现有 1200ms effect 语义。 */
  readonly resolveAfterMs: number;
  readonly staticFallback: SkillStaticFallback;
}

export interface SkillPresentationVM {
  readonly petId: PetId | '';
  readonly phase: SkillPhase;
  readonly petMotion: PetMotion;
  readonly boardTheme: BoardTheme;
  readonly castingDurationMs: number;
  readonly resolveAfterMs: number;
  readonly staticFallback: SkillStaticFallback;
}

function definition(
  petMotion: SkillPresentationDefinition['petMotion'],
  boardTheme: SkillPresentationDefinition['boardTheme'],
  staticPetMotion: StaticPetMotion,
  staticBoardTheme: StaticBoardTheme,
): SkillPresentationDefinition {
  return Object.freeze({
    petMotion,
    boardTheme,
    castingDurationMs: 260,
    resolveAfterMs: 1200,
    staticFallback: Object.freeze({
      petMotion: staticPetMotion,
      boardTheme: staticBoardTheme,
    }),
  });
}

/** 新宠物只新增登记；页面、组件与 H5 不新增 petId 条件分支。 */
export const SKILL_PRESENTATION_REGISTRY: Readonly<
  Record<PetId, SkillPresentationDefinition>
> = Object.freeze({
  'pu-tong': definition(
    'leaf-gaze',
    'leaf-scan',
    'leaf-gaze-static',
    'leaf-scan-static',
  ),
  'dou-hao-wei': definition(
    'trail-leap',
    'footprint-compass',
    'trail-leap-static',
    'footprint-compass-static',
  ),
  'tuan-yi-zai': definition(
    'wing-pulse',
    'wing-link',
    'wing-pulse-static',
    'wing-link-static',
  ),
});

const EMPTY_STATIC_FALLBACK: SkillStaticFallback = Object.freeze({
  petMotion: 'idle',
  boardTheme: 'none',
});

/**
 * 返回冻结的 plain VM：casting 仅宠物动作，active 才开放棋盘主题与 effect，
 * resolve/idle 都撤回动态演出。缺省 active 兼容既有 VM 调用方。
 */
export function getSkillPresentation(
  petId: PetId | null,
  phase: SkillPhase = 'active',
): SkillPresentationVM {
  const registered = petId === null ? undefined : SKILL_PRESENTATION_REGISTRY[petId];
  if (registered === undefined) {
    return Object.freeze({
      petId: '',
      phase,
      petMotion: 'idle',
      boardTheme: 'none',
      castingDurationMs: 0,
      resolveAfterMs: 0,
      staticFallback: EMPTY_STATIC_FALLBACK,
    });
  }
  const showMotion = phase === 'casting' || phase === 'active';
  const showBoard = phase === 'active';
  return Object.freeze({
    petId: petId ?? '',
    phase,
    petMotion: showMotion ? registered.petMotion : 'idle',
    boardTheme: showBoard ? registered.boardTheme : 'none',
    castingDurationMs: registered.castingDurationMs,
    resolveAfterMs: registered.resolveAfterMs,
    staticFallback: Object.freeze({
      petMotion: showMotion ? registered.staticFallback.petMotion : 'idle',
      boardTheme: showBoard ? registered.staticFallback.boardTheme : 'none',
    }),
  });
}

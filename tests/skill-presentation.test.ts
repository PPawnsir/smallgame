import { describe, expect, it } from 'vitest';
import {
  SKILL_PRESENTATION_REGISTRY,
  getSkillPresentation,
  type SkillPhase,
} from '../miniprogram/components/shared/skill-presentation';
import { PET_CATALOG, type PetId } from '../miniprogram/utils/pets';

const EXPECTED = {
  'pu-tong': {
    petMotion: 'leaf-gaze',
    boardTheme: 'leaf-scan',
    staticPetMotion: 'leaf-gaze-static',
    staticBoardTheme: 'leaf-scan-static',
  },
  'dou-hao-wei': {
    petMotion: 'trail-leap',
    boardTheme: 'footprint-compass',
    staticPetMotion: 'trail-leap-static',
    staticBoardTheme: 'footprint-compass-static',
  },
  'tuan-yi-zai': {
    petMotion: 'wing-pulse',
    boardTheme: 'wing-link',
    staticPetMotion: 'wing-pulse-static',
    staticBoardTheme: 'wing-link-static',
  },
} as const;

describe('技能演出唯一注册表', () => {
  it('键集合跟随宠物目录，三宠动作/主题/静态回退各自独立', () => {
    expect(Object.keys(SKILL_PRESENTATION_REGISTRY)).toEqual(
      PET_CATALOG.map((pet) => pet.id),
    );
    for (const petId of Object.keys(EXPECTED) as PetId[]) {
      const definition = SKILL_PRESENTATION_REGISTRY[petId];
      const expected = EXPECTED[petId];
      expect(definition).toMatchObject({
        petMotion: expected.petMotion,
        boardTheme: expected.boardTheme,
        castingDurationMs: 260,
        resolveAfterMs: 1200,
        staticFallback: {
          petMotion: expected.staticPetMotion,
          boardTheme: expected.staticBoardTheme,
        },
      });
      expect(Object.isFrozen(definition)).toBe(true);
      expect(Object.isFrozen(definition.staticFallback)).toBe(true);
    }
    expect(new Set(Object.values(SKILL_PRESENTATION_REGISTRY).map((item) => item.petMotion)).size).toBe(3);
    expect(new Set(Object.values(SKILL_PRESENTATION_REGISTRY).map((item) => item.boardTheme)).size).toBe(3);
  });

  it.each([
    ['casting', true, false],
    ['active', true, true],
    ['resolve', false, false],
    ['idle', false, false],
  ] as const)('%s 相位只开放该阶段的演出 token', (phase, motion, board) => {
    for (const petId of Object.keys(EXPECTED) as PetId[]) {
      const vm = getSkillPresentation(petId, phase);
      const expected = EXPECTED[petId];
      expect(vm).toMatchObject({
        petId,
        phase,
        petMotion: motion ? expected.petMotion : 'idle',
        boardTheme: board ? expected.boardTheme : 'none',
        castingDurationMs: 260,
        resolveAfterMs: 1200,
        staticFallback: {
          petMotion: motion ? expected.staticPetMotion : 'idle',
          boardTheme: board ? expected.staticBoardTheme : 'none',
        },
      });
      expect(Object.getPrototypeOf(vm)).toBe(Object.prototype);
      expect(Object.isFrozen(vm)).toBe(true);
      expect(Object.isFrozen(vm.staticFallback)).toBe(true);
    }
  });

  it('缺省保持 active；无宠物所有相位均为安全空 VM', () => {
    expect(getSkillPresentation('pu-tong')).toEqual(
      getSkillPresentation('pu-tong', 'active'),
    );
    for (const phase of ['idle', 'casting', 'active', 'resolve'] as SkillPhase[]) {
      const vm = getSkillPresentation(null, phase);
      expect(vm).toEqual({
        petId: '',
        phase,
        petMotion: 'idle',
        boardTheme: 'none',
        castingDurationMs: 0,
        resolveAfterMs: 0,
        staticFallback: { petMotion: 'idle', boardTheme: 'none' },
      });
      expect(Object.isFrozen(vm)).toBe(true);
    }
  });

  it('VM 与注册表不共享可变回退对象', () => {
    const vm = getSkillPresentation('pu-tong', 'active');
    expect(vm.staticFallback).not.toBe(SKILL_PRESENTATION_REGISTRY['pu-tong'].staticFallback);
    expect(getSkillPresentation('pu-tong', 'active')).not.toBe(vm);
  });
});

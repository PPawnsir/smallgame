import { describe, expect, it } from 'vitest';
import {
  BEST_SCORE_REWARD_FRAGMENTS,
  PET_CATALOG,
  PET_META_STORAGE_KEY,
  PET_META_VERSION,
  applyLevelReward,
  createPetMeta,
  equipPet,
  getPetDefinition,
  isPetId,
  parsePetMeta,
  redeemPet,
  serializePetMeta,
  type PetMeta,
} from '../miniprogram/utils/pets';

function metaWith(overrides: Partial<PetMeta> = {}): PetMeta {
  return { ...createPetMeta(), ...overrides };
}

function rewardInput(level: number, finalScore: number, previousBest: number | null = null) {
  return { won: true, level, finalScore, previousBest };
}

describe('pet catalog and fresh metadata', () => {
  it('uses the versioned key and starts with no pet equipped', () => {
    expect(PET_META_STORAGE_KEY).toBe('memory-match:petMeta:v1');
    expect(PET_META_VERSION).toBe(1);
    expect(createPetMeta()).toEqual({
      version: 1,
      fragments: 0,
      ownedPetIds: [],
      activePetId: null,
      firstClearClaimedLevels: [],
      rewardBestScores: {},
    });
  });

  it('opens all three pets as redeemable with reviewed prices and prerequisites', () => {
    expect(PET_CATALOG).toEqual([
      { id: 'pu-tong', name: '蒲瞳', availability: 'redeemable', fragmentCost: 40, requiredCompletedLevel: 1 },
      { id: 'dou-hao-wei', name: '逗号尾', availability: 'redeemable', fragmentCost: 110, requiredCompletedLevel: 3 },
      { id: 'tuan-yi-zai', name: '团翼仔', availability: 'redeemable', fragmentCost: 240, requiredCompletedLevel: 6 },
    ]);
    expect(isPetId('pu-tong')).toBe(true);
    expect(isPetId('dou-hao-wei')).toBe(true);
    expect(isPetId('unknown')).toBe(false);
    expect(getPetDefinition('tuan-yi-zai')?.fragmentCost).toBe(240);
    expect(getPetDefinition('unknown')).toBeNull();
  });
});

describe('pet metadata parsing and serialization', () => {
  it('round-trips valid objects and JSON strings', () => {
    const valid = metaWith({
      fragments: 75,
      ownedPetIds: ['pu-tong'],
      activePetId: 'pu-tong',
      firstClearClaimedLevels: [1, 2],
      rewardBestScores: { 1: 120, 2: 230 },
    });

    expect(parsePetMeta(valid)).toEqual(valid);
    expect(parsePetMeta(JSON.stringify(valid))).toEqual(valid);
    expect(parsePetMeta(serializePetMeta(valid))).toEqual(valid);
  });

  it('falls back to a fresh save for bad JSON, non-objects and explicit other versions', () => {
    for (const value of [null, undefined, true, 1, [], '{bad', '[]', '"text"', { version: 2 }, { version: '1' }]) {
      expect(parsePetMeta(value)).toEqual(createPetMeta());
    }
  });

  it('cleans missing fields independently without discarding valid fragments', () => {
    expect(parsePetMeta({})).toEqual(createPetMeta());
    expect(parsePetMeta({ fragments: 40 })).toEqual(metaWith({ fragments: 40 }));
    expect(parsePetMeta({ ownedPetIds: ['pu-tong'] })).toEqual(
      metaWith({ ownedPetIds: ['pu-tong'] }),
    );
  });

  it('normalizes invalid fragment balances to zero', () => {
    for (const fragments of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '40', null, undefined]) {
      expect(parsePetMeta({ fragments }).fragments).toBe(0);
    }
    expect(parsePetMeta({ fragments: Number.MAX_SAFE_INTEGER }).fragments).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it('keeps redeemable ownership, drops unknown/duplicate junk and clears unowned active ids', () => {
    const parsed = parsePetMeta({
      ownedPetIds: ['dou-hao-wei', 'ghost', 'pu-tong', 'pu-tong', 1, null],
      activePetId: 'dou-hao-wei',
    });

    expect(parsed.ownedPetIds).toEqual(['pu-tong', 'dou-hao-wei']);
    expect(parsed.activePetId).toBe('dou-hao-wei');
    expect(parsePetMeta({ activePetId: 'pu-tong' }).activePetId).toBeNull();
    expect(parsePetMeta({ ownedPetIds: ['pu-tong'], activePetId: 'ghost' }).activePetId).toBeNull();
  });

  it('preserves three-pet ownership and the carried pet across parse and serialize', () => {
    const full = metaWith({
      ownedPetIds: ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'],
      activePetId: 'tuan-yi-zai',
    });

    expect(parsePetMeta(full)).toEqual(full);
    expect(parsePetMeta(serializePetMeta(full))).toEqual(full);
    expect(parsePetMeta({ ownedPetIds: ['tuan-yi-zai', 'dou-hao-wei', 'pu-tong'] }).ownedPetIds).toEqual([
      'pu-tong',
      'dou-hao-wei',
      'tuan-yi-zai',
    ]);
    expect(parsePetMeta({ ownedPetIds: ['pu-tong'], activePetId: 'dou-hao-wei' }).activePetId).toBeNull();
  });

  it('keeps only valid unique claimed levels and reward-best entries', () => {
    const parsed = parsePetMeta({
      firstClearClaimedLevels: [10, 1, 1, 0, 11, 2.5, '2', null],
      rewardBestScores: {
        1: 100,
        10: 900,
        0: 50,
        11: 800,
        2: -1,
        3: 1.5,
        4: '400',
        '2.5': 200,
        abc: 300,
      },
    });

    expect(parsed.firstClearClaimedLevels).toEqual([1, 10]);
    expect(parsed.rewardBestScores).toEqual({ 1: 100, 10: 900 });
  });

  it('serializes exactly six legal v1 fields and omits unknown extras', () => {
    const dirty = {
      version: 1,
      fragments: -5,
      ownedPetIds: ['ghost', 'pu-tong'],
      activePetId: 'ghost',
      firstClearClaimedLevels: [1, 99],
      rewardBestScores: { 1: 100, 99: 200 },
      extra: 'must not persist',
    };

    const serialized = serializePetMeta(dirty);
    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual([
      'version',
      'fragments',
      'ownedPetIds',
      'activePetId',
      'firstClearClaimedLevels',
      'rewardBestScores',
    ]);
    expect(parsed).toEqual({
      version: 1,
      fragments: 0,
      ownedPetIds: ['pu-tong'],
      activePetId: null,
      firstClearClaimedLevels: [1],
      rewardBestScores: { 1: 100 },
    });
    expect(serialized).not.toContain('must not persist');
  });
});

describe('pet redemption and equipment', () => {
  it('atomically deducts fragments, grants ownership and auto-equips without mutating input', () => {
    const before = metaWith({ fragments: 80 });
    const result = redeemPet(before, 'pu-tong', 2);

    expect(result).toEqual({
      ok: true,
      reason: 'redeemed',
      meta: metaWith({ fragments: 40, ownedPetIds: ['pu-tong'], activePetId: 'pu-tong' }),
    });
    expect(before).toEqual(metaWith({ fragments: 80 }));
    expect(redeemPet(metaWith({ fragments: 40 }), 'pu-tong', 2).meta.fragments).toBe(0);
  });

  it('rejects insufficient balance or unmet prerequisites with the original reference', () => {
    const poor = metaWith({ fragments: 39 });
    expect(redeemPet(poor, 'pu-tong', 2)).toEqual({
      ok: false,
      meta: poor,
      reason: 'insufficient-fragments',
    });

    const poorComma = metaWith({ fragments: 109 });
    expect(redeemPet(poorComma, 'dou-hao-wei', 10)).toEqual({
      ok: false,
      meta: poorComma,
      reason: 'insufficient-fragments',
    });

    const poorWing = metaWith({ fragments: 239 });
    expect(redeemPet(poorWing, 'tuan-yi-zai', 10)).toEqual({
      ok: false,
      meta: poorWing,
      reason: 'insufficient-fragments',
    });

    const locked = metaWith({ fragments: 100 });
    for (const unlockedLevel of [1, 0, 11, 1.5, Number.NaN]) {
      expect(redeemPet(locked, 'pu-tong', unlockedLevel)).toEqual({
        ok: false,
        meta: locked,
        reason: 'prerequisite-not-met',
      });
    }
    expect(locked.ownedPetIds).toEqual([]);
    expect(locked.activePetId).toBeNull();
    expect(locked.fragments).toBe(100);
  });

  it('enforces per-pet prerequisite levels: comma tail needs L3 cleared, tuan wing needs L6', () => {
    const rich = metaWith({ fragments: 9999 });
    for (const unlockedLevel of [1, 2, 3, 11, 1.5, Number.NaN]) {
      expect(redeemPet(rich, 'dou-hao-wei', unlockedLevel).reason).toBe('prerequisite-not-met');
    }
    for (const unlockedLevel of [1, 4, 5, 6, 11, 1.5, Number.NaN]) {
      expect(redeemPet(rich, 'tuan-yi-zai', unlockedLevel).reason).toBe('prerequisite-not-met');
    }
    expect(redeemPet(rich, 'dou-hao-wei', 4).ok).toBe(true);
    expect(redeemPet(rich, 'tuan-yi-zai', 7).ok).toBe(true);
    expect(rich.fragments).toBe(9999);
  });

  it('rejects unknown pets but redeems comma tail/tuan wing with exact deduction and auto-equip', () => {
    const before = metaWith({ fragments: 9999 });
    expect(redeemPet(before, 'ghost', 10)).toEqual({
      ok: false,
      meta: before,
      reason: 'unknown-pet',
    });
    expect(before.fragments).toBe(9999);
    expect(before.ownedPetIds).toEqual([]);

    const comma = redeemPet(metaWith({ fragments: 9999 }), 'dou-hao-wei', 10);
    expect(comma).toEqual({
      ok: true,
      reason: 'redeemed',
      meta: metaWith({ fragments: 9889, ownedPetIds: ['dou-hao-wei'], activePetId: 'dou-hao-wei' }),
    });

    const wing = redeemPet(metaWith({ fragments: 9999 }), 'tuan-yi-zai', 10);
    expect(wing).toEqual({
      ok: true,
      reason: 'redeemed',
      meta: metaWith({ fragments: 9759, ownedPetIds: ['tuan-yi-zai'], activePetId: 'tuan-yi-zai' }),
    });

    expect(redeemPet(metaWith({ fragments: 110 }), 'dou-hao-wei', 4).meta.fragments).toBe(0);
    expect(redeemPet(metaWith({ fragments: 240 }), 'tuan-yi-zai', 7).meta.fragments).toBe(0);
  });

  it('makes repeated redemption idempotent and never charges twice', () => {
    const first = redeemPet(metaWith({ fragments: 40 }), 'pu-tong', 2);
    const repeated = redeemPet(first.meta, 'pu-tong', 1);

    expect(repeated).toEqual({ ok: true, meta: first.meta, reason: 'already-owned' });
    expect(repeated.meta.fragments).toBe(0);
    expect(repeated.meta.ownedPetIds).toEqual(['pu-tong']);

    const commaFirst = redeemPet(metaWith({ fragments: 110 }), 'dou-hao-wei', 4);
    expect(commaFirst.meta.fragments).toBe(0);
    const commaRepeat = redeemPet(commaFirst.meta, 'dou-hao-wei', 1);
    expect(commaRepeat).toEqual({ ok: true, meta: commaFirst.meta, reason: 'already-owned' });
    expect(commaRepeat.meta.fragments).toBe(0);

    const wingFirst = redeemPet(metaWith({ fragments: 240 }), 'tuan-yi-zai', 7);
    expect(wingFirst.meta.fragments).toBe(0);
    const wingRepeat = redeemPet(wingFirst.meta, 'tuan-yi-zai', 1);
    expect(wingRepeat).toEqual({ ok: true, meta: wingFirst.meta, reason: 'already-owned' });
    expect(wingRepeat.meta.fragments).toBe(0);
  });

  it('equips only an owned redeemable pet and keeps invalid requests unchanged', () => {
    const empty = createPetMeta();
    for (const petId of ['pu-tong', 'dou-hao-wei', 'ghost']) {
      expect(equipPet(empty, petId)).toBe(empty);
    }

    const owned = metaWith({ ownedPetIds: ['pu-tong'] });
    const equipped = equipPet(owned, 'pu-tong');
    expect(equipped.activePetId).toBe('pu-tong');
    expect(equipped).not.toBe(owned);
    expect(equipPet(equipped, 'pu-tong')).toBe(equipped);

    const unowned = metaWith({ ownedPetIds: ['pu-tong'], activePetId: 'pu-tong' });
    expect(equipPet(unowned, 'dou-hao-wei')).toBe(unowned);
    expect(equipPet(unowned, 'ghost')).toBe(unowned);

    const all = metaWith({
      fragments: 0,
      ownedPetIds: ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'],
      activePetId: 'pu-tong',
    });
    const switched = equipPet(all, 'tuan-yi-zai');
    expect(switched.activePetId).toBe('tuan-yi-zai');
    expect(switched.fragments).toBe(all.fragments);
    expect(switched.ownedPetIds).toEqual(['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
  });
});

describe('level fragment rewards', () => {
  it('awards exactly 40 + 10×(level-1) on each first win without a first-best bonus', () => {
    let meta = createPetMeta();
    let expectedTotal = 0;

    for (let level = 1; level <= 10; level += 1) {
      const finalScore = 100 + level;
      const result = applyLevelReward(meta, rewardInput(level, finalScore));
      const expectedAward = 40 + 10 * (level - 1);
      expectedTotal += expectedAward;

      expect(result.awardedFragments).toBe(expectedAward);
      expect(result.firstClear).toBe(true);
      expect(result.bestScoreRewarded).toBe(false);
      expect(result.meta.fragments).toBe(expectedTotal);
      expect(result.meta.rewardBestScores[level]).toBe(finalScore);
      meta = result.meta;
    }

    expect(meta.fragments).toBe(850);
    expect(meta.firstClearClaimedLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('makes L1 exactly 40 and repeated/onShow-style settlement a no-op', () => {
    const first = applyLevelReward(createPetMeta(), rewardInput(1, 100));
    expect(first.meta.fragments).toBe(40);
    expect(first.meta.rewardBestScores).toEqual({ 1: 100 });

    for (const previousBest of [null, 100]) {
      const repeated = applyLevelReward(first.meta, rewardInput(1, 100, previousBest));
      expect(repeated.meta).toBe(first.meta);
      expect(repeated.awardedFragments).toBe(0);
      expect(repeated.meta.fragments).toBe(40);
    }
  });

  it('awards +10 only for a strict new best and blocks stale duplicate callbacks', () => {
    const first = applyLevelReward(createPetMeta(), rewardInput(2, 200));
    const improved = applyLevelReward(first.meta, rewardInput(2, 220, 200));

    expect(improved.awardedFragments).toBe(BEST_SCORE_REWARD_FRAGMENTS);
    expect(improved.bestScoreRewarded).toBe(true);
    expect(improved.meta.fragments).toBe(60);
    expect(improved.meta.rewardBestScores[2]).toBe(220);

    const duplicate = applyLevelReward(improved.meta, rewardInput(2, 220, 200));
    expect(duplicate.meta).toBe(improved.meta);
    expect(duplicate.awardedFragments).toBe(0);
    expect(duplicate.meta.fragments).toBe(60);
  });

  it('does not reward equal or lower scores, including one-sided best comparisons', () => {
    const settled = metaWith({
      fragments: 50,
      firstClearClaimedLevels: [1],
      rewardBestScores: { 1: 200 },
    });
    for (const input of [
      rewardInput(1, 200, 199),
      rewardInput(1, 199, 198),
      rewardInput(1, 150, 100),
      rewardInput(1, 220, 220),
      rewardInput(1, 210, 220),
      rewardInput(1, 250, null),
    ]) {
      const result = applyLevelReward(settled, input);
      expect(result.meta).toBe(settled);
      expect(result.awardedFragments).toBe(0);
    }

    const previousBestHigher = metaWith({
      fragments: 50,
      firstClearClaimedLevels: [1],
      rewardBestScores: { 1: 100 },
    });
    expect(applyLevelReward(previousBestHigher, rewardInput(1, 150, 200)).meta).toBe(
      previousBestHigher,
    );
  });

  it('rewards successive strict improvements once each', () => {
    let meta = applyLevelReward(createPetMeta(), rewardInput(1, 100)).meta;
    for (const score of [110, 120, 135]) {
      const result = applyLevelReward(meta, rewardInput(1, score, score - 10));
      expect(result.awardedFragments).toBe(10);
      meta = result.meta;
    }
    expect(meta.fragments).toBe(70);
    expect(meta.rewardBestScores[1]).toBe(135);
    expect(applyLevelReward(meta, rewardInput(1, 135, 130)).meta).toBe(meta);
  });

  it('leaves failures and all invalid inputs unchanged', () => {
    const before = metaWith({ fragments: 40 });
    expect(applyLevelReward(before, { ...rewardInput(1, 100), won: false }).meta).toBe(before);

    for (const level of [0, -1, 11, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(applyLevelReward(before, rewardInput(level, 100)).meta).toBe(before);
    }
    for (const finalScore of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER]) {
      expect(applyLevelReward(before, rewardInput(1, finalScore)).meta).toBe(before);
    }
    for (const previousBest of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(applyLevelReward(before, rewardInput(1, 100, previousBest)).meta).toBe(before);
    }
    expect(applyLevelReward(before, { won: true, level: 1, finalScore: 100, previousBest: '100' } as never).meta).toBe(before);
    expect(before).toEqual(metaWith({ fragments: 40 }));
  });

  it('repairs a claimed level with a missing reward baseline without granting fragments twice', () => {
    const inconsistent = metaWith({
      fragments: 40,
      firstClearClaimedLevels: [1],
      rewardBestScores: {},
    });
    const repaired = applyLevelReward(inconsistent, rewardInput(1, 120, 100));

    expect(repaired.awardedFragments).toBe(0);
    expect(repaired.meta.fragments).toBe(40);
    expect(repaired.meta.rewardBestScores).toEqual({ 1: 120 });
    expect(applyLevelReward(repaired.meta, rewardInput(1, 120, 100)).meta).toBe(repaired.meta);
  });

  it('keeps reward records independent per level and never mutates the input', () => {
    const before = applyLevelReward(createPetMeta(), rewardInput(1, 100)).meta;
    const snapshot = JSON.parse(JSON.stringify(before)) as PetMeta;
    const otherLevel = applyLevelReward(before, rewardInput(2, 200));

    expect(otherLevel.meta.fragments).toBe(90);
    expect(otherLevel.meta.rewardBestScores).toEqual({ 1: 100, 2: 200 });
    expect(before).toEqual(snapshot);
  });
});

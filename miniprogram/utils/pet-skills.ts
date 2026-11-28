import type {
  Card,
  GameState,
  PetSkillDirection,
  PetSkillEffect,
} from './game';
import type { PetId, PetMeta } from './pets';
import {
  buildFootprintVM,
  directionFromDelta,
  footprintLevelForBoard,
  footprintSeedForCards,
} from './footprints';

export interface PetSkill {
  readonly petId: PetId;
  readonly cost: number;
  canUse(meta: PetMeta, game: GameState): boolean;
  use(meta: PetMeta, game: GameState): GameState;
}

const PET_SKILL_COST = 1;

function ownsActivePet(meta: PetMeta, petId: PetId): boolean {
  return meta.activePetId === petId && meta.ownedPetIds.includes(petId);
}

function selectedAnchor(game: GameState): Card | null {
  if (game.selectedIds.length !== 1) {
    return null;
  }
  const anchor = game.cards.find((card) => card.id === game.selectedIds[0]);
  return anchor !== undefined && anchor.isFlipped && !anchor.isMatched
    ? anchor
    : null;
}

/** 三宠共用的硬守卫；具体效果不可构造时同样拒绝且不耗能。 */
function canUseSkill(
  meta: PetMeta,
  game: GameState,
  petId: PetId,
): boolean {
  return (
    ownsActivePet(meta, petId) &&
    game.status === 'playing' &&
    game.selectedIds.length === 1 &&
    game.hintIds.length === 0 &&
    game.skillEffect === null &&
    !game.hintUsed &&
    Number.isInteger(game.resonanceEnergy) &&
    game.resonanceEnergy >= PET_SKILL_COST &&
    selectedAnchor(game) !== null
  );
}

function faceDownPartner(game: GameState, anchor: Card): Card | null {
  return game.cards.find(
    (card) =>
      card.id !== anchor.id &&
      card.symbol === anchor.symbol &&
      !card.isMatched &&
      !card.isFlipped,
  ) ?? null;
}

function commitSkill(
  game: GameState,
  effect: PetSkillEffect,
  hintIds: string[],
  cards: Card[] = game.cards,
): GameState {
  return {
    ...game,
    cards,
    hintIds,
    skillEffect: effect,
    hintUsed: true,
    resonanceEnergy: game.resonanceEnergy - PET_SKILL_COST,
  };
}

function candidateEffect(game: GameState): PetSkillEffect | null {
  const anchor = selectedAnchor(game);
  if (anchor === null) {
    return null;
  }
  const partner = faceDownPartner(game, anchor);
  if (partner === null) {
    return null;
  }

  const hidden = game.cards.filter(
    (card) => card.id !== anchor.id && !card.isMatched && !card.isFlipped,
  );
  const candidates = hidden.slice(0, 4);
  if (!candidates.some((card) => card.id === partner.id)) {
    if (candidates.length === 4) {
      candidates[3] = partner;
    } else {
      candidates.push(partner);
    }
  }
  if (candidates.length < 2 || candidates.length > 4) {
    return null;
  }

  // 按棋盘顺序而非 partner 优先排序，避免用数组首位泄露答案。
  candidates.sort((left, right) => game.cards.indexOf(left) - game.cards.indexOf(right));
  return {
    petId: 'pu-tong',
    kind: 'candidates',
    anchorId: anchor.id,
    candidateIds: candidates.map((card) => card.id),
  };
}

function canUsePutong(meta: PetMeta, game: GameState): boolean {
  return canUseSkill(meta, game, 'pu-tong') && candidateEffect(game) !== null;
}

export const PUTONG_SKILL: PetSkill = {
  petId: 'pu-tong',
  cost: PET_SKILL_COST,
  canUse: canUsePutong,
  use(meta, game) {
    if (!canUsePutong(meta, game)) {
      return game;
    }
    const effect = candidateEffect(game);
    if (effect === null || effect.kind !== 'candidates') {
      return game;
    }
    return commitSkill(game, effect, [...effect.candidateIds]);
  },
};

const DIRECTION_PRESENTATION: Readonly<Record<
  PetSkillDirection,
  { label: string; arrow: string }
>> = {
  up: { label: '上方', arrow: '↑' },
  down: { label: '下方', arrow: '↓' },
  left: { label: '左方', arrow: '←' },
  right: { label: '右方', arrow: '→' },
  'up-left': { label: '左上方', arrow: '↖' },
  'up-right': { label: '右上方', arrow: '↗' },
  'down-left': { label: '左下方', arrow: '↙' },
  'down-right': { label: '右下方', arrow: '↘' },
};

function directionEffect(game: GameState): PetSkillEffect | null {
  const anchor = selectedAnchor(game);
  if (anchor === null || !Number.isInteger(game.columns) || game.columns <= 0) {
    return null;
  }
  // 保留生产原有同伴选择与八向语义；配对规则仍完全由 selectCard 负责。
  const partner = faceDownPartner(game, anchor);
  if (partner === null) {
    return null;
  }
  const level = footprintLevelForBoard(game.level, game.cards.length, game.columns);
  if (level === null) {
    return null;
  }
  const anchorIndex = game.cards.indexOf(anchor);
  const partnerIndex = game.cards.indexOf(partner);
  const rowDelta =
    Math.floor(partnerIndex / game.columns) - Math.floor(anchorIndex / game.columns);
  const columnDelta = (partnerIndex % game.columns) - (anchorIndex % game.columns);
  const direction = directionFromDelta(rowDelta, columnDelta);
  if (direction === null) {
    return null;
  }
  const presentation = DIRECTION_PRESENTATION[direction];
  // 在真实同伴计算处一次构建公开 VM 与宿主 truth；不在配对路径另建 decoy。
  const { vm, truth } = buildFootprintVM({
    level,
    seed: footprintSeedForCards(game.cards),
    selectedCard: anchor,
    direction,
    partnerCardId: partner.id,
    cards: game.cards,
  });

  return {
    petId: 'dou-hao-wei',
    kind: 'direction',
    anchorId: anchor.id,
    direction,
    directionLabel: presentation.label,
    arrow: presentation.arrow,
    rowDelta,
    columnDelta,
    footprintCount: Math.abs(rowDelta) + Math.abs(columnDelta),
    footprints: vm,
    footprintTruth: truth,
  };
}

function canUseDouhaowei(meta: PetMeta, game: GameState): boolean {
  return canUseSkill(meta, game, 'dou-hao-wei') && directionEffect(game) !== null;
}

export const DOUHAOWEI_SKILL: PetSkill = {
  petId: 'dou-hao-wei',
  cost: PET_SKILL_COST,
  canUse: canUseDouhaowei,
  use(meta, game) {
    // use 只构建一次效果；canUseDouhaowei 的独立查询不影响此提交路径。
    if (!canUseSkill(meta, game, 'dou-hao-wei')) {
      return game;
    }
    const effect = directionEffect(game);
    if (effect === null || effect.kind !== 'direction') {
      return game;
    }
    // 只标记首卡为提示锚点，不翻牌，也不把 partner id 放入展示 id。
    return commitSkill(game, effect, [effect.anchorId]);
  },
};

function revealEffect(game: GameState): PetSkillEffect | null {
  const anchor = selectedAnchor(game);
  if (anchor === null) {
    return null;
  }
  const partner = faceDownPartner(game, anchor);
  if (partner === null) {
    return null;
  }
  return {
    petId: 'tuan-yi-zai',
    kind: 'reveal',
    anchorId: anchor.id,
    partnerId: partner.id,
    revealedIds: [anchor.id, partner.id],
    // 首卡本来就被选中翻开，只有 partner 是本次技能临时翻开。
    temporaryFlipIds: [partner.id],
  };
}

function canUseTuanyizai(meta: PetMeta, game: GameState): boolean {
  return canUseSkill(meta, game, 'tuan-yi-zai') && revealEffect(game) !== null;
}

export const TUANYIZAI_SKILL: PetSkill = {
  petId: 'tuan-yi-zai',
  cost: PET_SKILL_COST,
  canUse: canUseTuanyizai,
  use(meta, game) {
    if (!canUseTuanyizai(meta, game)) {
      return game;
    }
    const effect = revealEffect(game);
    if (effect === null || effect.kind !== 'reveal') {
      return game;
    }
    const cards = game.cards.map((card) =>
      effect.temporaryFlipIds.includes(card.id)
        ? { ...card, isFlipped: true }
        : card,
    );
    return commitSkill(game, effect, [...effect.revealedIds], cards);
  },
};

/** 三宠注册表是唯一分派入口；没有通用提示回退。 */
export const PET_SKILL_REGISTRY: Readonly<Record<PetId, PetSkill>> = {
  'pu-tong': PUTONG_SKILL,
  'dou-hao-wei': DOUHAOWEI_SKILL,
  'tuan-yi-zai': TUANYIZAI_SKILL,
};

export function getPetSkill(petId: unknown): PetSkill | null {
  switch (petId) {
    case 'pu-tong':
      return PUTONG_SKILL;
    case 'dou-hao-wei':
      return DOUHAOWEI_SKILL;
    case 'tuan-yi-zai':
      return TUANYIZAI_SKILL;
    default:
      return null;
  }
}

export function canUsePetSkill(meta: PetMeta, game: GameState): boolean {
  const skill = getPetSkill(meta.activePetId);
  return skill === null ? false : skill.canUse(meta, game);
}

/** 无宠物、未拥有、未携带或任一统一/效果守卫不满足时均原样返回 game。 */
export function usePetSkill(meta: PetMeta, game: GameState): GameState {
  const skill = getPetSkill(meta.activePetId);
  return skill === null ? game : skill.use(meta, game);
}

export { resolvePetSkill } from './game';

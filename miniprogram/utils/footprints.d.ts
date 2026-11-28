export type FootprintDirection =
  | 'up' | 'down' | 'left' | 'right'
  | 'up-left' | 'up-right' | 'down-left' | 'down-right';

export interface FootprintCard {
  id: string;
  symbol?: string;
  isFlipped: boolean;
  isMatched: boolean;
}

export interface FootprintCell {
  readonly row: number;
  readonly col: number;
}

export interface FootprintGeometry {
  readonly rows: number;
  readonly columns: number;
}

export interface FootprintPath {
  readonly stableId: string;
  readonly orderIndex: number;
  readonly endpointCardId: string;
  readonly endpointCell: FootprintCell;
  readonly footprintCount: number;
  readonly cells: readonly FootprintCell[];
  readonly styleKey: typeof FOOTPRINT_STYLE_KEY;
}

export interface FootprintVM {
  readonly schema: string;
  readonly version: string;
  readonly level: number;
  readonly seed: number;
  readonly board: FootprintGeometry & { readonly cardCount: number };
  readonly anchorCardId: string;
  readonly anchorCell: FootprintCell;
  readonly direction: FootprintDirection;
  readonly directionLabel: string;
  readonly arrow: string;
  readonly paths: readonly FootprintPath[];
  readonly pathCount: {
    readonly total: number;
    readonly required: number;
    readonly shortfall: number;
  };
}

export interface FootprintTruth {
  readonly anchorCardId: string;
  readonly partnerCardId: string;
  readonly partnerCell: FootprintCell;
  readonly direction: FootprintDirection;
  readonly truePathStableId: string;
}

export interface FootprintInput {
  level: number;
  seed: number;
  selectedCard: FootprintCard;
  direction: FootprintDirection;
  partnerCardId: string;
  cards: readonly FootprintCard[];
}

export interface FootprintBuildResult {
  readonly vm: FootprintVM;
  readonly truth: FootprintTruth;
}

export interface FootprintResourceImpact {
  readonly energyDelta: 0;
  readonly moveDelta: 0;
}

export interface FootprintPathState {
  readonly stableId: string;
  readonly tracked: boolean;
  readonly excluded: boolean;
}

export interface FootprintSessionState {
  readonly phase: 'performing' | 'complete';
  readonly elapsedMs: number;
  readonly durationMs: number;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
  readonly revealed: boolean;
  readonly truePathStableId: string | null;
  readonly paths: readonly FootprintPathState[];
  readonly pathCount: FootprintVM['pathCount'];
  readonly resourceImpact: FootprintResourceImpact;
}

export interface FootprintRevealPayload {
  readonly anchorCardId: string;
  readonly partnerCardId: string;
  readonly direction: FootprintDirection;
  readonly truePathStableId: string;
}

export interface FootprintSessionOptions extends FootprintInput {
  reducedMotion?: boolean;
  durationMs?: number;
  onReveal?: ((payload: FootprintRevealPayload) => void) | null;
}

export interface FootprintFlagResult {
  readonly ok: boolean;
  readonly reason?: 'stable-id-not-string' | 'unknown-stable-id';
  readonly stableId?: string;
  readonly tracked?: boolean;
  readonly excluded?: boolean;
}

export type FootprintSelectionExplanation =
  | {
      readonly ok: false;
      readonly reason: 'card-id-not-string' | 'unknown-card' | 'not-second-card' | 'card-unavailable';
    }
  | {
      readonly ok: true;
      readonly cardId: string;
      readonly outcome: 'match' | 'mismatch';
      readonly message: string;
      readonly resourceImpact: FootprintResourceImpact;
    };

export interface FootprintSnapshot {
  readonly schema: string;
  readonly version: string;
  readonly input: FootprintSessionOptions;
  readonly state: {
    readonly elapsedMs: number;
    readonly tracked: readonly string[];
    readonly excluded: readonly string[];
    readonly revealed: boolean;
  };
}

export interface FootprintSession {
  getVM(): FootprintVM;
  getTruth(): FootprintTruth;
  getState(): FootprintSessionState;
  advance(deltaMs: number): boolean;
  track(stableId: string): FootprintFlagResult;
  untrack(stableId: string): FootprintFlagResult;
  exclude(stableId: string): FootprintFlagResult;
  unexclude(stableId: string): FootprintFlagResult;
  explainSecondCardSelection(cardId: string): FootprintSelectionExplanation;
  setReduced(value: boolean): boolean;
  snapshot(): FootprintSnapshot;
}

export const FOOTPRINT_VERSION: string;
export const FOOTPRINT_VM_SCHEMA: string;
export const FOOTPRINT_SESSION_SCHEMA: string;
export const DIRECTION_LAB_VERSION: string;
export const DIRECTION_LAB_VM_SCHEMA: string;
export const DIRECTION_LAB_SESSION_SCHEMA: string;
export const FOOTPRINT_STYLE_KEY: 'direction-footprint-trail';
export const LEVEL_GEOMETRY: Readonly<Record<number, FootprintGeometry>>;
export const LAB_LEVEL_GEOMETRY: typeof LEVEL_GEOMETRY;
export const DIRECTIONS: readonly FootprintDirection[];

export function requiredPathCount(level: number): 2 | 3 | null;
export function footprintLevelForBoard(
  level: number | null | undefined,
  cardCount: number,
  columns: number,
): number | null;
export function footprintSeedForCards(cards: readonly FootprintCard[]): number;
export function directionFromDelta(rowDelta: number, columnDelta: number): FootprintDirection | null;
export function isLegalFootprintPath(
  cells: readonly FootprintCell[],
  rows: number,
  columns: number,
): boolean;
export function buildFootprintVM(input: FootprintInput): FootprintBuildResult;
export function createFootprintSession(options: FootprintSessionOptions): FootprintSession;
export function restoreFootprintSession(
  snapshot: FootprintSnapshot,
  options?: { onReveal?: ((payload: FootprintRevealPayload) => void) | null },
): FootprintSession;
export const createDirectionLabSession: typeof createFootprintSession;
export const restoreDirectionLabSession: typeof restoreFootprintSession;

declare const _default: {
  buildFootprintVM: typeof buildFootprintVM;
  createFootprintSession: typeof createFootprintSession;
  restoreFootprintSession: typeof restoreFootprintSession;
  createDirectionLabSession: typeof createFootprintSession;
  restoreDirectionLabSession: typeof restoreFootprintSession;
};
export default _default;

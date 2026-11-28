// 三宠图鉴的纯展示逻辑：目录只提供身份/价格/前置关，本文件补充独立文案与四态。
// 不读存储、不裁决扣款、不修改 PetMeta；兑换与携带仍由 utils/pets 领域函数执行。

import { petAssetImage } from '../assets/manifest';
import {
  PET_CATALOG,
  getPetDefinition,
  type PetId,
} from './pets';

export type PetAtlasStatus = 'locked' | 'available' | 'owned' | 'active';

export interface PetAtlasProfile {
  readonly petId: PetId;
  readonly personality: string;
  readonly detail: string;
  readonly meetLine: string;
  readonly successLine: string;
}

/** 性格与台词只按 PetId 登记；价格、关卡和名称始终读取 PET_CATALOG。 */
export const PET_ATLAS_PROFILES: Readonly<Record<PetId, PetAtlasProfile>> = {
  'pu-tong': {
    petId: 'pu-tong',
    personality: '安静敏锐 · 区域凝视者',
    detail: '叶耳能听见记忆浮岛的细微回响，喜欢把零散的轮廓轻轻归拢。',
    meetLine: '别怕记不住，我会陪你先看清这一小片。',
    successLine: '从今天起，我会替你守住那些一闪而过的轮廓。',
  },
  'dou-hao-wei': {
    petId: 'dou-hao-wei',
    personality: '热心执着 · 方向追踪员',
    detail: '罗盘鼻总朝着共鸣的方向，逗号大尾一摆，就会留下发亮的小脚印。',
    meetLine: '跟紧我的小脚印，丢失的方向也能找回来。',
    successLine: '逗号尾已经迫不及待啦，下一段路就让我领跑！',
  },
  'tuan-yi-zai': {
    petId: 'tuan-yi-zai',
    personality: '沉稳勇敢 · 精准引航员',
    detail: '括号状双翼合拢时像一枚小小圆环，会在纷繁轮廓里守住准确的目标。',
    meetLine: '等你准备好，我会把最重要的那一张指给你。',
    successLine: '双翼已经展开，我们一起把准确的回忆带回浮岛！',
  },
};

export interface PetAtlasItem {
  readonly petId: PetId;
  readonly name: string;
  readonly atlasStatus: PetAtlasStatus;
  /** 列表独立状态行：可结识 / 已拥有 / 已携带 / 锁定原因。 */
  readonly stateLabel: string;
  readonly fragmentCost: number;
  readonly fragmentCostText: string;
  readonly requiredCompletedLevel: number;
  readonly requirementText: string;
  readonly image: string;
  readonly personality: string;
  readonly detail: string;
  readonly meetLine: string;
  readonly successLine: string;
  readonly ariaLabel: string;
}

interface SourceItem {
  readonly petId?: unknown;
  readonly status?: unknown;
  readonly statusText?: unknown;
  readonly carried?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function sourceItemsOf(value: unknown): readonly SourceItem[] {
  const pets = asRecord(value)?.pets;
  return Array.isArray(pets)
    ? pets.filter((item): item is Record<string, unknown> => asRecord(item) !== null)
    : [];
}

function sourceStatus(source: SourceItem | undefined): string {
  return typeof source?.status === 'string' ? source.status : '';
}

function atlasStatusOf(source: SourceItem | undefined): PetAtlasStatus {
  const status = sourceStatus(source);
  if (status === 'carried' || source?.carried === true) return 'active';
  if (status === 'owned') return 'owned';
  if (status === 'redeemable') return 'available';
  return 'locked';
}

function lockedLabel(source: SourceItem | undefined): string {
  if (sourceStatus(source) === 'future') return '后续开放';
  return typeof source?.statusText === 'string' && source.statusText !== ''
    ? source.statusText
    : '暂未结识';
}

/**
 * 把既有 collection.pets 映射为 locked / available / owned / active 四态。
 * 输入允许 null 或坏字段：回退为三宠 locked，不抛错、不伪造可兑换状态。
 */
export function buildPetAtlasItems(collection: unknown): readonly PetAtlasItem[] {
  const sources = sourceItemsOf(collection);
  return PET_CATALOG.map((definition) => {
    const source = sources.find((item) => item.petId === definition.id);
    const atlasStatus = atlasStatusOf(source);
    const profile = PET_ATLAS_PROFILES[definition.id];
    const stateLabel = atlasStatus === 'active'
      ? '已携带'
      : atlasStatus === 'owned'
        ? '已拥有'
        : atlasStatus === 'available'
          ? '可结识'
          : lockedLabel(source);
    const requirementText = `需通关第 ${definition.requiredCompletedLevel} 关`;
    return {
      ...profile,
      petId: definition.id,
      name: definition.name,
      atlasStatus,
      stateLabel,
      fragmentCost: definition.fragmentCost,
      fragmentCostText: `${definition.fragmentCost} 碎片`,
      requiredCompletedLevel: definition.requiredCompletedLevel,
      requirementText,
      image: petAssetImage(definition.id) ?? '',
      ariaLabel: `${definition.name}，${atlasStatus === 'locked' ? '尚未结识' : stateLabel}，${stateLabel}，${profile.personality}，兑换价 ${definition.fragmentCost} 碎片，${requirementText}`,
    };
  });
}

export function getPetAtlasProfile(value: unknown): PetAtlasProfile | null {
  const definition = getPetDefinition(value);
  return definition === null ? null : PET_ATLAS_PROFILES[definition.id];
}

export function findPetAtlasItem(
  items: readonly PetAtlasItem[],
  petId: unknown,
): PetAtlasItem | null {
  return getPetAtlasProfile(petId) === null
    ? null
    : items.find((item) => item.petId === petId) ?? null;
}

/** 打开详情时优先保留显式选择，其次定位当前携带宠，最后回退目录首项。 */
export function resolvePetAtlasItem(
  items: readonly PetAtlasItem[],
  selectedPetId: unknown,
): PetAtlasItem | null {
  return findPetAtlasItem(items, selectedPetId)
    ?? items.find((item) => item.atlasStatus === 'active')
    ?? items[0]
    ?? null;
}

export interface PetAtlasSuccess {
  readonly petId: PetId;
  readonly name: string;
  readonly image: string;
  readonly line: string;
  readonly announcement: string;
}

/** 成功层只消费可用项；其他状态返回 null，避免锁定/重复操作伪造成功反馈。 */
export function buildPetAtlasSuccess(item: PetAtlasItem | null): PetAtlasSuccess | null {
  if (item === null || item.atlasStatus !== 'available') return null;
  return {
    petId: item.petId,
    name: item.name,
    image: item.image,
    line: item.successLine,
    announcement: `${item.name}结识成功，已自动携带。${item.successLine}`,
  };
}

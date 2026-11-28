import { describe, expect, it } from 'vitest';
import { PET_IMAGE_MAP } from '../miniprogram/assets/manifest';
import {
  PET_ATLAS_PROFILES,
  buildPetAtlasItems,
  buildPetAtlasSuccess,
  findPetAtlasItem,
  getPetAtlasProfile,
  resolvePetAtlasItem,
} from '../miniprogram/utils/pet-atlas';
import { PET_CATALOG, type PetId } from '../miniprogram/utils/pets';

const IDS: readonly PetId[] = ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'];

function sourceWith(statuses: readonly string[]) {
  return {
    pets: PET_CATALOG.map((pet, index) => ({
      petId: pet.id,
      status: statuses[index] ?? 'insufficient',
      statusText: statuses[index] === 'future' ? '即将到来' : '碎片不足',
      carried: statuses[index] === 'carried',
      // 伪造成价格污染：展示必须以 PET_CATALOG 为唯一事实源。
      fragmentCost: 999999,
      requiredCompletedLevel: 10,
    })),
  };
}

describe('三宠独立图鉴文案与目录事实源', () => {
  it('蒲瞳/逗号尾/团翼仔都有不同的性格、详情、结识与成功台词', () => {
    expect(Object.keys(PET_ATLAS_PROFILES)).toEqual(IDS);
    for (const field of ['personality', 'detail', 'meetLine', 'successLine'] as const) {
      const lines = IDS.map((id) => PET_ATLAS_PROFILES[id][field]);
      expect(new Set(lines).size).toBe(3);
      for (const line of lines) expect(line.length).toBeGreaterThan(8);
    }
    expect(getPetAtlasProfile('ghost')).toBeNull();
    expect(getPetAtlasProfile('dou-hao-wei')?.meetLine).toContain('小脚印');
    expect(getPetAtlasProfile('tuan-yi-zai')?.successLine).toContain('双翼');
  });

  it('价格与前置关只读同一目录：40+L1 / 110+L3 / 240+L6', () => {
    expect(PET_CATALOG.map(({ id, fragmentCost, requiredCompletedLevel }) => ({
      id, fragmentCost, requiredCompletedLevel,
    }))).toEqual([
      { id: 'pu-tong', fragmentCost: 40, requiredCompletedLevel: 1 },
      { id: 'dou-hao-wei', fragmentCost: 110, requiredCompletedLevel: 3 },
      { id: 'tuan-yi-zai', fragmentCost: 240, requiredCompletedLevel: 6 },
    ]);
    const items = buildPetAtlasItems(sourceWith(['redeemable', 'redeemable', 'redeemable']));
    expect(items.map((item) => [item.fragmentCost, item.requiredCompletedLevel])).toEqual([
      [40, 1], [110, 3], [240, 6],
    ]);
    expect(items.map((item) => item.requirementText)).toEqual([
      '需通关第 1 关', '需通关第 3 关', '需通关第 6 关',
    ]);
  });

  it('三宠形象统一取 manifest 的本地 PNG，不回退到设计 SVG', () => {
    const items = buildPetAtlasItems(null);
    expect(items.map((item) => item.image)).toEqual(IDS.map((id) => PET_IMAGE_MAP[id]));
    for (const item of items) expect(item.image).toMatch(/^\/assets\/pets\/.+\.png$/);
  });
});

describe('locked / available / owned / active 四态纯映射', () => {
  it('坏输入与新档都安全回退为三只 locked，不伪造可结识状态', () => {
    for (const input of [null, undefined, 42, '{bad', {}, { pets: 'bad' }, { pets: [null, 7] }]) {
      const items = buildPetAtlasItems(input);
      expect(items).toHaveLength(3);
      expect(items.map((item) => item.atlasStatus)).toEqual(['locked', 'locked', 'locked']);
      expect(items.map((item) => item.stateLabel)).toEqual(['暂未结识', '暂未结识', '暂未结识']);
    }
  });

  it('可结识、已拥有、已携带逐项映射，文字与 aria 不依赖颜色', () => {
    const items = buildPetAtlasItems(sourceWith(['redeemable', 'owned', 'carried']));
    expect(items.map((item) => item.atlasStatus)).toEqual(['available', 'owned', 'active']);
    expect(items.map((item) => item.stateLabel)).toEqual(['可结识', '已拥有', '已携带']);
    for (const item of items) {
      expect(item.ariaLabel).toContain(item.name);
      expect(item.ariaLabel).toContain(item.stateLabel);
      expect(item.ariaLabel).toContain(item.personality);
      expect(item.ariaLabel).toContain(item.requirementText);
    }
  });

  it('碎片不足、前置未达与旧 future 都归入 locked，并保留各自原因', () => {
    const items = buildPetAtlasItems({
      pets: [
        { petId: 'pu-tong', status: 'insufficient', statusText: '碎片不足' },
        { petId: 'dou-hao-wei', status: 'insufficient', statusText: '需先通关第 3 关' },
        { petId: 'tuan-yi-zai', status: 'future', statusText: '即将到来' },
      ],
    });
    expect(items.map((item) => item.atlasStatus)).toEqual(['locked', 'locked', 'locked']);
    expect(items.map((item) => item.stateLabel)).toEqual(['碎片不足', '需先通关第 3 关', '后续开放']);
    expect(items.every((item) => buildPetAtlasSuccess(item) === null)).toBe(true);
  });

  it('选择详情保留指定宠；缺省优先当前携带，非法 id 不越界', () => {
    const items = buildPetAtlasItems(sourceWith(['owned', 'carried', 'insufficient']));
    expect(resolvePetAtlasItem(items, 'pu-tong')?.petId).toBe('pu-tong');
    expect(resolvePetAtlasItem(items, '')?.petId).toBe('dou-hao-wei');
    expect(resolvePetAtlasItem(items, 'ghost')?.petId).toBe('dou-hao-wei');
    expect(findPetAtlasItem(items, 'tuan-yi-zai')?.atlasStatus).toBe('locked');
    expect(findPetAtlasItem(items, 'ghost')).toBeNull();
  });
});

describe('结识成功反馈纯数据', () => {
  it('仅 available 可生成成功层，包含独立台词与自动携带公告', () => {
    const items = buildPetAtlasItems(sourceWith(['redeemable', 'owned', 'carried']));
    const success = buildPetAtlasSuccess(items[0]!);
    expect(success).toMatchObject({
      petId: 'pu-tong', name: '蒲瞳', line: PET_ATLAS_PROFILES['pu-tong'].successLine,
    });
    expect(success?.announcement).toContain('结识成功');
    expect(success?.announcement).toContain('已自动携带');
    expect(buildPetAtlasSuccess(items[1]!)).toBeNull();
    expect(buildPetAtlasSuccess(items[2]!)).toBeNull();
    expect(buildPetAtlasSuccess(null)).toBeNull();
  });
});

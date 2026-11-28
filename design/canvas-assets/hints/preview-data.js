// hints 离线 preview 场景数据（经典脚本：file:// 直接打开可用）
// 三类场景只喂显式输入：candidateIds / direction+footprintCount / revealedIds。
// sprites 表与 manifest.json 的 atlas.sprites 逐字段同步（hints.test.mjs 校验一致性，
// 改动图集布局须同步运行 generate.mjs 并更新此处）。
(function (root) {
  'use strict';
  var board = { cols: 4, rows: 3, cardW: 80, cardH: 100, gapX: 12, gapY: 12, left: 16, top: 40 };
  var cards = [];
  for (var r = 0; r < board.rows; r++) {
    for (var c = 0; c < board.cols; c++) {
      cards.push({
        id: 'card-' + (r * board.cols + c),
        x: board.left + c * (board.cardW + board.gapX),
        y: board.top + r * (board.cardH + board.gapY),
        w: board.cardW, h: board.cardH,
      });
    }
  }
  var sprites = {
    'leaf-print': {
      cell: { x: 0, y: 0, w: 240, h: 288 },
      src: { x: 8, y: 8, w: 224, h: 272 },
      anchor: { x: 120, y: 148 },
      role: 'candidate-final',
    },
    'paw-print': {
      cell: { x: 240, y: 0, w: 64, h: 64 },
      src: { x: 248, y: 8, w: 48, h: 48 },
      anchor: { x: 272, y: 32 },
      role: 'direction-footprint',
    },
    'arrow': {
      cell: { x: 240, y: 72, w: 48, h: 48 },
      src: { x: 248, y: 80, w: 32, h: 32 },
      anchor: { x: 264, y: 96 },
      role: 'direction-arrow',
    },
    'ring-pair': {
      cell: { x: 304, y: 0, w: 80, h: 80 },
      src: { x: 312, y: 8, w: 64, h: 64 },
      anchor: { x: 344, y: 40 },
      role: 'reveal-ring',
    },
    'wing-arc': {
      cell: { x: 304, y: 88, w: 80, h: 48 },
      src: { x: 312, y: 96, w: 64, h: 32 },
      anchor: { x: 344, y: 112 },
      role: 'reveal-wing',
    },
  };
  var scenarios = [
    {
      id: 'candidates',
      title: '候选 · 蒲瞳叶印（leaf-print 几何复用）',
      input: { candidateIds: ['card-1', 'card-5', 'card-6'], seed: 7717 },
      hint: '藤蔓沿 putong 中心线 reveal + 沿线粒子 → 退去留叶印；卡心留空',
    },
    {
      id: 'direction',
      title: '方向 · 逗号尾脚印（显式 direction + footprintCount）',
      input: {
        anchorId: 'card-4',
        direction: 'up-right',
        footprintCount: 3,
        stride: 30,
      },
      hint: '锚点中心向 up-right 摆 3 枚脚印；不寻找 partner、不翻其他卡',
    },
    {
      id: 'reveal',
      title: '精准 · 团翼仔双环连接（显式 revealedIds 两张）',
      input: { revealedIds: ['card-3', 'card-10'] },
      hint: '双环/连接/翼弧只画在 card-3 与 card-10；其余卡不动',
    },
  ];
  root.PreviewData = { board: board, cards: cards, sprites: sprites, scenarios: scenarios };
})(typeof self !== 'undefined' ? self : globalThis);

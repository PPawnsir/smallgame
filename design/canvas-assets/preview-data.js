window.MM_CANVAS_OVERVIEW = {
  "manifest": {
    "schema": "memory-match.canvas-assets.v1",
    "name": "mm-canvas-assets-root",
    "labOnly": true,
    "productionWriteback": false,
    "note": "四域（pet-rig/cards/hints/background）统一聚合清单。LAB ONLY：设计侧看图验收资产，看图选定后另开生产卡接入生产；不得复制进 miniprogram。",
    "generatedBy": {
      "file": "build.mjs",
      "sha256": "b8cf849311fa989237acce8012256aaf5149451022e16446134acba4e8743ee0"
    },
    "namingConvention": "mm-canvas-<domain>-<id>（domain ∈ pet-rig|cards|hints|background；资产/复用源/时间轴/状态/部件/分层 ID 全域唯一）",
    "easingAllowlist": [
      "linear",
      "sineInOut",
      "easeInOutSine",
      "easeOutSine",
      "easeInSine",
      "easeInCubic",
      "easeOutCubic",
      "easeInOutCubic",
      "easeInQuad",
      "easeOutQuad",
      "easeInOutQuad"
    ],
    "domainsBase": ".",
    "reusedSourcesBase": "../..",
    "domains": [
      {
        "domain": "pet-rig",
        "dir": "pet-rig",
        "title": "三宠 PetRig · 部件图集与四相位时间轴",
        "description": "三宠（蒲瞳/逗号尾/团翼仔）独立部件图集 + idle/casting/active/resolve 四相位程序时间轴；看图验收枢轴旋转、表情交叠、逗号尾侧身与团翼仔合环。",
        "schema": "memory-match.pet-rig.v1",
        "manifest": {
          "file": "pet-rig/manifest.json",
          "sha256": "0046fa2e607cf14b95828ec8cb76b39856a9ace668ddfcf3d80aa87f49719cc5"
        },
        "productionWriteback": false,
        "productionWritebackEvidence": "manifest.labOnly === true（lab-only 设计实验室，不得复制进 miniprogram）",
        "generator": {
          "file": "pet-rig/generate.mjs",
          "sha256": "5d000589ef6f512d5ad0d970be87253a5dd275ce77bb9cfb96f4cbfc5a37d4a5",
          "declared": true
        },
        "assets": [
          {
            "id": "mm-canvas-pet-rig-proof",
            "file": "pet-rig/proof.svg",
            "role": "proof",
            "bytes": 1390105,
            "sha256": "b6d1955940c95641903666b435341f476dee6f26345e70fbd6b27a23fd37d3c2"
          },
          {
            "id": "mm-canvas-pet-rig-pu-tong-parts",
            "file": "pet-rig/pu-tong.parts.svg",
            "role": "parts-svg",
            "bytes": 22661,
            "sha256": "5263af1e99564c33efa54498d2362841f7f05ebf640055c7feaff825ab46a9ab"
          },
          {
            "id": "mm-canvas-pet-rig-pu-tong-atlas",
            "file": "pet-rig/pu-tong.atlas.png",
            "role": "atlas-png",
            "bytes": 146108,
            "sha256": "5f0fef12ee441dd9fd927d463d6766fd0a2eb848affe220bebf0ca86b223f99a",
            "width": 1024,
            "height": 512
          },
          {
            "id": "mm-canvas-pet-rig-dou-hao-wei-parts",
            "file": "pet-rig/dou-hao-wei.parts.svg",
            "role": "parts-svg",
            "bytes": 45958,
            "sha256": "baacfe4ab2a63138a8d28d002152ae17a47b6538e5207185e2b6648813372274"
          },
          {
            "id": "mm-canvas-pet-rig-dou-hao-wei-atlas",
            "file": "pet-rig/dou-hao-wei.atlas.png",
            "role": "atlas-png",
            "bytes": 545798,
            "sha256": "1db766b6764bba60dba34d12af97e28e5be3f58cc9658a8114b72056b21675a7",
            "width": 1024,
            "height": 1200
          },
          {
            "id": "mm-canvas-pet-rig-tuan-yi-zai-parts",
            "file": "pet-rig/tuan-yi-zai.parts.svg",
            "role": "parts-svg",
            "bytes": 26479,
            "sha256": "2034af78553127d37de1ebea13059510ec8d6077e7f9cb3271691cd2f3d77ee9"
          },
          {
            "id": "mm-canvas-pet-rig-tuan-yi-zai-atlas",
            "file": "pet-rig/tuan-yi-zai.atlas.png",
            "role": "atlas-png",
            "bytes": 311788,
            "sha256": "69425b9e45fdcaba678deea3c86a159e9e8a1a5ae0f15b51ee557d9ab482d029",
            "width": 1024,
            "height": 688
          },
          {
            "id": "mm-canvas-pet-rig-preview-html",
            "file": "pet-rig/preview.html",
            "role": "preview",
            "bytes": 12345,
            "sha256": "ecd318d24166213fc4d22871372c266fc00084e4efdd093725ddd291d2d183c7"
          },
          {
            "id": "mm-canvas-pet-rig-preview-js",
            "file": "pet-rig/preview.js",
            "role": "preview",
            "bytes": 9442,
            "sha256": "f7dae27388ae41c8a5d895649965fcfc77a1e9552f1ce6fd47995c8b493a758b"
          },
          {
            "id": "mm-canvas-pet-rig-preview-data-js",
            "file": "pet-rig/preview-data.js",
            "role": "preview",
            "bytes": 1373728,
            "sha256": "20676d25233d9b53eb9857fd228f3452b906f13e1ba493657e66c68b6f88cbb2"
          },
          {
            "id": "mm-canvas-pet-rig-motion-js",
            "file": "pet-rig/motion.js",
            "role": "preview",
            "bytes": 24778,
            "sha256": "84f669faaf265a5c7c6d9276a773bf911333dd2549e94e45ff695621cec20947"
          }
        ],
        "reusedSources": [
          {
            "id": "mm-canvas-pet-rig-reuse-design-runtime-assets-pets-pu-tong-svg",
            "path": "design/runtime-assets/pets/pu-tong.svg",
            "sha256": "cb80abf040b183f684ebfdb7a464d7ca649cd9bcff8fae2d906b741b4cbfc802",
            "note": "verbatim path data; master untouched（verbatim SVG path data; regrouped only, master untouched）"
          },
          {
            "id": "mm-canvas-pet-rig-reuse-design-pet-ip-pu-tong-expressions-svg",
            "path": "design/pet-ip/pu-tong/expressions.svg",
            "sha256": "70d8d91fe8c8e1f1ce49eb0d91c581c860ec3d2a9c3e7cf86802038649718501",
            "note": "verbatim path data; master untouched（verbatim SVG path data; regrouped only, master untouched）"
          },
          {
            "id": "mm-canvas-pet-rig-reuse-design-runtime-assets-pets-dou-hao-wei-svg",
            "path": "design/runtime-assets/pets/dou-hao-wei.svg",
            "sha256": "381006fbbfc02bace715ba1e40a34c7d7889fffd601172f1bd2133bca137e8da",
            "note": "verbatim path data; master untouched（verbatim SVG path data; regrouped only, master untouched）"
          },
          {
            "id": "mm-canvas-pet-rig-reuse-design-pet-ip-dou-hao-wei-expressions-actions-svg",
            "path": "design/pet-ip/dou-hao-wei/expressions-actions.svg",
            "sha256": "01c4caf6780515953cb882069475ccc758a551ee919eb1cab9ce3093a9ebdd98",
            "note": "verbatim path data; master untouched（verbatim SVG path data; regrouped only, master untouched）"
          },
          {
            "id": "mm-canvas-pet-rig-reuse-design-runtime-assets-pets-tuan-yi-zai-svg",
            "path": "design/runtime-assets/pets/tuan-yi-zai.svg",
            "sha256": "8a8c1396559e2dd4c68f3a1c2845c7b2715327a421ff86cb008c5cacdd3395e8",
            "note": "verbatim path data; master untouched（verbatim SVG path data; regrouped only, master untouched）"
          },
          {
            "id": "mm-canvas-pet-rig-reuse-design-pet-ip-tuan-yi-zai-expressions-actions-svg",
            "path": "design/pet-ip/tuan-yi-zai/expressions-actions.svg",
            "sha256": "6230c267a862b8d03759345badc6a2e094e0bf40cd6df2b408934ba6f8209707",
            "note": "verbatim path data; master untouched（verbatim SVG path data; regrouped only, master untouched）"
          }
        ],
        "ids": [
          "mm-canvas-pet-rig-pu-tong",
          "mm-canvas-pet-rig-pu-tong-shadow",
          "mm-canvas-pet-rig-pu-tong-tail",
          "mm-canvas-pet-rig-pu-tong-ear-left",
          "mm-canvas-pet-rig-pu-tong-ear-right",
          "mm-canvas-pet-rig-pu-tong-foot-left",
          "mm-canvas-pet-rig-pu-tong-foot-right",
          "mm-canvas-pet-rig-pu-tong-body",
          "mm-canvas-pet-rig-pu-tong-head",
          "mm-canvas-pet-rig-pu-tong-expression-joy",
          "mm-canvas-pet-rig-dou-hao-wei",
          "mm-canvas-pet-rig-dou-hao-wei-shadow",
          "mm-canvas-pet-rig-dou-hao-wei-tail",
          "mm-canvas-pet-rig-dou-hao-wei-fin-left",
          "mm-canvas-pet-rig-dou-hao-wei-fin-right",
          "mm-canvas-pet-rig-dou-hao-wei-foot-rear-left",
          "mm-canvas-pet-rig-dou-hao-wei-foot-rear-right",
          "mm-canvas-pet-rig-dou-hao-wei-foot-front-left",
          "mm-canvas-pet-rig-dou-hao-wei-foot-front-right",
          "mm-canvas-pet-rig-dou-hao-wei-body",
          "mm-canvas-pet-rig-dou-hao-wei-head",
          "mm-canvas-pet-rig-dou-hao-wei-expression-joy",
          "mm-canvas-pet-rig-dou-hao-wei-pose-side-shadow",
          "mm-canvas-pet-rig-dou-hao-wei-pose-side-tail",
          "mm-canvas-pet-rig-dou-hao-wei-pose-side-fins",
          "mm-canvas-pet-rig-dou-hao-wei-pose-side-feet",
          "mm-canvas-pet-rig-dou-hao-wei-pose-side-body",
          "mm-canvas-pet-rig-dou-hao-wei-pose-side-head",
          "mm-canvas-pet-rig-tuan-yi-zai",
          "mm-canvas-pet-rig-tuan-yi-zai-shadow",
          "mm-canvas-pet-rig-tuan-yi-zai-wing-left",
          "mm-canvas-pet-rig-tuan-yi-zai-wing-right",
          "mm-canvas-pet-rig-tuan-yi-zai-foot-left",
          "mm-canvas-pet-rig-tuan-yi-zai-foot-right",
          "mm-canvas-pet-rig-tuan-yi-zai-body",
          "mm-canvas-pet-rig-tuan-yi-zai-head",
          "mm-canvas-pet-rig-tuan-yi-zai-expression-joy",
          "mm-canvas-pet-rig-tuan-yi-zai-pose-ring-wing-left",
          "mm-canvas-pet-rig-tuan-yi-zai-pose-ring-wing-right"
        ],
        "timeline": {
          "module": "pet-rig/motion.js",
          "phases": [
            "idle",
            "casting",
            "active",
            "resolve"
          ],
          "reducedMotion": "phase-terminal-static-frame",
          "entries": [
            {
              "id": "mm-canvas-pet-rig-timeline-phase-idle",
              "scope": "phase:idle",
              "durationMs": 2400,
              "easing": "sineInOut",
              "loop": true
            },
            {
              "id": "mm-canvas-pet-rig-timeline-phase-casting",
              "scope": "phase:casting",
              "durationMs": 900,
              "easing": "easeOutCubic",
              "loop": false
            },
            {
              "id": "mm-canvas-pet-rig-timeline-phase-active",
              "scope": "phase:active",
              "durationMs": 1200,
              "easing": "easeInOutCubic",
              "loop": false
            },
            {
              "id": "mm-canvas-pet-rig-timeline-phase-resolve",
              "scope": "phase:resolve",
              "durationMs": 900,
              "easing": "easeOutCubic",
              "loop": false
            }
          ]
        },
        "staticTerminal": {
          "files": [
            "pet-rig/proof.svg"
          ],
          "via": "reducedMotion=phase-terminal-static-frame（相位静态终帧）+ proof.svg 部件爆炸图"
        },
        "preview": {
          "entry": "pet-rig/preview.html",
          "files": [
            "pet-rig/preview.html",
            "pet-rig/preview.js",
            "pet-rig/preview-data.js",
            "pet-rig/motion.js"
          ]
        }
      },
      {
        "domain": "cards",
        "dir": "cards",
        "title": "卡片翻面程序时间轴与四状态视觉",
        "description": "520ms easeInOutCubic 程序翻面（|cos| 横缩 + 中点恰一次换面）+ candidate/precise/matched/mismatch 四状态语义覆盖层；不制作整套翻牌序列帧。",
        "schema": "design/canvas-assets/cards",
        "manifest": {
          "file": "cards/manifest.json",
          "sha256": "34838ce85b8d8cf49b19b026b83e11a106230a14805d2d83f7929f00a3105bea"
        },
        "productionWriteback": false,
        "productionWritebackEvidence": "manifest.meta.productionWriteback === false",
        "generator": {
          "file": "cards/generate.mjs",
          "sha256": "857b57ff4e20f9a9f930f12a0553bdc189a99d839599bcb1aadb88159db332a4",
          "declared": true
        },
        "assets": [
          {
            "id": "mm-canvas-cards-card-back-svg",
            "file": "cards/card-back.svg",
            "role": "card-back-svg",
            "bytes": 1468,
            "sha256": "28d29e8c6ae3c9e250c57e25dc4f7137484c03b7684d7e4f47165ebf79677a75"
          },
          {
            "id": "mm-canvas-cards-card-back-png",
            "file": "cards/card-back.png",
            "role": "card-back-png",
            "bytes": 19114,
            "sha256": "1a323db470cfa5f08f38270b70dcbf336bf22afcaae25d7f2010bc80359830c7",
            "width": 268,
            "height": 316
          },
          {
            "id": "mm-canvas-cards-proof",
            "file": "cards/proof.svg",
            "role": "proof",
            "bytes": 68791,
            "sha256": "b482b3f4c522062bdd0da7f5487466fb635ceb8f044f7d197a2e4d084eaff843"
          },
          {
            "id": "mm-canvas-cards-preview-motion",
            "file": "cards/motion.js",
            "role": "motion",
            "bytes": 9352,
            "sha256": "934f4d0a9c76c9f90d79a3b4837c6696654e4f37daa014aa83f7c9bfc2f5b19b"
          },
          {
            "id": "mm-canvas-cards-preview-html",
            "file": "cards/preview.html",
            "role": "preview",
            "bytes": 4378,
            "sha256": "62389c5d438ada2eb41ce080c00578f146ffbdb519316bcecd9262c7463dd226"
          },
          {
            "id": "mm-canvas-cards-preview-js",
            "file": "cards/preview.js",
            "role": "preview",
            "bytes": 16101,
            "sha256": "8a07d535d582308188586aa936a7e02598e9bd67f919a534d83efd26732d9dc3"
          },
          {
            "id": "mm-canvas-cards-preview-data",
            "file": "cards/preview-data.js",
            "role": "preview",
            "bytes": 47594,
            "sha256": "81ce1c2dbd2fef8ae21a68b9400b67f31e456e2c8d5c36bf244d34fa071e7c87"
          }
        ],
        "reusedSources": [
          {
            "id": "mm-canvas-cards-reuse-fruit-apple",
            "path": "design/runtime-assets/fruits/apple.svg",
            "sha256": "31267470982fd32ae94f3987d1624cbbdd5741e78bdf23e7474485e927b4c75a",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-pear",
            "path": "design/runtime-assets/fruits/pear.svg",
            "sha256": "d2e5b27d23370de41c0f16153d8728442f798771e84311ca109be5214d872b73",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-orange",
            "path": "design/runtime-assets/fruits/orange.svg",
            "sha256": "40c6e3fa75d7b109e5a02d07fd7097261bdd2056889105e2123bb4edff50e419",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-lemon",
            "path": "design/runtime-assets/fruits/lemon.svg",
            "sha256": "468f64b73d7f69e88afd1485f6d02f5a2766341eb2b8b70ce5a2bad66cf03cf7",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-banana",
            "path": "design/runtime-assets/fruits/banana.svg",
            "sha256": "cca07f160c80102f3f22ebde9c2c063bba914a42720b99ad3c41a1264de9c30b",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-watermelon",
            "path": "design/runtime-assets/fruits/watermelon.svg",
            "sha256": "b34d396dd4b7bba66c85d453a251f18715b6470f9a4bf6d9f98652477ebc6bcd",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-grapes",
            "path": "design/runtime-assets/fruits/grapes.svg",
            "sha256": "49c12b60cbb69ffb9c1aa373de7c6d6bcaf6d550853fd74cd71a28cfb885dfc5",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-strawberry",
            "path": "design/runtime-assets/fruits/strawberry.svg",
            "sha256": "cd90e40e424119a22c924460a179e7fe80d12553528f4e036a10afba5126fc70",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-pineapple",
            "path": "design/runtime-assets/fruits/pineapple.svg",
            "sha256": "0d578f67d590cab9df093e73f27c4b243aec6c9029991b91dcc4e1a5c8d95b75",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-kiwi",
            "path": "design/runtime-assets/fruits/kiwi.svg",
            "sha256": "247236889ed25cfc70ddff12b66abc1bbce82fc4903fd1810a71ca7aa93d2a19",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-cherries",
            "path": "design/runtime-assets/fruits/cherries.svg",
            "sha256": "27fae068e6c41053265301cf62c953350b8be690ba07df62b14fc566af8c4d6c",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-mango",
            "path": "design/runtime-assets/fruits/mango.svg",
            "sha256": "e9678c8d5cda60a21752f187c0b35fbb2b5eeee653e9006c259bde4a3e2f00a1",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-peach",
            "path": "design/runtime-assets/fruits/peach.svg",
            "sha256": "1fa0cb1557c266b9528fdc4f3725be36ed4d4b039fab23e58b12b69e6f33ca38",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-coconut",
            "path": "design/runtime-assets/fruits/coconut.svg",
            "sha256": "a4d7b7af7ab445349e555d7877f2664b42b08acad38ee302fccb8b9ac8d4f301",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-fruit-blueberry",
            "path": "design/runtime-assets/fruits/blueberry.svg",
            "sha256": "b8b6c0a9ea79b039ea44bfdbc0ef82223b9eaafd6d00021baf4a1308cc07a868",
            "note": "复用固定 15 水果原图（无增删、未修改）"
          },
          {
            "id": "mm-canvas-cards-reuse-design-tokens",
            "path": "design/ui-prototype/design-tokens.json",
            "sha256": "cc15ab041d8236ea7dc4c09a10cd4801ba450936a31b05ee70cfdb84cc5a8331",
            "note": "色值 token 来源（design/ui-prototype/design-tokens.json）"
          }
        ],
        "ids": [
          "mm-canvas-cards-card-back",
          "mm-canvas-cards-flip",
          "mm-canvas-cards-state-candidate",
          "mm-canvas-cards-state-precise",
          "mm-canvas-cards-state-matched",
          "mm-canvas-cards-state-mismatch",
          "mm-canvas-cards-fruit-apple",
          "mm-canvas-cards-fruit-pear",
          "mm-canvas-cards-fruit-orange",
          "mm-canvas-cards-fruit-lemon",
          "mm-canvas-cards-fruit-banana",
          "mm-canvas-cards-fruit-watermelon",
          "mm-canvas-cards-fruit-grapes",
          "mm-canvas-cards-fruit-strawberry",
          "mm-canvas-cards-fruit-pineapple",
          "mm-canvas-cards-fruit-kiwi",
          "mm-canvas-cards-fruit-cherries",
          "mm-canvas-cards-fruit-mango",
          "mm-canvas-cards-fruit-peach",
          "mm-canvas-cards-fruit-coconut",
          "mm-canvas-cards-fruit-blueberry"
        ],
        "timeline": {
          "module": "cards/motion.js",
          "reducedMotion": "立即换面（durationMs=0，无横向缩放/整体缩放/明暗动画）",
          "entries": [
            {
              "id": "mm-canvas-cards-timeline-flip",
              "scope": "flip",
              "durationMs": 520,
              "easing": "easeInOutCubic",
              "midpointSwapFraction": 0.5
            },
            {
              "id": "mm-canvas-cards-timeline-flip-reduced",
              "scope": "flip:reducedMotion",
              "durationMs": 0,
              "reduced": true
            },
            {
              "id": "mm-canvas-cards-timeline-state-candidate",
              "scope": "state:candidate",
              "kind": "breath",
              "durationMs": 2400
            },
            {
              "id": "mm-canvas-cards-timeline-state-precise",
              "scope": "state:precise",
              "kind": "pulse",
              "durationMs": 1200
            },
            {
              "id": "mm-canvas-cards-timeline-state-matched",
              "scope": "state:matched",
              "kind": "pop",
              "durationMs": 480
            },
            {
              "id": "mm-canvas-cards-timeline-state-mismatch",
              "scope": "state:mismatch",
              "kind": "shake",
              "durationMs": 520
            }
          ]
        },
        "staticTerminal": {
          "files": [
            "cards/proof.svg"
          ],
          "via": "reducedMotion 翻面立即换面 + 四状态静态终值（形状/图形/文字三维度传达语义）"
        },
        "preview": {
          "entry": "cards/preview.html",
          "files": [
            "cards/preview.html",
            "cards/preview.js",
            "cards/preview-data.js",
            "cards/motion.js"
          ]
        }
      },
      {
        "domain": "hints",
        "dir": "hints",
        "title": "棋盘提示 · 路径/粒子时间轴与语义图集",
        "description": "casting 260ms → active 800ms → resolve 140ms 程序时间轴（藤蔓 reveal、沿线粒子、八向箭头与脚印、精准双环）；图集只承载静态语义帧，卡心留空。",
        "schema": "memory-match.hints.atlas.v1",
        "manifest": {
          "file": "hints/manifest.json",
          "sha256": "be793d30c705fe58ea46bb2d09965c3e00cc2d52e63986cfdb9f41f68640031b"
        },
        "productionWriteback": false,
        "productionWritebackEvidence": "manifest.source_policy 零外部素材/零网络；产物全部位于 design 目录（audit 结构性验证无路径落入 miniprogram/）",
        "generator": {
          "file": "hints/generate.mjs",
          "sha256": "c051acea9f25cfffc788555363a6b36bbfecaa632a904ddeefa820e07e130a9c",
          "declared": true
        },
        "assets": [
          {
            "id": "mm-canvas-hints-atlas-png",
            "file": "hints/sprites.png",
            "role": "atlas-png",
            "bytes": 8896,
            "sha256": "b731292aaeb76e7f17ac1eb58c700edcda9d1e25fafeba0e4d75618dbb7609bd",
            "width": 384,
            "height": 288
          },
          {
            "id": "mm-canvas-hints-atlas-svg",
            "file": "hints/sprites.svg",
            "role": "atlas-svg",
            "bytes": 20332,
            "sha256": "9bd388e70d680814210c57b82344579382fc9dc845439c550fce70315745cdbb"
          },
          {
            "id": "mm-canvas-hints-proof",
            "file": "hints/proof.svg",
            "role": "proof",
            "bytes": 38203,
            "sha256": "f6e02327914ca273ddf0c1b23eb53c8d408899dfb6187c3b3685e3f176f68d40"
          },
          {
            "id": "mm-canvas-hints-src-path-motion-js",
            "file": "hints/path-motion.js",
            "role": "motion",
            "bytes": 19974,
            "sha256": "4674889d62b26e93c693fe547467c86fcd5eaf32c104d2336aac8d8f5d0d9d3d"
          },
          {
            "id": "mm-canvas-hints-src-preview-html",
            "file": "hints/preview.html",
            "role": "preview",
            "bytes": 3946,
            "sha256": "a67c13cd377a3c544719f2f38ad0cc6b8d972dd0ba0f2b37856d582b1e43cb62"
          },
          {
            "id": "mm-canvas-hints-src-preview-js",
            "file": "hints/preview.js",
            "role": "preview",
            "bytes": 11964,
            "sha256": "7b6aeace0f90955aaa7baa2d4d939e92cdd8b5d7506e173079a2d20cfdab84b1"
          },
          {
            "id": "mm-canvas-hints-src-preview-data-js",
            "file": "hints/preview-data.js",
            "role": "preview",
            "bytes": 2764,
            "sha256": "89a16d439dd081c59c36445dda333dc65890e059825a723813c3e4d6e678bc66"
          },
          {
            "id": "mm-canvas-hints-src-hints-test-mjs",
            "file": "hints/hints.test.mjs",
            "role": "test",
            "bytes": 25937,
            "sha256": "94c0a9663a580606727bc888bf6289c18eff4d64577922881d59b23dd8fd3f55"
          },
          {
            "id": "mm-canvas-hints-src-readme-md",
            "file": "hints/README.md",
            "role": "doc",
            "bytes": 5362,
            "sha256": "e2bbc1b73d338fe2b89bd2f3f6d0f2b22e844215bf8ea5191148aa49a1ccaee7"
          }
        ],
        "reusedSources": [],
        "ids": [
          "mm-canvas-hints-atlas",
          "mm-canvas-hints-timeline",
          "mm-canvas-hints-sprite-leaf-print",
          "mm-canvas-hints-sprite-paw-print",
          "mm-canvas-hints-sprite-arrow",
          "mm-canvas-hints-sprite-ring-pair",
          "mm-canvas-hints-sprite-wing-arc"
        ],
        "timeline": {
          "module": "hints/path-motion.js",
          "reducedMotion": "reducedMotion=true 直接绘制上述静态语义帧（等价 t=duration 终态）",
          "entries": [
            {
              "id": "mm-canvas-hints-timeline-total",
              "scope": "total",
              "durationMs": 1200,
              "easing": "linear"
            },
            {
              "id": "mm-canvas-hints-timeline-phase-casting",
              "scope": "phase:casting",
              "durationMs": 260,
              "easing": "easeInOutQuad"
            },
            {
              "id": "mm-canvas-hints-timeline-phase-active",
              "scope": "phase:active",
              "durationMs": 800,
              "easing": "easeOutCubic"
            },
            {
              "id": "mm-canvas-hints-timeline-phase-resolve",
              "scope": "phase:resolve",
              "durationMs": 140,
              "easing": "easeOutCubic"
            }
          ]
        },
        "staticTerminal": {
          "files": [
            "hints/proof.svg"
          ],
          "via": "terminal_semantics 三类静态语义帧（reducedMotion = t=duration 终态）"
        },
        "preview": {
          "entry": "hints/preview.html",
          "files": [
            "hints/preview.html",
            "hints/preview.js",
            "hints/preview-data.js",
            "hints/path-motion.js"
          ]
        }
      },
      {
        "domain": "background",
        "dir": "background",
        "title": "浮岛动态背景 · 分层图集与环境纯计算",
        "description": "8 层透明图集 + 云雾/光斑/漂浮叶固定种子纯计算运动（同 seed 同 timeMs 逐字段一致）；安全区纪律 + reducedMotion 静态合成；无整张 GIF。",
        "schema": "memory-match.background.v1",
        "manifest": {
          "file": "background/manifest.json",
          "sha256": "126c45517d792abb26b106357289bf9b47acf42e3a3c4829b8637d044e2dc0e3"
        },
        "productionWriteback": false,
        "productionWritebackEvidence": "manifest.meta.gifPolicy 禁 GIF、纯计算运动；产物全部位于 design 目录（audit 结构性验证无路径落入 miniprogram/）",
        "generator": {
          "file": "background/generate.mjs",
          "sha256": "acc25c7dd937cd832977eda72abfc1eca4053e030cc282c55325ae5d912ebc6b",
          "declared": false
        },
        "assets": [
          {
            "id": "mm-canvas-background-atlas-png",
            "file": "background/layers.png",
            "role": "atlas-png",
            "bytes": 47176,
            "sha256": "4815df47a9ef4fa498ad776d63095ea0e8313c509e8b1a8ca94621448063816a",
            "width": 1024,
            "height": 320
          },
          {
            "id": "mm-canvas-background-atlas-svg",
            "file": "background/layers.svg",
            "role": "atlas-svg",
            "bytes": 8179,
            "sha256": "94d9f1370157f454fd59bce5512d474130991947fb1642b8fd284c43f0e177a6"
          },
          {
            "id": "mm-canvas-background-static-png",
            "file": "background/static.png",
            "role": "static-png",
            "bytes": 37496,
            "sha256": "3e814521f42493078419f4077d665492d5b8f8e207bcf107b1adddb84aadeb2e",
            "width": 390,
            "height": 844
          },
          {
            "id": "mm-canvas-background-static-svg",
            "file": "background/static.svg",
            "role": "static-svg",
            "bytes": 15473,
            "sha256": "1c0281fd16f49470fd96c9d020e80aa7487f94069dc1e2e9a63421c437be2d26"
          },
          {
            "id": "mm-canvas-background-proof",
            "file": "background/proof.svg",
            "role": "proof",
            "bytes": 47654,
            "sha256": "ed6716d26b2ecc7448ed3dfe53518c4bbe203942042f3521552a9acf718685b8"
          },
          {
            "id": "mm-canvas-background-preview-html",
            "file": "background/preview.html",
            "role": "preview",
            "bytes": 6745,
            "sha256": "34cb3f397467f3700e1baa6694463ca1cc0f2258c69f2196f0a84944f50eeb86"
          },
          {
            "id": "mm-canvas-background-preview-js",
            "file": "background/preview.js",
            "role": "preview",
            "bytes": 38098,
            "sha256": "0f8c8752d37d824cfbc49446464c1504548002cebe15277fca33d83eb4a79aad"
          },
          {
            "id": "mm-canvas-background-preview-data-js",
            "file": "background/preview-data.js",
            "role": "preview",
            "bytes": 18737,
            "sha256": "e65731f75073ddc411c9872c3453a7e46824f46d8c607af529e141682b0416ad"
          },
          {
            "id": "mm-canvas-background-environment-js",
            "file": "background/environment.js",
            "role": "motion",
            "bytes": 11853,
            "sha256": "521bd99dcbc8558a6c0a763e82ef5874d6fd3ed405eff7feb4ae97baefda16d4"
          }
        ],
        "reusedSources": [
          {
            "id": "mm-canvas-background-reuse-design-tokens",
            "path": "design/ui-prototype/design-tokens.json",
            "sha256": "cc15ab041d8236ea7dc4c09a10cd4801ba450936a31b05ee70cfdb84cc5a8331",
            "note": "天空渐变 token 来源（design/ui-prototype/design-tokens.json）"
          }
        ],
        "ids": [
          "mm-canvas-background-atlas",
          "mm-canvas-background-static",
          "mm-canvas-background-layer-far-island",
          "mm-canvas-background-layer-near-island",
          "mm-canvas-background-layer-cloud-a",
          "mm-canvas-background-layer-cloud-b",
          "mm-canvas-background-layer-light-spot",
          "mm-canvas-background-layer-leaf-a",
          "mm-canvas-background-layer-leaf-b",
          "mm-canvas-background-layer-leaf-c",
          "mm-canvas-background-loop-cloud-drift-a",
          "mm-canvas-background-loop-cloud-drift-b",
          "mm-canvas-background-loop-light-breathe",
          "mm-canvas-background-loop-leaf-float-a",
          "mm-canvas-background-loop-leaf-float-b",
          "mm-canvas-background-loop-leaf-float-c"
        ],
        "timeline": {
          "module": "background/environment.js",
          "reducedMotion": "reducedMotion=true：t 固定为 0，全部粒子回到基准位，dx/dy/rotationDelta/opacityDelta/scaleDelta 均为 0；渲染端使用 static.svg / static.png 静态合成，不加载任何 GIF。",
          "entries": [
            {
              "id": "mm-canvas-background-timeline-loop-cloud-drift-a",
              "scope": "loop:cloud",
              "durationMs": 96000,
              "easing": "easeInOutSine",
              "loop": true
            },
            {
              "id": "mm-canvas-background-timeline-loop-cloud-drift-b",
              "scope": "loop:cloud",
              "durationMs": 120000,
              "easing": "easeInOutSine",
              "loop": true
            },
            {
              "id": "mm-canvas-background-timeline-loop-light-breathe",
              "scope": "loop:light",
              "durationMs": 9000,
              "easing": "easeInOutSine",
              "loop": true
            },
            {
              "id": "mm-canvas-background-timeline-loop-leaf-float-a",
              "scope": "loop:leaf",
              "durationMs": 15000,
              "easing": "easeInOutSine",
              "loop": true
            },
            {
              "id": "mm-canvas-background-timeline-loop-leaf-float-b",
              "scope": "loop:leaf",
              "durationMs": 18000,
              "easing": "easeInOutSine",
              "loop": true
            },
            {
              "id": "mm-canvas-background-timeline-loop-leaf-float-c",
              "scope": "loop:leaf",
              "durationMs": 21000,
              "easing": "easeInOutSine",
              "loop": true
            }
          ]
        },
        "staticTerminal": {
          "files": [
            "background/static.png",
            "background/static.svg",
            "background/proof.svg"
          ],
          "via": "reducedMotion t=0 静态合成（static.png / static.svg）+ proof.svg 分层爆炸图"
        },
        "preview": {
          "entry": "background/preview.html",
          "files": [
            "background/preview.html",
            "background/preview.js",
            "background/preview-data.js",
            "background/environment.js"
          ]
        }
      }
    ],
    "overview": {
      "entry": "index.html",
      "files": [
        "index.html",
        "preview.js",
        "preview-data.js",
        "manifest.json",
        "README.md",
        "build.mjs",
        "audit.test.mjs"
      ],
      "domainPreviews": [
        "pet-rig/preview.html",
        "cards/preview.html",
        "hints/preview.html",
        "background/preview.html"
      ]
    },
    "totals": {
      "domains": 4,
      "assets": 36,
      "reusedSources": 23,
      "ids": 162
    }
  },
  "ui": {
    "navLabels": {
      "pet-rig": "① PetRig 三宠",
      "cards": "② 卡片翻面",
      "hints": "③ 棋盘提示",
      "background": "④ 动态背景"
    },
    "caps": {
      "pet-rig": [
        "选择三宠 × idle/casting/active/resolve 四相位",
        "播放/暂停 · 跳到终态 · 拖动毫秒时间轴",
        "pivot/anchor 与 bounds/zIndex 可视化",
        "reducedMotion 静态终态（响应系统减少动态设置）",
        "查看当前 atlas 与逐部件 role/pivot/zIndex"
      ],
      "cards": [
        "播放/暂停 · 复位 · 中点前一帧/换面帧",
        "拖动 0–520ms 时间轴",
        "切换 15 水果（复用原图）",
        "切换 candidate/precise/matched/mismatch 四状态",
        "翻面方向 back↔front 对照",
        "减少动态 reducedMotion 版"
      ],
      "hints": [
        "三类提示场景（候选藤蔓/方向脚印/精准双环）",
        "播放/暂停 · 拖动 0–1200ms 时间轴",
        "显式输入参数（candidateIds/方向+脚印数/revealedIds）",
        "卡心留空与静态语义帧对照",
        "减少动态 reducedMotion 终态"
      ],
      "background": [
        "play/pause · speed · time 拖动",
        "safe-zone-overlay 安全区叠加",
        "reducedMotion 静态合成",
        "dynamic-vs-static 动静对照",
        "390×844 / 320×568 双视口"
      ]
    },
    "badges": [
      "LAB ONLY · 设计实验室（非生产资产）",
      "productionWriteback:false · 不回写生产"
    ]
  }
};

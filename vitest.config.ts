import { defaultExclude, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // 单元测试始终优先消费 TS 类型源；微信运行包可直接加载同名 CommonJS 产物。
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'],
  },
  test: {
    // 设计母版使用 node:test 独立验收，不进入小程序 Vitest 收集。
    exclude: [...defaultExclude, '**/design/**'],
  },
});

// 微信小游戏入口：只启动单 Canvas 总装，不注册小程序页面或应用外壳。
import { startMemoryMatchGame } from './game/main';

export const gameReady = startMemoryMatchGame();
export {
  MemoryMatchGame,
  createGameApp,
  createMemoryMatchGame,
  startGame,
  startMemoryMatchGame,
} from './game/main';
export type {
  MemoryMatchGameDiagnostics,
  MemoryMatchGameOptions,
} from './game/main';

// 保留 Promise 拒绝供宿主/集成测试观测，绝不静默伪装启动成功。
void gameReady;

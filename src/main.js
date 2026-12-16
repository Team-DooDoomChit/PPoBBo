import './styles/main.css';
import './styles/ui.css';
import './styles/modals.css';
import { eventBus } from './core/EventBus.js';
import { SceneManager } from './three/SceneManager.js';
import { Arcade } from './three/Arcade.js';
import { ClawGame } from './physics/ClawGame.js';
import { ScreenRouter } from './ui/ScreenRouter.js';
import { HUD } from './ui/HUD.js';
import { MainScreen } from './ui/screens/MainScreen.js';
import { MachineSelectScreen } from './ui/screens/MachineSelectScreen.js';
import { GameScreen } from './ui/screens/GameScreen.js';
import { CollectionScreen } from './ui/screens/CollectionScreen.js';
import { setupModals } from './ui/modals/index.js';
import { isModalOpen } from './ui/modal.js';
import { inputState } from './core/InputState.js';
import { setupKeyboardInput } from './integration/KeyboardInput.js';
import { setupMotionBinding } from './integration/MotionBinding.js';
import { setupMotion } from './motion/setupMotion.js';
import { setupSound } from './audio/setupSound.js';
// 구글 로그인(선택): 불러오면 로그인 상태를 확인하고, 로그인 중이면 기록을 클라우드와 맞춘다 (#38)
import { auth } from './integration/auth.js';
import { preloadDollModels } from './three/DollPreview.js';
import { DOLLS } from './data/dolls.js';
import { inject, track } from '@vercel/analytics';
import { setupAnalytics } from './integration/analytics.js';
import { gameApi } from './integration/gameApi.js';
import { toast } from './ui/toast.js';

// Vercel Web Analytics: 배포된 사이트에서만 방문·페이지 조회와 플레이 이벤트(#104, docs/ANALYTICS.md)를 모은다
// (쿠키·개인정보·카메라 영상 없음, 로컬 개발에서는 보내지 않음)
if (import.meta.env.PROD) {
  inject();
  setupAnalytics({ track });
}

// .glb 인형 모델이 있으면 미리 받아 둔다 (기계 안 인형·썸네일이 처음부터 .glb로 보이도록)
preloadDollModels(DOLLS);

const sceneManager = new SceneManager(document.getElementById('scene'));
const arcade = new Arcade(sceneManager);
// 기계마다 인형 배치(물리 사전 안정화)에 수십 ms가 걸린다.
// 첫 화면을 먼저 그린 뒤 한 대씩 만들고, 그 전에 게임 화면에 들어가면 그때 바로 만든다.
const games = new Map();
const getGame = (id) => {
  if (!games.has(id)) games.set(id, new ClawGame(arcade.getMachine(id)));
  return games.get(id);
};
[...arcade.machines.keys()].forEach((id, i) => setTimeout(() => getGame(id), 100 * (i + 1)));
let activeGame = null;

const uiRoot = document.getElementById('ui');
const router = new ScreenRouter(uiRoot, {
  sceneManager,
  arcade,
  getGame,
  setActiveGame: (game) => (activeGame = game),
});
const hud = new HUD(uiRoot, router);
router.ctx.hud = hud;

router
  .register('main', MainScreen)
  .register('select', MachineSelectScreen)
  .register('game', GameScreen)
  .register('collection', CollectionScreen);

hud.addAction('📖 도감', () => router.go('collection'), '인형 도감');

// 입력(모션/키보드) → 3D 바인딩이 먼저 돌고, 그 다음 물리를 진행한다
setupKeyboardInput();
setupMotionBinding({ sceneManager, arcade, router, getActiveGame: () => activeGame });
// 물리는 현재 플레이 중인 기계만 시뮬레이션한다 (나머지는 쌓인 상태로 정지)
// 모달이 열려 있는 동안은 일시정지 (집게·타이머가 모달 뒤에서 움직이지 않도록)
sceneManager.onUpdate((dt) => !isModalOpen() && activeGame?.update(dt));

router.go('main');
setupModals(hud);
// 저장소를 쓸 수 없는 브라우저면 새로고침 때 기록이 사라진다고 알린다 (#135)
if (!gameApi.isStoragePersistent()) {
  toast('⚠️ 이 브라우저에서는 기록이 저장되지 않아요. 새로고침하면 골드·도감이 사라져요 (시크릿 모드·사이트 데이터 차단을 꺼 주세요)', {
    type: 'warn',
    duration: 8000,
  });
}
// 배경음·효과음 (#83): 첫 클릭·키 입력 뒤부터 소리가 난다
const sound = setupSound({ hud, sceneManager, getActiveGame: () => activeGame });
// 웹캠 모션 인식 (게임 화면에 들어가면 카메라 켜짐)
const motion = setupMotion();

if (import.meta.env.DEV) window.__ppobbo = { sceneManager, arcade, games, router, eventBus, inputState, motion, sound, auth };
sceneManager.start();
eventBus.emit('app:ready');

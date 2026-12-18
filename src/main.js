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
import { setupAccount } from './ui/account.js';
import { isModalOpen } from './ui/modal.js';
import { inputState } from './core/InputState.js';
import { setupKeyboardInput } from './integration/KeyboardInput.js';
import { setupMotionBinding } from './integration/MotionBinding.js';
import { setupMotion } from './motion/setupMotion.js';
import { createSoundEngine, setupSound } from './audio/setupSound.js';
// 구글 로그인(선택): 불러오면 로그인 상태를 확인하고, 로그인 중이면 기록을 클라우드와 맞춘다 (#38)
import { auth } from './integration/auth.js';
import { preloadDollModels } from './three/DollPreview.js';
import { finishPosterThumbnails } from './three/machinePoster.js';
import { DOLLS } from './data/dolls.js';
import { inject, track } from '@vercel/analytics';
import { setupAnalytics } from './integration/analytics.js';
import { gameApi } from './integration/gameApi.js';
import { toast } from './ui/toast.js';
import { createBootLoader, nextFrame } from './ui/bootLoader.js';

// Vercel Web Analytics: 배포된 사이트에서만 방문·페이지 조회와 플레이 이벤트(#104, docs/ANALYTICS.md)를 모은다
// (쿠키·개인정보·카메라 영상 없음, 로컬 개발에서는 보내지 않음)
if (import.meta.env.PROD) {
  inject();
  setupAnalytics({ track });
}

// 첫 로딩 화면: 단계마다 한 프레임 쉬어 진행 막대가 그려지게 한다 (준비가 끝나면 셔터처럼 올라감)
const boot = createBootLoader();
// 배경음(로비 곡)은 로딩 화면부터 (브라우저 제한으로 첫 클릭·키 입력 뒤에 들린다. 그 전엔 안내를 띄움)
// 로딩 중엔 화면이 몇 초씩 멈추므로, 음을 몇 초 앞까지 미리 예약해 끊기지 않게 한다
const sound = createSoundEngine();
sound.setLongLookahead(true);
if (!gameApi.getSettings().soundMuted) {
  boot.showSoundHint(true);
  const hideHint = () => sound.unlocked && boot.showSoundHint(false);
  for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, hideHint, { passive: true });
}
const ENTRANCE_MS = 1500; // 셔터가 올라가고 상단 바·메뉴가 다 들어올 때까지
try {
  await start();
} catch (err) {
  console.error('[PPoBBo] 시작하지 못했어요', err);
  boot.fail();
}

async function start() {
  boot.step(0.12, '오락실 문 여는 중…');
  await nextFrame();

  // .glb 인형 모델이 있으면 미리 받아 둔다 (기계 안 인형·썸네일이 처음부터 .glb로 보이도록)
  preloadDollModels(DOLLS);

  const sceneManager = new SceneManager(document.getElementById('scene'));
  boot.step(0.25, '인형뽑기 기계 들여놓는 중…');
  await nextFrame();
  const arcade = new Arcade(sceneManager);
  // 기계마다 인형 배치(물리 사전 안정화)에 시간이 꽤 걸린다 (느린 PC는 한 대에 몇 초).
  // 로딩 화면 뒤에서 한 대씩 만들고, 혹시 그 전에 게임 화면에 들어가면 그때 바로 만든다.
  const games = new Map();
  const getGame = (id) => {
    if (!games.has(id)) games.set(id, new ClawGame(arcade.getMachine(id)));
    return games.get(id);
  };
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
  setupModals(hud, { loginRequired: auth.enabled });
  // 구글 로그인 필수 (#37): 로그인 화면·기록 옮기기·프로필. Firebase 설정이 없으면(로컬 개발) 게스트로 플레이
  const account = setupAccount(hud, auth);
  // 웹캠 모션 인식 (게임 화면에 들어가면 카메라 켜짐)
  const motion = setupMotion();
  router.ctx.motion = motion; // 모션 연습(#85)에서 인식 상태(getMeter)를 읽는다

  if (import.meta.env.DEV) window.__ppobbo = { sceneManager, arcade, games, router, eventBus, inputState, motion, sound, auth };
  sceneManager.start();

  // 첫 프레임(셰이더 준비)을 로딩 화면 뒤에서 그린 다음, 기계마다 인형을 채운다
  boot.step(0.4, '조명 켜는 중…');
  await nextFrame();
  await nextFrame();
  const ids = [...arcade.machines.keys()];
  for (const [i, id] of ids.entries()) {
    boot.step(0.4 + (0.45 * i) / ids.length, `인형 채우는 중… (${i + 1}/${ids.length})`);
    await nextFrame();
    getGame(id);
  }
  // 기계 안 포스터의 인형 사진 (들어간 뒤에 하나씩 채워지는 게 보이지 않게 여기서 다 그린다)
  boot.step(0.85, '포스터 붙이는 중…');
  await nextFrame();
  await finishPosterThumbnails((done, total) => boot.step(0.85 + (0.12 * done) / total), nextFrame);
  boot.step(0.97, '거의 다 됐어요!');
  await nextFrame();

  // 로그인 필수 (#37): 로딩이 끝나면 진행 막대 자리에 로그인 버튼·안내를 띄우고, 로그인·기록 받기가 끝나면 셔터를 올린다
  if (account) {
    boot.step(1, '로그인 확인 중…');
    await account.untilPlayable(boot);
  }

  // 입장: 로딩 곡 → 로비 곡, 카메라는 위에서 오락실로 내려앉고, 셔터가 올라가며 상단 바·메뉴가 들어온다
  // 배경음·효과음 (#83): 첫 클릭·키 입력 뒤부터 소리가 난다 (🔊 버튼도 여기서 상단 바에 붙는다)
  setupSound({ engine: sound, hud, sceneManager, getActiveGame: () => activeGame });
  document.body.classList.add('app-entering');
  arcade.playIntro();
  boot.done();
  await new Promise((resolve) => setTimeout(resolve, ENTRANCE_MS));
  document.body.classList.remove('app-entering');
  sound.setLongLookahead(false);

  // 저장소를 쓸 수 없는 브라우저면 새로고침 때 기록이 사라진다고 알린다 (#135)
  // (로딩 화면에 가려지지 않게 로딩이 끝난 뒤에 띄운다)
  if (!gameApi.isStoragePersistent()) {
    toast('⚠️ 이 브라우저에서는 기록이 저장되지 않아요. 새로고침하면 골드·도감이 사라져요 (시크릿 모드·사이트 데이터 차단을 꺼 주세요)', {
      type: 'warn',
      duration: 8000,
    });
  }
  eventBus.emit('app:ready');
}

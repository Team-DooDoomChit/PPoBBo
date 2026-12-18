import { eventBus } from '../core/EventBus.js';
import { gameApi } from '../integration/gameApi.js';
import { CLAW_STATE } from '../physics/ClawController.js';
import { SoundEngine } from './SoundEngine.js';
import { SFX } from './sfx.js';
import { createRoundJudge } from './roundJudge.js';

/** 화면 → 배경음 (게임 화면만 따로) */
const TRACK_FOR_SCREEN = { game: 'game' };
const DEFAULT_TRACK = 'lobby';

const STATE_SFX = {
  [CLAW_STATE.DESCENDING]: 'drop',
  [CLAW_STATE.GRABBING]: 'close',
  [CLAW_STATE.ASCENDING]: 'lift',
  [CLAW_STATE.RELEASING]: 'release',
};

const MOTOR_FULL_SPEED = 0.3; // m/s: 이 속도면 모터 소리 최대
const WIN_GAP = 1.2; // 초: 한 판에 여러 개 들어와도 팡파레는 한 번만

/**
 * 소리 엔진만 먼저 만든다: 첫 로딩 화면부터 로딩 곡을 틀 수 있게 (첫 클릭·키 입력 뒤부터 들린다).
 * 저장된 음소거·음량을 그대로 따른다.
 */
export function createSoundEngine({ track = DEFAULT_TRACK } = {}) {
  const engine = new SoundEngine();
  engine.setSettings(gameApi.getSettings());
  // 브라우저는 사용자가 누른 뒤에만 소리를 허락한다
  const unlock = () => engine.unlock();
  for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, unlock, { capture: true, passive: true });
  engine.playTrack(track);
  return engine;
}

/**
 * 배경음·효과음 연결 (#83).
 * - 첫 클릭·키 입력 때 오디오를 연다 (브라우저 자동 재생 제한).
 * - 음소거·음량은 settings(soundMuted, bgmVolume, sfxVolume)에 저장돼 새로고침 뒤에도 유지된다.
 * - 옆 메뉴 탭에 🔊/🔇 버튼을 붙인다.
 */
export function setupSound({ engine = createSoundEngine(), hud, sceneManager, getActiveGame }) {
  const play = (name) => engine.unlocked && SFX[name](engine);

  // 🔊 음소거 버튼
  const muteBtn = hud.addAction('🔊', () => gameApi.updateSettings({ soundMuted: !gameApi.getSettings().soundMuted }), '소리 끄기');
  const renderMute = ({ soundMuted }) => {
    const label = soundMuted ? '소리 켜기' : '소리 끄기';
    muteBtn.setIcon(soundMuted ? '🔇' : '🔊');
    muteBtn.setLabel(label);
    muteBtn.title = label;
    muteBtn.setAttribute('aria-label', label);
    muteBtn.setAttribute('aria-pressed', String(soundMuted));
  };
  renderMute(gameApi.getSettings());
  eventBus.on('settings:changed', ({ settings }) => {
    engine.setSettings(settings);
    renderMute(settings);
  });

  // 배경음: 화면마다 (첫 화면은 메인이라 로딩 화면부터 이어 온 로비 곡 그대로. 실제 재생은 첫 입력 뒤)
  engine.playTrack(DEFAULT_TRACK);
  eventBus.on('screen:changed', ({ name }) => engine.playTrack(TRACK_FOR_SCREEN[name] ?? DEFAULT_TRACK));

  // 버튼·창 (코인·내리기 버튼은 아래 게임 효과음이 따로 난다)
  document.addEventListener(
    'click',
    (e) => {
      const button = e.target.closest?.('button');
      if (button && !button.disabled && !button.closest('.game-buttons')) play('button');
    },
    true,
  );
  eventBus.on('ui:modal-opened', () => play('modal'));

  // 게임
  const judge = createRoundJudge({ onFail: () => play('fail') });
  let lastWin = -Infinity;
  eventBus.on('game:coin', () => play('coin'));
  eventBus.on('claw:state', ({ state }) => STATE_SFX[state] && play(STATE_SFX[state]));
  eventBus.on('claw:grab', ({ success, dollId }) => play(success && dollId ? 'grab' : 'miss'));
  eventBus.on('claw:slip', () => play('slip'));
  eventBus.on('doll:won', ({ round }) => {
    judge.won(round);
    play('chute');
    const now = performance.now() / 1000;
    if (now - lastWin < WIN_GAP) return;
    lastWin = now;
    engine.duck(0.25, 1.8);
    play('win');
  });
  eventBus.on('bonus:multi', () => play('bonus'));
  eventBus.on('claw:round-end', ({ machineId, round }) => judge.ended(machineId, round));

  // 집게 모터(움직이는 동안 웅웅) + 남은 시간 3·2·1초 똑딱
  let last = null; // { claw, x, z }
  let shownSeconds = null;
  sceneManager.onUpdate((dt) => {
    if (!engine.unlocked) return;
    const claw = getActiveGame()?.claw;
    let motor = 0;
    if (claw && last?.claw === claw && dt > 0 && (claw.state === CLAW_STATE.READY || claw.state === CLAW_STATE.RETURNING)) {
      const speed = Math.hypot(claw.x - last.x, claw.z - last.z) / dt;
      motor = Math.min(1, speed / MOTOR_FULL_SPEED);
    }
    engine.setMotor(motor);
    last = claw ? { claw, x: claw.x, z: claw.z } : null;

    const seconds = claw?.state === CLAW_STATE.READY ? Math.ceil(claw.timeLeft) : null;
    if (seconds !== shownSeconds && seconds != null && seconds >= 1 && seconds <= 3 && shownSeconds != null) {
      play(seconds === 1 ? 'tickLast' : 'tick');
    }
    shownSeconds = seconds;
  });

  return engine;
}

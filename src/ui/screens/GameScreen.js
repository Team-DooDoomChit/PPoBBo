import { getMachine } from '../../data/machines.js';
import { getDoll } from '../../data/dolls.js';
import { CLAW_STATE } from '../../physics/ClawController.js';
import { gameApi } from '../../integration/gameApi.js';
import { eventBus } from '../../core/EventBus.js';
import { h, formatGold } from '../dom.js';
import { toast } from '../toast.js';
import { failText } from '../failText.js';
import { openModal } from '../modal.js';
import { openHowToModal } from '../modals/HowToModal.js';
import { practiceProgress } from '../../logic/practice.js';
import { createPracticePanel } from './practicePanel.js';
import { createPrizeReveal } from '../prizeReveal.js';

const STATE_TEXT = {
  [CLAW_STATE.IDLE]: '코인을 넣어 주세요',
  [CLAW_STATE.READY]: '집게를 움직이고 내리기!',
  [CLAW_STATE.DESCENDING]: '내려가는 중...',
  [CLAW_STATE.GRABBING]: '집는 중...',
  [CLAW_STATE.ASCENDING]: '올라가는 중...',
  [CLAW_STATE.RETURNING]: '배출구로 이동 중...',
  [CLAW_STATE.RELEASING]: '두근두근...',
};

/** 한 판에 얻은 인형 수 → 더블 보너스 표시 이름 (#93) */
const comboLabel = (count) => (count === 2 ? 'DOUBLE!' : count === 3 ? 'TRIPLE!' : `${count} COMBO!`);

/** 처음 게임 화면에 들어왔을 때 연습을 권한다 (#85). 한 번만 묻는다 */
function offerPractice(onAccept) {
  if (!practiceProgress.shouldOffer()) return;
  practiceProgress.markOffered();
  const modal = openModal({ title: '연습해 볼까요?', className: 'practice-offer' });
  modal.body.append(
    h('p', {}, '처음이라면 골드를 쓰지 않고 손동작을 하나씩 따라 해 볼 수 있어요.'),
    h('p', { class: 'hint' }, '✊ 쥐기 → 🕹️ 기울이기 → 🖐 펴기 → ⬇️ 누르기 → 👌 OK → 🙂 고개 돌리기 (1분쯤 걸려요)'),
    h(
      'div',
      { class: 'modal-buttons' },
      h('button', { class: 'btn btn-primary modal-action', onClick: () => (modal.close(), onAccept()) }, '✋ 연습하기'),
      h('button', { class: 'btn btn-ghost', onClick: () => modal.close() }, '바로 시작'),
    ),
    h('p', { class: 'hint' }, '메인 메뉴의 "모션 연습"으로 언제든 다시 할 수 있어요'),
  );
}

/**
 * 게임 플레이 화면: 기계 클로즈업 + 코인/하강 버튼, 타이머, 인형 획득 카드(prizeReveal.js)
 * practice: true면 연습 모드 (#85): 골드를 쓰지 않는 연습 판으로 동작을 하나씩 따라 한다 (practicePanel.js)
 */
export function GameScreen(ctx, { machineId, practice = false }) {
  const { arcade, getGame, router, sceneManager, setActiveGame } = ctx;
  const machine = getMachine(machineId);
  const game = getGame(machineId);
  game.practice = practice;
  setActiveGame(game);
  arcade.focusMachine(machineId);

  const statusText = h('div', { class: 'game-status' });
  const timerText = h('div', { class: 'game-timer' });
  // 천장(#87): 연속 실패로 집게 힘이 올라가 있으면 작게 알려 준다 (수치는 숨긴다)
  const pityBadge = h('div', { class: 'pity-badge', title: '계속 실패하면 집게 힘이 조금씩 세져요. 인형을 뽑으면 원래대로 돌아가요' }, '💪 집게 힘 UP');
  const renderPity = ({ bonus }) => (pityBadge.hidden = !(bonus > 0));
  renderPity(gameApi.getPity(machineId));
  let shownSeconds = null;
  // 연습은 메인 메뉴나 게임 화면(연습 제안)에서 들어오므로 온 곳으로 돌아간다
  const leave = () => (practice ? router.back('select') : router.go('select', { machineId }));
  const backBtn = h('button', { class: 'btn btn-ghost back-btn', onClick: leave }, '← 나가기');
  // 조작 안내는 화면에 늘 깔지 않고 버튼으로 연다
  const howToBtn = h(
    'button',
    {
      class: 'howto-btn howto-float',
      onClick: () => openHowToModal({ onPractice: practice ? null : () => router.go('game', { machineId, practice: true }) }),
    },
    '❓ 조작 방법',
  );
  const coinBtn = h('button', { class: 'btn btn-primary btn-lg', onClick: () => insertCoin('button') }, `🪙 코인 넣기 (${formatGold(machine.price)})`);
  const dropBtn = h('button', { class: 'btn btn-drop btn-lg', onClick: dropByButton }, '▼ 내리기');

  function dropByButton() {
    if (game.claw.drop()) eventBus.emit('game:drop', { machineId, source: 'button' });
  }

  /** @param {'button' | 'keyboard' | 'motion'} source 코인을 넣은 방식 (분석 이벤트 #104) */
  function insertCoin(source) {
    if (practice || game.claw.isPlaying) return; // 연습 판은 practicePanel이 연다 (골드를 쓰지 않음)
    const result = gameApi.spendGold(machine.price);
    if (!result.ok) {
      // 잔액 부족이 아닌 실패(예: invalid-amount)는 충전을 권하지 않는다
      if (result.reason && result.reason !== 'not-enough-gold') {
        toast(failText(result.reason), { type: 'warn' });
        return;
      }
      toast('골드가 부족해요! 충전하거나 야간 근무를 해보세요', { type: 'warn' });
      eventBus.emit('ui:open-modal', { name: 'charge' });
      return;
    }
    if (game.claw.startRound()) eventBus.emit('game:coin', { machineId, source });
  }

  function render(state = game.claw.state) {
    const playing = state !== CLAW_STATE.IDLE;
    // 연습 판(#85)은 코인 없이 바로 열린다
    statusText.textContent = practice && state === CLAW_STATE.IDLE ? '준비 중...' : practice && state === CLAW_STATE.READY ? '집게를 움직여 보세요' : STATE_TEXT[state];
    coinBtn.hidden = playing;
    dropBtn.hidden = state !== CLAW_STATE.READY;
    timerText.hidden = state !== CLAW_STATE.READY;
    // 연습 판은 집게를 내리기 전(READY)이면 언제든 나갈 수 있다
    backBtn.disabled = practice ? playing && state !== CLAW_STATE.READY : playing;
  }

  // 도감 저장 실패(#13, collection:error)는 doll:won을 처리하는 같은 emit 안에서 온다.
  // 카드를 마이크로태스크로 미뤄 띄우면 구독 순서와 상관없이 저장 결과를 먼저 받은 뒤 그린다.
  const saveFailed = new Map(); // dollId → reason
  // payload에 machineId가 없어서, 이 기계의 인형인지로 거른다
  const onSaveFailed = ({ dollId, reason }) => getDoll(dollId)?.machineId === machineId && saveFailed.set(dollId, reason);

  // 카드의 "도감 보기"·"한 판 더"는 집게가 돌아와 판이 끝난 뒤(IDLE)에 한다 (판 중에는 나가거나 코인을 넣을 수 없다)
  let afterRound = null;
  const whenIdle = (fn) => {
    if (game.claw.state === CLAW_STATE.IDLE) fn();
    else afterRound = fn;
  };
  const onIdle = () => {
    const fn = afterRound;
    afterRound = null;
    fn?.();
  };

  // 인형 획득 카드 (#86)
  const reveal = createPrizeReveal({
    host: document.getElementById('ui') ?? document.body,
    replayLabel: `🪙 한 판 더 (${formatGold(machine.price)})`,
    onCollection: () => whenIdle(() => router.go('collection')),
    onReplay: (source) => whenIdle(() => insertCoin(source)),
  });

  const showPrize = (dollId) => {
    const doll = getDoll(dollId);
    if (!doll) return;
    const reason = saveFailed.get(dollId);
    saveFailed.delete(dollId);
    reveal.show({
      doll,
      count: reason ? undefined : gameApi.getCollection()[dollId]?.count,
      saveFailed: reason ? failText(reason, { 'save-failed': '도감 저장에 실패했어요 (저장 공간을 확인해 주세요)' }) : null,
    });
  };

  const mine = (handler) => (payload) => payload.machineId === machineId && handler(payload);
  const offs = [
    eventBus.on('claw:state', mine(({ state }) => {
      render(state);
      if (state === CLAW_STATE.IDLE) onIdle();
    })),
    eventBus.on('claw:grab', mine(({ success, dollId }) => dollId && toast(success ? '잡았다!' : '앗, 놓쳤다...', { type: success ? 'good' : 'warn' }))),
    eventBus.on('claw:slip', mine(() => toast('으악, 떨어졌다!', { type: 'warn' }))),
    eventBus.on('pity:changed', mine(renderPity)),
    // 더블 보너스 (#93): 한 판에 두 개 이상 얻으면 크게 알려 준다
    eventBus.on('bonus:multi', mine(({ count, bonus, ok }) =>
      toast(ok ? `🎉 ${comboLabel(count)} 보너스 🪙 +${formatGold(bonus)}` : `🎉 ${comboLabel(count)} (보너스 저장 실패)`, { type: ok ? 'bonus' : 'warn', duration: 2600 }),
    )),
    eventBus.on('doll:won', mine(({ dollId }) => queueMicrotask(() => showPrize(dollId)))),
    eventBus.on('practice:won', mine(() => toast('🎉 들어갔어요! 연습이라 도감에는 들어가지 않아요', { type: 'good', duration: 2200 }))),
    eventBus.on('collection:error', onSaveFailed),
    eventBus.on('input:coin', ({ source = 'keyboard' } = {}) => insertCoin(source)),
    // 모션 안내는 카메라가 켜져 있을 때만 (모바일에서 안내가 여러 줄로 꺾이지 않게 줄도 나눴다)
    // 타이머는 보일 때(READY), 초가 바뀔 때만 DOM을 갱신한다
    sceneManager.onUpdate(() => {
      if (game.claw.state !== CLAW_STATE.READY) return;
      const seconds = Math.ceil(game.claw.timeLeft);
      if (seconds !== shownSeconds) {
        shownSeconds = seconds;
        timerText.textContent = `⏱ ${seconds}`;
      }
    }),
  ];

  const practicePanel = practice
    ? createPracticePanel({ game, machine, motion: ctx.motion, onPlay: () => router.go('game', { machineId }) })
    : null;
  if (practicePanel) offs.push(sceneManager.onUpdate((dt) => practicePanel.update(dt)));

  const el = h(
    'div',
    {},
    backBtn,
    howToBtn, // 카메라 창 바로 위(카메라가 없으면 같은 구석)에 떠 있다
    practicePanel
      ? h('div', { class: 'game-panel game-panel-practice' }, statusText, practicePanel.el)
      : h(
          'div',
          { class: 'game-panel game-card' },
          timerText,
          pityBadge,
          statusText,
          h('div', { class: 'game-buttons' }, coinBtn, dropBtn),
        ),
  );
  render();
  if (!practice) queueMicrotask(() => offerPractice(() => router.go('game', { machineId, practice: true })));

  /** 연습 판은 집게를 내리기 전이면 그만두고 나갈 수 있다 */
  const busy = () => game.claw.isPlaying && !(practice && game.claw.state === CLAW_STATE.READY);

  return {
    el,
    canLeave() {
      if (busy()) toast('게임이 끝난 뒤에 이동할 수 있어요', { type: 'warn' });
      return !busy();
    },
    dispose() {
      offs.forEach((off) => off());
      afterRound = null;
      reveal.dispose();
      practicePanel?.dispose();
      if (practice) {
        game.cancelRound();
        game.practice = false;
      }
      setActiveGame(null);
    },
  };
}

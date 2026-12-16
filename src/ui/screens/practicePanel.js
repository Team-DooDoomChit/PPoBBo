import { PRACTICE_STEPS, TILT_DIRECTIONS, createPracticeTracker } from '../../motion/practiceSteps.js';
import { HEAD_STEP } from '../../integration/MotionBinding.js';
import { practiceProgress } from '../../logic/practice.js';
import { inputState } from '../../core/InputState.js';
import { eventBus } from '../../core/EventBus.js';
import { isModalOpen } from '../modal.js';
import { h, formatGold } from '../dom.js';
import { toast } from '../toast.js';

const TILT_LABEL = { front: '⬆ 앞', back: '⬇ 뒤', left: '⬅ 왼쪽', right: '➡ 오른쪽' };
const CAMERA_TEXT = {
  starting: '📷 카메라를 켜는 중이에요. 권한을 허용해 주세요',
  error: '📷 카메라를 쓸 수 없어서 동작을 확인할 수 없어요. 건너뛰거나, 키보드로 바로 플레이해 보세요',
};

/**
 * 게임 화면의 연습 모드 패널 (#85). 동작을 하나씩 따라 하고, 인식되면 체크한 뒤 다음 단계로 넘어간다.
 *
 * - 단계 판정은 motion/practiceSteps.js, 모션 값은 setupMotion().getMeter()와 inputState.headYaw를 쓴다.
 * - 집게는 시간 제한 없는 연습 판으로 계속 움직일 수 있다 (골드를 쓰지 않고, 얻은 인형은 도감에 들어가지 않음).
 * - 끝까지 가면(건너뛴 단계 포함) 마친 것으로 저장하고 실전 시작 버튼을 보여 준다.
 *
 * @param {{ game, machine, motion, onPlay: () => void }} options
 *   motion: setupMotion() 반환값 (getMeter, tracker.running). 없으면 동작을 확인하지 않는다
 * @returns {{ el: HTMLElement, update(dt: number): void, dispose(): void }}
 */
export function createPracticePanel({ game, machine, motion, onPlay }) {
  const tracker = createPracticeTracker({ headTrigger: HEAD_STEP.trigger });
  let camera = motion?.tracker?.running ? 'on' : 'starting';
  let savedDone = false;
  let shownTilts = 0; // 화면에 그린 기울인 방향 수 (바뀔 때만 다시 그린다)

  const progress = h('span', { class: 'practice-progress' });
  const list = h('ol', { class: 'practice-steps' });
  const icon = h('div', { class: 'practice-icon', 'aria-hidden': 'true' });
  const title = h('div', { class: 'practice-title' });
  const hint = h('p', { class: 'practice-hint' });
  const tilts = h('div', { class: 'practice-tilts' });
  const cameraNote = h('p', { class: 'hint practice-camera' });
  const skipBtn = h('button', { class: 'btn btn-ghost', onClick: skip }, '건너뛰기 ⏭');
  const current = h('div', { class: 'practice-current' }, icon, title, hint, tilts);

  const playBtn = h('button', { class: 'btn btn-primary btn-lg modal-action', onClick: () => onPlay() }, `🎮 실전 시작 (🪙 ${formatGold(machine.price)})`);
  const againBtn = h('button', { class: 'btn btn-ghost', onClick: restart }, '🔁 다시 연습');
  const summary = h('p', { class: 'practice-hint' });
  const done = h('div', { class: 'practice-done', hidden: true }, h('div', { class: 'practice-title' }, '🎉 연습 끝!'), summary, h('div', { class: 'game-buttons' }, playBtn, againBtn));

  const el = h(
    'div',
    { class: 'practice-panel' },
    h('div', { class: 'practice-head' }, h('strong', {}, '✋ 모션 연습'), progress),
    list,
    current,
    done,
    cameraNote,
    h('div', { class: 'game-buttons' }, skipBtn),
    h('p', { class: 'hint' }, '연습에서는 골드를 쓰지 않고, 뽑은 인형은 도감에 들어가지 않아요'),
  );

  function render() {
    const results = tracker.results;
    progress.textContent = `${Math.min(tracker.index + 1, PRACTICE_STEPS.length)} / ${PRACTICE_STEPS.length}`;
    list.replaceChildren(
      ...PRACTICE_STEPS.map((step, i) => {
        const status = i === tracker.index ? 'current' : results[i];
        const mark = { done: '✓', skipped: '–', current: '▶', pending: '' }[status];
        return h('li', { class: `practice-step is-${status}`, title: step.title }, h('span', { class: 'practice-mark' }, mark), `${step.icon} ${step.title}`);
      }),
    );

    const step = tracker.current;
    current.hidden = !step;
    skipBtn.hidden = !step;
    done.hidden = Boolean(step);
    if (step) {
      icon.textContent = step.icon;
      title.textContent = step.title;
      hint.textContent = step.hint;
      tilts.hidden = step.id !== 'tilt';
      const got = new Set(tracker.tilted);
      shownTilts = got.size;
      tilts.replaceChildren(...TILT_DIRECTIONS.map((d) => h('span', { class: `practice-tilt${got.has(d) ? ' is-done' : ''}` }, TILT_LABEL[d])));
    } else {
      const skipped = results.filter((r) => r === 'skipped').length;
      summary.textContent = skipped
        ? `${PRACTICE_STEPS.length - skipped}개 동작을 해 봤어요. 건너뛴 동작은 메인 메뉴의 "모션 연습"에서 다시 해 볼 수 있어요`
        : '모든 동작을 해 봤어요! 이제 코인을 넣고 진짜로 뽑아 볼까요?';
    }
    cameraNote.hidden = camera === 'on' || !step;
    cameraNote.textContent = CAMERA_TEXT[camera] ?? '';
  }

  function afterStep() {
    if (tracker.finished && !savedDone) {
      savedDone = true;
      practiceProgress.markCompleted();
      queueMicrotask(() => playBtn.focus?.());
    }
    render();
  }

  function skip() {
    if (tracker.skip()) afterStep();
  }

  function restart() {
    tracker.restart();
    savedDone = false;
    render();
  }

  const offs = [
    eventBus.on('motion:started', () => ((camera = 'on'), render())),
    eventBus.on('motion:error', () => ((camera = 'error'), render())),
    eventBus.on('motion:stopped', () => ((camera = 'starting'), render())),
  ];

  render();

  return {
    el,
    update(dt) {
      if (isModalOpen()) return;
      // 시간 제한 없는 연습 판: 끝나면 바로 다음 판을 열어 언제든 집게를 움직일 수 있게 한다
      if (!game.claw.isPlaying) game.claw.startRound({ time: Infinity });
      if (tracker.finished || camera !== 'on' || !motion) return;
      const meter = motion.getMeter();
      const id = tracker.update({ ...meter, headYaw: inputState.get().headYaw }, dt);
      if (id) {
        toast(`✓ ${PRACTICE_STEPS.find((s) => s.id === id).title} 성공!`, { type: 'good', duration: 1400 });
        afterStep();
      } else if (tracker.tilted.length !== shownTilts) {
        render(); // 기울인 방향 칩 갱신
      }
    },
    dispose() {
      offs.forEach((off) => off());
    },
  };
}

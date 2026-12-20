import { RARITY } from '../data/dolls.js';
import { getDollThumbnail } from '../three/DollPreview.js';
import { inputState } from '../core/InputState.js';
import { h } from './dom.js';
import { blockInput } from './modal.js';
import { PRIZE_INTRO, fxOf, prizeBadge, confettiPieces } from './prizeText.js';

const CLOSE_MS = 220; // 닫히는 연출 길이 (styles/ui.css .prize-popup.closing)
const reduceMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * 인형 획득 카드 (#86).
 * 카드가 튀어나오고 → 인형이 떨어져 통통 튀고 → NEW!/×N 도장이 찍히고 → 색종이가 터진다.
 * 레어는 빛줄기, 에픽은 금빛 빛줄기 + 반짝임 + 화면 번쩍.
 *
 * - 한 번에 한 장씩. 한 판에 여러 개 얻으면 닫을 때마다 다음 카드가 나온다.
 * - 떠 있는 동안 게임 입력을 막는다 (blockInput, 모달처럼 게임 진행도 잠깐 멈춤).
 * - 들어오는 동안 누르면 연출을 건너뛰고, 그 뒤에 빈 곳을 누르거나 Esc면 닫는다.
 * - 손짓만 쓰는 사람도 넘어갈 수 있게: 👌 OK = 한 판 더, 가만히 두면 몇 초 뒤 저절로 닫힌다
 *   (마우스를 카드에 올리면 저절로 닫히지 않는다). 키보드 C = 한 판 더.
 *   Space(내리기 키)를 연달아 눌러도 버튼이 눌리지 않게 버튼에 포커스를 두지 않는다.
 * - 움직임 줄이기 설정이면 색종이·빛줄기 없이 부드럽게만 보여 준다.
 *
 * @param {{
 *   host: HTMLElement,
 *   replayLabel: string,
 *   onCollection: () => void,
 *   onReplay: (source: 'button' | 'keyboard' | 'motion') => void,
 * }} options
 */
export function createPrizeReveal({ host, replayLabel, onCollection, onReplay }) {
  const queue = [];
  let current = null;

  function show(prize) {
    queue.push(prize);
    if (!current) next();
  }

  function next() {
    const prize = queue.shift();
    if (prize) current = open(prize);
  }

  function open({ doll, count, saveFailed = null }) {
    const release = blockInput();
    const rarity = RARITY[doll.rarity] ? doll.rarity : 'common';
    const fx = fxOf(rarity);
    const calm = reduceMotion();
    const badge = prizeBadge({ count, saveFailed: Boolean(saveFailed) });
    let introDone = false;
    let closed = false;
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));

    const close = (action) => {
      if (closed) return;
      closed = true;
      timers.forEach(clearTimeout);
      document.removeEventListener('keydown', onKey, true);
      offInput();
      release();
      popup.classList.add('closing');
      setTimeout(() => popup.remove(), calm ? 0 : CLOSE_MS);
      current = null;
      action?.();
      next();
    };

    const finishIntro = () => {
      if (introDone) return;
      introDone = true;
      popup.classList.add('shown');
      startAutoClose();
    };

    // 저절로 닫히기: 남은 시간을 카드 아래 막대로 보여 준다. 마우스를 올리면 멈춘다(다시 시작하지 않음)
    let autoClose = null;
    const startAutoClose = () => {
      if (closed || popup.classList.contains('engaged')) return;
      timerBar.style.animationDuration = `${fx.autoClose}s`;
      timerBar.classList.add('running');
      autoClose = setTimeout(() => close(), fx.autoClose * 1000);
      timers.push(autoClose);
    };
    const engage = () => {
      popup.classList.add('engaged');
      clearTimeout(autoClose);
    };

    const onKey = (e) => {
      // 카드가 떠 있는 동안 게임 키(Space 등)가 버튼이나 뒤 화면으로 가지 않게 여기서 처리한다
      if (e.key === 'Escape') close();
      else if (e.code === 'KeyC' && !e.repeat) close(() => onReplay('keyboard'));
      else if (e.code === 'Space' || e.code === 'Enter') {
        // 일부러 Tab으로 버튼에 포커스를 옮겼을 때만 Enter로 누른다
        if (e.code === 'Enter' && e.target.closest?.('.prize-popup button')) return;
        if (!introDone) finishIntro();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // 👌 OK를 새로 만들면 한 판 더 (들어오는 연출이 끝난 뒤에만: 코인을 넣던 OK가 이어지지 않게)
    const offInput = inputState.subscribe((nextState, prev) => {
      if (introDone && nextState.isOk && !prev.isOk) close(() => onReplay('motion'));
    });

    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    const timerBar = h('div', { class: 'prize-timer-fill' });
    const confetti = calm
      ? []
      : confettiPieces(rarity).map((p) =>
          h('span', {
            class: `prize-confetti-piece${p.round ? ' round' : ''}`,
            style: { '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--rot': `${p.rot}deg`, '--delay': `${p.delay}s`, background: p.color },
          }),
        );
    const sparkles = calm
      ? []
      : Array.from({ length: fx.sparkles }, (_, i) => h('span', { class: 'prize-sparkle', style: { '--i': i, '--n': fx.sparkles } }, '✦'));

    const popup = h(
      'div',
      {
        class: `prize-popup prize-${rarity}${calm ? ' calm' : ''}`,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': `${doll.name} 획득`,
        tabindex: '-1',
        onClick: () => (introDone ? close() : finishIntro()),
      },
      rarity === 'epic' && !calm ? h('div', { class: 'prize-flash' }) : null,
      h(
        'div',
        { class: 'prize-stage' },
        fx.rays && !calm ? h('div', { class: 'prize-rays', 'aria-hidden': 'true' }) : null,
        h('div', { class: 'prize-confetti', 'aria-hidden': 'true' }, confetti),
        h(
          'div',
          { class: 'prize-card', onMouseenter: engage, onClick: stop(() => (introDone ? engage() : finishIntro())) },
          h('div', { class: 'prize-title enter' }, rarity === 'epic' ? '🌟 대박 획득!' : '🎉 획득!'),
          h(
            'div',
            { class: 'prize-doll' },
            h('div', { class: 'prize-glow', 'aria-hidden': 'true' }),
            sparkles.length ? h('div', { class: 'prize-sparkles', 'aria-hidden': 'true' }, sparkles) : null,
            h('img', { src: getDollThumbnail(doll), alt: doll.name }),
            h('div', { class: 'prize-shadow enter', 'aria-hidden': 'true' }),
          ),
          badge ? h('div', { class: `prize-badge prize-badge-${badge.kind} enter` }, badge.text) : null,
          h('div', { class: 'prize-name enter' }, doll.name),
          h('div', { class: `rarity rarity-${rarity} prize-rarity enter` }, RARITY[rarity].label),
          saveFailed ? h('p', { class: 'hint prize-warn enter' }, `⚠️ ${saveFailed}`) : null,
          h(
            'div',
            { class: 'prize-actions enter' },
            h('button', { class: 'btn btn-ghost', onClick: stop(() => close(onCollection)) }, '📖 도감 보기'),
            h('button', { class: 'btn btn-primary', onClick: stop(() => close(() => onReplay('button'))) }, replayLabel),
          ),
          h('p', { class: 'hint prize-hint enter' }, '👌 OK = 한 판 더 · 빈 곳을 누르면 닫혀요'),
          h('div', { class: 'prize-timer', 'aria-hidden': 'true' }, timerBar),
        ),
      ),
    );

    host.append(popup);
    document.addEventListener('keydown', onKey, true);
    popup.focus({ preventScroll: true });
    if (calm) finishIntro();
    else later(finishIntro, PRIZE_INTRO * 1000);

    return { close };
  }

  return {
    show,
    isOpen: () => current != null,
    /** 화면을 떠날 때: 떠 있는 카드와 기다리는 카드를 모두 치운다 (입력 막기도 풀린다) */
    dispose() {
      queue.length = 0;
      current?.close();
    },
  };
}

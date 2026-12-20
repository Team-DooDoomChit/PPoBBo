import { h } from './dom.js';
import { eventBus } from '../core/EventBus.js';

let current = null;

let screenBlocked = false;
let inputBlocks = 0;

/** 모달(또는 로그인 화면, 인형 획득 카드)이 열려 있는지 (열려 있으면 뒤 화면의 게임 입력을 막는다) */
export const isModalOpen = () => current !== null || screenBlocked || inputBlocks > 0;

/**
 * 모달이 아닌 연출(인형 획득 카드 #86)이 떠 있는 동안 게임 입력을 막는다. 모달처럼 게임 진행도 잠깐 멈춘다 (main.js).
 * @returns {() => void} 부르면 풀린다 (여러 번 불러도 한 번만 풀린다)
 */
export function blockInput() {
  inputBlocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    inputBlocks -= 1;
  };
}

/** 모달이 아닌 전체 화면 덮개(로그인 화면 #37)가 떠 있는 동안 게임 입력을 막는다 */
export function setScreenBlocked(on) {
  screenBlocked = Boolean(on);
}

/**
 * 공용 모달. 한 번에 하나만 열리며, 새로 열면 이전 모달은 닫힌다.
 * @returns {{ el: HTMLElement, body: HTMLElement, close(): void }}
 */
export function openModal({ title, className = '', onClose }) {
  current?.close();

  // 닫을 때 원래 자리로 포커스를 돌려준다 (키보드 사용자)
  const previousFocus = document.activeElement;
  const body = h('div', { class: 'modal-body' });
  const closeBtn = h('button', { class: 'btn-close', onClick: () => close(), 'aria-label': '닫기' }, '✕');
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    if (current === modal) current = null;
    onClose?.();
    previousFocus?.focus?.();
  };
  const onKey = (e) => e.key === 'Escape' && close();

  const overlay = h(
    'div',
    { class: 'modal-overlay', onClick: (e) => e.target === overlay && close() },
    h(
      'div',
      { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      closeBtn,
      h('h2', { class: 'modal-title' }, title),
      body,
    ),
  );

  document.getElementById('ui').append(overlay);
  document.addEventListener('keydown', onKey);
  // 호출 측이 본문을 채운 뒤 주요 버튼(없으면 닫기)으로 포커스 이동
  queueMicrotask(() => (body.querySelector('.modal-action:not(:disabled)') ?? closeBtn).focus());

  const modal = { el: overlay, body, close };
  current = modal;
  eventBus.emit('ui:modal-opened', { title });
  return modal;
}

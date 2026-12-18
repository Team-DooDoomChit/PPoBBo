import { h } from '../dom.js';
import { openModal } from '../modal.js';

/** 손짓(카메라) 조작 */
export const MOTION_CONTROLS = [
  ['✊', '주먹 쥐고 기울이기', '집게 이동 (손을 펴면 멈춰요)'],
  ['🖐', '손바닥을 아래로 누르기', '집게 내리기'],
  ['👌', 'OK 사인 잠깐 유지', '코인 넣기'],
  ['🙂', '고개 좌우로 돌리기', '시점 바꾸기'],
];

/** 키보드·마우스 조작 */
export const KEY_CONTROLS = [
  [['←', '↑', '↓', '→'], '집게 이동'],
  [['Space'], '집게 내리기'],
  [['C'], '코인 넣기'],
  [['🖱 드래그'], '시점 바꾸기'],
];

/**
 * 조작 방법 (게임 화면의 '❓ 조작 방법' 버튼).
 * 게임 화면에 늘 깔려 있던 조작 안내 글을 여기로 모았다.
 */
export function openHowToModal({ onPractice } = {}) {
  const modal = openModal({ title: '🕹️ 조작 방법', className: 'modal-howto' });
  const section = (title, rows) => h('section', { class: 'howto-section' }, h('h3', {}, title), h('div', { class: 'howto-rows' }, rows));

  modal.body.append(
    section(
      '🖐 손짓으로 (카메라)',
      MOTION_CONTROLS.map(([icon, gesture, action]) =>
        h('div', { class: 'howto-row' }, h('span', { class: 'howto-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'howto-gesture' }, gesture), h('span', { class: 'howto-action' }, action)),
      ),
    ),
    section(
      '⌨️ 키보드·마우스',
      KEY_CONTROLS.map(([keys, action]) =>
        h('div', { class: 'howto-row' }, h('span', { class: 'howto-keys' }, keys.map((k) => h('kbd', {}, k))), h('span', { class: 'howto-action' }, action)),
      ),
    ),
    h('p', { class: 'hint howto-tip' }, '손 하나만 카메라에 보여 주세요. 처음이라면 모션 연습으로 천천히 익혀 봐요'),
    h(
      'div',
      { class: 'howto-actions' },
      onPractice &&
        h(
          'button',
          {
            class: 'btn btn-ghost howto-practice',
            onClick: () => {
              modal.close();
              onPractice();
            },
          },
          '✋ 모션 연습',
        ),
      h('button', { class: 'btn btn-primary modal-action', onClick: () => modal.close() }, '알겠어요!'),
    ),
  );
  return modal;
}

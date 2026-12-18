import { h } from '../dom.js';
import { bindMachinePicking } from './machinePicking.js';
import { MACHINES } from '../../data/machines.js';

/** 모션 연습(#85)에 쓰는 기계: 첫 번째 기계 (연습 판이라 골드를 쓰지 않는다) */
const PRACTICE_MACHINE = MACHINES[0].id;

/** 메인 오락실 화면: 전체 시점 + 시작 메뉴 */
export function MainScreen(ctx) {
  const { arcade, router } = ctx;
  arcade.focusOverview();

  const unbindPicking = bindMachinePicking(ctx, (machineId) => router.go('select', { machineId }));

  const el = h(
    'div',
    {},
    h(
      'div',
      { class: 'main-menu' },
      h('h1', { class: 'title' }, h('img', { class: 'title-logo', src: '/logo-text.webp', alt: 'PPoBBo', width: 900, height: 313, draggable: 'false' })),
      // 반투명 유리 카드: 부제 + 기계 고르기 + 모션 연습 (도감은 옆 메뉴 탭에 있다)
      h(
        'div',
        { class: 'menu-card' },
        h('p', { class: 'subtitle' }, h('span', { class: 'sparkle', 'aria-hidden': 'true' }, '✦'), '손짓으로 즐기는 3D 인형뽑기 오락실', h('span', { class: 'sparkle', 'aria-hidden': 'true' }, '✦')),
        h('button', { class: 'btn btn-primary btn-lg menu-main', onClick: () => router.go('select') }, '🎮 기계 고르기'),
        h(
          'button',
          { class: 'menu-link', onClick: () => router.go('game', { machineId: PRACTICE_MACHINE, practice: true }) },
          '✋ 모션 연습 해 보기',
          h('span', { class: 'menu-link-arrow', 'aria-hidden': 'true' }, '→'),
        ),
      ),
      h('p', { class: 'hint' }, '👆 기계를 클릭해도 바로 고를 수 있어요'),
    ),
  );

  return { el, dispose: unbindPicking };
}

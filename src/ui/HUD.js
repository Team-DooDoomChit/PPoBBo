import { eventBus } from '../core/EventBus.js';
import { gameApi } from '../integration/gameApi.js';
import { h, formatGold } from './dom.js';

/**
 * 모든 화면 위에 고정되는 HUD.
 * - 위: 로고, 골드
 * - 오른쪽 옆: 메뉴 탭 (책갈피처럼 화면 오른쪽 끝에서 튀어나온 탭. 마우스를 올리면 이름이 펼쳐진다)
 */
export class HUD {
  constructor(root, router) {
    this.goldValue = h('span', { class: 'gold-value' }, formatGold(gameApi.getGold()));
    this.actions = h('nav', { class: 'hud-side', 'aria-label': '메뉴' });

    this.el = h(
      'header',
      { class: 'hud' },
      h(
        'button',
        { class: 'hud-logo', onClick: () => router.go('main'), 'aria-label': 'PPoBBo 처음 화면으로' },
        h('img', { class: 'hud-logo-bear', src: '/favicon.png', alt: '', width: 64, height: 64, draggable: 'false' }),
        h('img', { class: 'hud-logo-text', src: '/logo-text.webp', alt: '', width: 900, height: 313, draggable: 'false' }),
      ),
      h('div', { class: 'hud-right' }, h('div', { class: 'gold-pill' }, '🪙 ', this.goldValue)),
    );
    root.append(this.el, this.actions);

    eventBus.on('gold:changed', ({ gold }) => this.#setGold(gold));
  }

  /**
   * 옆 메뉴 탭 추가. label은 '아이콘' 또는 '아이콘 이름'. 탭에는 아이콘만 보이고, 이름(없으면 title)은 마우스를 올리면 펼쳐진다.
   * 아이콘을 바꿀 때는 button.setIcon('🔇')
   */
  addAction(label, onClick, title = label) {
    const [icon, ...words] = label.split(' ');
    const iconEl = h('span', { class: 'side-tab-icon', 'aria-hidden': 'true' }, icon);
    const nameEl = h('span', { class: 'side-tab-label' }, words.length ? words.join(' ') : title);
    const button = h('button', { class: 'side-tab', title, 'aria-label': title, onClick }, iconEl, nameEl);
    button.setIcon = (next) => (iconEl.textContent = next);
    button.setLabel = (next) => (nameEl.textContent = next);
    this.actions.append(button);
    return button;
  }

  #setGold(gold) {
    this.goldValue.textContent = formatGold(gold);
    this.goldValue.parentElement.classList.remove('bump');
    void this.goldValue.offsetWidth; // 애니메이션 재시작
    this.goldValue.parentElement.classList.add('bump');
  }
}

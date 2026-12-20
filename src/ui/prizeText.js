/**
 * 인형 획득 카드(#86)에 쓰는 값. DOM 없이 테스트할 수 있게 prizeReveal.js와 나눴다.
 */

/** 등급별 연출 세기: 색종이 수, 자동으로 닫힐 때까지(초), 빛줄기·반짝임 */
export const PRIZE_FX = Object.freeze({
  common: Object.freeze({ confetti: 18, autoClose: 5, rays: false, sparkles: 0 }),
  rare: Object.freeze({ confetti: 28, autoClose: 6, rays: true, sparkles: 4 }),
  epic: Object.freeze({ confetti: 42, autoClose: 7, rays: true, sparkles: 8 }),
});

/** 들어오는 연출 길이(초). 이 동안 누르면 연출을 건너뛰고, 끝난 뒤에 누르면 닫는다 */
export const PRIZE_INTRO = 1.4;

export const fxOf = (rarity) => PRIZE_FX[rarity] ?? PRIZE_FX.common;

/**
 * 새 인형인지, 몇 개째인지 알려 주는 도장.
 * @param {{ count?: number, saveFailed?: boolean }} info count = 저장 뒤 이 인형 개수
 * @returns {{ kind: 'new' | 'dup', text: string } | null} 저장에 실패했거나 개수를 모르면 null
 */
export function prizeBadge({ count, saveFailed = false } = {}) {
  if (saveFailed || !Number.isSafeInteger(count) || count < 1) return null;
  return count === 1 ? { kind: 'new', text: 'NEW! 도감 등록' } : { kind: 'dup', text: `×${count}` };
}

const CONFETTI_COLORS = ['#f48fb4', '#8ccbe6', '#93d7bd', '#c9b5ef', '#ffd88a', '#ffb3a7'];
const EPIC_COLORS = ['#ffd23f', '#ffe48a', '#f5b942', '#fff3c9', '#f48fb4'];

/**
 * 카드 뒤에서 터지는 색종이 조각들. 위쪽으로 부채꼴로 퍼졌다가 떨어진다.
 * @param {string} rarity
 * @param {() => number} rand 0 ~ 1 (테스트용으로 바꿀 수 있다)
 * @returns {Array<{ dx: number, dy: number, rot: number, delay: number, color: string, round: boolean }>}
 *   dx, dy: 퍼지는 거리(px, dy는 위로 음수), rot: 도는 각도(도), delay: 시작 지연(초)
 */
export function confettiPieces(rarity, rand = Math.random) {
  const { confetti } = fxOf(rarity);
  const colors = rarity === 'epic' ? EPIC_COLORS : CONFETTI_COLORS;
  return Array.from({ length: confetti }, (_, i) => {
    // 위쪽 반원(-170° ~ -10°)에 고르게 나누고 조금씩 흔든다
    const angle = ((-170 + (160 * (i + 0.5)) / confetti + (rand() - 0.5) * 12) * Math.PI) / 180;
    const dist = 140 + rand() * 120;
    return {
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist),
      rot: Math.round((rand() - 0.5) * 720),
      delay: Math.round(rand() * 0.15 * 1000) / 1000,
      color: colors[i % colors.length],
      round: rand() < 0.35,
    };
  });
}

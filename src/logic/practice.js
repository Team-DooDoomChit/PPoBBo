import { load, save } from './storage.js';
import { now } from './clock.js';

/**
 * 모션 연습 모드 진행 기록. (#85)
 *
 * - offered   처음 게임 화면에 들어갈 때 "연습해 볼까요?"를 이미 물어봤는지 (한 번만 묻는다)
 * - completed 연습을 끝까지 마쳤는지 (건너뛴 단계가 있어도 마지막까지 가면 마친 것으로 본다)
 *
 * 저장 형식: { offered: boolean, completed: boolean, completedAt: number | null }
 * 메인 메뉴의 "모션 연습"으로는 언제든 다시 할 수 있다 (기록과 상관없이).
 */
const KEY = 'practice';
const EMPTY = Object.freeze({ offered: false, completed: false, completedAt: null });

function read() {
  const raw = load(KEY, EMPTY);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY };
  return {
    offered: raw.offered === true,
    completed: raw.completed === true,
    completedAt: Number.isFinite(raw.completedAt) ? raw.completedAt : null,
  };
}

export const practiceProgress = {
  /** @returns {{ offered: boolean, completed: boolean, completedAt: number | null }} */
  get() {
    return read();
  },

  /** 처음 게임 화면에 들어갈 때 연습을 권할지 (물어본 적도, 마친 적도 없을 때만) */
  shouldOffer() {
    const s = read();
    return !s.offered && !s.completed;
  },

  /** 물어봤다고 기록 (연습하기·바로 시작·닫기 모두). 저장에 실패하면 false (다음에 또 물어본다) */
  markOffered() {
    return save(KEY, { ...read(), offered: true });
  },

  /** 연습을 마쳤다고 기록 */
  markCompleted(at = now()) {
    return save(KEY, { ...read(), offered: true, completed: true, completedAt: at });
  },
};

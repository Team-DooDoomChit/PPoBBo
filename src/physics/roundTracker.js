/**
 * 판(라운드) 번호 붙이기. (#93)
 *
 * 배출구에 들어간 인형이 어느 판의 결과인지 정한다.
 * - 판이 끝난 뒤 ROUND_GRACE초 동안은 그 판으로 센다 (같이 집혔다가 늦게 떨어진 인형).
 *   그 사이에 바로 코인을 넣어 다음 판이 시작돼도 직전 판으로 센다.
 * - 그 밖에는 진행 중인 판에서 집게를 내린 뒤(ready 다음 상태)면 그 판으로 센다.
 * - 나머지는 null: 어느 판의 결과도 아니다.
 *   (대기 중에 채워 넣은 인형이 굴러 들어감, 코인만 넣고 집게를 내리기 전 등)
 *
 * 판 번호는 모든 기계·세션에서 겹치지 않게 1부터 계속 늘어난다
 * (기계를 나갔다 들어와 새 세션이 생겨도 이전 판 번호와 섞이지 않게).
 */
export const ROUND_GRACE = 3;

// 'ready'·'idle' = CLAW_STATE 값 (물리 모듈을 불러오지 않으려고 값을 그대로 쓴다)
const READY = 'ready';
const IDLE = 'idle';

let nextRound = 1;

export class RoundTracker {
  #time = 0;
  #current = null; // 진행 중인 판 번호
  #dropped = false; // 진행 중인 판에서 집게를 내렸는지
  #last = null; // 마지막으로 끝난 판 { round, endedAt }

  /** 진행 중인 판 번호 (없으면 null) */
  get current() {
    return this.#current;
  }

  tick(dt) {
    this.#time += dt;
  }

  /** claw:state */
  onState(state) {
    if (state === READY) {
      this.#current = nextRound++;
      this.#dropped = false;
    } else if (state !== IDLE && this.#current != null) {
      this.#dropped = true;
    }
  }

  /** claw:round-end */
  onRoundEnd() {
    if (this.#current == null) return;
    this.#last = { round: this.#current, endedAt: this.#time };
    this.#current = null;
  }

  /** 지금 배출구에 들어간 인형의 판 번호 (어느 판도 아니면 null) */
  attribute() {
    if (this.#last && this.#time - this.#last.endedAt <= ROUND_GRACE) return this.#last.round;
    if (this.#current != null && this.#dropped) return this.#current;
    return null;
  }
}

/**
 * 판이 끝났을 때 "실패" 소리를 낼지 정한다 (#83).
 *
 * 집게가 놓은 인형은 판이 끝난 뒤(claw:round-end)에 배출구로 떨어질 수도 있다.
 * 그래서 판이 끝나고 delay초를 더 기다려, 그 판으로 얻은 인형(doll:won)이 없을 때만 onFail을 부른다.
 * 판 번호(round)는 ClawGame이 붙여 주는 값을 그대로 쓴다 (기계·세션을 넘어 겹치지 않는다).
 */
export function createRoundJudge({ onFail, delay = 1.2, schedule = (fn, ms) => setTimeout(fn, ms) }) {
  const won = new Set(); // 인형을 얻은 판 번호

  return {
    /** doll:won { round } */
    won(round) {
      if (round == null) return;
      won.add(round);
      // 판이 끝나기 전에 얻은 판만 의미가 있으니 오래된 기록은 버린다
      if (won.size > 32) won.delete(won.values().next().value);
    },

    /** claw:round-end { machineId, round } */
    ended(machineId, round) {
      if (round == null) return;
      schedule(() => {
        if (won.has(round)) won.delete(round);
        else onFail({ machineId, round });
      }, delay * 1000);
    },
  };
}

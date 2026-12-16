import { eventBus } from '../core/EventBus.js';
import { getDoll } from '../data/dolls.js';
import { gameApi } from './gameApi.js';
import { PITY_MAX, PITY_STEP } from '../logic/pity.js';

/** grab의 천장 단계는 보정이 최대가 되는 판 수(5)까지만 나눈다 */
const PITY_CAP = Math.round(PITY_MAX / PITY_STEP);

/**
 * 플레이 분석 이벤트 (밸런싱·모션 인식 개선용). (#104)
 *
 * 게임 이벤트를 구독해 Vercel Web Analytics 사용자 지정 이벤트로 보낸다.
 * 이벤트 이름·속성은 docs/ANALYTICS.md에 정리했다.
 *
 * - 개인정보·카메라 영상·손/얼굴 좌표는 보내지 않는다. 기계·인형 ID, 등급, 성공 여부, 입력 방식만 보낸다.
 * - 속성 값은 문자열·숫자·불리언만 쓴다 (Vercel Analytics 제한).
 * - 이벤트마다 속성은 2개까지만 보낸다 (Pro 요금제 제한). 더 나눠 볼 값은 'bear:rare'처럼 합쳐 보낸다.
 *
 * @param {{ track: (name: string, props: Record<string, string | number | boolean | null>) => void }} options
 * @returns {() => void} 구독 해제
 */
export function setupAnalytics({ track }) {
  const send = (name, props) => {
    try {
      track(name, props);
    } catch {
      /* 분석 전송 실패는 게임에 영향을 주지 않는다 */
    }
  };
  const rarityOf = (dollId) => getDoll(dollId)?.rarity ?? 'none';
  // p5 = 연속 5판 이상 실패
  const pityOf = (machineId) => Math.min(gameApi.getPity(machineId).failures, PITY_CAP);
  const playing = new Map(); // machineId → 진행 중인 판 { round, won }

  const offs = [
    // 판 시작 + 코인 투입 방식 (button / keyboard / motion)
    eventBus.on('game:coin', ({ machineId, source }) => send('round_start', { machine: machineId, coin: source })),
    // 연습 판(#85, practice: true)은 보내지 않는다
    eventBus.on('claw:state', ({ machineId, state, round, practice }) => state === 'ready' && !practice && playing.set(machineId, { round, won: 0 })),
    // 집게 내리기 입력 방식 (button / keyboard / motion). 시간이 다 돼 저절로 내려가는 경우는 오지 않는다
    eventBus.on('game:drop', ({ machineId, source }) => send('drop', { machine: machineId, source })),
    // 집기 결과: target = '기계:등급' (아래에 인형이 없었으면 등급 'none'),
    // result = 'hit|miss:p연속실패수' (그때의 천장 단계, #87)
    eventBus.on('claw:grab', ({ machineId, success, dollId, practice }) =>
      !practice &&
      send('grab', { target: `${machineId}:${rarityOf(dollId)}`, result: `${success ? 'hit' : 'miss'}:p${pityOf(machineId)}` }),
    ),
    // 등급은 인형 ID로 알 수 있어 보내지 않는다
    eventBus.on('doll:won', ({ machineId, dollId, round }) => {
      const current = playing.get(machineId);
      // 진행 중인 판에서 나온 인형만 그 판의 round_end에 센다 (늦게 떨어진 직전 판 인형, 대기 중에 굴러 들어간 인형 제외)
      if (current && round != null && round === current.round) current.won += 1;
      send('doll_won', { machine: machineId, doll: dollId });
    }),
    // 판 결과: 기계별 성공률 = count가 1 이상인 round_end / 전체 round_end
    eventBus.on('claw:round-end', ({ machineId, round }) => {
      const current = playing.get(machineId);
      if (!current || current.round !== round) return;
      playing.delete(machineId);
      send('round_end', { machine: machineId, count: current.won });
    }),
    // 카메라(모션 인식) 켜짐 / 오류 사유
    eventBus.on('motion:started', () => send('camera', { status: 'on', reason: 'none' })),
    eventBus.on('motion:error', ({ reason }) => send('camera', { status: 'error', reason: String(reason ?? 'unknown') })),
  ];

  return () => offs.forEach((off) => off());
}

import { eventBus } from '../core/EventBus.js';
import { getDoll } from '../data/dolls.js';
import { gameApi } from './gameApi.js';

/**
 * 플레이 분석 이벤트 (밸런싱·모션 인식 개선용). (#104)
 *
 * 게임 이벤트를 구독해 Vercel Web Analytics 사용자 지정 이벤트로 보낸다.
 * 이벤트 이름·속성은 docs/ANALYTICS.md에 정리했다.
 *
 * - 개인정보·카메라 영상·손/얼굴 좌표는 보내지 않는다. 기계·인형 ID, 등급, 성공 여부, 입력 방식만 보낸다.
 * - 속성 값은 문자열·숫자·불리언만 쓴다 (Vercel Analytics 제한).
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
  const wonThisRound = new Map(); // machineId → 이번 판에 얻은 인형 수

  const offs = [
    // 판 시작 + 코인 투입 방식 (button / keyboard / motion)
    eventBus.on('game:coin', ({ machineId, source }) => {
      wonThisRound.set(machineId, 0);
      send('round_start', { machine: machineId, coin: source });
    }),
    // 집게 내리기 입력 방식 (button / keyboard / motion). 시간이 다 돼 저절로 내려가는 경우는 오지 않는다
    eventBus.on('game:drop', ({ machineId, source }) => send('drop', { machine: machineId, source })),
    // 집기 결과: 아래에 인형이 없었으면 rarity 'none'. pity = 그때의 연속 실패 횟수 (#87)
    eventBus.on('claw:grab', ({ machineId, success, dollId }) =>
      send('grab', { machine: machineId, rarity: rarityOf(dollId), success: Boolean(success), pity: gameApi.getPity(machineId).failures }),
    ),
    eventBus.on('doll:won', ({ machineId, dollId }) => {
      if (wonThisRound.has(machineId)) wonThisRound.set(machineId, wonThisRound.get(machineId) + 1);
      send('doll_won', { machine: machineId, doll: dollId, rarity: rarityOf(dollId) });
    }),
    // 판 결과: 기계별 성공률 = won이 true인 round_end / 전체 round_end
    eventBus.on('claw:round-end', ({ machineId }) => {
      if (!wonThisRound.has(machineId)) return;
      const won = wonThisRound.get(machineId);
      wonThisRound.delete(machineId);
      send('round_end', { machine: machineId, won: won > 0, count: won });
    }),
    // 카메라(모션 인식) 켜짐 / 오류 사유
    eventBus.on('motion:started', () => send('camera', { status: 'on', reason: 'none' })),
    eventBus.on('motion:error', ({ reason }) => send('camera', { status: 'error', reason: String(reason ?? 'unknown') })),
  ];

  return () => offs.forEach((off) => off());
}

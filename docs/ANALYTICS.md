# 플레이 분석 이벤트 (#104)

밸런싱(기계별 성공률)과 모션 인식 개선에 쓰는 Vercel Web Analytics 사용자 지정 이벤트입니다.

- 구현: `src/integration/analytics.js` (게임 이벤트 → `track()`), `src/main.js`에서 **배포 환경(PROD)에서만** 켭니다.
- 개인정보, 카메라 영상, 손·얼굴 좌표는 보내지 않습니다. 기계·인형 ID, 등급, 성공 여부, 입력 방식만 보냅니다.
- Vercel 대시보드 → Analytics → Events에서 이벤트 이름을 고르고 속성으로 나눠 봅니다.
  (사용자 지정 이벤트는 Vercel 요금제에 따라 볼 수 있는 범위가 다릅니다.)

## 이벤트

| 이벤트 | 속성 | 보내는 때 |
| --- | --- | --- |
| `round_start` | `machine`, `coin` (`button` / `keyboard` / `motion`) | 코인이 들어가 한 판이 시작됨 |
| `drop` | `machine`, `source` (`button` / `keyboard` / `motion`) | 플레이어가 집게를 내림 (시간이 다 돼 저절로 내려간 경우는 보내지 않음) |
| `grab` | `machine`, `rarity` (`common` / `rare` / `epic` / 아래에 인형이 없으면 `none`), `success`, `pity` (그때의 연속 실패 수, #87) | 집게가 닫히며 집기를 시도함 |
| `doll_won` | `machine`, `doll`, `rarity` | 인형이 배출구에 떨어짐 |
| `round_end` | `machine`, `won` (이번 판에 하나라도 얻었는지), `count` (얻은 수) | 한 판이 끝남 |
| `camera` | `status` (`on` / `error`), `reason` (오류 사유, 켜지면 `none`) | 모션 인식 카메라가 켜지거나 실패함 |

## 보는 방법

- **기계별 성공률**: `round_end`를 `machine`으로 나눈 뒤 `won = true` 비율
- **등급별 집기 성공률**: `grab`을 `machine`·`rarity`로 나눈 뒤 `success = true` 비율. `pity`가 클 때 성공률이 오르는지 확인
- **모션 사용 비율**: `round_start`의 `coin`, `drop`의 `source` 중 `motion` 비율 (OK 사인 / 손바닥 누르기 인식 횟수)
- **카메라 실패 사유**: `camera`에서 `status = error`인 것을 `reason`으로 나눔 (`permission-denied`, `no-camera`, `unsupported`, `load-failed`, `runtime-error`)

## 참고

- 같이 집힌 인형이 판이 끝난 뒤 늦게 떨어지면 `doll_won`은 보내지만 그 판의 `round_end`에는 세지 않습니다.
- 이벤트를 추가하면 이 표와 `tests/integration/analytics.test.js`를 같이 고쳐 주세요.

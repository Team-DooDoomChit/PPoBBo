# 플레이 분석 이벤트 (#104)

밸런싱(기계별 성공률)과 모션 인식 개선에 쓰는 Vercel Web Analytics 사용자 지정 이벤트입니다.

- 구현: `src/integration/analytics.js` (게임 이벤트 → `track()`), `src/main.js`에서 **배포 환경(PROD)에서만** 켭니다.
- 개인정보, 카메라 영상, 손·얼굴 좌표는 보내지 않습니다. 기계·인형 ID, 등급, 성공 여부, 입력 방식만 보냅니다.
- Vercel 대시보드 → Analytics → Events에서 이벤트 이름을 고르고 속성으로 나눠 봅니다.

## 요금제 제한

[Vercel 문서](https://vercel.com/docs/analytics/limits-and-pricing) 기준 (2026-12 확인):

| 요금제 | 사용자 지정 이벤트 | 이벤트당 속성 수 |
| --- | --- | --- |
| Hobby | 쓸 수 없음 (`track()`을 불러도 모이지 않음) | - |
| Pro | 됨 | 2개 |
| Pro + Web Analytics Plus, Enterprise | 됨 | 8개 |

- Pro에서도 볼 수 있도록 **모든 이벤트의 속성을 2개 이하**로 보냅니다. 더 나눠 볼 값은 `grab`처럼 `bear:rare`, `hit:p2` 식으로 합쳐 보냅니다.
- 이벤트 이름·속성 키·값은 각각 255자까지, 값은 문자열·숫자·불리언·`null`만 됩니다.
- 팀 프로젝트가 Hobby면 페이지 방문 통계만 모이고 아래 이벤트는 모이지 않습니다. 이벤트를 보려면 Pro 이상이 필요합니다.

## 이벤트

| 이벤트 | 속성 | 보내는 때 |
| --- | --- | --- |
| `round_start` | `machine`, `coin` (`button` / `keyboard` / `motion`) | 코인이 들어가 한 판이 시작됨 |
| `drop` | `machine`, `source` (`button` / `keyboard` / `motion`) | 플레이어가 집게를 내림 (시간이 다 돼 저절로 내려간 경우는 보내지 않음) |
| `grab` | `target` (`기계:등급`, 예: `bear:rare`. 등급은 `common` / `rare` / `epic` / 아래에 인형이 없으면 `none`), `result` (`hit` 또는 `miss` + 그때의 연속 실패 수, 예: `miss:p2`. `p5` = 5판 이상, #87) | 집게가 닫히며 집기를 시도함 |
| `doll_won` | `machine`, `doll` (등급은 인형 ID로 `src/data/dolls.js`에서 찾음) | 인형이 배출구에 떨어짐 |
| `round_end` | `machine`, `count` (이번 판에 얻은 수, 0이면 실패) | 한 판이 끝남 |
| `camera` | `status` (`on` / `error`), `reason` (오류 사유, 켜지면 `none`) | 모션 인식 카메라가 켜지거나 실패함 |

## 보는 방법

- **기계별 성공률**: `round_end`를 `machine`으로 나눈 뒤 `count`가 1 이상인 비율
- **등급별 집기 성공률**: `grab`을 `target`(예: `bear:rare`)으로 고른 뒤 `result`가 `hit:`으로 시작하는 비율. 같은 `p` 단계끼리 `hit:pN` / (`hit:pN` + `miss:pN`)로 보면 천장이 클 때 성공률이 오르는지 확인할 수 있음
- **모션 사용 비율**: `round_start`의 `coin`, `drop`의 `source` 중 `motion` 비율 (OK 사인 / 손바닥 누르기 인식 횟수)
- **카메라 실패 사유**: `camera`에서 `status = error`인 것을 `reason`으로 나눔 (`permission-denied`, `no-camera`, `unsupported`, `load-failed`, `runtime-error`)

## 참고

- `round_end`의 `count`는 그 판이 진행되는 동안 떨어진 인형만 셉니다 (`doll:won`의 판 번호 `round`로 구분).
  같이 집힌 인형이 판이 끝난 뒤 늦게 떨어지거나, 대기 중에 채워 넣은 인형이 굴러 들어가면 `doll_won`은 보내지만 어느 `round_end`에도 세지 않습니다.
  바로 다음 판을 시작해도 늦게 떨어진 인형이 다음 판 성공으로 잡히지 않습니다.
- 이벤트를 추가하면 이 표와 `tests/integration/analytics.test.js`를 같이 고쳐 주세요.

# 🤝 모션 인식·게임 로직 ↔ 3D·UI 연동 가이드

모션 인식·게임 로직 코드를 3D·UI 코드와 연결할 때 필요한 내용만 정리했습니다.

```
[웹캠] → MediaPipe → 모션 브릿지(#10) ─ inputState.update() ─→ MotionBinding(#6) → 집게 / 조이스틱 / 화면
                                                                                ↓ eventBus
                   게임 로직(#11~#13) ←──── integration/gameApi.js ←──────── UI(#4·#5)
                        ↕ 로그인 중일 때만
                   cloudSync(#38) ←──── integration/auth.js ←───────────── UI(#37)
```

## 1. 입력: `InputState` (`src/core/InputState.js`)

모션 브릿지는 매 프레임(또는 값이 바뀔 때) 아래처럼 넣기만 하면 됩니다. 넣지 않은 필드는 이전 값을 유지합니다.

```js
import { inputState } from './core/InputState.js';

inputState.update({ joystickX: 0.5, joystickY: 0, isFist: true });
inputState.reset('motion'); // 손을 놓쳤을 때: 모션 입력값만 초기화 (키보드 입력은 유지)
```

| 필드 | 타입 / 범위 | 의미 | 3D·게임 동작 |
| --- | --- | --- | --- |
| `joystickX` | `-1 ~ 1` | 왼쪽 − / 오른쪽 + | 게임: 집게 좌우 이동 + 조이스틱 기울기 · 선택: ±0.6을 넘는 순간 이전/다음 기계 |
| `joystickY` | `-1 ~ 1` | 앞쪽(플레이어 쪽) − / 안쪽 + | 게임: 집게 앞뒤 이동 + 조이스틱 기울기 |
| `isFist` | `boolean` | 집게 내리기 동작 (모션: 손바닥을 아래로 향해 누르기 #47, 키보드: Space) | 게임: `false→true` 순간 집게 내리기 + 버튼 눌림 · 메인/선택: 확인 |
| `isPointing` | `boolean` | 검지 가리키기 | 메인/선택: `false→true` 순간 확인(다음 화면 / 플레이) |
| `isOk` | `boolean` | OK 사인 👌 (엄지·검지 동그라미 + 나머지 세 손가락 폄, 조작 손) | 게임: `false→true` 순간 코인 투입 (#34) |
| `isPinching` | `boolean` | 엄지·검지 집기 | 현재 쓰는 곳 없음 (#34에서 동전 드래그를 OK 사인으로 바꿈) |
| `pointer` | `{ x, y }` 0~1 또는 `null` | 손 위치 (화면 정규화, **좌우 반전 처리된 값**, 좌상단 원점) | 현재 쓰는 곳 없음 (#34에서 손 커서 제거) |
| `headYaw` | 라디안 | 오른쪽으로 돌리면 + | 게임: 약 0.25rad를 넘는 순간 그 방향으로 시점 45° 넘기기. 계속 돌려도 더 돌지 않고, 0.1rad 안으로 돌아와야 다음 넘기기 (#34) |
| `headPitch` | 라디안 | 위를 보면 + | 현재 쓰는 곳 없음 (#34) |
| `gazeTarget` | 기계 id 또는 `null` | 바라보는 기계 (`'bear'`/`'bunny'`/`'armor'`/`'mermaid'`) | 선택: 값이 바뀌면 해당 기계 선택 |

- `update(partial, source)`의 `source` 기본값은 `'motion'`입니다. **입력원마다 값을 따로 저장하고 합쳐서** 읽기 때문에 키보드와 모션이 서로 덮어쓰지 않습니다.
  - `joystickX/Y`: 입력원 값의 합(-1~1) · `isFist`/`isPointing`/`isPinching`/`isOk`: 하나라도 true면 true · `pointer`/`headYaw`/`headPitch`/`gazeTarget`: 값이 있는 입력원 중 가장 최근 것
  - `partial`에 `source`를 넣어도 무시됩니다. 합쳐진 상태의 `source`는 마지막으로 갱신한 입력원(읽기 전용)입니다.
- `reset(source = 'motion')`은 그 입력원의 값만 지웁니다.
- 모달이 열려 있는 동안에는 모든 입력이 무시되고 게임(집게·타이머)이 일시정지됩니다.
- 인형 획득 카드(#86, `src/ui/prizeReveal.js`)도 떠 있는 동안 모달처럼 입력을 막고 게임을 멈춥니다 (`blockInput()` in `src/ui/modal.js`). 카드에서는 👌 OK = 한 판 더, C = 한 판 더, Esc·빈 곳 누르기 = 닫기, 가만히 두면 5~7초 뒤 저절로 닫힙니다.
- 정의되지 않은 필드를 넣으면 콘솔에 경고가 한 번 출력됩니다. 필드 추가가 필요하면 #6에서 합의 후 `DEFAULT_STATE`에 추가합니다.
- 버튼 동작(하강 / 확인)은 **엣지**(false→true)에서만 일어나므로, 디바운스된 boolean을 계속 넣어주면 됩니다.
- 기계 위치 → 화면 좌표가 필요하면 `Arcade`에 헬퍼를 추가해 사용합니다. (예: `machine.coinSlot`의 월드 좌표를 `camera`로 `project()`)

### 키보드 대체 입력 (`src/integration/KeyboardInput.js`)

| 키 | 동작 |
| --- | --- |
| 방향키 / WASD | `joystickX`, `joystickY` |
| Space | `isFist` (누르는 동안) |
| Enter | `input:confirm` |
| C | `input:coin` |

### 모션 입력 (`src/motion/`, #8~#10, #34)

기계를 골라 **게임 화면에 들어가면 카메라가 켜지고**, 게임 화면을 나가면 꺼집니다. 게임 중에는 왼쪽 아래(좁은 화면은 왼쪽 위)에 **내 모습** 카메라 창이 뜹니다. MediaPipe 손 모델은 기계 선택 화면에서 미리 받아 둡니다(카메라 권한은 묻지 않음).

| 손 | 동작 | 결과 |
| --- | --- | --- |
| 조작 손 | 주먹을 쥐고(조이스틱 잡기) 기울이기: 앞(화면 쪽)으로 숙이면 안쪽, 뒤로 젖히면 내 쪽, 좌우로 기울이면 좌우. **펴면 바로 멈춤** | 집게 이동 (`joystickX/Y`) |
| 조작 손 | 손바닥을 아래로 향해 수평으로 펴고 아래로 누르기 | 집게 내리기 (`isFist`) |
| 조작 손 | OK 사인 👌 0.25초 유지 | 코인 투입 (`isOk`) |

| 고개 | 한쪽으로 확실히(약 14° 이상) 돌리기 | 그 방향으로 시점 45° 넘기기. 정면으로 돌아와도 시점은 그대로, 다시 넘기려면 정면을 거쳐 다시 돌리기 (#34) |

- 시점은 기계 정면 기준 좌우 **±90°(모두 180°)** 까지 돌 수 있고 뒤쪽은 볼 수 없습니다(고개 넘기기 또는 마우스 드래그·휠). 오락실 전체 시점도 같습니다. 카메라가 옆 기계 안으로 들어가면 그 기계는 잠시 숨깁니다.
- 예전처럼 고개 각도를 계속 따라 시점을 돌리면 어지러워서, 고개는 "한 칸 넘기기" 신호로만 씁니다.
- **한 손으로 조작합니다 (#47).** 한 손만 보이면 그 손, 두 손이 보이면 조작하던 손을 유지하고 처음이면 오른손이 조작 손입니다. 조작 손이 쉬고 있을 때(쥐지도 OK도 아님) 다른 손으로 쥐거나 OK를 하면 그 손으로 넘어갑니다. 그래서 다른 손으로 OK를 해도 넘어간 뒤 코인이 들어갑니다. 남는 손은 쉬거나 마우스로 시점을 돌릴 수 있습니다.
- 주먹은 이동(조이스틱 잡기)에만 쓰고 집게를 내리지 않습니다.

```
웹캠 → MotionTracker(손 2개 + 얼굴) → HandRoleAssigner(#34) → 왼손/오른손 HandTracker(#8) → 조작 손(#47) ┐
                                    └→ HeadTracker(#9) ──────────────────────────────────┴→ MotionBridge(#10) → inputState.update(..., 'motion')
```

| 단계 | 방법 |
| --- | --- |
| 왼손/오른손 구분 (조작 손 고르기에 사용) | 두 손이 보이면 화면 위치(거울 화면에서 왼쪽 = 왼손). 한 손만 보이면 직전 0.5초 안에 가까이 있던 손의 역할을 이어 가고, 없으면 MediaPipe handedness 라벨(원본 영상 기준이라 반대로 읽음) |
| `joystickX` / `joystickY` | 조작 손 기울기(손목 → 중지 뿌리 방향, worldLandmarks)가 기준 자세에서 벗어난 각도. 약 26° = ±1, 약 5° 안은 0 (데드존). 기준 자세는 **손을 쥐는 순간**의 자세이고, 손을 펴면(또는 손이 안 보이면, 조작 손이 바뀌면) 바로 0. 다시 쥐면 그때 자세가 새 기준 |
| 주먹 / 가리키기 / OK | 손가락 펴짐/굽힘 비율로 판별, 80ms(OK는 250ms) 이상 유지돼야 켜지고 120ms 이상 유지돼야 꺼짐 |
| 손바닥 누르기 | 손을 펴고(주먹·OK 아님) 수평으로 눕힌(손목 → 중지 뿌리 방향의 위아래 성분 < 0.6) 채, 300ms 안에 화면 높이의 12% 이상을 초당 0.9 이상 빠르기로 내려가면 인식. 150ms 동안 `isFist`를 켜고 700ms 동안 다시 인식하지 않음. 세운 손·손끝이 처진 손(그냥 내려놓기)·주먹은 무시 |

- 값이 **바뀐 필드만** 보냅니다(작은 떨림은 반올림해서 무시). 키보드와는 InputState가 입력원별로 합치므로 섞이지 않고, 이렇게 하면 구독자 호출 횟수가 줄어듭니다. 손이 안 보이면 그 손의 값을 한 번만 중립으로 되돌리고, 카메라를 끌 때는 `inputState.reset('motion')`으로 모션 값만 지웁니다.
- 게임 화면 단축키: **V** 카메라 창 숨기기/보이기, **R** 머리 정면 다시 맞추기 + (쥐고 있으면) 지금 손 자세를 조이스틱 가운데로 (모달이 열려 있거나 Ctrl/Alt/⌘ 조합일 때는 무시)
- 다른 탭으로 가면 카메라를 끄고, 게임 화면으로 돌아오면 다시 켭니다.
- 카메라 권한이 거부되면 카메라 창에 안내가 뜨고, 버튼·키보드로 그대로 플레이할 수 있습니다.
- 게임 화면에서만 카메라를 켜므로, 메인·선택 화면의 모션 입력(가리키기로 확인, `gazeTarget`)은 지금은 동작하지 않습니다.
- 이벤트: `motion:started`, `motion:stopped`, `motion:error { reason }` (`permission-denied` / `no-camera` / `load-failed` / `unsupported` / 실행 중 멈춤 `runtime-error`)

## 2. 이벤트 (`src/core/EventBus.js`)

```js
import { eventBus } from './core/EventBus.js';
const off = eventBus.on('doll:won', ({ machineId, dollId }) => { /* ... */ });
```

### 3D·게임이 발행하는 이벤트 (게임 로직 등에서 구독)

| 이벤트 | payload | 시점 |
| --- | --- | --- |
| `doll:won` | `{ machineId, dollId, round }` | 인형이 배출구로 떨어짐 (도감 저장 #13). `round` = 그 인형이 나온 판 번호, 어느 판의 결과도 아니면 `null` (판이 끝나고 3초 안에 떨어진 인형은 그 판으로 셈, `src/physics/roundTracker.js`) |
| `claw:state` | `{ machineId, state, round }` | 집게 상태 변경 (`idle`, `ready`, `descending`, `grabbing`, `ascending`, `returning`, `releasing`) |
| `claw:grab` | `{ machineId, success, dollId, chance, round }` | 집기 시도 결과 |
| `claw:slip` | `{ machineId, dollId, round }` | 운반 중 인형이 미끄러짐 |
| `claw:round-end` | `{ machineId, round }` | 한 판 종료. `claw:*`의 `round` = 진행 중인 판 번호 (모든 기계에서 겹치지 않음, 판이 없으면 `null`) |
| `practice:won` | `{ machineId, dollId, round }` | 연습 판(#85)에서 인형이 배출구로 떨어짐. `doll:won` 대신 나오며 도감·골드·천장에 반영하지 않음 |
| `screen:changed` | `{ name, params }` | 화면 전환 (`main`, `select`, `game`, `collection`). 배경음도 이걸로 바뀜 (#83). 모션 연습(#85)은 `game` 화면에 `params.practice === true` |
| `ui:modal-opened` | `{ title }` | 모달이 열림 (효과음 #83) |

**연습 판 (#85)**: `ClawGame.practice = true`인 동안 시작한 판은 연습 판입니다. `claw:*` payload에 `practice: true`가 붙고, `claw:round-end`·`doll:won`은 나오지 않습니다(대신 `practice:won`). 천장·분석 이벤트는 연습 판을 세지 않습니다. 연습 판은 `claw.startRound({ time: Infinity })`로 시간 제한 없이 열고, 나갈 때 `game.cancelRound()`(내리기 전에만)로 닫습니다.

### 입력·게임 로직이 발행 → 3D·UI가 처리하는 이벤트

| 이벤트 | payload | 처리 |
| --- | --- | --- |
| `gold:changed` | `{ gold }` | HUD 골드 표시 갱신 (#11) |
| `pity:changed` | `{ machineId, failures, bonus }` | 게임 화면 "집게 힘 UP" 표시 (천장 #87) |
| `shards:changed` | `{ shards }` | 도감 화면 조각 수 갱신 (#91) |
| `settings:changed` | `{ settings }` | 모션 감도·데드존·기본 손, 카메라 창 보이기·위치, 고개 시점 넘기기, 음소거·음량(#83)을 바로 반영 (#95) |
| `bonus:multi` | `{ machineId, count, bonus, ok }` | 한 판에 두 개 이상 획득 → "DOUBLE!" 표시 (#93). 업적 등에서 구독 가능 |
| `input:confirm` | – | 메인: 기계 선택으로 · 선택: 플레이 |
| `input:select-prev` / `input:select-next` | – | 선택 화면 이전/다음 기계 |
| `input:select-machine` | `{ machineId }` | 선택 화면에서 해당 기계 선택 |
| `input:coin` | `{ source: 'keyboard' \| 'motion' }` | 게임 화면 코인 투입 (골드 차감 후 라운드 시작) |
| `game:coin` | `{ machineId, source: 'button' \| 'keyboard' \| 'motion' }` | 코인이 들어가 판이 시작됨 (분석 이벤트 #104) |
| `game:drop` | `{ machineId, source: 'button' \| 'keyboard' \| 'motion' }` | 플레이어가 집게를 내림 (시간 초과로 내려간 경우는 없음, #104) |
| `ui:open-modal` | `{ name: 'attendance' \| 'charge' \| 'nightShift' \| 'settings' }` | 모달 열기 |

## 3. 게임 로직: `gameApi` (`src/integration/gameApi.js`)

UI는 이 객체만 호출합니다. 현재는 **메모리 Mock**이며, 게임 로직 모듈이 준비되면 각 메서드 내부를 해당 모듈 호출로 바꾸면 됩니다. **반환 형태만 유지하면 UI 수정은 필요 없습니다.**

| 메서드 | 반환 | 이슈 |
| --- | --- | --- |
| `getGold()` | `number` | #11 |
| `spendGold(amount)` | `{ ok, gold }` (부족 시 `ok: false`) | #11 |
| `addGold(amount, reason)` | `{ ok, gold }` | #11 |
| `getChargePackages()` | `[{ id, price, gold, bonus }]` | #11 |
| `chargeGold(packageId)` | `{ ok, gold, amount }` | #11 |
| `getAttendance()` | `{ rewards[7], streak, claimedToday, todayIndex }` | #11 |
| `claimAttendance()` | `{ ok, reward, day }` / `{ ok: false, reason }` | #11 |
| `getNightShiftStatus()` | `{ duration, reward, dailyMax, remaining }` | #12 |
| `startNightShift()` | `{ ok, sessionId, duration, reward }` / `{ ok: false, reason }` | #12 |
| `completeNightShift(sessionId)` | `{ ok, reward }` / `{ ok: false, reason }` | #12 |
| `cancelNightShift(sessionId)` | – (모달을 중간에 닫으면 호출) | #12 |
| `getCollection()` | `{ [dollId]: { count, obtainedAt } }` | #13 |
| `addDoll(dollId)` | – | #13 |
| `getPity(machineId)` | `{ machineId, failures, bonus }` (연속 실패, grip 보정값) | #87 |
| `getShards()` | `number` (인형 조각 수) | #91 |
| `getShardRates()` | `{ dismantle: { [rarity]: n }, exchange: { [rarity]: n } }` | #91 |
| `dismantleDoll(dollId, amount = 1)` | `{ ok, gained, shards, count }` / `{ ok: false, reason }` (1개는 남김) | #91 |
| `exchangeDoll(dollId)` | `{ ok, cost, shards, entry }` / `{ ok: false, reason }` (미보유 인형만) | #91 |
| `getSettings()` | `{ controlHand, joystickAngle, deadzone, headTurn, cameraVisible, cameraPosition, soundMuted, bgmVolume, sfxVolume }` (읽기 전용) | #95, 소리 #83 |
| `updateSettings(partial)` / `resetSettings()` | `{ ok, settings }` / `{ ok: false, reason: 'save-failed', settings }` | #95 |

- 골드가 바뀌면 반드시 `gold:changed { gold }`를 발행해 주세요.
- 현재 `doll:won → addDoll` 구독은 `gameApi.js` 하단에 있습니다. #13에서 저장 모듈이 직접 구독하도록 옮기면 이 줄은 삭제합니다.
- 인형 목록(`id`, `name`, `rarity`, `machineId`)은 `src/data/dolls.js`를 사용합니다.

## 4. 구글 로그인·클라우드 저장: `auth` (`src/integration/auth.js`, #38)

**로그인 필수입니다 (#37).** Firebase 설정이 있으면 로그인하기 전에는 로그인 화면이 게임을 덮고, 로그인하면 기록(골드·출석·야간 근무·도감)을 Firestore `users/{uid}`에 올려 다른 기기에서도 이어 합니다. 로그인 전 이 기기에 있던 기록(예전 게스트 기록)은 처음 로그인할 때 계정으로 옮깁니다. Firebase 설정이 없으면(로컬 개발·테스트) 로그인 화면 없이 예전처럼 이 기기(LocalStorage)에만 저장하며 플레이합니다. 게임 로직·`gameApi`는 그대로이고, UI(#37)는 아래 객체만 호출합니다.

```js
import { auth } from './integration/auth.js';

auth.enabled;                   // false면 Firebase 설정이 없는 것 → 로그인 버튼 숨기기
auth.getUser();                 // { uid, name, photoUrl } | null
auth.signInWithGoogle();        // Promise<{ ok: true, redirect? } | { ok: false, reason }>
auth.signOut();                 // Promise<{ ok: true, unsynced }>
auth.migrateGuestData(choice);  // 'upload' | 'use-cloud' → Promise<{ ok: true } | { ok: false, reason }>
auth.getSyncStatus();           // 아래 sync:status 값
auth.isReady();                 // 이 브라우저에 남은 로그인 상태를 처음 확인했는지 (whenReady(): Promise)
auth.isPulled();                // 계정 기록을 받았는지 (false면 아직 게스트 영역)
auth.getPendingMerge();         // 고르기 대기 중이면 { guest, cloud } (needs-merge 이벤트를 놓친 화면용)
auth.retrySync();               // 기록 받기·올리기 지금 다시 시도
auth.takeGuestMoved();          // 놓친 auth:guest-moved payload를 한 번 꺼냄
```

| 이벤트 | payload | 용도 |
| --- | --- | --- |
| `auth:changed` | `{ user }` (`null`이면 로그아웃) | HUD 로그인 버튼 ↔ 프로필 |
| `auth:needs-merge` | `{ guest, cloud }` 각각 `{ gold, dolls, streak }`, `cloud.savedAt`(ms) | "이 기기의 기록을 계정으로 옮길까요?" 모달 → `migrateGuestData` |
| `auth:guest-moved` | `{ guest }` (`{ gold, dolls, streak }`) | 이 기기 기록을 계정으로 옮겼다는 안내 (처음 로그인 또는 `upload` 선택) |
| `auth:play-ready` | `{ user }` | 로그인 화면이 걷혀 플레이 시작 (로그인 + 계정 기록을 실제로 받은 뒤. 오래 걸리면 화면을 걷지 않고 다시 시도 안내). 출석체크 창은 이 뒤에 띄움 |
| `sync:status` | `{ status }` | `off`(게스트) · `syncing`(저장 중) · `saved`(저장됨) · `offline` · `error` · `needs-merge`(고르기 대기) |

- 로그인 직후 받아 온 기록은 `gold:changed`, `collection:changed`로 화면에 반영됩니다. 따로 새로고침할 필요 없습니다.
- `signInWithGoogle()` 실패 `reason`: `cancelled`(창 닫음) · `network` · `unauthorized-domain`(허용 도메인 미등록) · `too-many-requests` · `unavailable`(SDK 로드 실패) · `disabled`(설정 없음) · `unknown`
- 팝업이 막히면 자동으로 리다이렉트 로그인으로 넘어가고 `{ ok: true, redirect: true }`를 돌려줍니다 (페이지가 이동함).
- `signOut()`의 `unsynced: true`는 오프라인 등으로 마지막 변경을 올리지 못했다는 뜻입니다. 이 변경은 지우지 않고 이 기기에 보관했다가 같은 계정으로 다시 로그인하면 올립니다 (안내 문구용).

### 기록 규칙

| 상황 | 동작 |
| --- | --- |
| 처음 로그인한 계정 (클라우드 기록 없음) | 이 기기의 게스트 기록을 그대로 계정으로 옮김 (게스트 쪽은 비움) |
| 클라우드 기록만 있음 | 클라우드 기록을 받아서 사용 |
| 게스트·클라우드 기록 둘 다 있음 | `auth:needs-merge`로 멈추고 게스트로 계속 플레이. `upload`: 게스트 기록으로 덮되 도감은 합침 (게스트 쪽은 비움) / `use-cloud`: 클라우드 기록 사용 (게스트 기록은 남아서 로그아웃하면 돌아옴) |
| 로그인 중 저장 | 로컬에 바로 저장, 바뀐 키를 1.5초 모아서 올림 |
| 오프라인 | 로컬에만 저장(`offline`), 다시 연결되면 올림. 로그인 직후 기록을 못 받았으면 받을 때까지 게스트로 플레이 |
| 두 기기에서 동시에 | 키마다 나중에 저장한 쪽 우선 (기기 시계 기준), 도감은 합치기 (개수는 그 인형을 마지막으로 얻은 쪽, 같으면 나중에 저장한 쪽 → 다른 기기에서 분해한 인형이 되살아나지 않음). 다른 기기의 저장은 실시간으로 반영 |
| 로그아웃 | 남은 변경을 올려 보고, 계정 기록을 이 기기에서 지운 뒤 게스트 기록으로. 못 올린 변경이 있으면 지우지 않고 보관 → 같은 계정으로 다시 로그인하면 이어서 올림 (#37) |
| 올리는 기록 | 골드(`wallet`)·출석(`attendance`)·야간 근무(`nightShift`)·도감(`collection`)·천장(`pity`)·조각(`shards`) |
| 기기 설정 (`settings`) | 계정이 아니라 기기에 저장 (로그인·로그아웃해도 음량·조작 손 등이 그대로, 클라우드에 올리지 않음) |

### 설정 (Firebase)

1. Firebase 콘솔에서 프로젝트 생성 → 웹 앱 추가 → **Authentication > 로그인 방법 > Google** 사용 설정, **Firestore** 데이터베이스 생성
2. `.env.example`을 `.env.local`로 복사해 `VITE_FIREBASE_*` 값 채우기 (커밋 금지). Vercel에도 같은 환경 변수 등록
3. **Authentication > 설정 > 승인된 도메인**에 배포 도메인 추가 (https 필요, `localhost`는 기본 포함)
4. 보안 규칙 배포: `npx firebase-tools deploy --only firestore:rules` (`firestore.rules`: 본인 `uid` 문서만 읽기/쓰기)

설정이 없으면 `auth.enabled === false`이고 Firebase SDK도 불러오지 않습니다. 로컬 개발·테스트는 그대로 게스트로 동작합니다.

**Firebase 없이 로그인 화면 확인 (개발 서버 전용)**: 주소 뒤에 `?auth=fake`를 붙이면 가짜 계정(브라우저 LocalStorage를 클라우드처럼 사용)으로 로그인 버튼·기록 옮기기 모달·동기화 표시를 확인할 수 있습니다. 배포 빌드에는 포함되지 않습니다.

> **한계**: 골드·출석 계산이 브라우저에서 일어나므로 본인 기록 조작은 완전히 막지 못합니다. 필요하면 이후 Cloud Functions로 검증을 옮깁니다.

## 5. 디버깅

개발 서버(`npm run dev`)에서는 브라우저 콘솔에서 `window.__ppobbo`로 접근할 수 있습니다.

```js
const { inputState, router, games, motion, sound, auth } = window.__ppobbo;
router.go('game', { machineId: 'bear' });
inputState.update({ isOk: true }); inputState.update({ isOk: false }); // 코인 투입 확인
router.go('game', { machineId: 'bear' });                              // 카메라 켜짐 (motion.hand.left / motion.hand.right 로 손별 상태 확인)
```

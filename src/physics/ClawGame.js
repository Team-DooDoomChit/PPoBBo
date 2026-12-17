import { PhysicsWorld } from './PhysicsWorld.js';
import { buildMachineColliders, isInChute, isOverChute } from './MachineColliders.js';
import { createDollBody } from './DollBody.js';
import { ClawController, CLAW_STATE } from './ClawController.js';
import * as THREE from 'three';
import { createDollMesh, disposeDollMesh } from '../three/DollFactory.js';
import { DollBatch } from '../three/DollBatch.js';
import { pickRandomDoll } from '../data/dolls.js';
import { MACHINE_SPEC, PLAY_FLOOR_Y } from '../three/machineSpec.js';
import { eventBus } from '../core/EventBus.js';
import { pity } from '../logic/pity.js';
import { RoundTracker } from './roundTracker.js';

const INITIAL_DOLLS = 30;
const MIN_DOLLS = 20;
const SPAWN_RANGE = MACHINE_SPEC.innerHalf - 0.08;
const REFILL_CHUTE_MARGIN = 0.15;
const REFILL_DROP = 0.45;

/**
 * 기계 1대의 물리 세션: 충돌체 + 인형들 + 집게.
 * 발생 이벤트 (모두 payload에 machineId 포함):
 *   claw:state { state } / claw:grab { success, dollId } / claw:slip { dollId }
 *   claw:release { dollId } / claw:round-end / doll:won { dollId }
 * claw:* 에는 진행 중인 판 번호 round, doll:won에는 그 인형이 나온 판 번호 round가 붙는다
 * (어느 판의 결과도 아니면 null, roundTracker.js 참고).
 *
 * 연습 모드 (#85): practice = true인 동안 시작한 판은 연습 판이다.
 *   - claw:* 에 practice: true가 붙는다 (분석 이벤트 등에서 거른다)
 *   - 인형이 배출구에 들어가도 doll:won 대신 practice:won { dollId, round } (도감·골드·천장에 반영하지 않음)
 *   - 판이 끝나도 claw:round-end를 내지 않는다 (천장 실패로 세지 않음, 실패 효과음 없음)
 *   연습을 마치고 practice = false로 돌아간 뒤 늦게 떨어진 인형도 연습 판의 것이면 연습으로 센다.
 */
export class ClawGame {
  constructor(machine) {
    this.machine = machine;
    this.machineId = machine.config.id;
    this.physics = new PhysicsWorld();
    this.dolls = [];
    this.rounds = new RoundTracker();
    /** 연습 모드 (#85). true인 동안 시작한 판은 연습 판 */
    this.practice = false;
    this.practiceRounds = new Set();
    // 인형은 종류마다 묶어 그린다 (#145): 범위는 기계 안쪽 (바닥 ~ 유리 천장)
    this.dollBatch = new DollBatch(
      machine.group,
      new THREE.Sphere(new THREE.Vector3(0, PLAY_FLOOR_Y + MACHINE_SPEC.glassHeight / 2, 0), MACHINE_SPEC.glassHeight),
    );

    buildMachineColliders(this.physics);
    this.claw = new ClawController({
      machine,
      physics: this.physics,
      getDolls: () => this.dolls,
      onEvent: (event, payload) => this.#onClawEvent(event, payload),
      getGripBonus: () => pity.getGripBonus(this.machineId), // 천장(#87)
    });

    this.#spawnLayers(INITIAL_DOLLS);
    this.physics.settle(2.5);
    this.dollBatch.sync();
  }

  update(dt) {
    this.rounds.tick(dt);
    // 집게는 물리와 같은 고정 간격으로 같이 움직인다 (집게만 앞서 가 인형을 파고들지 않게, #146)
    const alpha = this.physics.advance(dt, (h) => this.claw.update(h));
    this.claw.renderAt(alpha);
    this.#checkPrizes();
    this.dollBatch.sync();
  }

  // ---------- 인형 ----------

  #spawnDoll(position) {
    const data = pickRandomDoll(this.machineId);
    // 묶어 그리는 인형은 화면에 넣지 않는 자리표만 받는다 (.glb 인형은 메시를 그대로)
    const slot = this.dollBatch.add(data);
    const mesh = slot ?? createDollMesh(data);
    const body = createDollBody(this.physics.materials.doll, position, data.type);
    // 쓰러진 자세로 떨어뜨린다: 뒤로 눕거나 옆으로 기울되, 얼굴은 대체로 위나 앞(플레이어 쪽)을 본다
    const lean = (Math.random() < 0.5 ? -1 : 1) * Math.random() * 1.4;
    body.quaternion.setFromEuler(-0.2 - Math.random() * 1.2, (Math.random() - 0.5) * 2, lean);
    if (!slot) this.machine.group.add(mesh);
    this.physics.addBody(body, mesh);
    const doll = { data, body, mesh, batched: Boolean(slot) };
    this.dolls.push(doll);
    return doll;
  }

  #removeDoll(doll) {
    this.physics.removeBody(doll.body);
    if (doll.batched) {
      this.dollBatch.remove(doll.mesh);
    } else {
      this.machine.group.remove(doll.mesh);
      disposeDollMesh(doll.mesh);
    }
    this.dolls.splice(this.dolls.indexOf(doll), 1);
  }

  /** 바닥부터 층층이 배치 (배출구 위 제외) */
  #spawnLayers(count) {
    const spacing = 0.15;
    const cells = [];
    for (let x = -SPAWN_RANGE; x <= SPAWN_RANGE + 1e-6; x += spacing) {
      for (let z = -SPAWN_RANGE; z <= SPAWN_RANGE + 1e-6; z += spacing) {
        if (!isOverChute(x, z, 0.1)) cells.push([x, z]);
      }
    }
    // 한쪽에 몰리지 않도록 칸 순서를 섞는다
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    for (let i = 0; i < count; i++) {
      const [x, z] = cells[i % cells.length];
      const layer = Math.floor(i / cells.length);
      const jitter = () => (Math.random() - 0.5) * 0.03;
      this.#spawnDoll([x + jitter(), PLAY_FLOOR_Y + 0.08 + layer * 0.17, z + jitter()]);
    }
  }

  /** 인형이 줄어들면 위에서 떨어뜨려 채운다. 튕겨서 배출구에 공짜로 들어가지 않도록 배출구에서 멀리 떨어뜨린다 */
  #refill() {
    while (this.dolls.length < MIN_DOLLS) {
      let x, z;
      do {
        x = (Math.random() * 2 - 1) * SPAWN_RANGE;
        z = (Math.random() * 2 - 1) * SPAWN_RANGE;
      } while (isOverChute(x, z, REFILL_CHUTE_MARGIN));
      this.#spawnDoll([x, PLAY_FLOOR_Y + REFILL_DROP, z]);
    }
  }

  #checkPrizes() {
    for (const doll of [...this.dolls]) {
      const p = doll.body.position;
      if (isInChute(p)) {
        this.#removeDoll(doll);
        const round = this.rounds.attribute();
        const practice = round == null ? this.practice : this.practiceRounds.has(round);
        this.#emit(practice ? 'practice:won' : 'doll:won', { dollId: doll.data.id, round });
      } else if (p.y < 0) {
        // 혹시 기계 밖으로 빠진 경우
        this.#removeDoll(doll);
      }
    }
    if (this.claw.state === CLAW_STATE.IDLE && this.dolls.length < MIN_DOLLS) this.#refill();
  }

  /** 집게를 내리기 전이면 판을 그만둔다 (연습 모드를 나갈 때) */
  cancelRound() {
    if (!this.claw.cancelRound()) return false;
    this.rounds.onRoundEnd();
    return true;
  }

  /** 집게 이벤트에 판 번호를 붙인다. round-end는 끝나는 판의 번호를 붙이고 나서 판을 닫는다 */
  #onClawEvent(event, payload) {
    if (event === 'claw:state') {
      this.rounds.onState(payload.state);
      if (payload.state === CLAW_STATE.READY && this.practice) this.practiceRounds.add(this.rounds.current);
    }
    const round = this.rounds.current;
    const practice = round != null && this.practiceRounds.has(round);
    if (event === 'claw:round-end') {
      this.rounds.onRoundEnd();
      // 한 판 동안 집게에 밀려 끼어 있던 채 잠든 인형도 다시 자리 잡게 깨운다 (#146)
      for (const doll of this.dolls) doll.body.wakeUp();
      if (practice) return;
    }
    this.#emit(event, practice ? { ...payload, round, practice: true } : { ...payload, round });
  }

  #emit(event, payload = {}) {
    eventBus.emit(event, { machineId: this.machineId, ...payload });
  }
}

import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { MACHINE_SPEC } from '../three/machineSpec.js';
import { RARITY } from '../data/dolls.js';
import { applyGripBonus } from '../logic/pity.js';
import { GROUP } from './PhysicsWorld.js';
import { DOLL_MASK, HELD_DOLL_MASK, dollProfile } from './DollBody.js';

const { claw: CLAW, innerHalf: INNER_HALF } = MACHINE_SPEC;
// 집게발이 다 벌어졌을 때 머리 중심에서 발끝까지 거리 (ClawMachine 모양 기준)
const PRONG_SPREAD = 0.106;
const PRONG_CLOSED_SPREAD = 0.045;

export const CLAW_STATE = {
  IDLE: 'idle', // 코인 대기 (홈 위치)
  READY: 'ready', // 플레이어가 집게를 움직이는 중
  DESCENDING: 'descending',
  GRABBING: 'grabbing',
  ASCENDING: 'ascending',
  RETURNING: 'returning',
  RELEASING: 'releasing',
};

const MOVE_SPEED = 0.32; // m/s
const DROP_SPEED = 0.35;
const LIFT_SPEED = 0.28;
const RETURN_SPEED = 0.3;
const CLOSE_TIME = 0.6;
const RELEASE_TIME = 0.9;
const HEAD_BOTTOM = 0.06; // 집게 머리 원점 → 머리 아래면
const PRONG_REACH = 0.1; // 머리 아래면에서 이 거리 안에 물체가 닿으면 하강을 멈춘다
const GRAB_RADIUS = 0.1; // 수평으로 이 거리 안의 인형만 집을 수 있다 (집게발을 다 벌렸을 때)
const MIN_GRAB_SCALE = 0.6; // 벽에 붙어 집게발이 덜 벌어지면 집는 거리도 이 비율까지 줄어든다
const GRAB_REACH = 0.2; // 집게 머리 아래면이 인형 맨 위에서 이 거리 안이어야 집을 수 있다
export const PLAY_TIME = 20;

/**
 * 집게 상태 머신 + 물리.
 * - 집게 머리는 키네마틱 바디라 하강할 때 인형을 밀어낸다.
 * - 집은 인형은 PointToPointConstraint로 매달려 흔들린다 (무게감).
 * - 등급(grip)과 중심에서 벗어난 정도에 따라 집기 실패 / 운반 중 미끄러짐이 발생한다.
 * - getGripBonus(): 천장(실패 보정, #87)으로 더하는 grip. 집을 때 읽어 그 판 동안 쓴다.
 */
export class ClawController {
  #ray = new CANNON.RaycastResult();
  #stateTime = 0;
  #moveInput = { x: 0, y: 0 };
  #held = null; // { doll, constraint, grip, offset }
  #prongOpen = 0;
  #grabTried = false;
  #prevModel = null; // 직전 update() 전의 { x, z, cable } (그릴 때 보간용)

  constructor({ machine, physics, getDolls, onEvent, getGripBonus = () => 0 }) {
    this.machine = machine;
    this.physics = physics;
    this.getDolls = getDolls;
    this.onEvent = onEvent;
    this.getGripBonus = getGripBonus;

    this.x = CLAW.home.x;
    this.z = CLAW.home.z;
    this.cable = CLAW.minCable;
    this.state = CLAW_STATE.IDLE;
    this.timeLeft = 0;

    this.body = new CANNON.Body({
      type: CANNON.Body.KINEMATIC,
      // 잠들면 속도를 넣어도 깨어나지 않아 내려갈 때 인형을 밀어내지 못한다
      allowSleep: false,
      shape: new CANNON.Sphere(0.05),
      collisionFilterGroup: GROUP.CLAW,
      collisionFilterMask: GROUP.DOLL,
    });
    this.body.position.copy(this.#headBottom());
    physics.addBody(this.body);
  }

  get isPlaying() {
    return this.state !== CLAW_STATE.IDLE;
  }

  /**
   * 코인 투입 후 라운드 시작
   * @param {{ time?: number }} [options] time: 집게를 움직일 수 있는 시간(초). 연습 모드(#85)는 Infinity
   */
  startRound({ time = PLAY_TIME } = {}) {
    if (this.state !== CLAW_STATE.IDLE) return false;
    this.timeLeft = time;
    this.#setState(CLAW_STATE.READY);
    return true;
  }

  /** 집게를 내리기 전(READY)에만: 판을 그만두고 대기로 (연습 모드를 나갈 때, #85). claw:round-end는 내지 않는다 */
  cancelRound() {
    if (this.state !== CLAW_STATE.READY) return false;
    this.timeLeft = 0;
    this.setMoveInput(0, 0);
    this.#setState(CLAW_STATE.IDLE);
    return true;
  }

  /** x, y: -1 ~ 1 (y > 0 = 안쪽으로) */
  setMoveInput(x, y) {
    this.#moveInput.x = THREE.MathUtils.clamp(x, -1, 1);
    this.#moveInput.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  /** 하강 버튼 / 주먹 쥐기 */
  drop() {
    if (this.state !== CLAW_STATE.READY) return false;
    this.#setState(CLAW_STATE.DESCENDING);
    return true;
  }

  /** 물리 한 스텝만큼 진행한다 (ClawGame이 물리와 같은 고정 간격으로 부른다, #146) */
  update(dt) {
    this.#stateTime += dt;
    this.#prevModel = { x: this.x, z: this.z, cable: this.cable };
    const prev = this.#headBottom();

    switch (this.state) {
      case CLAW_STATE.READY:
        this.#updateReady(dt);
        break;
      case CLAW_STATE.DESCENDING:
        this.#updateDescending(dt);
        break;
      case CLAW_STATE.GRABBING:
        this.#updateGrabbing();
        break;
      case CLAW_STATE.ASCENDING:
        this.cable = Math.max(CLAW.minCable, this.cable - LIFT_SPEED * dt);
        this.#checkSlip(dt, 1.4); // 끌어올릴 때 더 잘 미끄러진다
        if (this.cable <= CLAW.minCable) this.#setState(CLAW_STATE.RETURNING);
        break;
      case CLAW_STATE.RETURNING:
        this.#updateReturning(dt);
        break;
      case CLAW_STATE.RELEASING:
        this.#updateReleasing();
        break;
    }

    this.#applyToBody(prev, dt);
  }

  /**
   * 화면의 집게를 직전 스텝과 이번 스텝 사이 alpha 지점에 둔다 (인형 보간과 맞춘다).
   * 물리 스텝이 없던 프레임에도 불러 집게가 화면 주사율대로 부드럽게 움직이게 한다.
   */
  renderAt(alpha = 1) {
    const from = this.#prevModel ?? this;
    const lerp = (a, b) => a + (b - a) * alpha;
    this.machine.setClawPosition(lerp(from.x, this.x), lerp(from.z, this.z));
    this.machine.setCableLength(lerp(from.cable, this.cable));
    this.machine.setProngOpen(Math.min(this.#prongOpen, this.#wallRoom()));
  }

  // ---------- 상태별 처리 ----------

  #updateReady(dt) {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.x = THREE.MathUtils.clamp(this.x + this.#moveInput.x * MOVE_SPEED * dt, -CLAW.range, CLAW.range);
    this.z = THREE.MathUtils.clamp(this.z - this.#moveInput.y * MOVE_SPEED * dt, -CLAW.range, CLAW.range);
    if (this.timeLeft <= 0) this.#setState(CLAW_STATE.DESCENDING);
  }

  #updateDescending(dt) {
    this.#prongOpen = Math.min(1, this.#prongOpen + dt * 3);
    this.cable = Math.min(CLAW.maxCable, this.cable + DROP_SPEED * dt);

    const from = this.#headBottom();
    const to = new CANNON.Vec3(from.x, from.y - 1, from.z);
    this.#ray.reset();
    this.physics.world.raycastClosest(
      from,
      to,
      { collisionFilterMask: GROUP.STATIC | GROUP.DOLL, skipBackfaces: true },
      this.#ray,
    );
    const blocked = this.#ray.hasHit && this.#ray.distance <= PRONG_REACH;
    if (blocked || this.cable >= CLAW.maxCable) this.#setState(CLAW_STATE.GRABBING);
  }

  #updateGrabbing() {
    const t = Math.min(this.#stateTime / CLOSE_TIME, 1);
    // 인형을 잡았으면 완전히 닫히지 않는다
    const closedTo = this.#held ? 0.35 : 0;
    // 잡는 순간 목표가 0 → 0.35로 바뀌어도 다시 벌어지지 않도록 지금 값보다 커지지 않게 한다
    this.#prongOpen = Math.min(this.#prongOpen, THREE.MathUtils.lerp(1, closedTo, t));

    if (t >= 0.5 && !this.#held && !this.#grabTried) {
      this.#grabTried = true;
      this.#tryGrab();
    }
    if (t >= 1) this.#setState(CLAW_STATE.ASCENDING);
  }

  #updateReturning(dt) {
    const dx = CLAW.home.x - this.x;
    const dz = CLAW.home.z - this.z;
    const dist = Math.hypot(dx, dz);
    const step = RETURN_SPEED * dt;
    if (dist <= step) {
      this.x = CLAW.home.x;
      this.z = CLAW.home.z;
      this.#setState(CLAW_STATE.RELEASING);
    } else {
      this.x += (dx / dist) * step;
      this.z += (dz / dist) * step;
    }
    this.#checkSlip(dt, 1);
  }

  #updateReleasing() {
    const t = Math.min(this.#stateTime / RELEASE_TIME, 1);
    this.#prongOpen = t < 0.5 ? t * 2 : 2 - t * 2;
    if (t >= 0.2 && this.#held) this.#release('drop');
    if (t >= 1) {
      this.#prongOpen = 0;
      this.#setState(CLAW_STATE.IDLE);
      this.onEvent('claw:round-end', {});
    }
  }

  // ---------- 집기 / 놓기 ----------

  #tryGrab() {
    const head = this.#headBottom();
    // 벽 근처에서는 집게발이 덜 벌어지므로 집을 수 있는 거리도 그만큼 줄인다 (보이는 것과 판정을 맞춘다)
    const radius = GRAB_RADIUS * THREE.MathUtils.lerp(MIN_GRAB_SCALE, 1, this.#wallRoom());
    let best = null;
    for (const doll of this.getDolls()) {
      const p = doll.body.position;
      const offset = Math.hypot(p.x - head.x, p.z - head.z);
      const below = head.y - p.y;
      // 키가 큰 인형(긴 귀)은 그만큼 위에서 멈추므로, 인형 맨 위 기준으로 닿는 거리를 본다
      const { top } = dollProfile(doll.data.type);
      if (offset < radius && below > 0 && below < top + GRAB_REACH && (!best || offset < best.offset)) {
        best = { doll, offset };
      }
    }
    if (!best) {
      this.onEvent('claw:grab', { success: false, dollId: null });
      return;
    }

    const grip = applyGripBonus(RARITY[best.doll.data.rarity].grip, this.getGripBonus());
    const centered = 1 - best.offset / radius;
    const chance = grip * Math.pow(centered, 0.6);
    const success = Math.random() < chance;
    this.onEvent('claw:grab', { success, dollId: best.doll.data.id, chance });
    if (!success) return;

    const { body } = best.doll;
    // 인형 머리(호빵 우사기는 귀) 근처를 잡는다. 집게 기준 피벗은 현재 위치 그대로 → 처음엔 튀지 않고, 들어 올리면 매달려 흔들린다.
    const grabPoint = body.pointToWorldFrame(new CANNON.Vec3(0, dollProfile(best.doll.data.type).grabY, 0));
    const pivotA = this.body.pointToLocalFrame(grabPoint);
    const pivotB = body.pointToLocalFrame(grabPoint);
    const constraint = new CANNON.PointToPointConstraint(this.body, pivotA, body, pivotB, 5);

    body.wakeUp();
    body.collisionFilterMask = HELD_DOLL_MASK;
    this.physics.world.addConstraint(constraint);
    this.#held = { doll: best.doll, constraint, grip, offset: best.offset };
  }

  #checkSlip(dt, factor) {
    if (!this.#held) return;
    const { grip, offset } = this.#held;
    const slipPerSecond = ((1 - grip) * 0.45 + (offset / GRAB_RADIUS) * 0.35) * factor;
    if (Math.random() < slipPerSecond * dt) this.#release('slip');
  }

  #release(reason) {
    const { doll, constraint } = this.#held;
    this.physics.world.removeConstraint(constraint);
    doll.body.collisionFilterMask = DOLL_MASK;
    doll.body.wakeUp();
    this.#held = null;
    this.onEvent(reason === 'slip' ? 'claw:slip' : 'claw:release', { dollId: doll.data.id });
  }

  // ---------- 동기화 ----------

  #setState(state) {
    this.state = state;
    this.#stateTime = 0;
    this.#grabTried = false;
    this.onEvent('claw:state', { state });
  }

  #headBottom() {
    return new CANNON.Vec3(this.x, CLAW.railY - this.cable - HEAD_BOTTOM, this.z);
  }

  /**
   * 키네마틱 바디는 world.step()에서 velocity만큼 위치가 적분된다.
   * 그래서 위치는 직전 값(prev)에 두고 속도만 넣어, 이번 step이 끝나면 next에 도착하게 한다.
   * (위치를 next로 두고 속도까지 넣으면 물리 바디가 화면의 집게보다 한 프레임 앞서 간다)
   */
  #applyToBody(prev, dt) {
    const next = this.#headBottom();
    if (dt > 0) {
      this.body.position.copy(prev);
      this.body.velocity.set((next.x - prev.x) / dt, (next.y - prev.y) / dt, (next.z - prev.z) / dt);
    } else {
      this.body.position.copy(next);
      this.body.velocity.set(0, 0, 0);
    }
  }

  /** 벽에 가까우면 집게발이 유리를 뚫고 나가 보이지 않도록 덜 벌린다 (0 = 닫힌 채, 1 = 다 벌림) */
  #wallRoom() {
    const room = INNER_HALF - Math.max(Math.abs(this.x), Math.abs(this.z));
    return THREE.MathUtils.clamp((room - PRONG_CLOSED_SPREAD) / (PRONG_SPREAD - PRONG_CLOSED_SPREAD), 0, 1);
  }
}

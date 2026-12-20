import * as CANNON from 'cannon-es';

const tmpQuat = new CANNON.Quaternion();

/** 충돌 그룹 (collisionFilterGroup / Mask 용 비트) */
export const GROUP = {
  STATIC: 1,
  DOLL: 2,
  CLAW: 4,
  CHUTE_GUARD: 8, // 보이는 칸막이 위쪽: 인형만 막고 집게 하강 판정에는 잡히지 않는다
};

export const FIXED_STEP = 1 / 120;
const MAX_SUB_STEPS = 6;

/**
 * cannon-es World 래퍼.
 * 바디와 Three.js 오브젝트를 addBody()로 이어 두면 advance() 뒤 위치/회전이 동기화된다.
 * 좌표계는 기계 로컬 좌표를 그대로 쓴다 (메시는 기계 그룹의 자식).
 */
export class PhysicsWorld {
  #links = new Map(); // body → { object3d, prevPosition, prevQuaternion }
  #accumulator = 0;

  constructor() {
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0), allowSleep: true });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.solver.iterations = 12;

    this.materials = {
      doll: new CANNON.Material('doll'),
      static: new CANNON.Material('static'),
      glass: new CANNON.Material('glass'),
    };
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.materials.doll, this.materials.doll, { friction: 0.6, restitution: 0.05 }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.materials.doll, this.materials.static, { friction: 0.45, restitution: 0.1 }),
    );
    // 유리벽·천장은 미끄럽다: 인형이 벽에 기대 끼어 버티지 않고 미끄러져 내려온다 (#146)
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.materials.doll, this.materials.glass, { friction: 0.05, restitution: 0.1 }),
    );
  }

  addStaticBox(halfExtents, position, group = GROUP.STATIC, material = this.materials.static) {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material,
      shape: new CANNON.Box(new CANNON.Vec3(...halfExtents)),
      position: new CANNON.Vec3(...position),
      collisionFilterGroup: group,
      collisionFilterMask: GROUP.DOLL,
    });
    this.world.addBody(body);
    return body;
  }

  /**
   * 무한 평면 충돌체. 앞면(법선)은 normal 쪽 (#154: 벽·천장은 상자 대신 평면이라야 인형의 상자 부품과 부딪혀도 안정적이다)
   * @param {[number, number, number]} position 평면 위의 한 점
   * @param {[number, number, number]} normal 평면이 막는 쪽에서 바깥으로 향하는 단위 법선 (인형이 있는 쪽)
   */
  addStaticPlane(position, normal, group = GROUP.STATIC, material = this.materials.static) {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material,
      shape: new CANNON.Plane(),
      position: new CANNON.Vec3(...position),
      collisionFilterGroup: group,
      collisionFilterMask: GROUP.DOLL,
    });
    // CANNON.Plane의 법선은 로컬 +z
    body.quaternion.setFromVectors(new CANNON.Vec3(0, 0, 1), new CANNON.Vec3(...normal));
    this.world.addBody(body);
    return body;
  }

  addBody(body, object3d) {
    this.world.addBody(body);
    if (object3d) this.#links.set(body, { object3d, prevPosition: body.position.clone(), prevQuaternion: body.quaternion.clone() });
  }

  removeBody(body) {
    this.world.removeBody(body);
    this.#links.delete(body);
  }

  /**
   * dt만큼 고정 간격(FIXED_STEP)으로 진행한다 (#146). beforeStep(h)는 매 스텝 직전에 불러,
   * 집게 같은 키네마틱 물체도 물리와 같은 간격으로 움직이게 한다.
   *
   * cannon-es의 world.step(고정, dt, 최대)은 한 스텝이 8ms를 넘으면 그 프레임 물리를 그만둬서,
   * 느린 PC에서는 인형만 덜 움직이고 집게는 앞서 가 인형 더미를 파고들었다. 그래서 직접 돈다.
   * 한 프레임에 MAX_SUB_STEPS를 넘는 시간은 버린다 (아주 느리면 잠깐 느려질 뿐, 집게만 앞서 가지 않는다).
   *
   * @returns {number} 남은 시간 비율(0~1). 그릴 때는 직전 스텝과 이번 스텝 사이를 이만큼 보간한다
   */
  advance(dt, beforeStep) {
    this.#accumulator += dt;
    let steps = 0;
    while (this.#accumulator >= FIXED_STEP && steps < MAX_SUB_STEPS) {
      this.#remember();
      beforeStep?.(FIXED_STEP);
      this.world.step(FIXED_STEP);
      this.#accumulator -= FIXED_STEP;
      steps++;
    }
    if (this.#accumulator >= FIXED_STEP) this.#accumulator = 0;
    const alpha = this.#accumulator / FIXED_STEP;
    this.#sync(alpha);
    return alpha;
  }

  /** 화면에 그리기 전 미리 시뮬레이션해서 인형이 쌓인 상태로 만든다. */
  settle(seconds) {
    const steps = Math.ceil(seconds / FIXED_STEP);
    for (let i = 0; i < steps; i++) this.world.step(FIXED_STEP);
    this.#remember();
    this.#sync(0);
  }

  /** 스텝 직전 상태를 기억해 둔다 (보간용) */
  #remember() {
    this.#links.forEach((link, body) => {
      link.prevPosition.copy(body.position);
      link.prevQuaternion.copy(body.quaternion);
    });
  }

  /** 화면 물체 = 직전 스텝과 이번 스텝 사이 alpha 지점 (화면 주사율과 물리 간격이 달라도 부드럽게) */
  #sync(alpha) {
    this.#links.forEach(({ object3d, prevPosition, prevQuaternion }, body) => {
      const p = body.position;
      object3d.position.set(
        prevPosition.x + (p.x - prevPosition.x) * alpha,
        prevPosition.y + (p.y - prevPosition.y) * alpha,
        prevPosition.z + (p.z - prevPosition.z) * alpha,
      );
      prevQuaternion.slerp(body.quaternion, alpha, tmpQuat);
      object3d.quaternion.set(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
    });
  }
}

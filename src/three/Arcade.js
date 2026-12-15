import * as THREE from 'three';
import { ArcadeRoom } from './ArcadeRoom.js';
import { ClawMachine } from './ClawMachine.js';
import { MysteryMachine } from './MysteryMachine.js';
import { setupLighting } from './Lighting.js';
import { MACHINES } from '../data/machines.js';
import { MACHINE_SPEC } from './machineSpec.js';
import { VIEW_HALF_ANGLE } from './SceneManager.js';

// 오락실 전체 시점: 기계 네 대가 화면을 꽉 채우도록 (바깥쪽 준비 중 기계는 가장자리에서 살짝 잘린다)
const OVERVIEW = {
  position: new THREE.Vector3(0, 2.2, 3.7),
  target: new THREE.Vector3(0, 1.2, -1.5),
};

// 첫 로딩이 끝나고 들어올 때 시작 시점: 위에서 내려다보다가 전체 시점으로 내려앉는다
const INTRO = {
  position: new THREE.Vector3(0, 3.6, 2.4),
  target: new THREE.Vector3(0, 0.6, -1.5),
};

// 아직 준비 중인 장식용 기계 (플레이 불가). 진짜 기계 네 대(x -1.8 ~ 1.8) 양옆과 바깥에 늘어놓아 오락실을 채운다
const MYSTERY_MACHINES = [
  { id: 'mystery-1', color: 0xd9c9f3, accent: 0xb39ae3, position: [-5.15, 0, -2.9], rotationY: 0.55 },
  { id: 'mystery-2', color: 0xbfe5d6, accent: 0x86cdb2, position: [-3.55, 0, -1.75], rotationY: 0.25 },
  { id: 'mystery-3', color: 0xf9d2b8, accent: 0xf0a983, position: [3.55, 0, -1.75], rotationY: -0.25 },
  { id: 'mystery-4', color: 0xf8e6a8, accent: 0xe9c55f, position: [5.15, 0, -2.9], rotationY: -0.55 },
];

// 기계 클로즈업 시점 (기계 위치 기준 오프셋)
const FOCUS = {
  position: new THREE.Vector3(0, 1.62, 1.6),
  target: new THREE.Vector3(0, 1.25, 0),
};

// 기계 선택 화면의 미리보기 시점 (기계 위치 기준 오프셋)
const PREVIEW = {
  position: new THREE.Vector3(0, 1.5, 2.15),
  target: new THREE.Vector3(0, 1.2, 0),
};

/**
 * 오락실 전체(방 + 조명 + 기계들)와 카메라 시점 전환을 담당한다.
 */
export class Arcade {
  #raycaster = new THREE.Raycaster();
  #pointer = new THREE.Vector2();

  constructor(sceneManager) {
    this.sm = sceneManager;
    this.room = new ArcadeRoom();
    this.lights = setupLighting(sceneManager.scene);
    this.machines = new Map(MACHINES.map((config) => [config.id, new ClawMachine(config)]));
    this.mysteryMachines = MYSTERY_MACHINES.map((config) => new MysteryMachine(config));
    this.focusedMachine = null;

    sceneManager.scene.add(this.room.group);
    this.machines.forEach((m) => {
      sceneManager.scene.add(m.group);
      m.loadExternalModel();
    });
    this.mysteryMachines.forEach((m) => sceneManager.scene.add(m.group));

    sceneManager.camera.position.copy(OVERVIEW.position);
    sceneManager.controls.target.copy(OVERVIEW.target);
    sceneManager.onUpdate((dt, time) => {
      this.#hideMachinesAroundCamera();
      this.mysteryMachines.forEach((m) => m.update(time));
      this.room.update(dt);
    });
  }

  /**
   * 게임 중 기계 옆으로 돌면(좌우 ±90°) 카메라가 옆 기계 안으로 들어갈 수 있다.
   * 그때는 그 기계를 숨겨 시야를 가리지 않게 한다.
   */
  #hideMachinesAroundCamera() {
    const cam = this.sm.camera.position;
    const reach = Math.max(MACHINE_SPEC.width, MACHINE_SPEC.depth) / 2 + 0.25; // 기계 반폭 + 이만큼 가까우면 숨긴다
    [...this.machines.values(), ...this.mysteryMachines].forEach((m) => {
      const p = m.group.position;
      const inside =
        this.focusedMachine &&
        m !== this.focusedMachine &&
        Math.abs(cam.x - p.x) < reach &&
        Math.abs(cam.z - p.z) < reach;
      m.group.visible = !inside;
    });
  }

  getMachine(id) {
    return this.machines.get(id);
  }

  /** 오락실 전체 시점 */
  async focusOverview(duration = 1.2) {
    this.focusedMachine = null;
    // 너무 멀리 빼면 앞벽 밖으로 나가므로 5m까지만
    this.sm.setControlLimits({ minDistance: 2, maxDistance: 5 });
    await this.sm.moveCamera(OVERVIEW.position, OVERVIEW.target, duration);
  }

  /** 첫 입장 연출: 위에서 내려다보는 시점에서 전체 시점으로 내려앉는다 */
  async playIntro(duration = 1.8) {
    this.sm.camera.position.copy(INTRO.position);
    this.sm.controls.target.copy(INTRO.target);
    this.sm.camera.lookAt(INTRO.target);
    await this.focusOverview(duration);
  }

  /** 기계 정면 시점 (선택 화면에서 미리보기용) */
  async previewMachine(id, duration = 0.9) {
    const machine = this.machines.get(id);
    const base = machine.group.position;
    await this.sm.moveCamera(
      base.clone().add(PREVIEW.position),
      base.clone().add(PREVIEW.target),
      duration,
    );
  }

  /** 기계 클로즈업 시점 (게임 플레이) */
  async focusMachine(id, duration = 1.2) {
    const machine = this.machines.get(id);
    this.focusedMachine = machine;
    const base = machine.group.position;
    const target = base.clone().add(FOCUS.target);
    this.sm.setControlLimits({
      minDistance: 1.0,
      maxDistance: 2.3,
      minPolarAngle: 0.5,
      maxPolarAngle: Math.PI / 2 - 0.1,
      // 좌우는 정면 기준 ±90°까지만 (기계 옆면까지는 보이고, 뒤로 돌아가지는 않는다)
      minAzimuthAngle: -VIEW_HALF_ANGLE,
      maxAzimuthAngle: VIEW_HALF_ANGLE,
    });
    await this.sm.moveCamera(base.clone().add(FOCUS.position), target, duration);
  }

  /** 화면 좌표(clientX/Y)에 있는 기계를 찾는다. 없으면 null */
  pickMachine(clientX, clientY) {
    this.#pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.#raycaster.setFromCamera(this.#pointer, this.sm.camera);
    const groups = [...this.machines.values()].map((m) => m.group);
    const hit = this.#raycaster.intersectObjects(groups, true)[0];
    if (!hit) return null;

    let obj = hit.object;
    while (obj && !obj.userData.machineId) obj = obj.parent;
    return obj ? this.machines.get(obj.userData.machineId) : null;
  }
}

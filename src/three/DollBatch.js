import * as THREE from 'three';
import { createDollMesh } from './DollFactory.js';

/**
 * 기계 하나의 인형들을 종류(인형 id)마다 묶어 그린다 (#145).
 *
 * 인형 하나는 부품(머티리얼)마다 메시가 따로라, 기계 4대에 인형 120개면 그리기 호출이 천 번이 넘는다.
 * 같은 인형은 지오메트리·머티리얼이 같으므로 부품마다 InstancedMesh 하나로 모아 그린다
 * (그리기 호출 = 기계마다 인형 종류 × 부품 수).
 *
 * add()가 돌려주는 Object3D는 화면에 넣지 않는 '자리표'다: 물리가 위치·회전을 여기에 써 넣고,
 * sync()가 그 값을 인스턴스 행렬로 옮긴다.
 * .glb 모델을 쓰는 인형은 부품 구성이 달라 묶지 않고 메시를 그대로 쓴다 (add()가 null).
 */

const INITIAL_CAPACITY = 8;

export class DollBatch {
  #kinds = new Map(); // 인형 id → { parts: [{ geometry, material, castShadow }], slots: Object3D[], meshes: InstancedMesh[], capacity, dirty }

  /**
   * @param {THREE.Object3D} parent 인스턴스 메시를 붙일 곳 (기계 그룹. 인형 좌표와 같은 공간)
   * @param {THREE.Sphere} bounds 인형이 있을 수 있는 범위 (parent 기준). 화면 밖이면 통째로 건너뛴다
   */
  constructor(parent, bounds) {
    this.parent = parent;
    this.bounds = bounds;
  }

  /** 인형 하나 추가. 묶어 그릴 수 없는 인형(.glb)이면 null */
  add(doll) {
    if (doll.modelUrl) return null;
    const kind = this.#kind(doll);
    const slot = new THREE.Object3D();
    slot.name = `Doll:${doll.id}`;
    slot.userData.dollId = doll.id;
    slot.matrixAutoUpdate = false;
    kind.slots.push(slot);
    if (kind.slots.length > kind.capacity) this.#grow(kind);
    kind.dirty = true;
    return slot;
  }

  /** add()가 돌려준 자리표를 뺀다 (맨 뒤 인형을 빈자리로 옮긴다) */
  remove(slot) {
    const kind = this.#kinds.get(slot.userData.dollId);
    const i = kind?.slots.indexOf(slot) ?? -1;
    if (i < 0) return;
    kind.slots[i] = kind.slots[kind.slots.length - 1];
    kind.slots.pop();
    kind.dirty = true;
  }

  /** 자리표의 위치·회전을 인스턴스 행렬로 옮긴다 (물리 동기화 뒤에 부른다) */
  sync() {
    for (const kind of this.#kinds.values()) {
      const { slots, meshes } = kind;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        slot.updateMatrix();
        for (const mesh of meshes) mesh.setMatrixAt(i, slot.matrix);
      }
      for (const mesh of meshes) {
        mesh.count = slots.length;
        if (slots.length || kind.dirty) mesh.instanceMatrix.needsUpdate = true;
      }
      kind.dirty = false;
    }
  }

  /** 지금 그리는 인스턴스 메시 수 (테스트·측정용) */
  get meshCount() {
    let n = 0;
    for (const kind of this.#kinds.values()) n += kind.meshes.length;
    return n;
  }

  #kind(doll) {
    let kind = this.#kinds.get(doll.id);
    if (kind) return kind;
    // 인형을 한 번 만들어 부품(합쳐진 지오메트리 + 머티리얼)을 본으로 쓴다
    const template = createDollMesh(doll);
    const parts = [];
    template.traverse((obj) => {
      if (obj.isMesh) parts.push({ geometry: obj.geometry, material: obj.material, castShadow: obj.castShadow });
    });
    template.userData.disposed = true; // 머티리얼은 인스턴스 메시가 계속 쓴다 (disposeDollMesh로 해제하지 않음)
    kind = { parts, slots: [], meshes: [], capacity: 0, dirty: true };
    this.#kinds.set(doll.id, kind);
    this.#grow(kind);
    return kind;
  }

  /** 인스턴스 수를 늘린다 (InstancedMesh는 크기를 바꿀 수 없어 새로 만든다) */
  #grow(kind) {
    kind.capacity = Math.max(INITIAL_CAPACITY, kind.capacity * 2, kind.slots.length);
    for (const mesh of kind.meshes) {
      this.parent.remove(mesh);
      mesh.dispose(); // 인스턴스 버퍼만 (지오메트리·머티리얼은 공유)
    }
    kind.meshes = kind.parts.map(({ geometry, material, castShadow }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, kind.capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.count = 0;
      // 인스턴스가 움직여도 다시 계산하지 않도록 범위를 기계 안쪽으로 고정한다
      mesh.boundingSphere = this.bounds.clone();
      this.parent.add(mesh);
      return mesh;
    });
    kind.dirty = true;
  }
}

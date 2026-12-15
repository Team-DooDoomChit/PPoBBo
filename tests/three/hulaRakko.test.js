import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { buildHulaRakko } from '../../src/three/dolls/hulaRakko.js';
import { standardHead } from '../../src/three/dolls/hulaBase.js';
import { createDollMesh, disposeDollMesh } from '../../src/three/DollFactory.js';
import { dollProfile } from '../../src/physics/DollBody.js';
import { getDoll } from '../../src/data/dolls.js';

const build = (fur = new THREE.MeshStandardMaterial()) => {
  const group = new THREE.Group();
  buildHulaRakko(group, {}, { fur });
  return group;
};
const meshes = (group) => {
  const list = [];
  group.traverse((o) => o.isMesh && list.push(o));
  return list;
};
const boxOf = (mesh) => new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);

test('인형 하나는 재질 수만큼(10개)의 메시만 만들고, 지오메트리는 모든 인형이 공유한다', () => {
  const furA = new THREE.MeshStandardMaterial();
  const a = meshes(build(furA));
  const b = meshes(build());
  assert.equal(a.length, 10);
  a.forEach((m, i) => assert.equal(m.geometry, b[i].geometry, `${i}번 지오메트리 공유`));
  assert.equal(a[0].material, furA, '몸만 인형마다 다른 몸 색');
  a.slice(1).forEach((m, i) => assert.equal(m.material, b[i + 1].material));
});

test('얼굴(X 자국·선·눈·볼)은 앞쪽(+z)에만 있다', () => {
  // buildHulaRakko는 … → X 자국 → 얼굴(선 · 흰 부분 · 볼) 순서로 마지막에 넣는다
  for (const m of meshes(build()).slice(-4)) {
    assert.ok(boxOf(m).min.z > 0.02, `얼굴 부품이 옆·뒤로 가면 안 됨 (min z ${boxOf(m).min.z.toFixed(3)})`);
  }
});

test('머리·몸은 다른 인어섬 인형과 같은 표준 체형이다', () => {
  const rakko = boxOf(meshes(build())[0]);
  const { head, top } = standardHead();
  const std = new THREE.Box3().setFromBufferAttribute(head.geometry().attributes.position);
  assert.ok(Math.abs(rakko.max.y - top) < 1e-6, `정수리 ${rakko.max.y.toFixed(4)} / 표준 ${top.toFixed(4)}`);
  assert.ok(Math.abs(rakko.max.x - std.max.x) < 1e-6 && Math.abs(rakko.max.z - std.max.z) < 1e-6, '머리 폭·두께가 표준 머리와 같다');
  assert.ok(Math.abs(rakko.min.y - -0.0685) < 1e-3, `발바닥 ${rakko.min.y.toFixed(4)} (표준 몸)`);
});

test('귀(검은 혹)는 머리 양옆에서 똑같이 튀어나온다', () => {
  const ears = meshes(build())[1];
  const { min, max } = boxOf(ears);
  assert.ok(Math.abs(max.x + min.x) < 1e-4, `좌우 대칭 (${min.x.toFixed(4)} ~ ${max.x.toFixed(4)})`);
  assert.ok(max.x > 0.064 && max.x < 0.07, `귀가 머리(반폭 0.061) 밖으로 조금 튀어나온다 (${max.x.toFixed(4)})`);
  assert.ok(min.y > 0, `검은 부분은 귀뿐이다 — 팔(몸통 높이)은 들어 있지 않다 (아래 끝 ${min.y.toFixed(4)})`);
});

test('팔·다리는 몸 색이다 (몸 메시에 함께 들어 있다)', () => {
  const fur = new THREE.MeshStandardMaterial();
  const [body] = meshes(build(fur));
  assert.equal(body.material, fur);
  // 머리 아래 끝(-0.0124)보다 낮은 팔 높이에서 몸통(반폭 0.037) 바깥 손끝(±0.05)까지 몸 메시가 있어야 한다
  const pos = body.geometry.attributes.position;
  let left = 0;
  let right = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > -0.016 || y < -0.035) continue;
    left = Math.min(left, pos.getX(i));
    right = Math.max(right, pos.getX(i));
  }
  assert.ok(right > 0.05 && left < -0.05, `팔 끝이 몸 메시에 있다 (${left.toFixed(4)} ~ ${right.toFixed(4)})`);
});

test('뒤쪽에서도 머리와 치마 사이가 비지 않는다', () => {
  const group = build();
  group.updateMatrixWorld(true);
  const [body] = meshes(group);
  // 머리 아래 끝과 치마 허리(-0.026) 사이 높이에서 뒤쪽 바로 뒤에서 앞으로 광선을 쏘면 몸에 맞아야 한다
  const ray = new THREE.Raycaster(new THREE.Vector3(0, -0.018, -0.2), new THREE.Vector3(0, 0, 1));
  const [hit] = ray.intersectObject(body);
  assert.ok(hit && hit.point.z < -0.02, '뒤쪽에 몸이 있어야 함');
});

test('모델 크기와 물리 충돌체가 맞는다', () => {
  const box = new THREE.Box3().setFromObject(build());
  const { top } = dollProfile('hulaRakko');
  assert.ok(Math.abs(box.max.y - top) < 0.005, `모델 ${box.max.y.toFixed(3)} / 충돌체 ${top}`);
  assert.ok(Math.abs(box.min.y - -0.0685) < 0.003, `발바닥 ${box.min.y.toFixed(3)}`);
  assert.ok(box.max.x < 0.07 && box.min.x > -0.07, `좌우 끝 ${box.min.x.toFixed(3)} ~ ${box.max.x.toFixed(3)}`);
});

test('인형을 정리해도 공유 지오메트리는 해제하지 않는다', () => {
  const doll = createDollMesh(getDoll('rakko-hula'));
  let disposed = 0;
  meshes(doll).forEach((m) => m.geometry.addEventListener('dispose', () => disposed++));
  disposeDollMesh(doll);
  assert.equal(disposed, 0);
});

test('인어섬 시리즈 기계(bear)에 인어섬 랏코로 등록돼 있다', () => {
  const doll = getDoll('rakko-hula');
  assert.equal(doll.machineId, 'bear');
  assert.equal(doll.type, 'hulaRakko');
  assert.equal(doll.name, '인어섬 랏코');
});

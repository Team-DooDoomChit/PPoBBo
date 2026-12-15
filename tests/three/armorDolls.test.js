import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { buildKnightCloth, buildKnightPlain, buildKnightPouch, KNIGHT } from '../../src/three/dolls/armorDolls.js';
import { createDollMesh, disposeDollMesh } from '../../src/three/DollFactory.js';
import { dollProfile } from '../../src/physics/DollBody.js';
import { getDoll, getDollsByMachine } from '../../src/data/dolls.js';

const BUILDERS = { knightPouch: buildKnightPouch, knightPlain: buildKnightPlain, knightCloth: buildKnightCloth };
const build = (type, fur = new THREE.MeshStandardMaterial(), sub = new THREE.MeshStandardMaterial()) => {
  const group = new THREE.Group();
  BUILDERS[type](group, {}, { fur, sub });
  return group;
};
const meshes = (group) => {
  const list = [];
  group.traverse((o) => o.isMesh && list.push(o));
  return list;
};
const boxOf = (mesh) => new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);

test('세 인형은 같은 갑옷(투구·몸)을 공유하고, 소품만 더한다', () => {
  const counts = { knightPouch: 9, knightPlain: 5, knightCloth: 6 };
  const plain = meshes(build('knightPlain'));
  for (const [type, count] of Object.entries(counts)) {
    const list = meshes(build(type));
    assert.equal(list.length, count, type);
    plain.forEach((m, i) => assert.equal(list[i].geometry, m.geometry, `${type} ${i}번 지오메트리 공유`));
  }
});

test('갑옷은 인형 color(fur), 이음매는 sub 색이다', () => {
  const fur = new THREE.MeshStandardMaterial();
  const sub = new THREE.MeshStandardMaterial();
  const [armor, trim, plate] = meshes(build('knightPlain', fur, sub));
  assert.equal(armor.material, fur);
  assert.equal(trim.material, sub);
  assert.equal(plate.material, fur, '입 가리개 판도 갑옷 색');
});

test('바이저와 입 가리개는 투구 앞쪽에 있고, 바이저가 입 가리개 위다', () => {
  const [, , plate, visor, ink] = meshes(build('knightPlain'));
  for (const m of [plate, visor, ink]) assert.ok(boxOf(m).min.z > 0.015, '앞쪽에만');
  assert.ok(boxOf(visor).min.y > boxOf(plate).max.y, '바이저가 입 가리개 위');
  assert.ok(boxOf(visor).max.x > boxOf(plate).max.x, '바이저가 입 가리개보다 넓다');
  // 넓은 판도 투구 곡면 밖에 있어 보인다: 앞에서 쏜 광선이 투구보다 바이저에 먼저 맞는다
  const group = build('knightPlain');
  group.updateMatrixWorld(true);
  const [armor, , , visorMesh] = meshes(group);
  const y = (boxOf(visor).min.y + boxOf(visor).max.y) / 2;
  for (const x of [0, 0.02]) {
    const [hit] = new THREE.Raycaster(new THREE.Vector3(x, y, 0.2), new THREE.Vector3(0, 0, -1)).intersectObjects([armor, visorMesh]);
    assert.equal(hit.object, visorMesh, `x ${x}에서 바이저가 보인다`);
  }
});

test('모양이 좌우 대칭이고 길쭉하다 (투구 아래로 몸·다리가 길다)', () => {
  const armor = boxOf(meshes(build('knightPlain'))[0]);
  assert.ok(Math.abs(armor.max.x + armor.min.x) < 1e-4, '좌우 대칭');
  const height = armor.max.y - armor.min.y;
  assert.ok(height > 0.175, `키 ${height.toFixed(4)}`);
  assert.ok(height > (armor.max.x - armor.min.x) * 1.4, '키가 폭보다 훨씬 크다');
  assert.ok(KNIGHT.HELMET.bottom - armor.min.y > 0.09, '투구 아래 몸·다리 길이');
});

test('두건은 투구 윗부분과 볏을 덮고, 바이저 위에서 끝난다', () => {
  const list = meshes(build('knightCloth'));
  const cloth = boxOf(list[5]);
  const armor = boxOf(list[0]);
  const visor = boxOf(list[3]);
  assert.ok(cloth.max.y > armor.max.y, `두건 위 ${cloth.max.y.toFixed(4)} > 투구·볏 위 ${armor.max.y.toFixed(4)}`);
  // 앞쪽(얼굴 쪽) 가장자리만 잰다 (뒤쪽은 매듭이 있어 더 내려온다)
  const pos = list[5].geometry.attributes.position;
  let front = Infinity;
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > 0.03) front = Math.min(front, pos.getY(i));
  assert.ok(front > visor.max.y - 0.001 && front < visor.max.y + 0.006, `두건 앞 가장자리 ${front.toFixed(4)} / 바이저 위 ${visor.max.y.toFixed(4)}`);
});

test('파우치는 왼쪽 허리 앞에 있고, 끈은 오른쪽 어깨에서 내려온다', () => {
  const list = meshes(build('knightPouch'));
  const [strap, pouch] = [boxOf(list[5]), boxOf(list[6])];
  assert.ok(pouch.max.x < -0.02 && pouch.min.z > 0.015, '왼쪽 앞');
  assert.ok(strap.max.x > 0.025 && strap.max.y > 0.005, '오른쪽 어깨');
});

test('모델 크기와 물리 충돌체가 맞는다', () => {
  for (const type of Object.keys(BUILDERS)) {
    const box = new THREE.Box3().setFromObject(build(type));
    const { top } = dollProfile(type);
    assert.ok(Math.abs(box.max.y - top) < 0.003, `${type} 모델 ${box.max.y.toFixed(4)} / 충돌체 ${top}`);
    assert.ok(box.max.x < 0.07 && box.min.x > -0.07, `${type} 좌우 ${box.min.x.toFixed(3)} ~ ${box.max.x.toFixed(3)}`);
  }
});

test('인형을 정리해도 공유 지오메트리는 해제하지 않는다', () => {
  const doll = createDollMesh(getDoll('knight-pouch'));
  let disposed = 0;
  meshes(doll).forEach((m) => m.geometry.addEventListener('dispose', () => disposed++));
  disposeDollMesh(doll);
  assert.equal(disposed, 0);
});

test('갑옷씨 시리즈 기계(armor)에 세 갑옷씨가 등록돼 있다', () => {
  const dolls = getDollsByMachine('armor').filter((d) => d.id.startsWith('knight-'));
  assert.deepEqual(dolls.map((d) => d.type), ['knightPouch', 'knightPlain', 'knightCloth']);
  assert.deepEqual(dolls.map((d) => d.name), ['파우치 갑옷씨', '갈색 갑옷씨', '두건 갑옷씨']);
});

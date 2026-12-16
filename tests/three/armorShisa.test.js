import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { buildKnightShisa, SHISA_BODY } from '../../src/three/dolls/armorShisa.js';
import { armorBody, KNIGHT_BODY } from '../../src/three/dolls/armorDolls.js';
import { buildHulaShisa } from '../../src/three/dolls/hulaShisa.js';
import { standardHead } from '../../src/three/dolls/hulaBase.js';
import { createDollMesh, disposeDollMesh } from '../../src/three/DollFactory.js';
import { dollProfile } from '../../src/physics/DollBody.js';
import { getDoll } from '../../src/data/dolls.js';

const build = (fur = new THREE.MeshStandardMaterial(), sub = new THREE.MeshStandardMaterial()) => {
  const group = new THREE.Group();
  buildKnightShisa(group, {}, { fur, sub });
  return group;
};
const meshes = (group) => {
  const list = [];
  group.traverse((o) => o.isMesh && list.push(o));
  return list;
};
const boxOf = (mesh) => new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);

test('메시 11개, 지오메트리는 모든 인형이 공유한다. 몸은 color, 갑옷·모자는 sub 색', () => {
  const fur = new THREE.MeshStandardMaterial();
  const sub = new THREE.MeshStandardMaterial();
  const a = meshes(build(fur, sub));
  const b = meshes(build());
  assert.equal(a.length, 11);
  a.forEach((m, i) => assert.equal(m.geometry, b[i].geometry, `${i}번 지오메트리 공유`));
  assert.equal(a[0].material, fur);
  [1, 2].forEach((i) => assert.equal(a[i].material, sub, `${i}번 갑옷`));
});

test('얼굴·눈썹은 인어섬 시사와 같은 자리·크기다', () => {
  const armored = meshes(build()).slice(-4); // 눈썹 · 선 · 흰 부분 · 볼
  const hula = meshes((() => {
    const g = new THREE.Group();
    buildHulaShisa(g, {}, { fur: new THREE.MeshStandardMaterial() });
    return g;
  })()).slice(-4);
  // 윗머리 모양만 달라 앞뒤(z)는 조금 다르고, 앞모습 자리·크기(x, y)는 같다
  const flat = (b) => [b.min.x, b.min.y, b.max.x, b.max.y];
  armored.forEach((m, i) => {
    flat(boxOf(m)).forEach((v, k) => assert.ok(Math.abs(v - flat(boxOf(hula[i]))[k]) < 5e-4, `${i}번 얼굴 부품 ${v.toFixed(4)}`));
  });
});

test('갑옷 모자는 머리에 쓰는 모양이다: 얼굴(눈썹·눈·볼·입)과 얼굴 옆을 가리지 않는다', () => {
  const group = build();
  group.updateMatrixWorld(true);
  const list = meshes(group);
  const cap = list[2];
  const { pt } = standardHead().mapper;
  for (const [dx, y] of [[0, 300], [51, 241.5], [66, 206], [-80, 270], [80, 270], [-150, 240], [150, 240]]) {
    const [x, yy] = pt(dx, y);
    const [hit] = new THREE.Raycaster(new THREE.Vector3(x, yy, 0.2), new THREE.Vector3(0, 0, -1)).intersectObjects(list);
    assert.notEqual(hit.object, cap, `(${dx}, ${y})px가 모자에 가려짐`);
  }
  // 가장자리는 눈썹 위에서 빙 둘러 수평 (앞·옆·뒤 높이가 같다)
  const brows = boxOf(list[7]);
  const capBox = boxOf(cap);
  assert.ok(capBox.min.y > brows.max.y, `모자 아래 끝 ${capBox.min.y.toFixed(4)} > 눈썹 위 끝 ${brows.max.y.toFixed(4)}`);
  assert.ok(capBox.min.y < brows.max.y + 0.006, '눈썹 바로 위');
  const head = boxOf(list[0]);
  assert.ok(capBox.max.y > head.max.y + 0.002, '정수리를 덮는다');
  // 뒤통수 윗부분: 뒤에서 쏜 광선이 머리보다 모자에 먼저 맞는다
  const [hit] = new THREE.Raycaster(new THREE.Vector3(0, capBox.min.y + 0.012, -0.2), new THREE.Vector3(0, 0, 1)).intersectObjects([list[0], cap]);
  assert.equal(hit.object, cap, '뒤통수를 덮는다');
});

test('갈기는 양옆에 2개씩만 보인다 (맨 위 하나는 모자에 가렸다)', () => {
  const group = build();
  group.updateMatrixWorld(true);
  const mane = meshes(group)[5];
  const outline = [];
  for (let y = -0.006; y <= 0.07; y += 0.0005) {
    const [hit] = new THREE.Raycaster(new THREE.Vector3(0.2, y, 0), new THREE.Vector3(-1, 0, 0)).intersectObject(mane);
    outline.push(hit ? hit.point.x : 0);
  }
  let peaks = 0;
  for (let i = 1; i < outline.length - 1; i++) {
    const around = outline.slice(Math.max(0, i - 12), i + 13);
    if (outline[i] === Math.max(...around) && outline[i] - Math.min(...around) > 0.001) peaks++;
  }
  assert.equal(peaks, 2, `갈기 윤곽 봉우리 ${peaks}개`);
  const { min, max } = boxOf(mane);
  assert.ok(Math.abs(max.x + min.x) < 1e-4, '좌우 대칭');
});

test('갑옷은 갑옷씨와 같은 구성을 시사 몸 크기에 맞췄다 (손·발은 몸 색)', () => {
  const knight = armorBody(KNIGHT_BODY);
  const shisa = armorBody(SHISA_BODY);
  assert.equal(shisa.armor.length, knight.armor.length, '가슴판·허리 갑옷·어깨 덮개·팔 개수가 같다');
  assert.equal(shisa.legs.length, 0, '다리는 시사 다리(몸 색)');
  const list = meshes(build());
  const armor = boxOf(list[1]);
  const head = boxOf(list[0]);
  assert.ok(armor.max.x < 0.062, `갑옷 좌우 ${armor.max.x.toFixed(4)} (머리 반폭 0.061 안)`);
  assert.ok(head.min.y < armor.min.y - 0.008, `발 ${head.min.y.toFixed(4)} / 갑옷 아래 ${armor.min.y.toFixed(4)}`);
  [...knight.armor, ...knight.trim, ...knight.hands, ...shisa.armor, ...shisa.trim, ...shisa.hands].forEach((g) => g.dispose());
});

test('모델 크기와 물리 충돌체가 맞는다', () => {
  const box = new THREE.Box3().setFromObject(build());
  const { top } = dollProfile('knightShisa');
  assert.ok(Math.abs(box.max.y - top) < 0.003, `모델 ${box.max.y.toFixed(4)} / 충돌체 ${top}`);
  assert.ok(box.max.x < 0.08 && box.min.x > -0.08, `좌우 ${box.min.x.toFixed(3)} ~ ${box.max.x.toFixed(3)}`);
});

test('인형을 정리해도 공유 지오메트리는 해제하지 않고, 갑옷씨 시리즈에 갑옷 시사로 등록돼 있다', () => {
  const doll = createDollMesh(getDoll('shisa-armor'));
  let disposed = 0;
  meshes(doll).forEach((m) => m.geometry.addEventListener('dispose', () => disposed++));
  disposeDollMesh(doll);
  assert.equal(disposed, 0);
  const data = getDoll('shisa-armor');
  assert.deepEqual([data.machineId, data.type, data.name], ['armor', 'knightShisa', '갑옷 시사']);
});

test('갑옷 시사 머리는 인어섬 시사보다 윗머리가 높다 (모자가 눌려 보이지 않게), 턱 높이는 같다', async () => {
  const { SHISA_HEAD } = await import('../../src/three/dolls/hulaShisa.js');
  const { SHISA_ARMOR } = await import('../../src/three/dolls/armorShisa.js');
  assert.ok(SHISA_ARMOR.HEAD.at(1) > SHISA_HEAD.at(1) + 0.012, `정수리 ${SHISA_ARMOR.HEAD.at(1).toFixed(4)} / 인어섬 시사 ${SHISA_HEAD.at(1).toFixed(4)}`);
  assert.equal(SHISA_ARMOR.HEAD.bottom, SHISA_HEAD.bottom);
});

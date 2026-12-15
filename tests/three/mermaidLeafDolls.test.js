import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { buildBigMermaid, buildSmallMermaid, MERMAID } from '../../src/three/dolls/mermaidDolls.js';
import { buildLeafOne, buildLeafTwo, LEAF } from '../../src/three/dolls/leafDolls.js';
import { standardHead } from '../../src/three/dolls/hulaBase.js';
import { createDollMesh, disposeDollMesh } from '../../src/three/DollFactory.js';
import { dollProfile } from '../../src/physics/DollBody.js';
import { getDoll, getDollsByMachine } from '../../src/data/dolls.js';

const BUILDERS = { bigMermaid: buildBigMermaid, smallMermaid: buildSmallMermaid, leafOne: buildLeafOne, leafTwo: buildLeafTwo };
const MAT = { fur: new THREE.MeshStandardMaterial(), sub: new THREE.MeshStandardMaterial() };
const build = (type, materials = MAT) => {
  const group = new THREE.Group();
  BUILDERS[type](group, {}, materials);
  group.updateMatrixWorld(true);
  return group;
};
const meshes = (group) => {
  const list = [];
  group.traverse((o) => o.isMesh && list.push(o));
  return list;
};
/** 앞(+Z)에서 (x, y)로 쏜 광선이 처음 맞는 메시 */
const frontHit = (group, x, y) => {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 0.3), new THREE.Vector3(0, 0, -1));
  return ray.intersectObjects(meshes(group), false)[0]?.object;
};

test('세이렌은 다른 인형보다 훨씬 크고, 아기 인어는 아주 작다', () => {
  const big = new THREE.Box3().setFromObject(build('bigMermaid'));
  const small = new THREE.Box3().setFromObject(build('smallMermaid'));
  assert.ok(big.max.y - big.min.y > 0.22, `세이렌 키 ${(big.max.y - big.min.y).toFixed(3)}`);
  assert.ok(small.max.y - small.min.y < 0.09, `아기 인어 키 ${(small.max.y - small.min.y).toFixed(3)}`);
});

test('세이렌 얼굴: 검은 무늬가 눈 사이로 내려오고, 큰 눈동자·입이 있다', () => {
  const g = build('bigMermaid');
  const [fur, , , black, ink, white, shine] = meshes(g);
  const eyeX = 110 * (MERMAID.BIG.head.halfWidth / 242);
  assert.equal(frontHit(g, 0, MERMAID.EYE_Y), black, '눈 사이는 검은 무늬');
  assert.equal(frontHit(g, 0, MERMAID.EYE_Y + 0.04), black, '이마 위쪽도 검은 무늬');
  assert.equal(frontHit(g, 0, MERMAID.EYE_Y - 0.03), fur, '입 아래는 흰 얼굴');
  // 눈 가운데는 연보라 반짝이, 그 옆은 큰 눈동자(검정), 흰자는 바깥쪽에만 조금
  assert.equal(frontHit(g, eyeX - 0.002, MERMAID.EYE_Y), shine);
  assert.equal(frontHit(g, eyeX - 0.008, MERMAID.EYE_Y), ink);
  assert.equal(frontHit(g, -eyeX + 0.008, MERMAID.EYE_Y), ink);
  assert.ok([white, ink].includes(frontHit(g, eyeX + 0.013, MERMAID.EYE_Y)));
});

test('세이렌·아기 인어: 꼬리는 sub 색, 몸은 fur 색, 분홍 띠가 그 사이에 있다', () => {
  for (const [type, band] of [['bigMermaid', MERMAID.BIG.band], ['smallMermaid', MERMAID.SMALL.band]]) {
    const fur = new THREE.MeshStandardMaterial();
    const sub = new THREE.MeshStandardMaterial();
    const g = build(type, { fur, sub });
    const mid = (band.bottom + band.top) / 2;
    assert.equal(frontHit(g, 0, band.bottom - 0.006).material, sub, `${type} 꼬리`);
    const bandMesh = frontHit(g, 0, mid);
    assert.ok(bandMesh.material !== sub && bandMesh.material !== fur, `${type} 띠`);
    assert.equal(frontHit(g, 0.012, band.top + 0.004).material, fur, `${type} 띠 위 흰 몸`);
  }
});

test('한잎이·두잎이: 우사기와 같은 호빵 머리를 키웠고, 몸은 머리보다 훨씬 작고 치마 아래로 발이 보인다', () => {
  const std = standardHead().head;
  assert.ok(Math.abs(LEAF.HEAD_TOP - (std.bottom + std.height * LEAF.HEAD_SCALE)) < 1e-6);
  const g = build('leafOne');
  const box = new THREE.Box3().setFromObject(meshes(g)[0]);
  assert.ok(Math.abs(box.max.x - std.halfWidth * LEAF.HEAD_SCALE) < 0.002, `머리 반폭 ${box.max.x.toFixed(4)}`);
  const headHeight = LEAF.HEAD_TOP - LEAF.HEAD.bottom;
  const bodyHeight = LEAF.HEAD.bottom - box.min.y;
  assert.ok(headHeight > bodyHeight * 1.5, `머리 ${headHeight.toFixed(3)} / 몸 ${bodyHeight.toFixed(3)}`);
  assert.ok(box.min.y < LEAF.BODY.bottom - 0.01, '치마 아래로 발이 보인다');
  assert.equal(frontHit(g, 0.0078, LEAF.BODY.bottom - 0.007), meshes(g)[0], '발');
});

test('한잎이와 두잎이는 몸을 공유하고 잎만 다르다', () => {
  const one = meshes(build('leafOne'));
  const two = meshes(build('leafTwo'));
  assert.equal(one.length, 4);
  assert.equal(one[0].geometry, two[0].geometry);
  assert.notEqual(one[1].geometry, two[1].geometry);
  const top = (list) => new THREE.Box3().setFromObject(list[1]).max.y;
  assert.ok(top(one) > LEAF.HEAD_TOP + 0.03 && top(two) > LEAF.HEAD_TOP + 0.025);
});

test('모델 크기와 물리 충돌체가 맞는다', () => {
  for (const type of Object.keys(BUILDERS)) {
    const box = new THREE.Box3().setFromObject(build(type));
    const { top } = dollProfile(type);
    assert.ok(Math.abs(box.max.y - top) < 0.004, `${type} 모델 위 ${box.max.y.toFixed(4)} / 충돌체 ${top.toFixed(4)}`);
  }
});

test('인형을 정리해도 공유 지오메트리는 해제하지 않는다', () => {
  for (const id of ['mermaid-big', 'leaf-two']) {
    const doll = createDollMesh(getDoll(id));
    let disposed = 0;
    meshes(doll).forEach((m) => m.geometry.addEventListener('dispose', () => disposed++));
    disposeDollMesh(doll);
    assert.equal(disposed, 0, id);
  }
});

test('인어 시리즈 기계(mermaid)에 네 인형이 등록돼 있다', () => {
  const dolls = getDollsByMachine('mermaid');
  assert.deepEqual(dolls.map((d) => d.type), ['bigMermaid', 'smallMermaid', 'leafOne', 'leafTwo']);
  assert.deepEqual(dolls.map((d) => d.name), ['세이렌', '아기 인어', '한잎이', '두잎이']);
  assert.equal(getDoll('mermaid-big').rarity, 'rare');
});

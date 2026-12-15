import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { buildHulaKurimanju } from '../../src/three/dolls/hulaKurimanju.js';
import { buildHulaRakko } from '../../src/three/dolls/hulaRakko.js';
import { standardHead } from '../../src/three/dolls/hulaBase.js';
import { createDollMesh, disposeDollMesh } from '../../src/three/DollFactory.js';
import { dollProfile } from '../../src/physics/DollBody.js';
import { getDoll } from '../../src/data/dolls.js';

const build = (fn = buildHulaKurimanju, fur = new THREE.MeshStandardMaterial()) => {
  const group = new THREE.Group();
  fn(group, {}, { fur });
  return group;
};
const meshes = (group) => {
  const list = [];
  group.traverse((o) => o.isMesh && list.push(o));
  return list;
};
const boxOf = (mesh) => new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
const sameBox = (a, b) => a.min.distanceTo(b.min) < 1e-6 && a.max.distanceTo(b.max) < 1e-6;

test('인형 하나는 재질 수만큼(9개)의 메시만 만들고, 지오메트리는 모든 인형이 공유한다', () => {
  const furA = new THREE.MeshStandardMaterial();
  const a = meshes(build(buildHulaKurimanju, furA));
  const b = meshes(build());
  assert.equal(a.length, 9);
  a.forEach((m, i) => assert.equal(m.geometry, b[i].geometry, `${i}번 지오메트리 공유`));
  assert.equal(a[0].material, furA, '몸만 인형마다 다른 몸 색');
});

test('볼은 인어섬 랏코와 같고, 눈은 같은 자리에서 조금 작고, 입은 눈 쪽으로 조금 올라간다', () => {
  const kuri = meshes(build()).slice(-3);
  const rakko = meshes(build(buildHulaRakko)).slice(-3);
  const flat = (b) => [b.min.x, b.min.y, b.max.x, b.max.y];
  flat(boxOf(kuri[2])).forEach((v, k) => assert.ok(Math.abs(v - flat(boxOf(rakko[2]))[k]) < 3e-4, '볼 앞모습 위치·크기'));
  // 눈 흰 점(반짝이) 높이: 가운데는 그대로, 높이는 85%
  const [ke, re] = [boxOf(kuri[1]), boxOf(rakko[1])];
  const mid = (b) => (b.min.y + b.max.y) / 2;
  assert.ok(Math.abs(mid(ke) - mid(re)) < 1e-3, `눈 높이 ${mid(ke).toFixed(4)} / 랏코 ${mid(re).toFixed(4)}`);
  const ratio = (ke.max.y - ke.min.y) / (re.max.y - re.min.y);
  assert.ok(ratio > 0.8 && ratio < 0.9, `눈 크기 랏코의 ${(ratio * 100).toFixed(0)}%`);
  for (const m of kuri) assert.ok(boxOf(m).min.z > 0.02, '얼굴은 앞쪽에만');
  // 선 메시의 아래 끝 = 입 아래 미소 선. 랏코보다 위 (눈과 입 사이가 좁다)
  const gap = boxOf(kuri[0]).min.y - boxOf(rakko[0]).min.y;
  assert.ok(gap > 0.002 && gap < 0.008, `입이 ${(gap * 1000).toFixed(1)}mm 올라감`);
});

test('머리는 표준 머리보다 위가 둥글고 살짝만 높다 (얼굴·턱은 같다)', () => {
  const body = boxOf(meshes(build())[0]);
  const { top } = standardHead();
  const rise = body.max.y - top;
  assert.ok(rise > 0.002 && rise < 0.006, `정수리 ${body.max.y.toFixed(4)} / 표준 ${top.toFixed(4)}`);
  assert.ok(Math.abs(body.max.x - 0.061) < 1e-3 && Math.abs(body.max.x + body.min.x) < 1e-4, '머리 폭은 같고 좌우 대칭');
});

test('밤색 뚜껑은 머리 위를 덮고, 가장자리는 앞·뒤 가운데가 똑같이 낮고 옆(귀 위)이 높다', () => {
  const list = meshes(build());
  const cap = list[1].geometry;
  const box = boxOf(list[1]);
  const eyes = boxOf(list[7]);
  assert.ok(box.min.y > eyes.max.y, `뚜껑 아래 끝(${box.min.y.toFixed(4)})이 눈(${eyes.max.y.toFixed(4)})보다 위`);
  assert.ok(Math.abs(box.max.x + box.min.x) < 1e-4, '좌우 대칭');
  const pos = cap.attributes.position;
  let front = Infinity;
  let back = Infinity;
  let side = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    if (Math.abs(x) < 0.004 && z > 0) front = Math.min(front, y);
    if (Math.abs(x) < 0.004 && z < 0) back = Math.min(back, y);
    if (Math.abs(z) < 0.004 && x > 0) side = Math.min(side, y);
  }
  assert.ok(side - front > 0.01, `앞 가장자리 ${front.toFixed(4)} < 옆 가장자리 ${side.toFixed(4)}`);
  assert.ok(Math.abs(back - front) < 5e-4, `뒤 가장자리 ${back.toFixed(4)} = 앞 가장자리 ${front.toFixed(4)}`);
});

test('모델 크기와 물리 충돌체가 맞는다', () => {
  const box = new THREE.Box3().setFromObject(build());
  const { top } = dollProfile('hulaKurimanju');
  assert.ok(Math.abs(box.max.y - top) < 0.005, `모델 ${box.max.y.toFixed(4)} / 충돌체 ${top}`);
  assert.ok(Math.abs(box.min.y - -0.0685) < 0.003, `발바닥 ${box.min.y.toFixed(3)}`);
  assert.ok(box.max.x < 0.065 && box.min.x > -0.065, `좌우 끝 ${box.min.x.toFixed(3)} ~ ${box.max.x.toFixed(3)}`);
});

test('인형을 정리해도 공유 지오메트리는 해제하지 않는다', () => {
  const doll = createDollMesh(getDoll('kurimanju-hula'));
  let disposed = 0;
  meshes(doll).forEach((m) => m.geometry.addEventListener('dispose', () => disposed++));
  disposeDollMesh(doll);
  assert.equal(disposed, 0);
});

test('인어섬 시리즈 기계(bear)에 인어섬 밤만쥬로 등록돼 있다', () => {
  const doll = getDoll('kurimanju-hula');
  assert.equal(doll.machineId, 'bear');
  assert.equal(doll.type, 'hulaKurimanju');
  assert.equal(doll.name, '인어섬 밤만쥬');
});

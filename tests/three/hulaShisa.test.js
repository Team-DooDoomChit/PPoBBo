import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { buildHulaShisa, SHISA_HEAD } from '../../src/three/dolls/hulaShisa.js';
import { buildHulaRakko } from '../../src/three/dolls/hulaRakko.js';
import { standardHead } from '../../src/three/dolls/hulaBase.js';
import { createDollMesh, disposeDollMesh } from '../../src/three/DollFactory.js';
import { dollProfile } from '../../src/physics/DollBody.js';
import { getDoll } from '../../src/data/dolls.js';

const build = (fn = buildHulaShisa, fur = new THREE.MeshStandardMaterial()) => {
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

test('인형 하나는 재질 수만큼(11개)의 메시만 만들고, 지오메트리는 모든 인형이 공유한다', () => {
  const furA = new THREE.MeshStandardMaterial();
  const a = meshes(build(buildHulaShisa, furA));
  const b = meshes(build());
  assert.equal(a.length, 11);
  a.forEach((m, i) => assert.equal(m.geometry, b[i].geometry, `${i}번 지오메트리 공유`));
  assert.equal(a[0].material, furA, '몸만 인형마다 다른 몸 색');
});

test('눈·입·볼은 인어섬 랏코와 똑같다 (눈썹만 시사 것)', () => {
  // 얼굴 = 마지막 세 메시 (선 · 흰 부분 · 볼). 랏코는 선에 눈썹·코가 더 있어 흰 부분·볼만 비교한다.
  // 시사는 윗머리만 낮춘 머리라 앞뒤(z)는 조금 다르고, 앞모습 자리·크기(x, y)는 같다
  const shisa = meshes(build()).slice(-3);
  const rakko = meshes(build(buildHulaRakko)).slice(-3);
  const flat = (b) => [b.min.x, b.min.y, b.max.x, b.max.y];
  for (const [i, name] of [[1, '눈의 흰 부분'], [2, '볼']]) {
    flat(boxOf(shisa[i])).forEach((v, k) => assert.ok(Math.abs(v - flat(boxOf(rakko[i]))[k]) < 3e-4, `${name}이 같은 자리·크기`));
  }
});

test('얼굴(눈썹·선·눈·볼)은 앞쪽(+z)에만 있고, 눈썹은 눈 위에 있다', () => {
  const list = meshes(build());
  for (const m of list.slice(-4)) assert.ok(boxOf(m).min.z > 0.02, `얼굴 부품 min z ${boxOf(m).min.z.toFixed(3)}`);
  const brows = boxOf(list[7]);
  const eyes = boxOf(list[8]); // 선 메시 안의 진한 눈
  const whites = boxOf(list[9]);
  assert.ok(brows.min.y > whites.max.y, `눈썹(${brows.min.y.toFixed(4)})이 눈 흰 부분(${whites.max.y.toFixed(4)})보다 위`);
  // 눈썹 아래 끝이 눈 위 끝에 붙어 있다 (1mm 안)
  const eyeTop = standardHead().mapper.py(222);
  assert.ok(Math.abs(brows.min.y - eyeTop) < 0.001, `눈썹 아래 ${brows.min.y.toFixed(4)} / 눈 위 끝 ${eyeTop.toFixed(4)}`);
  assert.ok(eyes.max.y > brows.min.y, '눈썹과 눈이 떨어져 있지 않다');
  assert.ok(Math.abs(brows.max.x + brows.min.x) < 1e-4, '눈썹 좌우 대칭');
});

test('머리는 표준 머리보다 윗머리만 낮고(이마가 좁다), 몸은 표준 체형이고, 귀는 머리 위로 솟는다', () => {
  const body = boxOf(meshes(build())[0]);
  const { top } = standardHead();
  const shisaTop = SHISA_HEAD.at(1);
  assert.ok(shisaTop < top - 0.006, `정수리 ${shisaTop.toFixed(4)} / 표준 ${top.toFixed(4)}`);
  assert.equal(SHISA_HEAD.bottom, standardHead().head.bottom, '턱 높이는 같다');
  assert.ok(body.max.y > shisaTop + 0.008, `귀 끝 ${body.max.y.toFixed(4)} / 정수리 ${shisaTop.toFixed(4)}`);
  assert.ok(Math.abs(body.max.x + body.min.x) < 1e-4, '좌우 대칭');
  assert.ok(Math.abs(body.min.y - -0.0685) < 1e-3, `발바닥 ${body.min.y.toFixed(4)} (표준 몸)`);
});

test('갈기는 머리 양옆에만 3개씩 붙고 (앞·뒤는 비어 있다), 머리 밖으로 볼록 나온다', () => {
  const list = meshes(build());
  const { min, max } = boxOf(list[1]);
  assert.ok(Math.abs(max.x + min.x) < 1e-4, `좌우 대칭 (${min.x.toFixed(4)} ~ ${max.x.toFixed(4)})`);
  assert.ok(max.x > 0.07, `머리(반폭 0.061) 밖으로 볼록 (${max.x.toFixed(4)})`);
  assert.ok(max.z < 0.02 && min.z > -0.02, `옆면에만 (앞뒤 ${min.z.toFixed(4)} ~ ${max.z.toFixed(4)})`);
  // 한쪽 3개: 옆에서 높이마다 광선을 쏴 갈기 바깥 윤곽을 재면 볼록한 봉우리가 3개다
  const group = build();
  group.updateMatrixWorld(true);
  const mane = meshes(group)[1];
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
  assert.equal(peaks, 3, `갈기 윤곽 봉우리 ${peaks}개`);
  assert.ok(boxOf(list[2]).max.x > 0.07, '소용돌이 홈도 갈기 바깥 면에 있다');
});

test('갈기는 양쪽이 거울처럼 같고, 말려 올라간 작은 끝은 양쪽 모두 앞(얼굴 쪽)에 있다', () => {
  const pos = meshes(build())[1].geometry.attributes.position;
  // 위쪽 절반(작은 끝이 있는 곳)의 앞뒤 무게중심을 양쪽에서 잰다
  const sum = { left: [0, 0], right: [0, 0] };
  const all = { left: [0, 0], right: [0, 0] };
  for (let i = 0; i < pos.count; i++) {
    const side = pos.getX(i) > 0 ? 'right' : 'left';
    all[side][0] += pos.getZ(i);
    all[side][1]++;
    if (pos.getY(i) > 0.055) {
      sum[side][0] += pos.getZ(i);
      sum[side][1]++;
    }
  }
  const zOf = ([z, n]) => z / n;
  assert.ok(zOf(sum.right) > 0.004 && zOf(sum.left) > 0.004, `작은 끝 앞뒤 위치 왼 ${zOf(sum.left).toFixed(4)} / 오 ${zOf(sum.right).toFixed(4)}`);
  assert.ok(Math.abs(zOf(all.left) - zOf(all.right)) < 1e-4, '양쪽 갈기 앞뒤 모양이 같다');
});

test('모델 크기와 물리 충돌체가 맞는다', () => {
  const box = new THREE.Box3().setFromObject(build());
  const { top } = dollProfile('hulaShisa');
  assert.ok(Math.abs(box.max.y - top) < 0.003, `모델 ${box.max.y.toFixed(4)} / 충돌체 ${top}`);
  assert.ok(Math.abs(box.min.y - -0.0685) < 0.003, `발바닥 ${box.min.y.toFixed(3)}`);
  assert.ok(box.max.x < 0.08 && box.min.x > -0.08, `좌우 끝 ${box.min.x.toFixed(3)} ~ ${box.max.x.toFixed(3)}`);
});

test('인형을 정리해도 공유 지오메트리는 해제하지 않는다', () => {
  const doll = createDollMesh(getDoll('shisa-hula'));
  let disposed = 0;
  meshes(doll).forEach((m) => m.geometry.addEventListener('dispose', () => disposed++));
  disposeDollMesh(doll);
  assert.equal(disposed, 0);
});

test('인어섬 시리즈 기계(bear)에 인어섬 시사로 등록돼 있다', () => {
  const doll = getDoll('shisa-hula');
  assert.equal(doll.machineId, 'bear');
  assert.equal(doll.type, 'hulaShisa');
  assert.equal(doll.name, '인어섬 시사');
});

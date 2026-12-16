import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { DollBatch } from '../../src/three/DollBatch.js';
import { mergeStatic } from '../../src/three/mergeStatic.js';
import { DOLLS } from '../../src/data/dolls.js';

const bounds = () => new THREE.Sphere(new THREE.Vector3(0, 1.35, 0), 0.9);
const instanced = (group) => group.children.filter((c) => c.isInstancedMesh);

test('DollBatch: 같은 인형은 부품마다 인스턴스 메시 하나로 그리고, 자리표 위치를 그대로 옮긴다', () => {
  const group = new THREE.Group();
  const batch = new DollBatch(group, bounds());
  const doll = DOLLS[0];
  const slots = [0, 1, 2].map(() => batch.add(doll));
  const parts = instanced(group).length;
  assert.ok(parts > 0);

  slots.forEach((slot, i) => slot.position.set(i * 0.1, 1, 0));
  batch.sync();
  assert.equal(instanced(group).length, parts, '인형이 늘어도 그리는 메시 수는 그대로');
  for (const mesh of instanced(group)) assert.equal(mesh.count, 3);
  const m = new THREE.Matrix4();
  instanced(group)[0].getMatrixAt(2, m);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(new THREE.Vector3(0.2, 1, 0)) < 1e-6);
});

test('DollBatch: 뺀 인형 자리는 맨 뒤 인형이 채우고, 처음 크기보다 많아지면 늘어난다', () => {
  const group = new THREE.Group();
  const batch = new DollBatch(group, bounds());
  const doll = DOLLS[1];
  const slots = Array.from({ length: 12 }, (_, i) => {
    const slot = batch.add(doll);
    slot.position.set(i, 0, 0);
    return slot;
  });
  batch.sync();
  for (const mesh of instanced(group)) assert.equal(mesh.count, 12);

  batch.remove(slots[0]);
  batch.sync();
  const m = new THREE.Matrix4();
  instanced(group)[0].getMatrixAt(0, m);
  assert.equal(new THREE.Vector3().setFromMatrixPosition(m).x, 11, '맨 뒤 인형(11)이 빈자리(0)로');
  for (const mesh of instanced(group)) assert.equal(mesh.count, 11);
});

test('DollBatch: 인형 종류가 다르면 따로 묶고, .glb 인형은 묶지 않는다', () => {
  const group = new THREE.Group();
  const batch = new DollBatch(group, bounds());
  batch.add(DOLLS[0]);
  const one = instanced(group).length;
  batch.add(DOLLS[2]);
  assert.ok(instanced(group).length > one);
  assert.equal(batch.add({ ...DOLLS[0], id: 'glb-doll', modelUrl: '/models/x.glb' }), null);
});

test('mergeStatic: 머티리얼이 같은 메시는 하나로, 반투명·남길 물체는 그대로, 위치는 그대로', () => {
  const root = new THREE.Group();
  root.position.set(5, 0, 0);
  const wall = new THREE.MeshStandardMaterial();
  const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 4; i++) {
    const mesh = new THREE.Mesh(box, wall);
    mesh.position.set(i * 2, 0, 0);
    root.add(mesh);
  }
  root.add(new THREE.Mesh(box, glass));
  const car = new THREE.Group();
  car.add(new THREE.Mesh(box, wall));
  root.add(car);
  root.updateMatrixWorld(true);
  const before = new THREE.Box3().setFromObject(root);

  const { before: merged, after } = mergeStatic(root, { keep: [car] });
  assert.equal(merged, 4);
  assert.equal(after, 1);
  const meshes = [];
  root.traverse((o) => o.isMesh && meshes.push(o));
  assert.equal(meshes.length, 3, '합친 벽 1 + 유리 1 + 차 1');
  assert.equal(car.children.length, 1);
  root.updateMatrixWorld(true);
  assert.ok(new THREE.Box3().setFromObject(root).equals(before), '합쳐도 보이는 범위는 같다');
});

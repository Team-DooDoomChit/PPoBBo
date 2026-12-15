import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { blend, createSurface, ellipsoid, polygonize, revolve, splitRegions, surfaceParts, toGeometry } from '../../src/three/dolls/softBody.js';

const sphere = (r) => (x, y, z) => Math.hypot(x, y, z) - r;
const box = { min: [-0.06, -0.06, -0.06], max: [0.06, 0.06, 0.06], cell: 0.004 };

test('표면 메시 정점은 실제 표면 위에 있고 법선은 바깥을 본다', () => {
  const sdf = sphere(0.04);
  const mesh = polygonize(sdf, box);
  const g = toGeometry(mesh.P, mesh.N, mesh.tris);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  assert.ok(pos.count > 200);
  for (let i = 0; i < pos.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(pos, i);
    assert.ok(Math.abs(p.length() - 0.04) < 2e-4, `정점 ${i} 반지름 ${p.length()}`);
    assert.ok(new THREE.Vector3().fromBufferAttribute(nor, i).dot(p.normalize()) > 0.99);
  }
  // 삼각형도 바깥을 보게 감겨 있다
  const idx = g.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, idx[t + k]));
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(n.dot(a.add(b).add(c)) > 0, `삼각형 ${t / 3}`);
  }
});

test('색 영역 나누기: 경계선에서 삼각형을 잘라 넓이가 맞게 나뉜다', () => {
  const sdf = sphere(0.04);
  const parts = splitRegions(polygonize(sdf, box), { top: (x, y) => -y });
  const area = (g) => {
    let s = 0;
    const p = g.attributes.position;
    const idx = g.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, idx[t + k]));
      s += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    return s;
  };
  const top = area(parts.top);
  const rest = area(parts.rest);
  assert.ok(Math.abs(top - rest) / (top + rest) < 0.02, `위 ${top} / 아래 ${rest}`);
  const ys = Array.from({ length: parts.top.attributes.position.count }, (_, i) => parts.top.attributes.position.getY(i));
  assert.ok(Math.min(...ys) > -2e-4, `위 영역은 y ≥ 0만 (${Math.min(...ys)})`);
});

test('회전체·타원체·부드러운 합집합 거리 함수', () => {
  const cyl = revolve([[0, -0.02], [0.03, -0.02], [0.03, 0.02], [0, 0.02]]);
  assert.ok(Math.abs(cyl(0.03, 0, 0)) < 1e-9);
  assert.ok(cyl(0, 0, 0) < 0 && cyl(0.05, 0, 0) > 0);
  const e = ellipsoid([0, 0, 0], [0.02, 0.01, 0.01]);
  assert.ok(Math.abs(e(0.02, 0, 0)) < 1e-6 && Math.abs(e(0, 0.01, 0)) < 1e-6);
  const joined = blend([ellipsoid([-0.02, 0, 0], [0.015, 0.015, 0.015]), ellipsoid([0.02, 0, 0], [0.015, 0.015, 0.015])], 0.02);
  assert.ok(joined(0, 0, 0) < Math.min(Math.abs(0.005), 0.005), '두 공 사이가 부드럽게 채워진다');
});

test('따로 만든 표면 두 개를 영역별로 합치고, 표면 위에 얼굴 부품을 붙인다', () => {
  const a = sphere(0.03);
  const b = (x, y, z) => Math.hypot(x, y + 0.04, z) - 0.025;
  const parts = surfaceParts([{ sdf: a, box }, { sdf: b, box: { min: [-0.04, -0.08, -0.04], max: [0.04, 0.0, 0.04], cell: 0.004 } }], { low: (x, y) => y + 0.03 });
  assert.ok(parts.rest.index.count > 0 && parts.low.index.count > 0);
  const surface = createSurface((x, y, z) => Math.min(a(x, y, z), b(x, y, z)));
  const { point } = surface.front(0, 0, 0.001);
  assert.ok(Math.abs(point.z - 0.031) < 1e-4, `앞면 ${point.z}`);
  const disc = surface.disc(0, 0.01, 0.005, 0.004, 0.0005);
  const p = disc.attributes.position;
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(p, i).length() - 0.0305) < 2e-4);
});

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 창밖 거리의 차. 옆모습 윤곽을 둥글게 깎아 밀어낸(extrude) 차체 + 유리 캐빈 + 기둥 + 바퀴·등.
 * 특정 차종을 흉내 내지 않은 일반적인 모양이다.
 *
 * 차 한 대는 재질별로 합친 메시 몇 개(도장·유리·검은 플라스틱·휠·흰색·등)라 그리기 호출이 적다.
 * 모양(지오메트리)은 차종마다 한 번만 만들어 모든 차가 나눠 쓰고, 색만 차마다 다르다.
 * 앞이 +X, 바닥이 y=0, 가운데가 x=z=0.
 */

// 거리에서 흔한 차 색 (흰·은·검정·회색이 대부분)
export const CAR_COLORS = [0xf1f1ee, 0xf1f1ee, 0xe9e4da, 0x1e1f22, 0x1e1f22, 0xb7bcc2, 0xb7bcc2, 0x6c7075, 0x23324d, 0xa5262b, 0x3b6ea8, 0xcbb592];
const TAXI_COLOR = 0xf0a13a;
const BUS_COLORS = [0x3aa35f, 0x2f6fb8];
const TRUCK_COLORS = [0x2f5fa8, 0xf1f1ee];

/** 꼭짓점마다 r만큼 둥글린 다각형 윤곽 */
function roundedShape(points, radius) {
  const shape = new THREE.Shape();
  const n = points.length;
  points.forEach(([cx, cy], i) => {
    const [px, py] = points[(i - 1 + n) % n];
    const [nx, ny] = points[(i + 1) % n];
    const r = Array.isArray(radius) ? radius[i] : radius;
    const d1 = Math.hypot(cx - px, cy - py);
    const d2 = Math.hypot(nx - cx, ny - cy);
    const k1 = Math.min(r, d1 / 2) / d1;
    const k2 = Math.min(r, d2 / 2) / d2;
    const ax = cx + (px - cx) * k1;
    const ay = cy + (py - cy) * k1;
    if (i === 0) shape.moveTo(ax, ay);
    else shape.lineTo(ax, ay);
    shape.quadraticCurveTo(cx, cy, cx + (nx - cx) * k2, cy + (ny - cy) * k2);
  });
  shape.closePath();
  return shape;
}

/** 옆모습 윤곽을 폭만큼 밀어낸 덩어리 (가장자리는 bevel로 둥글게) */
function profile(points, radius, width, bevel = 0.06) {
  const geo = new THREE.ExtrudeGeometry(roundedShape(points, radius), {
    depth: Math.max(0.01, width - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.translate(0, 0, -(width - 2 * bevel) / 2);
  return geo;
}

/** 재질별로 부품을 모아 하나로 합친다 */
class Parts {
  constructor() {
    this.groups = new Map();
  }

  add(key, geometry, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, color } = {}) {
    let geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    geo.deleteAttribute('uv');
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    ));
    if (key === 'light') {
      const c = new THREE.Color(color);
      const count = geo.attributes.position.count;
      geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    }
    if (!this.groups.has(key)) this.groups.set(key, []);
    this.groups.get(key).push(geo);
    return this;
  }

  /** 상자 하나 (x,y,z는 가운데) */
  box(key, [sx, sy, sz], pos) {
    return this.add(key, new THREE.BoxGeometry(sx, sy, sz), pos);
  }

  /** 두 점(옆모습 x,y)을 잇는 가는 기둥, 양옆 z에 한 쌍 */
  pillarPair([x0, y0], [x1, y1], z, thick = 0.07) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const rz = Math.atan2(y1 - y0, x1 - x0);
    for (const s of [-1, 1]) this.box('paint', [len, thick, 0.05], { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: s * z, rz });
    return this;
  }

  wheels(xs, z, r, width = 0.24) {
    for (const x of xs) {
      for (const s of [-1, 1]) {
        this.add('dark', new THREE.CylinderGeometry(r, r, width, 18), { x, y: r, z: s * z, rx: Math.PI / 2 });
        this.add('chrome', new THREE.CylinderGeometry(r * 0.58, r * 0.58, width + 0.02, 12), { x, y: r, z: s * z, rx: Math.PI / 2 });
      }
    }
    return this;
  }

  build() {
    const out = new Map();
    this.groups.forEach((list, key) => out.set(key, mergeGeometries(list)));
    return out;
  }
}

/**
 * 승용차 (세단·해치백·SUV·택시가 이 틀을 같이 쓴다)
 * lower: 허리선 아래 차체 옆모습, cabin: [앞 유리 아래, 앞 유리 위, 뒤 유리 위, 뒤 유리 아래]의 x와 아래·위 y
 */
function passenger({ L, W, r, lower, radii, cabin, wheelX, taxi = false }) {
  const p = new Parts();
  p.add('paint', profile(lower, radii, W, 0.08));

  // 유리 캐빈: 차체보다 좁게(위로 갈수록 안쪽으로 기우는 느낌)
  const { xf, xtf, xtr, xr, base, top } = cabin;
  const gw = W - 0.2;
  p.add('glass', profile([[xf, base], [xtf, top], [xtr, top], [xr, base]], [0.02, 0.12, 0.12, 0.02], gw, 0.03));
  // 지붕
  p.add('paint', profile([[xtf + 0.06, top - 0.05], [xtr - 0.03, top - 0.05], [xtr + 0.02, top + 0.03], [xtf - 0.02, top + 0.03]], 0.04, gw + 0.02, 0.03));
  // 앞(A)·가운데(B)·뒤(C) 기둥
  const pz = gw / 2 + 0.02;
  p.pillarPair([xf, base], [xtf, top], pz);
  p.pillarPair([xr, base], [xtr, top], pz, 0.1);
  const bx = (xtf + xtr) / 2 + 0.08;
  p.pillarPair([bx, base], [bx, top], pz, 0.09);

  // 아래 검은 몰딩·앞 그릴
  p.box('dark', [L - 0.5, 0.1, W + 0.02], { x: 0, y: lower[0][1] + 0.07 });
  p.box('dark', [0.06, 0.16, W * 0.48], { x: L / 2 - 0.02, y: lower[2][1] - 0.18 });
  // 번호판
  p.box('white', [0.03, 0.12, 0.42], { x: L / 2 + 0.03, y: lower[0][1] + 0.22 });
  p.box('white', [0.03, 0.12, 0.42], { x: -L / 2 - 0.03, y: lower[0][1] + 0.3 });
  // 사이드미러
  for (const s of [-1, 1]) p.box('paint', [0.14, 0.1, 0.16], { x: xf - 0.08, y: base + 0.08, z: s * (W / 2 + 0.06) });

  // 전조등·후미등
  const headY = lower[2][1] - 0.02;
  const tailY = lower[lower.length - 1][1] + 0.06;
  for (const s of [-1, 1]) {
    p.box('light', [0.08, 0.1, 0.34], { x: L / 2 - 0.05, y: headY, z: s * (W / 2 - 0.28), color: 0xfff4d6 });
    p.box('light', [0.06, 0.1, 0.36], { x: -L / 2 + 0.01, y: tailY, z: s * (W / 2 - 0.26), color: 0xd8262e });
  }

  if (taxi) {
    p.box('dark', [0.32, 0.04, 0.56], { x: (xtf + xtr) / 2, y: top + 0.05 });
    p.box('light', [0.26, 0.14, 0.5], { x: (xtf + xtr) / 2, y: top + 0.13, color: 0xffe6a0 });
  }

  p.wheels(wheelX, W / 2 - 0.14, r);
  return p.build();
}

function sedan(taxi = false) {
  const L = 4.6;
  const c = 0.3;
  return passenger({
    L, W: 1.8, r: 0.33, taxi,
    lower: [[-L / 2, c], [L / 2, c], [L / 2, 0.74], [L / 2 - 0.45, 0.88], [L * 0.17, 0.96], [-L * 0.33, 0.98], [-L / 2 + 0.06, 0.94], [-L / 2, 0.76]],
    radii: [0.1, 0.1, 0.14, 0.4, 0.06, 0.06, 0.12, 0.1],
    cabin: { xf: L * 0.17, xtf: -L * 0.03, xtr: -L * 0.23, xr: -L * 0.35, base: 0.94, top: 1.4 },
    wheelX: [L * 0.31, -L * 0.3],
  });
}

function hatchback() {
  const L = 3.95;
  const c = 0.3;
  return passenger({
    L, W: 1.74, r: 0.32,
    lower: [[-L / 2, c], [L / 2, c], [L / 2, 0.72], [L / 2 - 0.4, 0.88], [L * 0.2, 0.97], [-L / 2 + 0.1, 0.98], [-L / 2, 0.8]],
    radii: [0.1, 0.1, 0.14, 0.35, 0.06, 0.1, 0.1],
    cabin: { xf: L * 0.2, xtf: -L * 0.02, xtr: -L / 2 + 0.28, xr: -L / 2 + 0.12, base: 0.95, top: 1.48 },
    wheelX: [L * 0.32, -L * 0.32],
  });
}

function suv() {
  const L = 4.7;
  const c = 0.38;
  return passenger({
    L, W: 1.9, r: 0.38,
    lower: [[-L / 2, c], [L / 2, c], [L / 2, 0.9], [L / 2 - 0.35, 1.04], [L * 0.22, 1.1], [-L / 2 + 0.08, 1.12], [-L / 2, 0.95]],
    radii: [0.12, 0.12, 0.16, 0.35, 0.08, 0.1, 0.12],
    cabin: { xf: L * 0.22, xtf: L * 0.03, xtr: -L / 2 + 0.22, xr: -L / 2 + 0.12, base: 1.08, top: 1.74 },
    wheelX: [L * 0.31, -L * 0.3],
  });
}

function bus() {
  const L = 11;
  const W = 2.5;
  const p = new Parts();
  p.add('paint', profile([[-L / 2, 0.35], [L / 2, 0.35], [L / 2, 1.25], [-L / 2, 1.25]], [0.15, 0.15, 0.2, 0.2], W, 0.08));
  p.add('glass', profile([[-L / 2 + 0.05, 1.2], [L / 2 - 0.02, 1.2], [L / 2 - 0.14, 2.72], [-L / 2 + 0.05, 2.72]], 0.05, W - 0.04, 0.02));
  p.add('white', profile([[-L / 2, 2.68], [L / 2 - 0.14, 2.68], [L / 2 - 0.26, 3.12], [-L / 2, 3.12]], [0.05, 0.05, 0.25, 0.2], W, 0.08));
  // 창틀 기둥
  for (let x = -L / 2 + 0.1; x < L / 2 - 1.2; x += 1.45) p.pillarPair([x, 1.22], [x, 2.7], W / 2 - 0.0, 0.12);
  p.box('dark', [L - 0.3, 0.12, W + 0.02], { y: 0.42 });
  p.box('light', [0.04, 0.24, 1.7], { x: L / 2 - 0.19, y: 2.56, color: 0xffa23a }); // 행선지 표시
  for (const s of [-1, 1]) {
    p.box('light', [0.06, 0.14, 0.34], { x: L / 2 + 0.02, y: 0.7, z: s * (W / 2 - 0.3), color: 0xfff4d6 });
    p.box('light', [0.06, 0.3, 0.14], { x: -L / 2 - 0.02, y: 0.9, z: s * (W / 2 - 0.2), color: 0xd8262e });
  }
  p.wheels([L / 2 - 2.3, -L / 2 + 2.6], W / 2 - 0.2, 0.5, 0.32);
  return p.build();
}

function truck() {
  const L = 5.0;
  const W = 1.75;
  const c = 0.38;
  const cab = L / 2 - 1.75;
  const p = new Parts();
  // 운전석
  p.add('paint', profile([[cab, c], [L / 2, c], [L / 2, 1.1], [cab, 1.1]], [0.08, 0.1, 0.12, 0.05], W, 0.06));
  p.add('glass', profile([[cab + 0.05, 1.06], [L / 2 - 0.04, 1.06], [L / 2 - 0.2, 1.88], [cab + 0.05, 1.88]], [0.02, 0.02, 0.08, 0.02], W - 0.12, 0.03));
  p.add('paint', profile([[cab, 1.84], [L / 2 - 0.18, 1.84], [L / 2 - 0.24, 1.98], [cab, 1.98]], 0.04, W - 0.08, 0.03));
  p.box('paint', [0.08, 0.84, W - 0.06], { x: cab + 0.04, y: 1.46 });
  p.pillarPair([L / 2 - 0.04, 1.06], [L / 2 - 0.2, 1.88], (W - 0.12) / 2 + 0.02);
  // 짐칸
  p.box('dark', [L - 1.9, 0.14, W - 0.2], { x: -0.95 + 0.05, y: c + 0.25 });
  p.box('paint', [L - 1.85, 0.12, W], { x: -0.95, y: c + 0.4 });
  for (const s of [-1, 1]) p.box('white', [L - 1.85, 0.42, 0.05], { x: -0.95, y: c + 0.66, z: s * (W / 2 - 0.02) });
  p.box('white', [0.05, 0.42, W], { x: -L / 2 + 0.03, y: c + 0.66 });
  p.box('dark', [0.06, 0.2, W * 0.5], { x: L / 2 + 0.01, y: 0.8 });
  for (const s of [-1, 1]) {
    p.box('light', [0.06, 0.12, 0.3], { x: L / 2 + 0.01, y: 0.98, z: s * (W / 2 - 0.24), color: 0xfff4d6 });
    p.box('light', [0.06, 0.12, 0.22], { x: -L / 2 - 0.01, y: c + 0.3, z: s * (W / 2 - 0.2), color: 0xd8262e });
    p.box('paint', [0.14, 0.12, 0.14], { x: L / 2 - 0.3, y: 1.4, z: s * (W / 2 + 0.06) });
  }
  p.wheels([L / 2 - 0.75, -L / 2 + 1.05], W / 2 - 0.16, 0.36);
  return p.build();
}

// 차종: 만드는 함수, 길이(차 간격 계산용), 고르는 비율, 색
export const CAR_TYPES = {
  sedan: { make: () => sedan(), length: 4.6, weight: 26, colors: CAR_COLORS },
  hatchback: { make: hatchback, length: 3.95, weight: 20, colors: CAR_COLORS },
  suv: { make: suv, length: 4.7, weight: 24, colors: CAR_COLORS },
  taxi: { make: () => sedan(true), length: 4.6, weight: 14, colors: [TAXI_COLOR] },
  truck: { make: truck, length: 5.0, weight: 9, colors: TRUCK_COLORS },
  bus: { make: bus, length: 11, weight: 5, colors: BUS_COLORS },
};

/** 차를 만들어 주는 공장. 차종별 지오메트리와 색별 도장 재질을 한 번만 만든다. */
export class CarFactory {
  constructor() {
    this.geometries = new Map();
    this.paints = new Map();
    this.materials = {
      glass: new THREE.MeshStandardMaterial({ color: 0x3e5062, roughness: 0.12, metalness: 0.45 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.85 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xc9cdd3, roughness: 0.3, metalness: 0.85 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf3f3f0, roughness: 0.5 }),
      light: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    };
  }

  /** 비율대로 차종 하나 고르기 */
  pickType(rand, { allowBig = true } = {}) {
    const entries = Object.entries(CAR_TYPES).filter(([, t]) => allowBig || t.length < 5.5);
    let roll = rand() * entries.reduce((sum, [, t]) => sum + t.weight, 0);
    for (const [name, t] of entries) {
      roll -= t.weight;
      if (roll <= 0) return name;
    }
    return entries[0][0];
  }

  #paint(color) {
    if (!this.paints.has(color)) this.paints.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.55 }));
    return this.paints.get(color);
  }

  create(type, rand) {
    const spec = CAR_TYPES[type];
    if (!this.geometries.has(type)) this.geometries.set(type, spec.make());
    const color = spec.colors[Math.floor(rand() * spec.colors.length)];
    const car = new THREE.Group();
    car.name = `car-${type}`;
    this.geometries.get(type).forEach((geo, key) => {
      const mesh = new THREE.Mesh(geo, key === 'paint' ? this.#paint(color) : this.materials[key]);
      mesh.castShadow = key !== 'light';
      car.add(mesh);
    });
    car.userData.length = spec.length;
    return car;
  }
}

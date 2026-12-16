import * as THREE from 'three';
import { BASE, createHead, hulaMesh, limb, mergeAll, placed } from './hulaBase.js';

/**
 * 갑옷씨 시리즈: 투구를 쓴 작은 기사 인형 3종 (같은 체형, 색·소품만 다르다).
 * - 파우치 갑옷씨: 회색 갑옷 + 어깨에서 허리로 맨 끈과 분홍 토끼 얼굴 파우치
 * - 갈색 갑옷씨: 회갈색 갑옷
 * - 두건 갑옷씨: 노란 갑옷 + 투구 위를 덮은 흰 두건 (뒤에 묶은 매듭)
 *
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 투구: 둥근 윗머리 + 곧은 옆면의 회전체. 가운데 볏(앞에서 뒤로 넘어가는 줄), 눈 높이의 어두운 가로 틈(바이저),
 *   그 아래 세로 줄무늬가 있는 입 가리개.
 * 몸: 둥근 가슴판 + 두 겹 어깨 덮개 + 허리띠 + 짧게 퍼지는 허리 갑옷 + 무릎 덮개가 있는 짧은 다리.
 *
 * 갑옷 색은 인형 데이터의 color(fur), 이음매·허리띠는 sub 색이다.
 * 같은 재질의 부품은 처음 한 번만 합쳐 모든 인형이 공유한다.
 */

const mat = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const MAT = {
  visor: mat(0x2f2e36, 0.45), // 눈 높이의 어두운 틈
  ink: mat(0x3b3a44, 0.6), // 입 가리개 테두리·줄무늬
  strap: mat(0x9a9ca6, 0.85), // 파우치 끈
  pouch: mat(0xf6b5c9, 0.9), // 분홍 토끼 파우치
  pouchInk: mat(0x2b2228, 0.5),
  pouchBlush: mat(0xf08fae, 0.9),
  cloth: mat(0xfbfbf8, 0.95), // 흰 두건
};

// ---------- 투구 ----------

const HELMET = { bottom: 0.012, height: 0.08, halfWidth: 0.046, depth: 0.95 };

/** 투구 앞모습 실루엣: 아래는 살짝 좁고, 가운데는 곧고, 위는 둥근 지붕 */
function helmetSilhouette() {
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    if (t < 0.45) return [t, 0.86 + 0.14 * Math.sin(((t / 0.45) * Math.PI) / 2)];
    if (t <= 0.52) return [t, 1];
    const k = (t - 0.52) / 0.48;
    return [t, Math.max(0, 1 - k ** 2.4) ** (1 / 2.4)];
  });
}

const HEAD = createHead({ ...HELMET, silhouette: helmetSilhouette() });
const rAt = (t) => HEAD.radius(HEAD.at(t));

// 얼굴: 투구 높이 비율 t (아래 0 ~ 위 1)와 그 높이 반폭 대비 x
const FACE = {
  visor: { t0: 0.47, t1: 0.6, w: 0.86, corner: 0.42 }, // 어두운 가로 틈 (양 끝이 둥글다)
  guard: { t0: 0.2, t1: 0.43, w: 0.5, corner: 0.3, lines: 5 }, // 입 가리개 (세로 줄무늬)
  crest: { front: 0.6, back: 0.42, radius: 0.0017 }, // 가운데 볏
};

/** 둥근 모서리 사각형 윤곽 (앞면 x, y) */
function roundedRect(x0, x1, y0, y1, r, n = 6) {
  const pts = [];
  const corner = (cx, cy, a0) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(x1 - r, y0 + r, -Math.PI / 2);
  corner(x1 - r, y1 - r, 0);
  corner(x0 + r, y1 - r, Math.PI / 2);
  corner(x0 + r, y0 + r, Math.PI);
  return pts;
}

/** 선을 따라 간격 step마다 점을 넣는다 (먼 두 점 사이 선이 곡면 속으로 들어가지 않게) */
function densify(points, step) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  return out;
}

/** 앞면 도형의 가로를 높이마다 투구 반폭에 맞춰 늘린다 (위아래 반폭이 달라도 테두리가 표면을 따라간다) */
function faceBox({ t0, t1, w, corner }) {
  const [y0, y1] = [HEAD.at(t0), HEAD.at(t1)];
  const r = Math.min(corner * (y1 - y0), w * rAt((t0 + t1) / 2));
  const half = w * Math.min(rAt(t0), rAt(t1));
  return roundedRect(-half, half, y0, y1, r);
}

/**
 * 투구 앞면에 붙인 둥근 모서리 사각형 판. 가로·세로로 잘게 나눈 격자라 넓어도 곡면을 따라간다
 * (윤곽만으로 삼각형을 만들면 가운데가 곡면 속으로 들어가 보이지 않는다).
 */
function facePatch({ t0, t1, w, corner }, lift, nu = 28, nv = 8) {
  const [y0, y1] = [HEAD.at(t0), HEAD.at(t1)];
  const half = w * Math.min(rAt(t0), rAt(t1));
  const r = Math.min(corner * (y1 - y0), half);
  const positions = [];
  const normals = [];
  const index = [];
  for (let j = 0; j <= nv; j++) {
    const y = y0 + ((y1 - y0) * j) / nv;
    const dy = Math.max(0, y0 + r - y, y - (y1 - r));
    const hx = half - r + Math.sqrt(Math.max(0, r * r - dy * dy)); // 둥근 모서리만큼 줄인 그 높이의 반폭
    for (let i = 0; i <= nu; i++) {
      const { point, normal } = HEAD.point(-hx + (2 * hx * i) / nu, y, lift);
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2));
  g.setIndex(index);
  return g;
}

function buildHelmetFace() {
  const visor = [facePatch(FACE.visor, 0.0006)];
  // 입 가리개: 조금 솟은 판(갑옷 색) + 테두리·세로 줄무늬(진한 선)
  const { guard } = FACE;
  const box = faceBox(guard);
  const plate = facePatch(guard, 0.0011);
  const outline = HEAD.faceLine(densify([...box, box[0]], 0.0015), 0.0007, 0.0013);
  const [y0, y1] = [HEAD.at(guard.t0), HEAD.at(guard.t1)];
  const half = guard.w * Math.min(rAt(guard.t0), rAt(guard.t1));
  const lines = [];
  for (let i = 1; i <= guard.lines; i++) {
    const x = -half + ((2 * half) / (guard.lines + 1)) * i;
    lines.push(HEAD.faceLine(densify([[x, y0 + 0.0022], [x, y1 - 0.0022]], 0.0015), 0.0006, 0.0013));
  }
  return { visor: mergeAll(visor), plate, ink: mergeAll([outline, ...lines]) };
}

/** 가운데 볏: 바이저 위에서 정수리를 넘어 뒤통수까지 머리 표면을 따라가는 줄 */
function buildCrest() {
  const { front, back, radius } = FACE.crest;
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push(HEAD.ringPoint(HEAD.at(front + ((0.995 - front) * i) / 12), 0, 0.0004).point);
  for (let i = 12; i >= 0; i--) pts.push(HEAD.ringPoint(HEAD.at(back + ((0.995 - back) * i) / 12), Math.PI, 0.0004).point);
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, radius, 6, false);
}

// ---------- 몸 ----------

/**
 * 갑옷 몸 치수. 갑옷 시사(armorShisa.js)도 같은 갑옷을 자기 몸 크기에 맞춘 치수로 입는다.
 * torso: 가슴판 타원체 / belt: 허리띠 / skirt: 허리 갑옷 / shoulders: 어깨 덮개 두 겹 [위치, 크기, 기울기]
 * arm: 어깨 → 손 / elbow: 팔꿈치 덮개 / hand: 손 / leg·knee·foot: 다리 (없으면 다리는 만들지 않는다)
 */
export const KNIGHT_BODY = {
  torso: { y: -0.012, rx: 0.036, ry: 0.039, rz: 0.03 },
  belt: { bottom: -0.04, top: -0.032, r: 0.0325 }, // 가슴판과 허리 갑옷 사이를 감싸는 띠
  skirt: { top: -0.037, bottom: -0.062, topR: 0.033, bottomR: 0.0405, depth: 0.84 },
  shoulders: [
    { pos: [0.038, 0.012, 0], size: [0.022, 0.0125, 0.024], tilt: 0.38 },
    { pos: [0.047, 0.0005, 0], size: [0.0175, 0.0105, 0.02], tilt: 0.62 },
  ],
  arm: { from: [0.04, 0.002, 0], to: [0.051, -0.048, 0.004], thick: 0.0096 },
  elbow: { pos: [0.048, -0.022, 0.007], size: [0.0075, 0.0075, 0.006] },
  hand: { pos: [0.0515, -0.051, 0.005], size: [0.0105, 0.011, 0.0095] },
  leg: { x: 0.0155, top: -0.054, bottom: -0.08, r: 0.0102 },
  knee: -0.067,
  foot: { y: -0.0805, z: 0.005, size: [0.0115, 0.0065, 0.016] },
};
const BODY = KNIGHT_BODY;

/** 몸통 둘레 높이 y에서 앞면(z>0) 위 점 (가슴판 타원체 위) */
function torsoPoint(x, y, lift) {
  const { torso: T } = BODY;
  const k = 1 - ((y - T.y) / T.ry) ** 2 - (x / T.rx) ** 2;
  return new THREE.Vector3(x, y, T.rz * Math.sqrt(Math.max(0, k)) + lift);
}

/** 앞뒤로 조금 눌린 회전체 (profile: 아래에서 위로 [반지름, y] — 이 순서여야 바깥을 향한다) */
function lathe(profile, depth, segments = 40) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  g.scale(1, 1, depth);
  return g;
}

/** 허리 갑옷: 허리띠 아래에서 살짝 퍼지는 짧은 통 (아래 가장자리 둥글게) */
function skirtGeometry({ top, bottom, topR, bottomR, depth }) {
  return lathe([
    [0.001, bottom],
    [bottomR - 0.002, bottom],
    [bottomR, bottom + 0.002],
    [topR + (bottomR - topR) * 0.5, (top + bottom) / 2],
    [topR, top],
    [0.001, top],
  ], depth);
}

/** 허리띠: 가장자리가 둥근 짧은 띠 */
function beltGeometry({ bottom, top, r }, depth) {
  return lathe([
    [0.001, bottom],
    [r - 0.0015, bottom],
    [r, bottom + 0.0015],
    [r, top - 0.0015],
    [r - 0.0015, top],
    [0.001, top],
  ], depth);
}

/** 몸 둘레 가는 고리 (허리 갑옷 이음매·투구 아래 목 둘레) */
function ring(y, rx, rz, thick) {
  const g = new THREE.TorusGeometry(1, thick, 6, 40);
  g.rotateX(Math.PI / 2);
  g.scale(rx, 1, rz);
  g.translate(0, y, 0);
  return g;
}

/**
 * 갑옷 몸 부품 (합치기 전). 치수 B는 KNIGHT_BODY 모양.
 * @returns {{ armor: THREE.BufferGeometry[], trim: THREE.BufferGeometry[], hands: THREE.BufferGeometry[], legs: THREE.BufferGeometry[] }}
 *   armor: 가슴판·허리 갑옷·어깨 덮개·팔·팔꿈치 덮개 / trim: 허리띠·이음매(·발바닥) / hands: 손 / legs: 다리·무릎·발
 */
export function armorBody(B) {
  const { torso: T, skirt: S } = B;
  const armor = [placed(BASE.sphere, { pos: [0, T.y, 0], scale: [T.rx, T.ry, T.rz] }), skirtGeometry(S)];
  const mid = (S.topR + S.bottomR) / 2 + 0.0002;
  const trim = [beltGeometry(B.belt, S.depth), ring((S.top + S.bottom) / 2 - 0.001, mid, mid * S.depth, 0.0013)];
  const hands = [];
  const legs = [];
  const mirror = ([x, y, z], sx) => [sx * x, y, z];
  for (const sx of [-1, 1]) {
    // 어깨 덮개 두 겹: 바깥 아래로 기운 둥근 판
    for (const { pos, size, tilt } of B.shoulders) armor.push(placed(BASE.sphere, { pos: mirror(pos, sx), scale: size, rot: [0, 0, -sx * tilt] }));
    // 팔: 어깨 덮개 아래에서 곧게 내려와 허리 옆에 손
    armor.push(limb(mirror(B.arm.from, sx), mirror(B.arm.to, sx), B.arm.thick, B.arm.thick));
    armor.push(placed(BASE.sphere, { pos: mirror(B.elbow.pos, sx), scale: B.elbow.size })); // 팔꿈치 덮개
    hands.push(placed(BASE.sphere, { pos: mirror(B.hand.pos, sx), scale: B.hand.size }));
    if (!B.leg) continue;
    // 다리: 허리 갑옷 아래로 짧게, 무릎 덮개와 앞으로 나온 발
    const { leg: L, foot: F } = B;
    legs.push(placed(BASE.sphere, { pos: [sx * L.x, (L.top + L.bottom) / 2, 0], scale: [L.r, (L.top - L.bottom) / 2 + 0.004, L.r] }));
    legs.push(placed(BASE.sphere, { pos: [sx * L.x, B.knee, 0.0085], scale: [0.0072, 0.0062, 0.0045] })); // 무릎 덮개
    legs.push(placed(BASE.sphere, { pos: [sx * L.x, F.y, F.z], scale: F.size }));
    trim.push(placed(BASE.sphere, { pos: [sx * L.x, F.y - 0.002, F.z], scale: [F.size[0] * 1.02, 0.0035, F.size[2] * 1.02] })); // 발바닥
  }
  return { armor, trim, hands, legs };
}

function buildArmor() {
  const body = armorBody(BODY);
  return {
    armor: mergeAll([HEAD.geometry(48), buildCrest(), ...body.armor, ...body.hands, ...body.legs]), // 갑옷씨는 장갑 손·다리까지 갑옷
    trim: mergeAll([
      ...body.trim,
      ring(HELMET.bottom - 0.0006, HELMET.halfWidth * 0.83, HELMET.halfWidth * 0.83 * HELMET.depth, 0.0026), // 투구 아래 목 둘레 (투구 가장자리 밑으로 살짝 보인다)
    ]),
  };
}

// ---------- 소품 ----------

/** 파우치 끈 (오른쪽 어깨 → 왼쪽 허리, 가슴판 위) + 분홍 토끼 얼굴 파우치 (왼쪽 허리) */
const POUCH = { pos: [-0.039, -0.043, 0.031], size: [0.0145, 0.0125, 0.0085] };

function buildPouch() {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    const x = THREE.MathUtils.lerp(0.03, -0.033, k);
    const y = THREE.MathUtils.lerp(0.013, -0.033, k);
    pts.push(torsoPoint(x, y, 0.0016));
  }
  const strap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.0013, 5, false);

  const [px, py, pz] = POUCH.pos;
  const [sx, sy, sz] = POUCH.size;
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.35, 0)); // 몸 옆으로 돌아간 만큼
  const local = (geometry) => geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), quat, new THREE.Vector3(1, 1, 1)));
  const body = [
    local(placed(BASE.sphere, { scale: [sx, sy, sz] })),
    ...[-1, 1].map((e) => local(placed(BASE.sphere, { pos: [e * 0.0055, sy * 0.95, -0.001], scale: [0.0034, 0.0075, 0.0028], rot: [0, 0, -e * 0.18] }))),
  ];
  const ink = [
    ...[-1, 1].map((e) => local(placed(BASE.small, { pos: [e * 0.005, 0.0012, sz * 0.93], scale: [0.0013, 0.0016, 0.0008] }))),
    local(placed(BASE.small, { pos: [0, -0.002, sz * 0.97], scale: [0.0016, 0.0009, 0.0007] })), // 코·입
  ];
  const blush = [-1, 1].map((e) => local(placed(BASE.small, { pos: [e * 0.0085, -0.002, sz * 0.82], scale: [0.0024, 0.0015, 0.0007] })));
  return { strap, body: mergeAll(body), ink: mergeAll(ink), blush: mergeAll(blush) };
}

/** 흰 두건: 투구 윗부분을 덮는 껍질 (가운데 볏까지 덮는다. 가장자리는 바이저 바로 위, 뒤로 갈수록 조금 내려온다) + 뒤에 묶은 매듭 */
const CLOTH = { front: 0.64, back: 0.55, lift: 0.0028, rings: 20, segments: 64 };

function buildCloth() {
  const edge = (a) => CLOTH.back + (CLOTH.front - CLOTH.back) * (0.5 + 0.5 * Math.cos(a));
  const rows = CLOTH.rings + 2;
  const positions = [];
  const index = [];
  for (let j = 0; j <= CLOTH.segments; j++) {
    const a = Math.PI + (j / CLOTH.segments) * Math.PI * 2;
    const e = edge(a);
    for (let r = 0; r < rows; r++) {
      let t;
      let lift;
      if (r === 0) [t, lift] = [e + 0.03, -0.0006];
      else if (r === 1) [t, lift] = [e - 0.012, CLOTH.lift * 0.6];
      else [t, lift] = [e + ((0.999 - e) * (r - 2)) / (CLOTH.rings - 1), CLOTH.lift];
      const { point } = HEAD.ringPoint(HEAD.at(Math.min(t, 0.999)), a, lift);
      positions.push(point.x, point.y, point.z);
    }
  }
  for (let j = 0; j < CLOTH.segments; j++) {
    for (let r = 0; r < rows - 1; r++) {
      const p = j * rows + r;
      const q = (j + 1) * rows + r;
      index.push(p, q, p + 1, q, q + 1, p + 1);
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shell.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2));
  shell.setIndex(index);
  shell.computeVertexNormals();
  let up = 0;
  const n = shell.attributes.normal;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    const idx = shell.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    shell.computeVertexNormals();
  }
  // 뒤통수 매듭: 가운데 작은 혹 + 양옆으로 늘어진 두 자락
  const { point: knot, normal } = HEAD.ringPoint(HEAD.at(CLOTH.back + 0.02), Math.PI, 0.003);
  const k = knot.toArray();
  const parts = [
    shell,
    placed(BASE.sphere, { pos: k, scale: [0.0062, 0.0055, 0.0045] }),
    ...[-1, 1].map((e) =>
      placed(BASE.sphere, {
        pos: [k[0] + e * 0.0075, k[1] - 0.006, k[2] + normal.z * 0.001],
        scale: [0.0048, 0.0105, 0.0026],
        rot: [0, 0, e * 0.45],
      }),
    ),
  ];
  return mergeAll(parts);
}

// ---------- 공유 지오메트리 ----------

let shared = null;
function sharedGeometry() {
  if (!shared) {
    const body = buildArmor();
    const face = buildHelmetFace();
    shared = { ...body, face };
  }
  return shared;
}
let pouchGeometry = null;
let clothGeometry = null;

/** 세 인형 공통: 갑옷(몸 색) · 이음매(sub 색) · 바이저 · 입 가리개 */
function buildKnight(group, { fur, sub }) {
  const g = sharedGeometry();
  group.add(
    hulaMesh(g.armor, fur),
    hulaMesh(g.trim, sub, false),
    hulaMesh(g.face.plate, fur, false),
    hulaMesh(g.face.visor, MAT.visor, false),
    hulaMesh(g.face.ink, MAT.ink, false),
  );
}

/**
 * @param {THREE.Group} group 인형 그룹
 * @param {object} doll 인형 데이터
 * @param {{ fur: THREE.Material, sub: THREE.Material }} materials fur = 갑옷 색, sub = 이음매 색 (인형마다 만든 머티리얼)
 */
export function buildKnightPouch(group, doll, materials) {
  buildKnight(group, materials);
  pouchGeometry ??= buildPouch();
  group.add(
    hulaMesh(pouchGeometry.strap, MAT.strap, false),
    hulaMesh(pouchGeometry.body, MAT.pouch),
    hulaMesh(pouchGeometry.ink, MAT.pouchInk, false),
    hulaMesh(pouchGeometry.blush, MAT.pouchBlush, false),
  );
}

export function buildKnightPlain(group, doll, materials) {
  buildKnight(group, materials);
}

export function buildKnightCloth(group, doll, materials) {
  buildKnight(group, materials);
  clothGeometry ??= buildCloth();
  group.add(hulaMesh(clothGeometry, MAT.cloth));
}

/** 테스트·충돌체 확인용 치수 */
export const KNIGHT = { HEAD, HELMET, BODY, POUCH };

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 창밖 거리를 걷는 사람들.
 * 사람마다 성별·키·체형·피부색·머리 모양·옷·가방·안경·모자를 따로 골라 모두 다르게 생겼다.
 * 팔다리는 엉덩이·어깨를 축으로 흔들며 걷는다.
 *
 * 부위(다리·몸통·머리카락 모양…)마다 InstancedMesh 하나로 모든 사람을 그려서,
 * 사람이 100명이어도 그리기 호출은 부위 종류 수(20여 개)만큼만 든다. 색은 instanceColor로 사람마다 다르다.
 * 사람 좌표계: 발바닥 y=0, 앞이 +Z, 기준 키 1.74m.
 */

const BASE_HEIGHT = 1.74;

// 색 팔레트
const SKIN = [0xf4d9c4, 0xf0d0b6, 0xe9c3a4, 0xdfb28e, 0xcf9c76, 0xb98260, 0x8f5e43];
const HAIR = [0x1b1817, 0x1b1817, 0x1b1817, 0x2b211c, 0x3b2a20, 0x553a28, 0x76533a, 0x9c7a58, 0xc9b39a, 0x5d5a58];
const TOPS = [0xf3f1ec, 0xf3f1ec, 0x1f2023, 0x8a9bb0, 0xd9cbb4, 0x6f7f63, 0xc7514f, 0xe8b9c3, 0x3f5b85, 0xe9d36c, 0x9b8fc7, 0x7a7d82, 0xa9cbe0];
const OUTER = [0xb7966f, 0x2a2a2d, 0x6c6e74, 0x35445a, 0xe3dccf, 0x6e4638, 0x4c5a45, 0x8b2f3a];
const PANTS = [0x2c3b57, 0x4a6894, 0x5f80aa, 0x1f1f22, 0x1f1f22, 0x55585e, 0xc6b38f, 0x6b5a48, 0xe9e4d8];
const SKIRTS = [0x1f1f22, 0xc6b38f, 0x8b5a5a, 0x5d6f8c, 0xebe4d6, 0x6c8a6a, 0xd59aa7, 0x3a3a52];
const DRESSES = [0xe9d8c4, 0x2d2d33, 0x9cb6d3, 0xd9a3a8, 0x6f8a6b, 0xf2efe6];
const SHOES = [0xf5f5f3, 0xf5f5f3, 0x1d1d1f, 0x1d1d1f, 0x6b4a33, 0x9aa0a8, 0xb88c6a];
const BAGS = [0x1d1d1f, 0x8a5a3a, 0xd9c9b0, 0x3b5c8a, 0xb24a4a, 0x5d6b4e, 0xe6e1d7];
const CAPS = [0x1d1d1f, 0xf3f1ec, 0x3b5c8a, 0xc7514f, 0xc6b38f];

const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const between = (rand, a, b) => a + rand() * (b - a);

// ---------- 부위 모양 (각 부위의 축 기준 좌표) ----------

function capsule(r, len, y) {
  const g = new THREE.CapsuleGeometry(r, len, 4, 10);
  g.translate(0, y, 0);
  return g;
}

function merged(...geos) {
  const list = geos.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    return n;
  });
  return mergeGeometries(list);
}

/** 위쪽 반구 같은 머리카락 덮개 (머리 가운데 기준) */
function hairCap(r = 0.118, theta = 0.56, tilt = -0.25, y = 0.012) {
  const g = new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI * theta);
  g.rotateX(tilt); // 뒤쪽을 더 덮는다
  g.translate(0, y, -0.01);
  return g;
}

function box(w, h, d, x, y, z, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function roundBox(w, h, d, x, y, z) {
  // 모서리를 둥글린 상자 대신 늘린 구 (가방·뒷머리처럼 말랑한 덩어리)
  const g = new THREE.SphereGeometry(0.5, 12, 8);
  g.scale(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cyl(rTop, rBottom, h, y, zScale = 1, seg = 14) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
  g.scale(1, 1, zScale);
  g.translate(0, y, 0);
  return g;
}

const SHAPES = {
  // 다리(엉덩이 축): 허벅지~발목, 신발은 다리를 따라 움직인다
  leg: () => capsule(0.074, 0.66, -0.41),
  shoe: () => roundBox(0.11, 0.08, 0.26, 0, -0.84, 0.045),
  // 몸(사람 기준)
  torso: () => cyl(0.2, 0.165, 0.6, 1.18, 0.62),
  hips: () => cyl(0.165, 0.175, 0.2, 0.9, 0.68),
  skirt: () => cyl(0.155, 0.25, 0.44, 0.76, 0.8, 16),
  dress: () => merged(cyl(0.175, 0.155, 0.6, 1.18, 0.6), cyl(0.155, 0.27, 0.5, 0.65, 0.8, 16)),
  coat: () => cyl(0.205, 0.245, 1.0, 0.99, 0.64),
  neck: () => cyl(0.045, 0.05, 0.12, 1.5),
  head: () => {
    const g = new THREE.SphereGeometry(0.105, 18, 14);
    g.scale(1, 1.13, 1.02);
    g.translate(0, 1.62, 0.005);
    return g;
  },
  // 팔(어깨 축)
  sleeve: () => capsule(0.05, 0.46, -0.27),
  shortSleeve: () => capsule(0.054, 0.14, -0.1),
  forearm: () => capsule(0.04, 0.32, -0.38),
  hand: () => roundBox(0.075, 0.1, 0.05, 0, -0.61, 0),
  // 머리 모양 (머리 가운데 기준, 사람 기준으로 옮겨 쓴다)
  hairShort: () => merged(hairCap(0.12, 0.55), box(0.2, 0.05, 0.05, 0, 0.07, 0.085, -0.4)),
  hairBuzz: () => hairCap(0.112, 0.48, -0.2, 0.004),
  hairPart: () => merged(hairCap(0.122, 0.56), roundBox(0.2, 0.06, 0.09, 0.03, 0.085, 0.07)),
  hairLong: () => merged(hairCap(0.124, 0.58), roundBox(0.25, 0.4, 0.11, 0, -0.1, -0.06)),
  hairBob: () => merged(hairCap(0.124, 0.58), cyl(0.13, 0.135, 0.15, -0.02, 1, 16)),
  hairPony: () => merged(hairCap(0.12, 0.56), roundBox(0.08, 0.2, 0.08, 0, -0.03, -0.15)),
  hairBun: () => merged(hairCap(0.12, 0.56), roundBox(0.1, 0.09, 0.1, 0, 0.11, -0.09)),
  cap: () => merged(hairCap(0.125, 0.5, -0.1, 0.02), box(0.2, 0.018, 0.12, 0, 0.045, 0.13, 0.15)),
  beanie: () => hairCap(0.127, 0.52, -0.15, 0.03),
  glasses: () => box(0.18, 0.035, 0.02, 0, 1.635, 0.112),
  backpack: () => roundBox(0.3, 0.38, 0.15, 0, 1.17, -0.17),
  crossbag: () => merged(box(0.2, 0.15, 0.07, 0.2, 0.92, 0.06), box(0.025, 0.72, 0.02, 0, 1.22, 0.115, 0, 0.62)),
  tote: () => box(0.06, 0.32, 0.28, 0.22, 1.0, 0),
};

const HEAD_PARTS = new Set(['hairShort', 'hairBuzz', 'hairPart', 'hairLong', 'hairBob', 'hairPony', 'hairBun', 'cap', 'beanie']);

/** 사람 한 명의 생김새를 고른다 */
function design(rand) {
  const female = rand() < 0.5;
  const skin = pick(rand, SKIN);
  const hair = pick(rand, HAIR);
  const p = {
    female,
    height: female ? between(rand, 1.55, 1.71) : between(rand, 1.66, 1.86),
    shoulder: female ? between(rand, 0.84, 0.92) : between(rand, 0.98, 1.1),
    hip: female ? between(rand, 1.02, 1.1) : between(rand, 0.94, 1.0),
    build: between(rand, 0.92, 1.12), // 몸통 두께
    parts: [],
  };
  const body = (kind, color, opts = {}) => p.parts.push({ kind, color, ...opts });

  // 옷: 겉옷(코트) / 원피스 / 치마 / 바지
  const outfit = rand();
  const coat = outfit < 0.22;
  const dress = female && !coat && outfit < 0.42;
  const skirt = female && !coat && !dress && rand() < 0.4;
  const top = pick(rand, TOPS);
  const sleeveColor = coat ? pick(rand, OUTER) : dress ? pick(rand, DRESSES) : top;
  const legColor = dress || skirt ? (rand() < 0.4 ? 0x2a2a2e : skin) : pick(rand, PANTS);

  if (coat) {
    body('coat', sleeveColor);
    body('torso', top, { scale: 0.94 }); // 목 아래로 보이는 안쪽 옷
  } else if (dress) {
    body('dress', sleeveColor);
  } else {
    body('torso', top);
    if (skirt) body('skirt', pick(rand, SKIRTS));
    else body('hips', legColor);
  }
  body('neck', skin);
  body('head', skin);

  // 머리 모양: 여자는 긴 머리·단발·묶음 위주, 남자는 짧은 머리 위주
  const hairStyle = female
    ? pick(rand, ['hairLong', 'hairLong', 'hairBob', 'hairPony', 'hairBun', 'hairPart'])
    : pick(rand, ['hairShort', 'hairShort', 'hairPart', 'hairBuzz']);
  const hat = rand() < 0.14 ? pick(rand, ['cap', 'beanie']) : null;
  if (hat) {
    body(hat, pick(rand, CAPS));
    if (hairStyle === 'hairLong' || hairStyle === 'hairPony') body(hairStyle, hair); // 모자 밑으로 긴 머리
  } else {
    body(hairStyle, hair);
  }
  if (rand() < 0.22) body('glasses', 0x26262a);

  // 팔: 긴팔 / 반팔
  const shortSleeves = !coat && rand() < 0.3;
  for (const side of [-1, 1]) {
    if (shortSleeves) {
      body('shortSleeve', sleeveColor, { arm: side });
      body('forearm', skin, { arm: side });
    } else {
      body('sleeve', sleeveColor, { arm: side });
    }
    body('hand', skin, { arm: side });
    body('leg', legColor, { leg: side });
    body('shoe', pick(rand, SHOES), { leg: side });
  }

  // 가방
  const bag = rand();
  if (bag < 0.22) body('backpack', pick(rand, BAGS));
  else if (bag < 0.42) body('crossbag', pick(rand, BAGS));
  else if (bag < 0.52) body('tote', pick(rand, BAGS));
  return p;
}

/**
 * 걷는 사람 무리.
 * add(route)로 사람을 넣는다. route는 매 프레임 거리(s)를 받아 위치·방향을 돌려준다.
 */
export class Crowd {
  constructor(rand) {
    this.rand = rand;
    this.people = [];
    this.group = new THREE.Group();
    this.group.name = 'Crowd';
  }

  /**
   * @param {{ at: (s:number) => { x:number, z:number, heading:number }, length?: number }} route
   * @param {{ speed?: number, s?: number, idle?: boolean, lane?: string }} opts
   */
  add(route, { speed = 1.25, s = 0, idle = false, lane = null } = {}) {
    const look = design(this.rand);
    this.people.push({
      look,
      route,
      lane,
      speed: idle ? 0 : speed,
      baseSpeed: speed,
      s,
      idle,
      phase: this.rand() * Math.PI * 2,
      k: look.height / BASE_HEIGHT,
    });
  }

  /** 사람을 다 넣은 뒤 한 번: 부위별 InstancedMesh를 만든다 */
  build() {
    const counts = new Map();
    for (const person of this.people) for (const part of person.look.parts) counts.set(part.kind, (counts.get(part.kind) ?? 0) + 1);

    const meshes = new Map();
    counts.forEach((count, kind) => {
      let geo = SHAPES[kind]();
      if (HEAD_PARTS.has(kind)) geo.translate(0, 1.62, 0);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: kind === 'glasses' ? 0.3 : 0.85 });
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.name = `crowd-${kind}`;
      mesh.castShadow = true;
      mesh.frustumCulled = false; // 사람이 계속 움직여서 경계 구를 매번 다시 잡지 않는다
      mesh.userData.next = 0;
      meshes.set(kind, mesh);
      this.group.add(mesh);
    });

    const color = new THREE.Color();
    for (const person of this.people) {
      const { look } = person;
      for (const part of look.parts) {
        const mesh = meshes.get(part.kind);
        part.mesh = mesh;
        part.index = mesh.userData.next++;
        mesh.setColorAt(part.index, color.set(part.color));
        // 부위 축 위치와 크기 (체형 반영)
        if (part.leg) {
          part.pivot = new THREE.Vector3(part.leg * 0.088 * look.hip, 0.89, 0);
          part.scale = new THREE.Vector3(1, 1, 1);
        } else if (part.arm) {
          part.pivot = new THREE.Vector3(part.arm * 0.205 * look.shoulder, 1.43, 0);
          part.scale = new THREE.Vector3(1, 1, 1);
        } else {
          const torsoLike = ['torso', 'coat', 'dress'].includes(part.kind);
          const s = part.scale ?? 1;
          part.pivot = new THREE.Vector3(0, 0, 0);
          part.scale = torsoLike ? new THREE.Vector3(look.shoulder * s, 1, look.build * s) : part.kind === 'hips' || part.kind === 'skirt' ? new THREE.Vector3(look.hip, 1, look.build) : new THREE.Vector3(1, 1, 1);
          if (part.kind === 'backpack') part.pivot.z = -0.04 * (look.build - 1);
          part.local = new THREE.Matrix4().compose(part.pivot, new THREE.Quaternion(), part.scale);
        }
      }
    }
    meshes.forEach((mesh) => (mesh.instanceColor.needsUpdate = true));
    this.meshes = meshes;
    this.update(0);
  }

  /** 앞사람에 너무 붙으면 속도를 맞춘다 (같은 줄에서 겹쳐 지나가지 않게) */
  #keepDistance() {
    const lanes = new Map();
    for (const p of this.people) {
      if (!p.lane || p.idle) continue;
      if (!lanes.has(p.lane)) lanes.set(p.lane, []);
      lanes.get(p.lane).push(p);
    }
    lanes.forEach((list) => {
      const length = list[0].route.length;
      for (const p of list) {
        p.speed = p.baseSpeed;
        for (const q of list) {
          if (q === p) continue;
          let gap = q.s - p.s;
          if (length) gap = ((gap % length) + length) % length;
          if (gap > 0 && gap < 1.1) p.speed = Math.min(p.speed, q.baseSpeed * 0.95);
        }
      }
    });
  }

  update(dt) {
    if (!this.meshes) return;
    this.#keepDistance();
    const root = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const out = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const euler = new THREE.Euler();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    for (const p of this.people) {
      p.s += p.speed * dt;
      if (p.route.length) p.s %= p.route.length;
      const { x, z, heading } = p.route.at(p.s);
      // 보폭: 키에 비례. 걸음마다 몸이 살짝 오르내린다
      const stride = 0.72 * p.k;
      p.phase += p.idle ? dt * 1.6 : (p.speed * dt * Math.PI) / stride;
      const swing = p.idle ? 0 : Math.sin(p.phase);
      const bob = p.idle ? Math.sin(p.phase) * 0.004 : Math.abs(Math.cos(p.phase)) * 0.025 * p.k;
      root.compose(pos.set(x, bob, z), q.setFromAxisAngle(yAxis, heading), scl.set(p.k, p.k, p.k));

      for (const part of p.look.parts) {
        if (part.leg) {
          euler.set(swing * 0.48 * part.leg, 0, 0);
          local.compose(part.pivot, q.setFromEuler(euler), part.scale);
          out.multiplyMatrices(root, local);
        } else if (part.arm) {
          // 팔은 반대쪽 다리와 같이 앞으로, 살짝 몸 바깥으로 벌린다
          euler.set(-swing * 0.4 * part.arm, 0, part.arm * 0.07);
          local.compose(part.pivot, q.setFromEuler(euler), part.scale);
          out.multiplyMatrices(root, local);
        } else {
          out.multiplyMatrices(root, part.local);
        }
        part.mesh.setMatrixAt(part.index, out);
      }
    }
    this.meshes.forEach((mesh) => (mesh.instanceMatrix.needsUpdate = true));
  }
}

/** 곧은 길: x축을 따라 걷다가 끝(±half)에서 반대쪽 끝으로 (창에서 안 보이는 곳) */
export function straightRoute(z, dir, half) {
  return {
    length: 2 * half,
    at: (s) => ({ x: dir > 0 ? -half + s : half - s, z, heading: dir > 0 ? Math.PI / 2 : -Math.PI / 2 }),
  };
}

/** 건물 둘레를 도는 길 (모서리는 둥글게). dir 1 = 위에서 볼 때 시계 반대, -1 = 시계 */
export function loopRoute(hx, hz, dir, r = 0.8) {
  const v = (x, z) => new THREE.Vector3(x, 0, z);
  const path = new THREE.CurvePath();
  const pts = [v(hx, hz), v(-hx, hz), v(-hx, -hz), v(hx, -hz)];
  if (dir < 0) pts.reverse();
  for (let i = 0; i < 4; i++) {
    const c = pts[i];
    const n = pts[(i + 1) % 4];
    const nn = pts[(i + 2) % 4];
    const d1 = n.clone().sub(c).normalize();
    const d2 = nn.clone().sub(n).normalize();
    path.add(new THREE.LineCurve3(c.clone().addScaledVector(d1, r), n.clone().addScaledVector(d1, -r)));
    path.add(new THREE.QuadraticBezierCurve3(n.clone().addScaledVector(d1, -r), n.clone(), n.clone().addScaledVector(d2, r)));
  }
  const length = path.getLength();
  const tangent = new THREE.Vector3();
  const point = new THREE.Vector3();
  return {
    length,
    at: (s) => {
      const u = (((s / length) % 1) + 1) % 1;
      path.getPointAt(u, point);
      path.getTangentAt(u, tangent);
      return { x: point.x, z: point.z, heading: Math.atan2(tangent.x, tangent.z) };
    },
  };
}

/** 제자리에 서 있는 사람 (가게 앞에서 기다리는 사람 등) */
export function standRoute(x, z, heading) {
  return { length: 0, at: () => ({ x, z, heading }) };
}

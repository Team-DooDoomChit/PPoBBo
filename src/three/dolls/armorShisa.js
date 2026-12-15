import * as THREE from 'three';
import { hulaMesh, mergeAll, standardBody, standardHead } from './hulaBase.js';
import { SHISA_MAT, buildBrows, buildFace, buildMane } from './hulaShisa.js';
import { armorBody, KNIGHT_BODY } from './armorDolls.js';

/**
 * 갑옷 시사 (갑옷씨 시리즈): 인어섬 시사와 같은 머리·얼굴·눈썹·갈기에 연두색 갑옷 모자와 갑옷을 입힌 인형.
 * - 머리: 얼굴·턱은 인어섬 시사와 같고 윗머리만 높고 둥글다 (모자가 눌려 보이지 않게).
 * - 갑옷 모자: 머리에 쓰는 둥근 모자. 가장자리는 눈썹 바로 위에서 머리를 빙 둘러 수평이다.
 *   아래쪽에 한 겹 더 덧댄 띠가 둘러 있고, 띠 위 가장자리는 옆에서 낮고 앞으로 올수록 높아져 가운데가 뾰족하게 솟는다.
 *   띠 앞 가운데에 세로 줄. 얼굴 옆은 덮지 않는다.
 * - 갈기: 인어섬 시사와 같은 양옆 3개 중 맨 위 하나는 모자에 가려 아래 2개만 보인다.
 * - 갑옷: 갑옷씨와 같은 갑옷(가슴판·두 겹 어깨 덮개·허리띠·허리 갑옷·팔)을 시사 몸 크기에 맞췄다. 손·발은 몸 색.
 *
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 몸 색은 인형 데이터의 color(fur), 갑옷 색은 sub다. 같은 재질의 부품은 처음 한 번만 합쳐 모든 인형이 공유한다.
 */

// 머리: 볼 아래(얼굴·턱)는 인어섬 시사와 같고, 갑옷 모자를 쓴 윗머리는 높고 둥글게 (모자가 눌려 보이지 않게)
const { head: HEAD } = standardHead({ topScale: 1.15, topPower: 2.1 });
const BODY_DEPTH = 0.75;

const MAT = {
  trim: new THREE.MeshStandardMaterial({ color: 0xa9b078, roughness: 0.9 }), // 허리띠·이음매 (조금 진한 연두)
  line: new THREE.MeshStandardMaterial({ color: 0x3d3a2c, roughness: 0.7 }), // 모자 앞 가운데 세로 줄
};

// ---------- 갑옷 모자 ----------

// 가장자리 높이(머리 높이 비율): 눈썹 위 끝(약 0.62) 바로 위에서 빙 둘러 수평. 머리에서 띄운 만큼 도톰해 보인다
// band: 모자 아래쪽에 덧댄 띠 (위 가장자리 = bandTop, 모자보다 bandLift만큼 더 도톰하다)
const BROW_TOP_T = (standardHead().mapper.py(190) - HEAD.bottom) / HEAD.height; // 눈썹 위 끝(표준 얼굴 190px)의 머리 높이 비율
const CAP = { edge: BROW_TOP_T + 0.016, lift: 0.003, bandLift: 0.0062, rings: 22, segments: 96 };

/** 띠 위 가장자리 높이: 뒤·옆은 낮고 앞으로 올수록 높아지며, 앞 가운데는 뾰족하게 솟는다 */
export function bandTop(a) {
  const front = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); // 정면에서 벌어진 각도 (0 ~ π)
  const rise = Math.max(0, Math.cos(front)) ** 1.4; // 앞으로 올수록 높게
  const peak = Math.max(0, 1 - front / 0.22) ** 1.6; // 가운데 뾰족한 끝
  return CAP.edge + (1 - CAP.edge) * (0.18 + 0.4 * rise + 0.15 * peak);
}

/**
 * 머리를 따라 덮는 껍질. 아래 가장자리는 머리 속에서 말려 나와 두께가 보인다.
 * @param {(a: number) => number} topAt 각도별 위 끝 높이 (모자는 정수리, 띠는 bandTop)
 * @param {number} lift 머리에서 띄우는 거리
 */
function shellGeometry(topAt, lift) {
  const rows = CAP.rings + 2;
  const positions = [];
  const index = [];
  for (let j = 0; j <= CAP.segments; j++) {
    const a = Math.PI + (j / CAP.segments) * Math.PI * 2; // 이음매는 뒤쪽에
    const top = topAt(a);
    for (let r = 0; r < rows; r++) {
      let t;
      let l;
      if (r === 0) [t, l] = [CAP.edge + 0.02, -0.0006];
      else if (r === 1) [t, l] = [CAP.edge - 0.004, lift * 0.45];
      else if (r === rows - 1 && top < 0.99) [t, l] = [top + 0.006, lift * 0.3]; // 띠 위 가장자리는 모자 쪽으로 말려 들어간다
      else [t, l] = [CAP.edge + ((top - CAP.edge) * (r - 2)) / (CAP.rings - 1), lift];
      const { point } = HEAD.ringPoint(HEAD.at(t), a, l);
      positions.push(point.x, point.y, point.z);
    }
  }
  for (let j = 0; j < CAP.segments; j++) {
    for (let r = 0; r < rows - 1; r++) {
      const p = j * rows + r;
      const q = (j + 1) * rows + r;
      index.push(p, q, p + 1, q, q + 1, p + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 바깥을 향하게 (정수리 근처 법선이 위를 향해야 한다)
  let up = 0;
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.computeVertexNormals();
  }
  return g;
}

/** 머리 표면 (t, 각도) 점들을 잇는 관 */
const surfaceTube = (points, radius, lift, closed = false) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(([t, a]) => HEAD.ringPoint(HEAD.at(t), a, lift).point), closed),
    points.length * 2,
    radius,
    6,
    closed,
  );

function buildCap() {
  // 덧댄 띠 위 가장자리를 따라 도톰하게 말린 줄 (한 바퀴)
  const n = 96;
  const bandRim = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [bandTop(a) - 0.004, a];
  });
  // 띠 앞 가운데 세로 줄: 띠 아래쪽에서 뾰족한 끝 조금 아래까지
  const line = Array.from({ length: 9 }, (_, i) => [CAP.edge + 0.05 + ((bandTop(0) - 0.05 - CAP.edge - 0.05) * i) / 8, 0]);
  return {
    shell: mergeAll([shellGeometry(() => 0.999, CAP.lift), shellGeometry(bandTop, CAP.bandLift)]),
    rim: surfaceTube(bandRim, 0.0019, CAP.bandLift - 0.0006, true), // 띠 경계를 진한 연두로 또렷하게
    line: surfaceTube(line, 0.0008, CAP.bandLift + 0.0002),
  };
}

// ---------- 갑옷 몸 (갑옷씨와 같은 갑옷을 시사 몸에 맞춘 치수) ----------

// 시사 몸: 머리 아래 끝 -0.012, 발바닥 -0.0685, 몸통 반폭 0.037. 다리는 표준 다리(몸 색)라 갑옷 다리는 없다
export const SHISA_BODY = {
  ...KNIGHT_BODY,
  torso: { y: -0.021, rx: 0.037, ry: 0.025, rz: 0.03 },
  belt: { bottom: -0.04, top: -0.033, r: 0.0345 },
  skirt: { top: -0.037, bottom: -0.0575, topR: 0.0355, bottomR: 0.0415, depth: 0.84 },
  shoulders: [
    { pos: [0.036, -0.012, 0], size: [0.019, 0.0105, 0.021], tilt: 0.38 },
    { pos: [0.0435, -0.021, 0], size: [0.015, 0.009, 0.018], tilt: 0.62 },
  ],
  arm: { from: [0.038, -0.018, 0], to: [0.047, -0.04, 0.004], thick: 0.0082 },
  elbow: { pos: [0.0445, -0.03, 0.006], size: [0.0062, 0.0062, 0.005] },
  hand: { pos: [0.047, -0.0435, 0.005], size: [0.0078, 0.0082, 0.0074] },
  leg: null,
};

function buildBody() {
  const [torso, ...legs] = standardBody(BODY_DEPTH);
  torso.dispose(); // 몸통은 가슴판이 대신한다
  const body = armorBody(SHISA_BODY);
  return {
    fur: mergeAll([HEAD.geometry(), ...legs, ...body.hands]),
    armor: mergeAll(body.armor),
    trim: body.trim,
  };
}

// ---------- 공유 지오메트리 ----------

let shared = null;
function sharedGeometry() {
  if (!shared) {
    const body = buildBody();
    const cap = buildCap();
    shared = {
      body,
      cap,
      trim: mergeAll([...body.trim, cap.rim]), // 허리띠·이음매 + 모자 띠 경계
      mane: buildMane(2, HEAD), // 맨 위 뭉치는 모자에 가려 아래 2개만
      brows: buildBrows(HEAD),
      face: buildFace(HEAD),
    };
  }
  return shared;
}

/**
 * @param {THREE.Group} group 인형 그룹
 * @param {object} doll 인형 데이터
 * @param {{ fur: THREE.Material, sub: THREE.Material }} materials fur = 몸 색, sub = 갑옷 색 (인형마다 만든 머티리얼)
 */
export function buildKnightShisa(group, doll, { fur, sub }) {
  const g = sharedGeometry();
  group.add(
    hulaMesh(g.body.fur, fur),
    hulaMesh(g.body.armor, sub),
    hulaMesh(g.cap.shell, sub),
    hulaMesh(g.trim, MAT.trim, false),
    hulaMesh(g.cap.line, MAT.line, false),
    hulaMesh(g.mane.fluff, SHISA_MAT.mane),
    hulaMesh(g.mane.grooves, SHISA_MAT.maneDeep, false),
    hulaMesh(g.brows, SHISA_MAT.brow, false),
    hulaMesh(g.face.ink, SHISA_MAT.ink, false),
    hulaMesh(g.face.white, SHISA_MAT.white, false),
    hulaMesh(g.face.blush, SHISA_MAT.blush, false),
  );
}

/** 테스트용 치수 */
export const SHISA_ARMOR = { HEAD, CAP };

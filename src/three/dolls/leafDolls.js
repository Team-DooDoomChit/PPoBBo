import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { faceFrom, hulaMesh, mergeAll, standardHead, STD_BODY } from './hulaBase.js';
import { blend, createSurface, ellipsoid, limbShape, revolve, smin, surfaceParts } from './softBody.js';

/**
 * 한잎이·두잎이 (인어 시리즈): 크고 동그란 회갈색 머리 위에 진한 갈색 잎(한잎이 1장, 두잎이 2장),
 * 볼에 빗금 세 줄, 눈·입은 없다. 머리는 우사기와 같은 호빵 모양을 조금 키웠고, 몸은 먼작귀 친구들과 같은 작은 몸에
 * 짧은 술 치마(아래 끝이 술처럼 갈라진다)와 작은 팔, 치마 아래로 짧은 두 발이 보인다. 머리가 커서 2등신쯤으로 보인다. (참고 그림에서 손을 잡고 있던 두 인형을 따로 떼어 각각 만든다)
 *
 * 몸 표면은 softBody로 만든다: 머리는 몸 위에 얹혀 목 이음매가 또렷하고, 팔은 몸에서 부드럽게 나온다.
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 몸 색은 인형 데이터의 color(fur), 잎 색은 sub다. 지오메트리는 처음 한 번만 만들어 모든 인형이 공유한다.
 */

const mat = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const MAT = {
  ink: mat(0x4a2e2a, 0.7), // 진한 갈색 선 (볼 빗금·술 줄)
  vein: mat(0xa88f86, 0.8), // 잎맥
};

// 머리: 우사기(먼작귀 친구들)와 같은 호빵 모양 머리를 1.12배 키운다 (턱 높이는 그대로)
const HEAD_SCALE = 1.12;
const STD = standardHead().head;
const HEAD = {
  bottom: STD.bottom,
  profile: STD.profile.map(([r, y]) => [r * HEAD_SCALE, STD.bottom + (y - STD.bottom) * HEAD_SCALE]),
  depth: STD.depth,
};
const HEAD_TOP = HEAD.profile.at(-1)[1];
/** 친구 얼굴 좌표(표준 머리 앞모습) → 이 머리 앞모습 */
const faceMap = (x, y) => [x * HEAD_SCALE, STD.bottom + (y - STD.bottom) * HEAD_SCALE];

// 몸: 먼작귀 친구들과 같은 작은 몸통 + 짧은 술 치마(조금만 퍼진다), 치마 아래로 짧은 두 발이 보인다
const BODY = {
  torso: { center: [0, STD_BODY.center, 0], radii: [STD_BODY.rx, STD_BODY.ry, STD_BODY.rx * 0.75] },
  skirt: [
    [0, -0.0545],
    [0.0345, -0.0545],
    [0.0392, -0.0522],
    [0.0402, -0.0478],
    [0.0388, -0.04],
    [0.0368, -0.031],
    [0.034, -0.022],
    [0, -0.018],
  ],
  depth: 0.8,
  bottom: -0.0545,
  feet: [-1, 1].map((s) => ({ center: [s * 0.0078, -0.0595, 0.003], radii: [0.0074, 0.009, 0.0088] })),
  fringe: { count: 16, top: -0.0445, depth: 0.0014, width: 0.0019 },
};

/** 술 홈: 치마 아래 끝에서 fringe.top까지, 둘레를 count개로 가르는 세로 홈 (거리 함수에 더하는 양) */
function fringeGroove(x, y, z) {
  const { count, top, depth, width } = BODY.fringe;
  if (y > top + 0.003 || y < BODY.bottom - 0.003) return 0;
  const a = Math.atan2(x, z / BODY.depth);
  const step = (Math.PI * 2) / count;
  const off = a - Math.round(a / step) * step;
  const s = Math.hypot(x, z) * off;
  const fade = Math.min(1, Math.max(0, (top - y) / 0.005));
  return depth * Math.exp(-((s / width) ** 2)) * fade;
}

function leafBodyShape() {
  const head = revolve(HEAD.profile, HEAD.depth);
  const torso = ellipsoid(BODY.torso.center, BODY.torso.radii);
  const skirt = revolve(BODY.skirt, BODY.depth);
  const feet = BODY.feet.map(({ center, radii }) => ellipsoid(center, radii));
  // 작은 팔: 머리와 몸 이음매 바로 아래에서 바깥 아래로
  const arms = [-1, 1].map((s) => limbShape([s * 0.024, -0.006, 0.006], [s * 0.05, -0.017, 0.011], 0.0074, 0.0082));
  const upper = blend([torso, ...arms], 0.004);
  const body = (x, y, z) => Math.min(smin(upper(x, y, z), skirt(x, y, z) + fringeGroove(x, y, z), 0.003), feet[0](x, y, z), feet[1](x, y, z));
  // 머리는 몸 위에 따로 얹는다 (목 이음매가 또렷하게)
  return { head, body, all: (x, y, z) => Math.min(head(x, y, z), body(x, y, z)) };
}

/** 잎 한 장 (지역 좌표: 잎자루 끝이 원점, 잎끝이 +Y, 얇은 축 = Z) + 잎맥 */
function leaf(length, width) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width, length * 0.2, width * 0.9, length * 0.75, 0, length);
  shape.bezierCurveTo(-width * 0.9, length * 0.75, -width, length * 0.2, 0, 0);
  const extruded = new THREE.ExtrudeGeometry(shape, { depth: 0.0014, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 2, curveSegments: 10 });
  extruded.translate(0, 0, -0.0007);
  const blade = mergeVertices(extruded); // 다른 부품과 합치려면 index가 있어야 한다
  extruded.dispose();
  // 가운데 잎맥 + 양쪽 곁맥 세 쌍 (앞면 위)
  const z = 0.0019;
  const veins = [new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, length * 0.05, z), new THREE.Vector3(0, length * 0.9, z)), 4, 0.0005, 4, false)];
  for (const k of [0.3, 0.5, 0.7]) {
    for (const s of [-1, 1]) {
      veins.push(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, length * k, z), new THREE.Vector3(s * width * 0.55, length * (k + 0.12), z)), 2, 0.00045, 4, false));
    }
  }
  return { blade, veins };
}

/** 잎을 정수리에 꽂는다: tilt = 옆으로 기울기, turn = 잎면이 보는 방향(앞에서 y축 회전) */
function placeLeaves(specs) {
  const blades = [];
  const veins = [];
  for (const { tilt, turn, length, width } of specs) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(Math.sin(tilt) * 0.004, HEAD_TOP + 0.006, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, turn, -tilt, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    const l = leaf(length, width);
    blades.push(l.blade.applyMatrix4(m));
    veins.push(...l.veins.map((g) => g.applyMatrix4(m)));
  }
  // 잎자루: 정수리에서 잎 밑동까지 짧은 줄기
  const stem = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, HEAD_TOP - 0.003, 0), new THREE.Vector3(0, HEAD_TOP + 0.0075, 0)), 2, 0.0016, 6, false);
  return { leaf: mergeAll([...blades, stem]), veins: mergeAll(veins) };
}

function buildBody() {
  const shape = leafBodyShape();
  const sdf = shape.all;
  const { rest } = surfaceParts([
    { sdf: shape.head, box: { min: [-0.075, -0.018, -0.058], max: [0.075, 0.1, 0.058], cell: 0.002 } },
    { sdf: shape.body, box: { min: [-0.062, -0.072, -0.045], max: [0.062, 0.01, 0.045], cell: 0.002 } },
  ], {});
  const surface = createSurface(sdf);
  const ink = [];
  // 볼 빗금: 먼작귀 친구들 볼 자리에 비스듬한 짧은 선 세 줄
  const head = surface.face(faceMap, HEAD_SCALE);
  const { px, pt } = faceFrom({ dx: 90, y: 334.5 });
  for (const s of [-1, 1]) {
    for (const dx of [-20, 0, 20]) {
      const cx = s * 176 + dx;
      ink.push(head.faceLine([pt(cx - 7, 392), pt(cx + 7, 360)], px(4.2), 0.0012));
    }
  }
  // 술 줄: 홈 가운데에 짧은 세로 선
  const { count, top } = BODY.fringe;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const pts = [BODY.bottom + 0.002, (BODY.bottom + top) / 2, top + 0.001].map((y) => surface.radial(y, a, 0.0005).point);
    ink.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.00055, 4, false));
  }
  return { fur: rest, ink: mergeAll(ink) };
}

// 잎: 한잎이는 가운데 한 장, 두잎이는 양쪽으로 벌어진 두 장
const LEAVES = {
  one: [{ tilt: 0.12, turn: 0.35, length: 0.034, width: 0.0145 }],
  two: [
    { tilt: 0.72, turn: 0.2, length: 0.031, width: 0.0132 },
    { tilt: -0.72, turn: -0.2, length: 0.031, width: 0.0132 },
  ],
};

let shared = null;
const leafCache = {};
function geometry(kind) {
  shared ??= buildBody();
  leafCache[kind] ??= placeLeaves(LEAVES[kind]);
  return { ...shared, ...leafCache[kind] };
}

function build(kind, group, { fur, sub }) {
  const g = geometry(kind);
  group.add(
    hulaMesh(g.fur, fur),
    hulaMesh(g.leaf, sub),
    hulaMesh(g.veins, MAT.vein, false),
    hulaMesh(g.ink, MAT.ink, false),
  );
}

/**
 * @param {THREE.Group} group 인형 그룹
 * @param {object} doll 인형 데이터
 * @param {{ fur: THREE.Material, sub: THREE.Material }} materials fur = 몸 색, sub = 잎 색 (인형마다 만든 머티리얼)
 */
export const buildLeafOne = (group, doll, materials) => build('one', group, materials);
export const buildLeafTwo = (group, doll, materials) => build('two', group, materials);

/** 테스트·충돌체 확인용 치수 */
export const LEAF = { HEAD, HEAD_TOP, HEAD_SCALE, BODY, LEAVES, leafBodyShape };

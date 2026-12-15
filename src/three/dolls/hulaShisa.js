import * as THREE from 'three';
import {
  BASE, Z, buildCrown, buildSkirt, friendMouthAndBlush, hulaMesh, limb, mergeAll, placed, skirtFrom, skirtHips,
  standardBody, standardEyes, standardHead, STD_SKIRT,
} from './hulaBase.js';

/**
 * 인어섬 시사: 주황 갈기 + 꼬불꼬불 주황 눈썹, 머리 위 작은 뾰족 귀, 살구색 꽃 화관 + 풀 치마를 입은 크림색 시사.
 *
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 머리·몸·치마·화관은 다른 인어섬 인형과 같은 표준 체형·부품(hulaBase)을 쓴다.
 * 눈은 표준 눈, 입·볼은 인어섬 랏코와 똑같다 (friendMouthAndBlush). 눈썹·갈기·귀만 시사 모양이다.
 * 눈썹은 눈 바로 위에 붙은 통통한 덩어리 하나 (바깥·안쪽 두 혹 사이 위가 살짝 파이고, 안쪽 끝이 위로 뾰족하다).
 * 갈기는 머리 옆면(정면에서 90°)에만 한쪽에 3개씩 붙는다. 하나하나는 둥근 덩어리 + 위로 말려 올라간 끝 + 소용돌이 홈이다.
 *
 * 같은 재질의 부품은 처음 한 번만 합쳐 모든 인형이 공유한다. 몸 색(fur)만 인형마다 다르다.
 */

// 머리: 볼 아래(얼굴·턱)는 표준 머리와 같고 윗머리만 낮춘다 (사진처럼 이마가 좁게). 갑옷 시사도 이 머리를 쓴다
const { head: HEAD } = standardHead({ topScale: 0.85 });
export const SHISA_HEAD = HEAD;
const BODY_DEPTH = 0.75; // 몸통·치마 앞뒤 두께 / 좌우 폭 (다른 인어섬 인형과 같다)

const mat = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const SHISA_MAT = {
  mane: mat(0xf5a23f, 0.95), // 주황 갈기 (털)
  maneDeep: mat(0xe0812a, 0.95), // 갈기 소용돌이 홈
  brow: mat(0xe2914f, 0.8), // 주황빛 황갈색 눈썹
  ink: mat(0x141414, 0.5),
  white: mat(0xffffff, 0.3),
  blush: mat(0xd9a8b0),
  skirt: mat(0xbde3a1, 1), // 털실 (인어섬 시리즈 공통)
  skirtDeep: mat(0xa6d28b, 1),
  petal: mat(0xf7c6ae, 0.8), // 살구색 꽃
  pearl: mat(0xfbf3ea, 0.25, 0.05),
};

// ---------- 부품별 지오메트리 (한 번만 만든다) ----------

const SKIRT = skirtFrom({ ...STD_SKIRT, count: 26, width: 0.0038 });

// 귀: 머리 위 양쪽 모서리에서 바깥 위로 솟은 작고 끝이 둥근 뾰족 귀 (몸 색)
const EAR = { t: 0.88, angle: 1.12, height: 0.026, radius: 0.0105, flat: 0.55, lean: 1.5 };

function earGeometry() {
  const { height: h, radius: r } = EAR;
  const profile = [[0, 0], [r, 0], [r * 1.02, h * 0.2], [r * 0.88, h * 0.46], [r * 0.58, h * 0.74], [r * 0.22, h * 0.94], [0, h]];
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 16);
  g.scale(1, 1, EAR.flat); // 앞뒤로 납작하게
  return g;
}

function buildBody() {
  const parts = [
    HEAD.geometry(),
    skirtHips(BODY_DEPTH, SKIRT),
    ...standardBody(BODY_DEPTH),
    // 팔: 다른 인어섬 인형과 같은 자리, 몸 색
    ...[-1, 1].map((sx) => limb([sx * 0.024, -0.011, 0.006], [sx * 0.05, -0.025, 0.011], 0.0072, 0.008)),
  ];
  const y = HEAD.at(EAR.t);
  for (const sx of [-1, 1]) {
    const { point, normal } = HEAD.ringPoint(y, sx * EAR.angle, -0.004); // 밑동은 머리 속에 묻는다
    // 머리 표면에서 바깥으로 나가되 위쪽으로 더 세운다
    const dir = normal.clone().add(new THREE.Vector3(0, EAR.lean, 0)).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    parts.push(earGeometry().applyQuaternion(quat).translate(point.x, point.y, point.z));
  }
  return mergeAll(parts);
}

// 갈기: 머리 옆면(정면에서 90°)에 위·가운데·아래 3개씩. 위로 갈수록 조금 작다. 앞에서 보면 양옆으로 볼록 나온다.
const MANE = {
  angle: Math.PI / 2,
  lobes: [
    { t: 0.24, scale: 1 },
    { t: 0.48, scale: 1 },
    { t: 0.71, scale: 0.9 },
  ],
  size: [0.0165, 0.0128, 0.013], // 앞뒤 길이 · 높이 · 바깥으로 두께
  lift: 0.0022,
};

/**
 * 갈기 뭉치 하나 (지역 좌표: x = 머리 둘레 방향(앞쪽 +), y = 위, z = 머리 바깥).
 * 둥근 덩어리 + 위·앞으로 말려 올라간 작고 둥근 끝 + 바깥 면의 소용돌이 홈(진한 주황).
 */
function maneLobe() {
  const [a, b, c] = MANE.size;
  const fluff = [
    placed(BASE.sphere, { scale: [a, b, c] }),
    // 말려 올라간 끝: 덩어리 위쪽 앞(얼굴 쪽)으로 작은 덩어리 두 개를 이어 붙인다
    placed(BASE.sphere, { pos: [a * 0.45, b * 0.62, -c * 0.1], scale: [a * 0.5, b * 0.5, c * 0.62], rot: [0, 0, -0.5] }),
    placed(BASE.sphere, { pos: [a * 0.78, b * 0.98, -c * 0.25], scale: [a * 0.26, b * 0.3, c * 0.36], rot: [0, 0, -0.9] }),
  ];
  // 소용돌이 홈: 덩어리 바깥 면 위에 그린 나선
  const points = [];
  for (let i = 0; i <= 24; i++) {
    const k = i / 24;
    const ang = 0.6 + k * Math.PI * 1.7;
    const r = 0.72 * (1 - k * 0.7);
    const x = Math.cos(ang) * r * 0.85;
    const y = Math.sin(ang) * r * 0.85 - 0.08;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    points.push(new THREE.Vector3(x * a, y * b, z * c + 0.0002));
  }
  const groove = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 40, 0.0009, 5, false);
  return { fluff, groove };
}

/**
 * @param {number} [count] 아래부터 몇 개를 만들지 (갑옷 시사는 맨 위 뭉치가 투구에 가려 2개)
 * @param {object} [head] 붙일 머리 (갑옷 시사는 윗머리가 다른 머리). 높이는 인어섬 시사 머리 기준 그대로다
 */
export function buildMane(count = MANE.lobes.length, head = HEAD) {
  const fluff = [];
  const grooves = [];
  for (const sx of [-1, 1]) {
    for (const { t, scale } of MANE.lobes.slice(0, count)) {
      const { point, normal } = head.ringPoint(HEAD.at(t), sx * MANE.angle, MANE.lift);
      // 지역 좌표 → 머리 옆: z는 바깥(법선), y는 위, x는 둘레 방향 앞쪽 (양쪽 모두 작은 끝이 앞쪽 위로 말린다)
      const out = normal.clone().normalize();
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize();
      const along = new THREE.Vector3().crossVectors(up, out).multiplyScalar(-sx); // 양쪽 모두 +Z(얼굴 쪽)
      const basis = new THREE.Matrix4().makeBasis(along, up, out); // 오른쪽은 왼쪽의 거울상 (행렬식 < 0)
      const m = new THREE.Matrix4().makeTranslation(point.x, point.y, point.z).multiply(basis).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
      const lobe = maneLobe();
      for (const g of lobe.fluff) fluff.push(g.applyMatrix4(m));
      const groove = lobe.groove.applyMatrix4(m);
      if (basis.determinant() < 0) flipWinding(groove);
      grooves.push(groove);
      if (basis.determinant() < 0) fluff.slice(-lobe.fluff.length).forEach(flipWinding);
    }
  }
  return { fluff: mergeAll(fluff), grooves: mergeAll(grooves) };
}

/** 좌우를 뒤집어 붙인 부품의 삼각형 순서를 되돌린다 (뒤집으면 안팎이 바뀌므로) */
function flipWinding(g) {
  const idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  g.computeVertexNormals();
}

// 화관: 귀 사이 머리 위쪽에 (다른 인형보다 조금 높이 둘러 갈기와 겹치지 않게)
const CROWN = { t: 0.84, count: 12, petalOffset: 0.0062, petalSize: 0.0068, petalThickness: 0.0026, pearlSize: 0.0022, lift: 0.0035, pearlLift: 0.0026 };

// 눈썹: 표준 얼굴 좌표(눈 가운데 ±51px, 241.5px, 눈 위 끝 222px)에서 눈 바로 위에 붙은 통통한 덩어리 하나.
// 바깥 둥근 혹 + 안쪽 둥근 혹 (위 가운데가 살짝 파인 하트처럼), 안쪽 끝은 위로 뾰족, 아래는 눈 위 끝에 닿는 납작한 밑판.
const BROW = [
  // [가운데에서 가로 px, 높이 px, 가로 반지름, 세로 반지름, 기울기(안쪽이 위로, 라디안)]
  [66, 206, 16, 14, 0], // 바깥 혹
  [40, 205, 13, 13, 0], // 안쪽 혹
  [30, 198, 8, 5, 0.6], // 안쪽 끝: 위·안쪽으로 뾰족
  [54, 214.5, 24, 8, 0], // 밑판: 두 혹을 잇고 아래 끝이 눈 위 끝(222px)에 닿는다
];
const BROW_THICK = 0.0026; // 얼굴에서 솟은 두께

/** @param {object} [head] 붙일 머리 (얼굴 좌표는 표준 얼굴 그대로) */
export function buildBrows(head = HEAD) {
  const { px, pt } = standardHead().mapper;
  const parts = [];
  for (const sx of [-1, 1]) {
    for (const [dx, y, rx, ry, tilt] of BROW) {
      const [x, yy] = pt(sx * dx, y);
      const { point, normal } = head.point(x, yy, 0.0006);
      // 표면 방향에 맞춘 뒤, 얼굴 면 안에서 기울인다 (왼쪽 눈썹은 안쪽이 +x라 반대로)
      const quat = new THREE.Quaternion().setFromUnitVectors(Z, normal).multiply(new THREE.Quaternion().setFromAxisAngle(Z, -sx * tilt));
      parts.push(placed(BASE.sphere, { pos: point.toArray(), quat, scale: [px(rx), px(ry), BROW_THICK] }));
    }
  }
  return mergeAll(parts);
}

/** @param {object} [head] 붙일 머리 (얼굴 좌표는 표준 얼굴 그대로) */
export function buildFace(head = HEAD) {
  const { ink, blush } = friendMouthAndBlush({ head });
  const eyes = standardEyes([1, 1], head);
  return { ink: mergeAll([...ink, ...eyes.ink]), white: mergeAll(eyes.white), blush: mergeAll(blush) };
}

let shared = null;
function sharedGeometry() {
  if (!shared) {
    shared = {
      body: buildBody(),
      mane: buildMane(),
      skirt: buildSkirt({ depth: BODY_DEPTH }, SKIRT),
      crown: buildCrown(HEAD, CROWN),
      brows: buildBrows(),
      face: buildFace(),
    };
  }
  return shared;
}

/**
 * @param {THREE.Group} group 인형 그룹
 * @param {object} doll 인형 데이터
 * @param {{ fur: THREE.Material }} materials fur = 몸 색 (인형마다 만든 머티리얼)
 */
export function buildHulaShisa(group, doll, { fur }) {
  const g = sharedGeometry();
  group.add(
    hulaMesh(g.body, fur),
    hulaMesh(g.mane.fluff, SHISA_MAT.mane),
    hulaMesh(g.mane.grooves, SHISA_MAT.maneDeep, false),
    hulaMesh(g.skirt.front, SHISA_MAT.skirt),
    hulaMesh(g.skirt.back, SHISA_MAT.skirtDeep, false),
    hulaMesh(g.crown.petals, SHISA_MAT.petal),
    hulaMesh(g.crown.pearls, SHISA_MAT.pearl, false),
    hulaMesh(g.brows, SHISA_MAT.brow, false),
    hulaMesh(g.face.ink, SHISA_MAT.ink, false),
    hulaMesh(g.face.white, SHISA_MAT.white, false),
    hulaMesh(g.face.blush, SHISA_MAT.blush, false),
  );
}

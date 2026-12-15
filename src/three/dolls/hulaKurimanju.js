import * as THREE from 'three';
import {
  BASE, Z, buildCrown, buildSkirt, friendMouthAndBlush, hulaMesh, limb, mergeAll, placed, skirtFrom, skirtHips,
  standardBody, standardEyes, standardHead, STD_SKIRT,
} from './hulaBase.js';

/**
 * 인어섬 밤만쥬: 동그란 머리 위를 덮은 진한 밤색 뚜껑(밤만주 윗부분) + 양옆의 작고 둥근 귀, 꽃 화관 + 풀 치마를 입은 살구색 만주.
 *
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 몸·치마·화관은 다른 인어섬 인형과 같은 표준 부품(hulaBase)을 쓴다.
 * 머리는 표준 머리와 볼 아래(얼굴·턱)는 같고, 윗머리만 살짝 높고 둥글게 만든다 (standardHead({ topScale, topPower })).
 * 눈은 표준 눈보다 조금 작고, 입·볼은 인어섬 랏코와 같되 입을 눈 쪽으로 조금 올려 더 귀엽게 한다. 눈썹은 없다.
 * 밤색 뚜껑은 머리 표면을 따라 1.5mm 띄운 껍질이고, 아래 가장자리는 앞·뒤 가운데가 둥글게 내려오고 귀 쪽(옆)은 올라간다.
 *
 * 같은 재질의 부품은 처음 한 번만 합쳐 모든 인형이 공유한다. 몸 색(fur)만 인형마다 다르다.
 */

const { head: HEAD } = standardHead({ topScale: 1.07, topPower: 2.1 });
const BODY_DEPTH = 0.75;

const mat = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const MAT = {
  cap: mat(0x6f4831, 0.65), // 밤색 뚜껑 (살짝 윤기)
  ink: mat(0x141414, 0.5),
  white: mat(0xffffff, 0.3),
  blush: mat(0xd9a8b0),
  skirt: mat(0xbde3a1, 1), // 털실 (인어섬 시리즈 공통)
  skirtDeep: mat(0xa6d28b, 1),
  petal: mat(0xf6dfe8, 0.8), // 연분홍 꽃 (인어섬 치이카와와 같은 색)
  pearl: mat(0xfbfbfb, 0.25, 0.05),
};

// ---------- 부품별 지오메트리 (한 번만 만든다) ----------

const SKIRT = skirtFrom({ ...STD_SKIRT, count: 26, width: 0.0038 });

// 뚜껑 아래 가장자리 높이(머리 높이 비율): 앞·뒤 가운데가 가장 낮고(같은 둥근 곡선), 옆(귀 위)은 높다
const CAP = { front: 0.6, side: 0.8, thick: 0.0015, rings: 26, segments: 72 };
const capEdge = (a) => CAP.side - (CAP.side - CAP.front) * Math.abs(Math.cos(a)) ** 1.6;

/** 머리 표면을 따라가는 뚜껑 껍질. 아래 가장자리는 머리 속에서 시작해 둥글게 말려 나와 두께가 보인다 */
function buildCap() {
  const top = 0.999;
  const positions = [];
  const uvs = [];
  const index = [];
  const rows = CAP.rings + 2; // 0: 머리 속 가장자리, 1: 말린 가장자리, 2~: 껍질
  for (let j = 0; j <= CAP.segments; j++) {
    const a = Math.PI + (j / CAP.segments) * Math.PI * 2; // 이음매는 뒤쪽에
    const edge = capEdge(a);
    for (let r = 0; r < rows; r++) {
      let t;
      let lift;
      if (r === 0) [t, lift] = [edge + 0.004, -0.0008];
      else if (r === 1) [t, lift] = [edge - 0.004, CAP.thick * 0.55];
      else [t, lift] = [edge + ((top - edge) * (r - 2)) / (CAP.rings - 1), CAP.thick];
      const { point } = HEAD.ringPoint(HEAD.at(t), a, lift);
      positions.push(point.x, point.y, point.z);
      uvs.push(j / CAP.segments, r / (rows - 1));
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
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // 바깥을 향하지 않는 삼각형 순서면 뒤집는다 (정수리 근처 법선이 위를 향해야 한다)
  const n = g.attributes.normal;
  let up = 0;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.computeVertexNormals();
  }
  return g;
}

// 귀: 뚜껑 가장자리 바로 아래 머리 양옆에서 바깥 위로 살짝 솟은 작고 둥근 혹 (몸 색)
const EAR = { t: 0.68, angle: Math.PI / 2 - 0.05, size: [0.0092, 0.009, 0.0078], lean: 0.6 };

function buildBody() {
  const parts = [
    HEAD.geometry(),
    skirtHips(BODY_DEPTH, SKIRT),
    ...standardBody(BODY_DEPTH),
    ...[-1, 1].map((sx) => limb([sx * 0.024, -0.011, 0.006], [sx * 0.05, -0.025, 0.011], 0.0072, 0.008)),
  ];
  const y = HEAD.at(EAR.t);
  for (const sx of [-1, 1]) {
    const { point, normal } = HEAD.ringPoint(y, sx * EAR.angle, -0.0015); // 밑동은 머리 속에 묻는다
    const dir = normal.clone().add(new THREE.Vector3(0, EAR.lean, 0)).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(Z, dir);
    parts.push(placed(BASE.sphere, { pos: point.toArray(), quat, scale: EAR.size }));
  }
  return mergeAll(parts);
}

// 화관: 둥근 윗머리를 두르고, 옆에서는 뚜껑 가장자리(귀 위)에 걸친다 (뚜껑 두께만큼 더 띄운다)
const CROWN = { t: 0.8, count: 14, petalOffset: 0.0064, petalSize: 0.007, petalThickness: 0.0026, pearlSize: 0.0023, lift: 0.0048, pearlLift: 0.0026 };

// 눈: 표준 눈과 같은 자리·모양에서 크기만 조금 작게 (밤만쥬는 눈이 작은 편)
const EYE_SCALE = 0.85;

function buildFace() {
  const { ink, blush } = friendMouthAndBlush({ head: HEAD, mouthUp: 16 });
  const eyes = standardEyes([EYE_SCALE, EYE_SCALE], HEAD);
  return { ink: mergeAll([...ink, ...eyes.ink]), white: mergeAll(eyes.white), blush: mergeAll(blush) };
}

let shared = null;
function sharedGeometry() {
  if (!shared) {
    shared = {
      body: buildBody(),
      cap: buildCap(),
      skirt: buildSkirt({ depth: BODY_DEPTH }, SKIRT),
      crown: buildCrown(HEAD, CROWN),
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
export function buildHulaKurimanju(group, doll, { fur }) {
  const g = sharedGeometry();
  group.add(
    hulaMesh(g.body, fur),
    hulaMesh(g.cap, MAT.cap),
    hulaMesh(g.skirt.front, MAT.skirt),
    hulaMesh(g.skirt.back, MAT.skirtDeep, false),
    hulaMesh(g.crown.petals, MAT.petal),
    hulaMesh(g.crown.pearls, MAT.pearl, false),
    hulaMesh(g.face.ink, MAT.ink, false),
    hulaMesh(g.face.white, MAT.white, false),
    hulaMesh(g.face.blush, MAT.blush, false),
  );
}

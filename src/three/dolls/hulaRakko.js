import * as THREE from 'three';
import { BASE, Z, buildCrown, buildSkirt, faceFrom, hulaMesh, limb, mergeAll, placed, skirtFrom, skirtHips, standardBody, standardEyes, standardHead, STD_SKIRT } from './hulaBase.js';

/**
 * 인어섬 랏코: 흰 꽃 화관 + 풀 치마를 입은 크림색 랏코. 머리 양옆의 작고 둥근 검은 귀, 검은 팔·다리, 이마의 노란 X 자국.
 *
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 머리·몸·치마는 다른 인어섬 인형과 같은 표준 체형(hulaBase.standardHead/standardBody/STD_SKIRT)을 쓴다.
 * 얼굴은 참고 사진 앞모습(얼굴 가운데 351px, 눈 ±90px·334.5px)에서 잰 픽셀 좌표를 faceFrom으로 표준 얼굴에 옮겨,
 * 표정(눈썹·코·입·볼·X 자국)은 사진 그대로이고 얼굴 비율은 다른 인형과 같다. 눈은 호빵 시리즈와 같은 표준 눈이다.
 * 귀는 사진 앞·뒤·옆모습에서 잰 대로 머리 높이 53%의 옆면(살짝 뒤쪽)에 붙고, 양쪽이 똑같다.
 * 얼굴은 앞쪽에만 있고 뒤통수는 몸 색 그대로다.
 *
 * 같은 재질의 부품은 처음 한 번만 합쳐 모든 인형이 공유한다. 몸 색(fur)만 인형마다 다르다.
 */

const { head: HEAD } = standardHead();
const BODY_DEPTH = 0.75; // 몸통·치마 앞뒤 두께 / 좌우 폭 (다른 인어섬 인형과 같다)

const mat = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const MAT = {
  black: mat(0x1c1c1f, 0.55), // 귀·팔·다리 (살짝 윤이 나는 검은 천)
  ink: mat(0x141414, 0.5), // 수놓은 검은 선
  white: mat(0xffffff, 0.3),
  blush: mat(0xd9a8b0),
  scar: mat(0xead5a0, 0.95), // 이마의 노란 X
  skirt: mat(0xbde3a1, 1), // 털실 (인어섬 시리즈 공통)
  skirtDeep: mat(0xa6d28b, 1),
  petal: mat(0xf6f6f8, 0.6), // 흰 꽃
  pearl: mat(0xf2f2f4, 0.25, 0.15),
};

// ---------- 부품별 지오메트리 (한 번만 만든다) ----------

// 풀 치마: 몸 가운데 허리에서 다리 위까지 (인어섬 시리즈 표준 치수). 굵게 꼰 털실.
const SKIRT = skirtFrom({ ...STD_SKIRT, count: 26, width: 0.0038 });

function buildBody() {
  const [torso, ...legs] = standardBody(BODY_DEPTH);
  legs.forEach((g) => g.dispose());
  return mergeAll([
    HEAD.geometry(),
    skirtHips(BODY_DEPTH, SKIRT), // 치마 속 몸 아랫부분 (치마 속이 비어 보이지 않게)
    // 몸통: 다른 인어섬 인형과 같은 둥근 몸. 허리 위로 몸 윗부분이 보이고 그 아래가 치마다. (다리는 검은색이라 buildBlack에)
    torso,
  ]);
}

// 귀: 머리 높이 53%, 옆(살짝 뒤쪽)에서 머리 밖으로 약 7mm 튀어나온 둥근 혹. 옆에서 보면 앞뒤로 조금 긴 타원.
const EAR = { t: 0.53, angle: Math.PI / 2 + 0.1, out: 0.009, height: 0.0105, length: 0.012 };

/** 검은 귀 두 개 + 검은 팔 두 개 + 검은 다리 두 개 */
function buildBlack() {
  const parts = [];
  const y = HEAD.at(EAR.t);
  for (const sx of [-1, 1]) {
    const { point, normal } = HEAD.ringPoint(y, sx * EAR.angle, -0.002); // 밑동은 머리 속에 묻는다
    const quat = new THREE.Quaternion().setFromUnitVectors(Z, normal);
    parts.push(placed(BASE.sphere, { pos: point.toArray(), quat, scale: [EAR.length, EAR.height, EAR.out] }));
    // 팔: 목보다 살짝 아래 몸통 윗부분 어깨에서 아래·바깥으로 내린 짧고 둥근 팔 (다른 인어섬 인형과 같은 자리)
    parts.push(limb([sx * 0.024, -0.011, 0.006], [sx * 0.05, -0.025, 0.011], 0.0072, 0.008));
  }
  // 다리: 다른 인어섬 인형과 같은 짧은 두 다리 (치마 아래로 보인다)
  const [torso, ...legs] = standardBody(BODY_DEPTH);
  torso.dispose();
  parts.push(...legs);
  return mergeAll(parts);
}

// 흰 꽃 화관: 이마를 한 바퀴 두른 큰 꽃 14송이
const CROWN = { t: 0.78, count: 14, petalOffset: 0.0068, petalSize: 0.0074, petalThickness: 0.0026, pearlSize: 0.0024, lift: 0.0035, pearlLift: 0.0026 };

// 사진 좌표(얼굴 가운데 351px 기준 가로 px, 높이 px)를 표준 얼굴로 옮긴다
const { px, py, pt } = faceFrom({ dx: 90, y: 334.5 });

function buildFace() {
  const ink = [];
  const white = [];
  const blush = [];
  for (const sx of [-1, 1]) {
    const m = (dx) => sx * dx; // 오른쪽 요소는 좌우 대칭
    // 눈썹: 눈 안쪽 위의 짧고 굵은 사선 (바깥 위 → 안쪽 아래)
    ink.push(HEAD.faceLine([pt(m(66), 286), pt(m(58.5), 292), pt(m(51), 298)], px(4)));
    // 볼터치 (가운데 ±176px, y 376): 분홍 타원(45×36px) + "/" 빗금 4줄 (두 볼 모두 같은 방향)
    const cx = m(176);
    const [bx, by] = pt(cx, 376);
    blush.push(HEAD.faceDisc(bx, by, px(45), px(36), 0.0004));
    for (const dx of [-27, -9, 9, 27]) {
      ink.push(HEAD.faceLine([pt(cx + dx - 6, 390), pt(cx + dx + 6, 362)], px(4), 0.0019)); // 볼 원판 위로 올라오게
    }
  }
  // 코: 입 위의 둥근 역삼각형 (넓은 윗부분 + 좁은 아랫부분 두 타원)
  ink.push(HEAD.faceDisc(0, py(380), px(13), px(7), 0.0014));
  ink.push(HEAD.faceDisc(0, py(386), px(7), px(6), 0.0014));
  // 입: 코 아래 ω (양 끝이 위로 말린다) + 그 아래 작은 웃는 입
  const line = (list) => list.map(([dx, y]) => pt(dx, y));
  ink.push(HEAD.faceLine(line([[-34, 394], [-31, 403], [-23, 409], [-13, 409], [-5, 403], [0, 393], [5, 403], [13, 409], [23, 409], [31, 403], [34, 394]]), px(3.2)));
  ink.push(HEAD.faceLine(line([[-12, 429], [-6, 434], [0, 435.5], [6, 434], [12, 429]]), px(3)));
  // 눈: 호빵 시리즈와 똑같은 눈
  const eyes = standardEyes();
  ink.push(...eyes.ink);
  white.push(...eyes.white);
  return { ink: mergeAll(ink), white: mergeAll(white), blush: mergeAll(blush) };
}

/** 이마 왼쪽(사진 기준)의 노란 X 자국: 긴 "/" 획 + 짧은 "\" 획 */
function buildScar() {
  const line = (list, r) => HEAD.faceLine(list.map(([dx, y]) => pt(dx, y)), px(r), 0.0012);
  return mergeAll([
    line([[-178, 302], [-141, 262], [-104, 222]], 5.5),
    line([[-168, 235], [-145, 257.5], [-122, 280]], 5),
  ]);
}

let shared = null;
function sharedGeometry() {
  if (!shared) {
    shared = {
      body: buildBody(),
      black: buildBlack(),
      skirt: buildSkirt({ depth: BODY_DEPTH }, SKIRT),
      crown: buildCrown(HEAD, CROWN),
      scar: buildScar(),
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
export function buildHulaRakko(group, doll, { fur }) {
  const g = sharedGeometry();
  group.add(
    hulaMesh(g.body, fur),
    hulaMesh(g.black, MAT.black),
    hulaMesh(g.skirt.front, MAT.skirt),
    hulaMesh(g.skirt.back, MAT.skirtDeep, false),
    hulaMesh(g.crown.petals, MAT.petal),
    hulaMesh(g.crown.pearls, MAT.pearl, false),
    hulaMesh(g.scar, MAT.scar, false),
    hulaMesh(g.face.ink, MAT.ink, false),
    hulaMesh(g.face.white, MAT.white, false),
    hulaMesh(g.face.blush, MAT.blush, false),
  );
}

import * as THREE from 'three';
import { faceFrom, friendMouth, hulaMesh, mergeAll } from './hulaBase.js';
import { blend, createSurface, ellipsoid, limbShape, profileFrom, revolve, smin, surfaceParts } from './softBody.js';

/**
 * 인어 인형 두 종류 (인어 시리즈). 머리·몸·팔·귀·꼬리를 부드럽게 이어 붙인 표면 하나로 만든다 (softBody.js).
 *
 * - 큰 인어(세이렌): 크고 동글동글한 흰 머리, 정수리를 덮고 눈 사이로 둥글게 내려온 검은 무늬,
 *   검은 귀(위가 울퉁불퉁)에 빨간 꽃 자수, 큰 눈(검은 테두리 · 흰자 · 큰 눈동자 · 연보라 반짝이), 짧은 눈썹, 수염 세 줄씩,
 *   먼작귀 친구들과 같은 입. 옆으로 벌린 흰 지느러미 팔(끝에 발톱 줄), 분홍 띠, 비늘 무늬가 있는 둥근 주황 꼬리.
 *   다른 인형보다 훨씬 크다.
 * - 꼬마 인어: 동그란 흰 머리 위에 주황 무늬와 검은 더듬이 두 개, 점 눈, 이가 보이는 세로로 벌린 입,
 *   흰 목, 작은 지느러미 팔, 분홍 띠, 옆으로 말려 올라간 꼬리지느러미가 달린 주황 꼬리.
 *
 * 원점 = 몸통 중심, +Y = 위, +Z = 얼굴 정면 (DollFactory와 같다). 단위 m.
 * 흰 몸은 인형 데이터의 color(fur), 주황 꼬리·꽃 자수·머리 무늬는 sub다. 지오메트리는 처음 한 번만 만들어 모든 인형이 공유한다.
 */

const mat = (color, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const MAT = {
  black: mat(0x1d1b1f, 0.85), // 검은 무늬·귀
  ink: mat(0x151515, 0.5), // 눈 테두리·눈동자·수염·입
  white: mat(0xffffff, 0.35), // 눈 흰자·이
  shine: mat(0xdcd8f0, 0.35), // 눈동자 속 연보라 반짝이
  band: mat(0xf4c2c4, 0.9), // 꼬리 위 분홍 띠
  scale: mat(0x9a3a22, 0.8), // 꼬리 비늘 줄
};

const hypot2 = (x, y) => Math.sqrt(x * x + y * y);
const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 1차원 Catmull-Rom 보간: 같은 간격(step)으로 놓인 값 목록에서 u의 값 */
function curve1d(values, step, u) {
  const f = Math.min(values.length - 1.0001, Math.max(0, u / step));
  const i = Math.floor(f);
  const t = f - i;
  const p0 = values[Math.max(0, i - 1)];
  const p1 = values[i];
  const p2 = values[Math.min(values.length - 1, i + 1)];
  const p3 = values[Math.min(values.length - 1, i + 2)];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

/** 꼬리 비늘 줄: 높이 y에서 둘레를 따라 아래로 처진 호 count개 (skip: 그리지 않을 각도 범위) */
function scaleRows(surface, rows, { count, sag, radius, skip = () => false }) {
  const lines = [];
  rows.forEach((y, row) => {
    const phase = row % 2 ? Math.PI / count : 0;
    for (let c = 0; c < count; c++) {
      const a0 = phase + (c / count) * Math.PI * 2;
      const a1 = phase + ((c + 1) / count) * Math.PI * 2;
      if (skip((a0 + a1) / 2)) continue;
      const pts = Array.from({ length: 9 }, (_, i) => {
        const k = i / 8;
        return surface.radial(y - sag * Math.sin(k * Math.PI), a0 + (a1 - a0) * k, radius + 0.0002).point;
      });
      lines.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, radius, 5, false));
    }
  });
  return lines;
}

// ---------- 큰 인어 (세이렌) ----------

// 치수 (머리 반폭 0.08 기준, 인형 사진 비율): 둥근 꼬리 위 분홍 띠, 그 위로 짧은 흰 몸, 큰 머리가 몸 위에 얹힌다
const BIG = {
  head: { bottom: -0.007, top: 0.123, halfWidth: 0.08, depth: 0.86 },
  body: { depth: 0.86 },
  band: { bottom: -0.0316, top: -0.02 },
  bottom: -0.0966,
};
// 얼굴 좌표: 얼굴 사진(크게 자른 앞모습, 얼굴 가운데 357px · 머리 반폭 242px · 눈 높이 300px)에서 잰 px.
// 가로는 머리 반폭 비율 그대로, 세로는 눈 높이를 기준으로 이마를 줄여(KV) 눈이 올라가고 입이 눈에 가깝다
const FACE = { halfWidth: 242, eyeY: 300 };
const K = BIG.head.halfWidth / FACE.halfWidth; // 가로 1px → m (눈·입 크기도 이 비율)
const KV = 0.00025; // 세로 1px → m
const EYE_Y = 0.0585;
const sx = (dx) => dx * K;
const sy = (py) => EYE_Y - (py - FACE.eyeY) * KV;

// 머리: 동글동글, 가운데보다 조금 아래가 가장 넓다
const BIG_HEAD_PROFILE = profileFrom(BIG.head.bottom, BIG.head.top, (t) => {
  const widest = 0.44;
  const [r, p] = t >= widest ? [1 - widest, 2.15] : [widest, 2.3];
  return BIG.head.halfWidth * Math.max(0, 1 - Math.abs((t - widest) / r) ** p) ** (1 / p);
}, 64);

// 흰 몸: 띠에서 머리 아래까지 (위 끝은 머리 속)
const BIG_BODY_PROFILE = [
  [0, BIG.band.bottom - 0.004],
  [0.0585, BIG.band.bottom - 0.004],
  [0.06, -0.016],
  [0.0585, -0.004],
  [0.052, 0.01],
  [0.036, 0.02],
  [0, 0.024],
];

// 꼬리: 띠 아래 둥근 그릇 모양, 바닥은 조금 납작하다
const TAIL_WIDEST = -0.048;
const BIG_TAIL_PROFILE = profileFrom(BIG.bottom, BIG.band.top - 0.004, (t) => {
  const y = BIG.bottom + (BIG.band.top - 0.004 - BIG.bottom) * t;
  if (y >= TAIL_WIDEST) return 0.0605 - 0.0015 * smoothstep(TAIL_WIDEST, BIG.band.top, y);
  const k = (y - TAIL_WIDEST) / (BIG.bottom - TAIL_WIDEST);
  return 0.0605 * Math.max(0, 1 - k ** 2.6) ** (1 / 2.6);
}, 44);

// 귀: 위가 세 번 울퉁불퉁한 검은 귀 (바깥 위로 기운다). 지역 좌표: u = 바깥, v = 위
const EAR = { pos: [0.058, 0.109, -0.008], tilt: 0.5, radii: [0.022, 0.019, 0.0085] };
const EAR_BUMPS = [
  { at: [-0.0095, 0.0155], r: 0.012 },
  { at: [0.0075, 0.018], r: 0.012 },
  { at: [0.02, 0.0035], r: 0.0105 },
];
// 빨간 꽃 자수: 위가 세 번 둥근 구름 모양 (귀 아래쪽 앞면)
const FLOWER = {
  petals: [
    { at: [-0.008, 0.0045], r: 0.006 },
    { at: [0.001, 0.0072], r: 0.0062 },
    { at: [0.0098, 0.0015], r: 0.0056 },
  ],
  body: { at: [0.001, -0.004], r: [0.013, 0.0092] },
};

/** 귀 지역 좌표 (side: -1 = 왼쪽 귀, 1 = 오른쪽 귀) */
function earFrame(side) {
  const [ex, ey, ez] = EAR.pos;
  const c = Math.cos(EAR.tilt);
  const s = Math.sin(EAR.tilt);
  const toLocal = (x, y, z) => {
    const dx = (x - side * ex) * side;
    const dy = y - ey;
    return [dx * c - dy * s, dx * s + dy * c, z - ez];
  };
  return { toLocal };
}

function earShape(side) {
  const { toLocal } = earFrame(side);
  const [rx, ry, rz] = EAR.radii;
  const main = ellipsoid([0, 0, 0], [rx, ry, rz]);
  const bumps = EAR_BUMPS.map(({ at, r }) => ellipsoid([at[0], at[1], 0], [r, r, rz * 0.95]));
  const local = blend([main, ...bumps], 0.006);
  return (x, y, z) => local(...toLocal(x, y, z));
}
const EARS = [-1, 1].map(earShape);

/** 꽃 자수 영역 (음수 = 안): 귀 앞면만 (머리 표면은 제외) */
function flowerRegion(side) {
  const { toLocal } = earFrame(side);
  const ear = EARS[(side + 1) / 2];
  const { petals, body } = FLOWER;
  return (x, y, z) => {
    const [u, v, w] = toLocal(x, y, z);
    if (Math.abs(u) > 0.04 || Math.abs(v) > 0.04 || w < 0) return 1;
    let d = (hypot2((u - body.at[0]) / body.r[0], (v - body.at[1]) / body.r[1]) - 1) * body.r[1];
    for (const { at, r } of petals) d = smin(d, hypot2(u - at[0], v - at[1]) - r, 0.002);
    return Math.max(d, ear(x, y, z) - 0.0008);
  };
}

// 검은 무늬 아래 가장자리 (얼굴 사진 y px): 얼굴 가운데에서 바깥(u px)으로 20px 간격.
// 가운데는 눈 사이로 둥글게 내려오고(330px), 눈 위로 올라갔다가(200px) 옆으로 가며 다시 내려온다
const PATCH_EDGE = [330, 326, 312, 262, 222, 206, 200, 199, 201, 207, 218, 236, 262];
const PATCH_BACK = 310; // 뒤통수 가운데

function patchRegion(x, y, z) {
  if (y < 0.03) return 1;
  const a = Math.atan2(x, z / BIG.head.depth);
  const front = Math.cos(a);
  const edgePx = front >= 0 ? curve1d(PATCH_EDGE, 20, FACE.halfWidth * Math.abs(Math.sin(a))) : PATCH_EDGE.at(-1) + (PATCH_BACK - PATCH_EDGE.at(-1)) * -front;
  return sy(edgePx) - y;
}

/** 큰 인어 전체 모양 (거리 함수). 머리는 몸 위에 얹혀 이음매가 또렷하고, 팔·꼬리지느러미는 몸에서 부드럽게 나온다 */
function sirenShape() {
  const head = revolve(BIG_HEAD_PROFILE, BIG.head.depth);
  const body = revolve(BIG_BODY_PROFILE, BIG.body.depth);
  const tail = revolve(BIG_TAIL_PROFILE, 0.88);
  // 지느러미 팔: 머리 아래 몸 옆에서 바깥으로 조금 올려 벌린 납작한 팔 + 둥근 손
  const arms = [-1, 1].flatMap((s) => [
    limbShape([s * 0.046, -0.008, 0.006], [s * 0.097, 0.004, 0.011], 0.0135, 0.0105),
    ellipsoid([s * 0.087, 0.003, 0.012], [0.0145, 0.0152, 0.011]),
  ]);
  const fin = [
    limbShape([0.02, -0.078, -0.036], [0.045, -0.066, -0.062], 0.0105, 0.0075),
    ellipsoid([0.05, -0.056, -0.066], [0.011, 0.0085, 0.005], [0.2, -0.5, 0.7]),
    ellipsoid([0.058, -0.068, -0.064], [0.0105, 0.0075, 0.005], [0.2, -0.5, -0.3]),
  ];
  const torso = blend([body, ...arms], 0.008);
  const headWithEars = blend([head, ...EARS], 0.003);
  const bandMid = (BIG.band.bottom + BIG.band.top) / 2;
  const bandHalf = (BIG.band.top - BIG.band.bottom) / 2;
  const lower = (x, y, z) => {
    let d = smin(torso(x, y, z), tail(x, y, z), 0.003);
    d = smin(d, fin[0](x, y, z), 0.008);
    d = smin(d, smin(fin[1](x, y, z), fin[2](x, y, z), 0.004), 0.005);
    // 분홍 띠는 조금 도톰하게
    const m = 1 - smoothstep(bandHalf - 0.0025, bandHalf + 0.0015, Math.abs(y - bandMid));
    if (m > 0 && Math.hypot(x, z) < 0.075) d -= m * 0.0013;
    return d;
  };
  return { head: headWithEars, body: lower, all: (x, y, z) => Math.min(headWithEars(x, y, z), lower(x, y, z)) };
}

function makeSiren() {
  const shape = sirenShape();
  const sdf = shape.all;
  const parts = surfaceParts([
    { sdf: shape.head, box: { min: [-0.105, -0.016, -0.08], max: [0.105, 0.155, 0.08], cell: 0.003 } },
    { sdf: shape.body, box: { min: [-0.118, -0.104, -0.09], max: [0.118, 0.034, 0.075], cell: 0.003 } },
  ], {
    flower: (x, y, z) => Math.min(flowerRegion(-1)(x, y, z), flowerRegion(1)(x, y, z)),
    black: patchRegion,
    band: (x, y, z) => Math.max(Math.abs(y - (BIG.band.bottom + BIG.band.top) / 2) - (BIG.band.top - BIG.band.bottom) / 2, Math.hypot(x, z) - 0.075),
    tail: (x, y) => y - BIG.band.bottom,
  });

  const surface = createSurface(sdf);
  const ink = [];
  const white = [];
  const shine = [];
  const claws = [];
  // 눈: 검은 테두리 · 흰자 · 큰 눈동자 · 가운데 세로 연보라 반짝이
  for (const s of [-1, 1]) {
    const [x, y] = [sx(s * 110), EYE_Y];
    ink.push(surface.disc(x, y, sx(57), sx(45), 0.0004));
    white.push(surface.disc(x, y, sx(48), sx(36), 0.0009));
    // 눈동자는 조금 가운데(코 쪽)로 모인다
    const ix = x - s * sx(6);
    ink.push(surface.disc(ix, y, sx(40), sx(36.5), 0.0014));
    shine.push(surface.disc(ix, y, sx(13), sx(21), 0.0019, { rings: 3, segments: 20 }));
    // 짧은 눈썹 (눈 위, 안쪽 끝이 조금 높다)
    ink.push(surface.line([[sx(s * 132), sy(222)], [sx(s * 120), sy(218)], [sx(s * 106), sy(215)]], 0.0009));
    // 수염 두 줄 (눈에서 조금 떨어진 볼 아래, 바깥으로 조금 벌어진다)
    for (const [y0, y1] of [[392, 386], [408, 412]]) {
      ink.push(surface.line([[sx(s * 100), sy(y0)], [sx(s * 121), sy((y0 + y1) / 2)], [sx(s * 142), sy(y1)]], 0.00085));
    }
  }
  // 입: 먼작귀 친구들 입 그대로 (ω + 작은 미소 선). 친구 얼굴 좌표 → 세이렌 얼굴 (1.56배, ω 꼭대기를 눈 아래에 맞춘다)
  {
    const { pt } = faceFrom({ dx: 90, y: 334.5 });
    const [, refY] = pt(0, 393);
    const scale = 1.56;
    const top = sy(352);
    const head = surface.face((x, y) => [x * scale, top + (y - refY) * scale], scale);
    ink.push(...friendMouth({ head, smileUp: 9 }));
  }
  // 손끝 발톱 줄 세 개
  for (const s of [-1, 1]) {
    for (const [dy, len] of [[0.0085, 0.008], [0.002, 0.009], [-0.0045, 0.008]]) {
      const x0 = s * 0.086;
      claws.push(surface.line([[x0, 0.004 + dy], [x0 + s * len, 0.006 + dy + 0.0015]], 0.0008));
    }
  }
  const scales = scaleRows(surface, [-0.045, -0.061, -0.077], { count: 12, sag: 0.0065, radius: 0.0007, skip: (a) => Math.abs(a - 2.4) < 0.35 });

  return {
    fur: parts.rest,
    tail: mergeAll([parts.tail, parts.flower]),
    band: parts.band,
    black: parts.black,
    ink: mergeAll([...ink, ...claws]),
    white: mergeAll(white),
    shine: mergeAll(shine),
    scales: mergeAll(scales),
  };
}

// ---------- 꼬마 인어 ----------

const SMALL = {
  head: { center: [0, 0.0192, 0], radii: [0.032, 0.0272, 0.029] },
  band: { bottom: -0.0124, top: -0.0078 },
  bottom: -0.035,
};

const SMALL_NECK = [
  [0, -0.016],
  [0.0245, -0.016],
  [0.0248, -0.004],
  [0.0245, 0.006],
  [0.018, 0.014],
  [0, 0.016],
];
const SMALL_TAIL = profileFrom(SMALL.bottom, -0.006, (t) => {
  const y = SMALL.bottom + (-0.006 - SMALL.bottom) * t;
  if (y >= -0.02) return 0.0256 - 0.0008 * smoothstep(-0.02, -0.006, y);
  const k = (y + 0.02) / (SMALL.bottom + 0.02);
  return 0.0256 * Math.max(0, 1 - k ** 2.3) ** (1 / 2.3);
}, 20);

let SMALL_FIN = null; // 꼬리지느러미만의 거리 함수 (색 영역 나눌 때 쓴다)

function smallShape() {
  const head = ellipsoid(SMALL.head.center, SMALL.head.radii);
  const neck = revolve(SMALL_NECK, 0.95);
  const tail = revolve(SMALL_TAIL, 0.95);
  // 작은 지느러미 팔: 띠 바로 위에서 옆으로, 끝이 조금 올라간다
  const arms = [-1, 1].map((s) => ellipsoid([s * 0.0305, -0.0025, 0.004], [0.0098, 0.0068, 0.0036], [0, 0, s * 0.22]));
  // 꼬리: 꼬리 아래 왼쪽에서 옆으로 나가 위로 말려 올라가 갈라진 지느러미로 끝난다
  const fin = [
    limbShape([-0.01, -0.03, 0.0], [-0.032, -0.0225, 0.002], 0.009, 0.0075),
    limbShape([-0.029, -0.0235, 0.002], [-0.038, -0.0155, 0.003], 0.0066, 0.0056),
    ellipsoid([-0.0372, -0.0108, 0.003], [0.0066, 0.0043, 0.0034], [0, 0, 1.1]),
    ellipsoid([-0.0448, -0.0168, 0.003], [0.0062, 0.0041, 0.0034], [0, 0, 0.15]),
  ];
  SMALL_FIN = (x, y, z) => smin(smin(fin[0](x, y, z), fin[1](x, y, z), 0.004), smin(fin[2](x, y, z), fin[3](x, y, z), 0.002), 0.004);
  const withArms = blend([neck, ...arms], 0.004);
  const lower = (x, y, z) => {
    let d = smin(withArms(x, y, z), tail(x, y, z), 0.003);
    d = smin(d, smin(fin[0](x, y, z), fin[1](x, y, z), 0.004), 0.006);
    d = smin(d, smin(fin[2](x, y, z), fin[3](x, y, z), 0.002), 0.004);
    const m = smoothstep(SMALL.band.bottom - 0.0012, SMALL.band.bottom + 0.0012, y) * (1 - smoothstep(SMALL.band.top - 0.0012, SMALL.band.top + 0.0012, y));
    if (m > 0 && Math.hypot(x, z) < 0.03) d -= m * 0.0008;
    return d;
  };
  // 머리는 목 위에 따로 얹는다 (이음매가 또렷하게)
  return { head, body: lower, all: (x, y, z) => Math.min(head(x, y, z), lower(x, y, z)) };
}

/** 머리 위 주황 무늬: 앞에서 보면 아래가 둥근 네모, 정수리를 지나 뒤로 조금 넘어간다 */
function smallPatch(x, y, z) {
  const qx = Math.abs(x) - 0.0138 + 0.006;
  const qy = Math.abs(y - 0.045) - 0.017 + 0.006;
  const box = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.006;
  return Math.max(box, -(z + 0.014));
}

function makeSmallMermaid() {
  const shape = smallShape();
  const sdf = shape.all;
  const parts = surfaceParts([
    { sdf: shape.head, box: { min: [-0.036, -0.012, -0.034], max: [0.036, 0.05, 0.034], cell: 0.0015 } },
    { sdf: shape.body, box: { min: [-0.055, -0.04, -0.03], max: [0.045, 0.02, 0.03], cell: 0.0015 } },
  ], {
    patch: smallPatch,
    band: (x, y, z) => Math.max(Math.abs(y - (SMALL.band.bottom + SMALL.band.top) / 2) - (SMALL.band.top - SMALL.band.bottom) / 2, Math.hypot(x, z) - 0.03, 0.0012 - SMALL_FIN(x, y, z)),
    tail: (x, y, z) => Math.min(y - SMALL.band.bottom, SMALL_FIN(x, y, z) - 0.0008), // 띠 위로 올라온 꼬리지느러미도 주황
  });
  const surface = createSurface(sdf);
  const ink = [];
  // 점 눈 · 세로로 벌린 입
  for (const s of [-1, 1]) ink.push(surface.disc(s * 0.0065, 0.0246, 0.00105, 0.0012, 0.0003, { rings: 2, segments: 14 }));
  ink.push(surface.disc(0, 0.0153, 0.0032, 0.0046, 0.0003, { rings: 3, segments: 24 }));
  const white = [0.0184, 0.0123].map((y) => surface.disc(0, y, 0.0013, 0.00075, 0.0007, { rings: 2, segments: 14 }));
  // 지느러미 팔 끝 줄 세 개
  for (const s of [-1, 1]) {
    for (const dy of [0.0012, -0.0006, -0.0024]) ink.push(surface.line([[s * 0.0335, -0.0016 + dy], [s * 0.0385, -0.0006 + dy]], 0.00045));
  }
  // 머리 위 검은 더듬이 두 개 (바깥으로 살짝 휜다)
  const sprouts = [-1, 1].flatMap((s) => {
    const base = surface.front(s * 0.0028, 0.0455, -0.0008).point;
    const curve = new THREE.CatmullRomCurve3([base, base.clone().add(new THREE.Vector3(s * 0.0012, 0.0028, -0.0004)), base.clone().add(new THREE.Vector3(s * 0.0036, 0.0046, -0.0008))]);
    const tip = curve.getPoint(1);
    return [new THREE.TubeGeometry(curve, 10, 0.0008, 6, false), new THREE.SphereGeometry(0.0008, 8, 6).translate(tip.x, tip.y, tip.z)];
  });
  const scales = scaleRows(surface, [-0.0165, -0.0225, -0.0282], { count: 10, sag: 0.003, radius: 0.00042, skip: (a) => Math.abs(a + Math.PI / 2) < 0.55 });
  return {
    fur: parts.rest,
    tail: mergeAll([parts.tail, parts.patch]),
    band: parts.band,
    black: mergeAll(sprouts),
    ink: mergeAll(ink),
    white: mergeAll(white),
    scales: mergeAll(scales),
  };
}

// ---------- 공유 지오메트리 ----------

let siren = null;
let small = null;

/**
 * @param {THREE.Group} group 인형 그룹
 * @param {object} doll 인형 데이터
 * @param {{ fur: THREE.Material, sub: THREE.Material }} materials fur = 흰 몸, sub = 주황 꼬리 (인형마다 만든 머티리얼)
 */
export function buildBigMermaid(group, doll, { fur, sub }) {
  siren ??= makeSiren();
  const g = siren;
  group.add(
    hulaMesh(g.fur, fur),
    hulaMesh(g.tail, sub),
    hulaMesh(g.band, MAT.band),
    hulaMesh(g.black, MAT.black),
    hulaMesh(g.ink, MAT.ink, false),
    hulaMesh(g.white, MAT.white, false),
    hulaMesh(g.shine, MAT.shine, false),
    hulaMesh(g.scales, MAT.scale, false),
  );
}

export function buildSmallMermaid(group, doll, { fur, sub }) {
  small ??= makeSmallMermaid();
  const g = small;
  group.add(
    hulaMesh(g.fur, fur),
    hulaMesh(g.tail, sub),
    hulaMesh(g.band, MAT.band),
    hulaMesh(g.black, MAT.black),
    hulaMesh(g.ink, MAT.ink, false),
    hulaMesh(g.white, MAT.white, false),
    hulaMesh(g.scales, MAT.scale, false),
  );
}

/** 테스트·충돌체 확인용 치수 */
export const MERMAID = { BIG, SMALL, EYE_Y, sirenShape, smallShape, patchRegion };

import * as CANNON from 'cannon-es';
import { DOLL_SHAPE } from '../three/DollFactory.js';
import { GROUP } from './PhysicsWorld.js';

export const DOLL_MASK = GROUP.STATIC | GROUP.CHUTE_GUARD | GROUP.DOLL | GROUP.CLAW;
export const HELD_DOLL_MASK = GROUP.STATIC | GROUP.CHUTE_GUARD | GROUP.DOLL;

/**
 * 몸통·머리 구 { r: 반지름, y: 중심 높이 }. 기본은 DOLL_SHAPE.
 * 목도리 시리즈(#55)는 머리가 낮고 넓어서 따로 둔다. 몸통 구 중심을 바디 원점(무게 중심)에 둬야 인형이 넘어지지 않는다.
 * 훌라 햄스터(#49)는 머리가 넓고 낮아서 머리 구만 따로 맞춘다.
 * 훌라 고양이(#53)도 같은 이유로 머리 구만 따로 맞춘다.
 */
const DEFAULT_SPHERES = [
  { r: DOLL_SHAPE.bodyRadius, y: 0 },
  { r: DOLL_SHAPE.headRadius, y: DOLL_SHAPE.headOffsetY },
];
const SCARF_SPHERES = [
  { r: DOLL_SHAPE.bodyRadius, y: 0 }, // 몸통 + 머리 아래쪽 (머리 반폭 0.061)
  { r: 0.042, y: 0.042 }, // 머리 위쪽 (위쪽 끝 0.084)
];
const KNIGHT_SPHERES = [
  { r: DOLL_SHAPE.bodyRadius, y: 0 },
  { r: 0.046, y: 0.049 },
];
const BASE_SPHERES = {
  keychainBunny: SCARF_SPHERES,
  keychainCat: SCARF_SPHERES,
  keychainHamster: SCARF_SPHERES,
  keychainMomonga: SCARF_SPHERES,
  // 인어섬 시리즈(#80)는 호빵 시리즈와 같은 머리·몸이라 몸통·머리 구도 같다 (귀·털 뭉치·소품만 상자로 더한다)
  hulaHamster: SCARF_SPHERES, // 머리 위쪽 끝 0.084 = 귀 꼭대기
  hulaCat: [
    // 몸통: 다른 인형과 같은 크기의 구를 원점(무게 중심)에 둔다. 구 중심이 무게 중심보다 아래면 인형이 넘어진다.
    { r: DOLL_SHAPE.bodyRadius, y: 0 },
    { r: 0.046, y: 0.045 }, // 머리 (위쪽 끝 0.091 = 귀 끝, 앞뒤 두께 0.046)
  ],
  hulaBunny: SCARF_SPHERES,
  hulaMomonga: SCARF_SPHERES,
  hulaRakko: SCARF_SPHERES,
  hulaShisa: SCARF_SPHERES,
  hulaKurimanju: SCARF_SPHERES,
  // 갑옷씨 시리즈: 몸통 구(어깨 덮개 끝 ±0.063까지) + 투구 구 (투구 반폭 0.046, 위 끝 0.095 = 두건 위). 다리는 상자로 더한다
  knightPouch: KNIGHT_SPHERES,
  knightPlain: KNIGHT_SPHERES,
  knightCloth: KNIGHT_SPHERES,
  // 갑옷 시사: 얼굴·턱은 인어섬 시사와 같고 윗머리가 높은 머리 + 갑옷 모자 (위 끝 0.092)
  knightShisa: [
    { r: DOLL_SHAPE.bodyRadius, y: 0 },
    { r: 0.044, y: 0.048 },
  ],
  // 인어 시리즈
  // 세이렌: 다른 인형보다 훨씬 크다. 몸통 구 + 큰 머리 구 (머리 반폭 0.08, -0.007 ~ 0.123), 꼬리·팔·귀·볼은 상자로 더한다
  bigMermaid: [
    { r: DOLL_SHAPE.bodyRadius, y: 0 },
    { r: 0.068, y: 0.058 },
  ],
  // 아기 인어: 아주 작다 (가로 -0.051 ~ 0.04, 높이 -0.0355 ~ 0.05). 몸통 구(아래 끝 = 꼬리 바닥) + 머리 구
  smallMermaid: [
    { r: 0.0355, y: 0 },
    { r: 0.03, y: 0.0195 },
  ],
  // 한잎이·두잎이: 먼작귀 친구들과 같은 몸 + 1.12배 큰 호빵 머리 (반폭 0.068, 위 끝 0.092)
  leafOne: [
    { r: DOLL_SHAPE.bodyRadius, y: 0 },
    { r: 0.047, y: 0.045 },
  ],
  leafTwo: [
    { r: DOLL_SHAPE.bodyRadius, y: 0 },
    { r: 0.047, y: 0.045 },
  ],
};

/**
 * 몸통·머리 구 위로 크게 튀어나오는 부분(귀, 꼬리, 키링 체인, 손에 든 소품)에 붙이는 상자 충돌체.
 * half: 상자 반크기 [x, y, z], y: 중심 높이, x·z: 좌우·앞뒤 중심 (없으면 0, 인형 원점 기준).
 * 모델(DollFactory)의 치수와 맞춘다.
 */
const EXTRA_SHAPES = {
  bunny: [{ half: [0.038, 0.045, 0.012], y: 0.165 }], // 귀 0.12 ~ 0.21
  keychainBunny: [{ half: [0.028, 0.0283, 0.015], y: 0.1073 }], // 귀 0.079 ~ 0.1356 (좌우 끝 ±0.028)
  keychainCat: [{ half: [0.044, 0.008, 0.009], y: 0.083 }], // 귀 끝 0.075 ~ 0.091
  keychainMomonga: [
    { half: [0.085, 0.021, 0.0075], y: 0.017 }, // 바깥 아래로 기운 볼 옆 수염 판 (좌우 끝 ±0.085, 머리 밖 부분 -0.004 ~ 0.038, 앞뒤 ±0.0075)
    { half: [0.064, 0.0104, 0.008], y: 0.0943 }, // 귀 두 개 중 머리 위로 나온 부분 (0.084 ~ 0.1047)
    { half: [0.029, 0.0536, 0.0122], y: -0.006, z: -0.052 }, // 등의 타원 꼬리 (x ±0.029, y -0.06 ~ 0.048, z -0.064 ~ -0.04)
  ],
  hulaHamster: [{ half: [0.059, 0.022, 0.044], y: 0.028 }], // 머리 구보다 넓은 볼 쪽 (반폭 0.061)
  hulaCat: [{ half: [0.059, 0.022, 0.044], y: 0.028 }], // 머리 구보다 넓은 볼 쪽 (반폭 0.061)
  hulaBunny: [
    { half: [0.059, 0.022, 0.044], y: 0.028 }, // 머리 구보다 넓은 볼 쪽 (반폭 0.061)
    { half: [0.025, 0.023, 0.0143], y: 0.107 }, // 긴 귀 두 개 중 머리 위로 나온 부분 0.084 ~ 0.13 (좌우 끝 ±0.025)
    // 왼손 횃불 위쪽(불꽃 x -0.095 ~ -0.048, y 0.02 ~ 0.074): 몸통 구 밖으로 나온 부분이 옆 인형을 파고들지 않게
    { half: [0.024, 0.027, 0.012], x: -0.071, y: 0.047, z: 0.015 },
  ],
  hulaMomonga: [
    { half: [0.085, 0.021, 0.0075], y: 0.017 }, // 호빵 모몽가와 같은 볼 옆 수염 판 (좌우 끝 ±0.085, 머리 밖 부분 -0.004 ~ 0.038, 앞뒤 ±0.0075)
    { half: [0.054, 0.0056, 0.008], y: 0.0896, z: -0.004 }, // 둥근 귀 두 개 중 머리 위로 나온 부분 0.084 ~ 0.0951 (좌우 끝 ±0.054)
  ],
  hulaRakko: [{ half: [0.067, 0.022, 0.044], y: 0.028 }], // 머리 구보다 넓은 볼 쪽 + 옆의 검은 귀 (좌우 끝 ±0.067, 귀 0.024 ~ 0.047)
  hulaShisa: [
    { half: [0.059, 0.022, 0.044], y: 0.028 }, // 머리 구보다 넓은 볼 쪽 (반폭 0.061)
    { half: [0.077, 0.0355, 0.018], y: 0.0315 }, // 머리 양옆 갈기 3개씩 (좌우 끝 ±0.077, y -0.004 ~ 0.067, 앞뒤 ±0.017)
    { half: [0.045, 0.0055, 0.009], y: 0.0786, z: 0.012 }, // 머리 위로 솟은 뾰족 귀 끝 0.073 ~ 0.0841 (좌우 끝 ±0.045)
  ],
  hulaKurimanju: [
    { half: [0.059, 0.022, 0.044], y: 0.028 }, // 머리 구보다 넓은 볼 쪽 (반폭 0.061)
    { half: [0.034, 0.0045, 0.03], y: 0.0815 }, // 표준 머리보다 살짝 높고 둥근 윗머리 + 뚜껑·화관 (위 끝 0.086)
  ],
  // 갑옷씨 시리즈: 몸통 구 아래로 나온 긴 다리 (발바닥 -0.086, 좌우 ±0.027, 발끝 z 0.021)
  knightPouch: [
    { half: [0.027, 0.0105, 0.019], y: -0.0755, z: 0.002 },
    { half: [0.014, 0.016, 0.01], x: -0.039, y: -0.041, z: 0.031 }, // 왼쪽 허리 토끼 파우치 (몸통 구 밖으로 나온 부분)
  ],
  knightPlain: [{ half: [0.027, 0.0105, 0.019], y: -0.0755, z: 0.002 }],
  knightCloth: [{ half: [0.027, 0.0105, 0.019], y: -0.0755, z: 0.002 }],
  knightShisa: [
    { half: [0.061, 0.022, 0.045], y: 0.028 }, // 머리 구보다 넓은 볼 쪽 (반폭 0.061)
    { half: [0.077, 0.0235, 0.018], y: 0.0195 }, // 양옆 갈기 아래 2개 (맨 위는 모자에 가려 없다)
  ],
  bigMermaid: [
    { half: [0.06, 0.0165, 0.052], y: -0.08 }, // 몸통 구 아래로 나온 둥근 꼬리 바닥 (-0.0965)
    { half: [0.08, 0.036, 0.062], y: 0.052 }, // 머리 구보다 넓은 볼 쪽 (반폭 0.08)
    { half: [0.075, 0.009, 0.012], y: 0.13, z: -0.008 }, // 귀 두 개 중 머리 위로 나온 부분 (위 끝 0.139)
    { half: [0.102, 0.016, 0.014], y: 0.0, z: 0.009 }, // 옆으로 벌린 지느러미 팔 (좌우 끝 ±0.102)
  ],
  smallMermaid: [
    { half: [0.008, 0.0075, 0.005], x: -0.043, y: -0.0165, z: 0.003 }, // 옆으로 말려 올라간 꼬리지느러미 (x -0.051 ~ -0.035)
    { half: [0.0395, 0.0055, 0.006], y: -0.003, z: 0.004 }, // 작은 지느러미 팔 (좌우 끝 ±0.04)
  ],
  leafOne: [
    { half: [0.066, 0.025, 0.048], y: 0.03 }, // 머리 구보다 넓은 볼 쪽 (반폭 0.068)
    { half: [0.012, 0.019, 0.005], y: 0.114 }, // 정수리 잎 한 장 (0.095 ~ 0.133)
  ],
  leafTwo: [
    { half: [0.066, 0.025, 0.048], y: 0.03 },
    { half: [0.03, 0.0145, 0.006], y: 0.1075 }, // 양쪽으로 벌어진 잎 두 장 (0.093 ~ 0.122)
  ],
};

// 집게가 붙잡는 높이: 기본은 머리, 호빵 우사기는 귀 아래쪽, 호빵 하치와레·치이카와는 머리 위쪽
const GRAB_Y = { keychainBunny: 0.1, keychainCat: 0.058, keychainHamster: 0.058, keychainMomonga: 0.058, hulaHamster: 0.058, hulaCat: 0.058, hulaBunny: 0.058, hulaMomonga: 0.058, hulaRakko: 0.058, hulaShisa: 0.058, hulaKurimanju: 0.058, knightPouch: 0.06, knightPlain: 0.06, knightCloth: 0.06, knightShisa: 0.058, bigMermaid: 0.06, smallMermaid: 0.02, leafOne: 0.058, leafTwo: 0.058 };

/**
 * 인형 종류별 물리 치수.
 * @returns {{ top: number, grabY: number }} top: 충돌체 맨 위 높이, grabY: 집게가 붙잡는 높이
 */
export function dollProfile(type) {
  const spheres = BASE_SPHERES[type] ?? DEFAULT_SPHERES;
  const extras = EXTRA_SHAPES[type] ?? [];
  return {
    top: Math.max(...spheres.map((s) => s.y + s.r), ...extras.map((e) => e.y + e.half[1])),
    grabY: GRAB_Y[type] ?? DOLL_SHAPE.headOffsetY,
  };
}

/** 몸통 + 머리 구 두 개(+ 종류별 귀 상자)로 이루어진 인형 물리 바디 */
export function createDollBody(material, position, type) {
  const body = new CANNON.Body({
    mass: 0.12,
    material,
    position: new CANNON.Vec3(...position),
    linearDamping: 0.15,
    angularDamping: 0.5,
    collisionFilterGroup: GROUP.DOLL,
    collisionFilterMask: DOLL_MASK,
  });
  for (const { r, y } of BASE_SPHERES[type] ?? DEFAULT_SPHERES) {
    body.addShape(new CANNON.Sphere(r), new CANNON.Vec3(0, y, 0));
  }
  for (const { half, x = 0, y, z = 0 } of EXTRA_SHAPES[type] ?? []) {
    body.addShape(new CANNON.Box(new CANNON.Vec3(...half)), new CANNON.Vec3(x, y, z));
  }
  body.sleepSpeedLimit = 0.05;
  body.sleepTimeLimit = 0.4;
  return body;
}

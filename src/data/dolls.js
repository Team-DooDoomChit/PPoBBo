/**
 * 인형 카탈로그 (도감 전체 목록).
 * type: 3D 모델 형태 / rarity: 등장 확률과 집게 그립(무게감)에 영향
 */
export const RARITY = {
  common: { label: '일반', weight: 60, grip: 0.9, color: '#a99fd0' },
  rare: { label: '레어', weight: 30, grip: 0.72, color: '#3de0ff' },
  epic: { label: '에픽', weight: 10, grip: 0.5, color: '#ffd23f' },
};

export const DOLLS = [
  // 인어섬 시리즈 (기계 id 'bear'): 꽃 화관 + 풀 치마 인형 (#49, #53)
  { id: 'hamster-hula', name: '인어섬 치이카와', machineId: 'bear', type: 'hulaHamster', rarity: 'common', color: 0xfbfbfd, sub: 0xf3e0ee },
  { id: 'cat-hula', name: '인어섬 하치와레', machineId: 'bear', type: 'hulaCat', rarity: 'common', color: 0xfbfbfd, sub: 0x8fa3ea },
  { id: 'bunny-hula', name: '인어섬 우사기', machineId: 'bear', type: 'hulaBunny', rarity: 'common', color: 0xf5ebdf, sub: 0xeec3d2 }, // #59
  { id: 'momonga-hula', name: '인어섬 모몽가', machineId: 'bear', type: 'hulaMomonga', rarity: 'common', color: 0xfafafc, sub: 0xdde8f6 }, // #65
  { id: 'rakko-hula', name: '인어섬 랏코', machineId: 'bear', type: 'hulaRakko', rarity: 'common', color: 0xfcecd2, sub: 0x2a2a2e },
  { id: 'shisa-hula', name: '인어섬 시사', machineId: 'bear', type: 'hulaShisa', rarity: 'common', color: 0xfaf0cc, sub: 0xf5a23f },
  { id: 'kurimanju-hula', name: '인어섬 밤만쥬', machineId: 'bear', type: 'hulaKurimanju', rarity: 'common', color: 0xf6d3b7, sub: 0x6f4831 },

  // 갑옷씨 시리즈 (기계 id 'armor'): 투구를 쓴 작은 기사 인형. color = 갑옷, sub = 이음매·허리띠
  { id: 'knight-pouch', name: '파우치 갑옷씨', machineId: 'armor', type: 'knightPouch', rarity: 'common', color: 0xc9ccd3, sub: 0x9fa3ad },
  { id: 'knight-plain', name: '갈색 갑옷씨', machineId: 'armor', type: 'knightPlain', rarity: 'common', color: 0xb8aea8, sub: 0x938882 },
  { id: 'knight-cloth', name: '두건 갑옷씨', machineId: 'armor', type: 'knightCloth', rarity: 'common', color: 0xe3d77e, sub: 0xbfb25a },
  // 갑옷 시사: 인어섬 시사에 연두 갑옷. color = 몸, sub = 갑옷
  { id: 'shisa-armor', name: '갑옷 시사', machineId: 'armor', type: 'knightShisa', rarity: 'common', color: 0xfaf0cc, sub: 0xcfd59e },

  // 인어 시리즈 (기계 id 'mermaid'): 세이렌(레어, 다른 인형보다 훨씬 크다) · 아기 인어 · 한잎이 · 두잎이
  { id: 'mermaid-big', name: '세이렌', machineId: 'mermaid', type: 'bigMermaid', rarity: 'rare', color: 0xfbfbfc, sub: 0xc75a3c },
  { id: 'mermaid-small', name: '아기 인어', machineId: 'mermaid', type: 'smallMermaid', rarity: 'common', color: 0xfbfbfc, sub: 0xc75a3c },
  { id: 'leaf-one', name: '한잎이', machineId: 'mermaid', type: 'leafOne', rarity: 'common', color: 0x9a8787, sub: 0x5b3b36 },
  { id: 'leaf-two', name: '두잎이', machineId: 'mermaid', type: 'leafTwo', rarity: 'common', color: 0x9a8787, sub: 0x5b3b36 },

  // modelUrl에 public/models 의 .glb 경로를 넣으면 그 모델로 교체된다 (예: '/models/keychain-bunny.glb')
  { id: 'bunny-scarf', name: '호빵 우사기', machineId: 'bunny', type: 'keychainBunny', rarity: 'common', color: 0xf7e4d8, sub: 0xf3a9b8, modelUrl: null },
  { id: 'cat-scarf', name: '호빵 하치와레', machineId: 'bunny', type: 'keychainCat', rarity: 'common', color: 0xf7f8fc, sub: 0x8badea, modelUrl: null },
  { id: 'hamster-scarf', name: '호빵 치이카와', machineId: 'bunny', type: 'keychainHamster', rarity: 'common', color: 0xf8f8fb, sub: 0xe88ba0, modelUrl: null },
  { id: 'momonga-scarf', name: '호빵 모몽가', machineId: 'bunny', type: 'keychainMomonga', rarity: 'common', color: 0xfafafc, sub: 0xd5e4f5, modelUrl: null }, // #73
];

export const getDoll = (id) => DOLLS.find((d) => d.id === id);
export const getDollsByMachine = (machineId) => DOLLS.filter((d) => d.machineId === machineId);

/** 등급 가중치에 따라 기계의 인형 하나를 무작위로 고른다. */
export function pickRandomDoll(machineId, random = Math.random) {
  const pool = getDollsByMachine(machineId);
  const total = pool.reduce((sum, d) => sum + RARITY[d.rarity].weight, 0);
  let r = random() * total;
  for (const doll of pool) {
    r -= RARITY[doll.rarity].weight;
    if (r <= 0) return doll;
  }
  return pool[pool.length - 1];
}

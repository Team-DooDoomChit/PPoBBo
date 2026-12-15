import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MACHINES } from '../../src/data/machines.js';
import { DOLLS, getDollsByMachine, getDoll } from '../../src/data/dolls.js';

// 등급별 인형 수: 뽑힐 확률과 집기 난이도(grip)가 등급으로 정해진다
const rarityCount = (machineId) =>
  getDollsByMachine(machineId).reduce((acc, d) => ({ ...acc, [d.rarity]: (acc[d.rarity] ?? 0) + 1 }), {});

test('모든 기계의 가격이 100으로 같다', () => {
  for (const m of MACHINES) assert.equal(m.price, 100, m.id);
});

test('기계는 인어섬 시리즈·치이카와 겨울 시리즈·갑옷씨 시리즈 3대 (병아리 농장은 없앴다)', () => {
  assert.deepEqual(MACHINES.map((m) => m.id), ['bear', 'bunny', 'armor', 'mermaid']);
  assert.equal(DOLLS.filter((d) => !MACHINES.some((m) => m.id === d.machineId)).length, 0, '기계 없는 인형이 없다');
});

test('인어섬 시리즈는 인어섬 치이카와·하치와레·우사기·모몽가·랏코·시사·밤만쥬 7종, 모두 일반', () => {
  assert.equal(MACHINES.find((m) => m.id === 'bear').name, '인어섬 시리즈');
  assert.deepEqual(getDollsByMachine('bear').map((d) => d.id), ['hamster-hula', 'cat-hula', 'bunny-hula', 'momonga-hula', 'rakko-hula', 'shisa-hula', 'kurimanju-hula']);
  assert.deepEqual(rarityCount('bear'), { common: 7 });
});

test('치이카와 겨울 시리즈는 호빵 우사기(기본)·하치와레·치이카와·모몽가 4종, 모두 일반', () => {
  assert.equal(MACHINES.find((m) => m.id === 'bunny').name, '치이카와 겨울 시리즈');
  assert.deepEqual(getDollsByMachine('bunny').map((d) => d.id), ['bunny-scarf', 'cat-scarf', 'hamster-scarf', 'momonga-scarf']);
  assert.deepEqual(rarityCount('bunny'), { common: 4 });
});

test('갑옷씨 시리즈는 파우치·갈색·두건 갑옷씨와 갑옷 시사 4종, 모두 일반', () => {
  assert.equal(MACHINES.find((m) => m.id === 'armor').name, '갑옷씨 시리즈');
  assert.deepEqual(getDollsByMachine('armor').map((d) => d.id), ['knight-pouch', 'knight-plain', 'knight-cloth', 'shisa-armor']);
  assert.deepEqual(rarityCount('armor'), { common: 4 });
});

test('인어 시리즈는 세이렌(레어)·아기 인어·한잎이·두잎이 4종', () => {
  assert.equal(MACHINES.find((m) => m.id === 'mermaid').name, '인어 시리즈');
  assert.deepEqual(getDollsByMachine('mermaid').map((d) => d.id), ['mermaid-big', 'mermaid-small', 'leaf-one', 'leaf-two']);
  assert.deepEqual(rarityCount('mermaid'), { rare: 1, common: 3 });
});

test('기계는 왼쪽부터 선택 화면 순서대로 겹치지 않게 한 줄로 서 있다', () => {
  const xs = MACHINES.map((m) => m.position[0]);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] > 1.0 + 0.1, `${MACHINES[i - 1].id}·${MACHINES[i].id} 사이 ${(xs[i] - xs[i - 1]).toFixed(2)}m (기계 폭 1m)`);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { ClawGame } from '../../src/physics/ClawGame.js';
import { MACHINES } from '../../src/data/machines.js';
import { DOLLS } from '../../src/data/dolls.js';
import { MACHINE_SPEC, PLAY_FLOOR_Y } from '../../src/three/machineSpec.js';

const newGame = (id) => new ClawGame({ config: { id }, group: new THREE.Group(), setClawPosition() {}, setCableLength() {}, setProngOpen() {} });
const { innerHalf } = MACHINE_SPEC;

// 벽마다: 벽 쪽으로 미는 방향, 벽에 붙인 위치
const WALLS = [
  { name: '뒤', at: (d) => [0, d, -innerHalf + 0.09], push: [0, 0, -0.6] },
  { name: '앞', at: (d) => [-0.2, d, innerHalf - 0.09], push: [0, 0, 0.6] },
  { name: '왼쪽', at: (d) => [-innerHalf + 0.09, d, 0], push: [-0.6, 0, 0] },
  { name: '오른쪽', at: (d) => [innerHalf - 0.09, d, -0.2], push: [0.6, 0, 0] },
];

for (const { id } of MACHINES) {
  // 상자 부품이 가장 많은 인형으로 본다 (세이렌 등)
  const dollId = DOLLS.filter((d) => d.machineId === id).at(0)?.id;
  test(`${id}: 유리벽에 붙어 빙빙 도는 인형이 벽을 타고 올라가지 않는다 (#154)`, () => {
    for (const wall of WALLS) {
      const game = newGame(id);
      // 다른 인형은 치워 벽과 이 인형만 본다
      const [doll, ...rest] = game.dolls;
      for (const d of rest) d.body.collisionFilterGroup = 0;
      const { body } = doll;
      body.wakeUp();
      body.position.set(...wall.at(PLAY_FLOOR_Y + 0.2));
      body.velocity.set(...wall.push);
      // 벽에 닿은 채 세게 돌게 한다 (main #146 뒤에도 이 상태에서 천장까지 타고 올라갔다)
      body.angularVelocity.set(14, 9, -12);
      let highest = 0;
      for (let i = 0; i < 6 * 60; i++) {
        game.update(1 / 60);
        highest = Math.max(highest, body.position.y - PLAY_FLOOR_Y);
      }
      const y = body.position.y - PLAY_FLOOR_Y;
      assert.ok(highest < 0.3, `${dollId ?? doll.data.id} ${wall.name} 벽: 가장 높이 올라간 높이 ${highest.toFixed(2)}m`);
      assert.ok(y < 0.15, `${wall.name} 벽: 6초 뒤 높이 ${y.toFixed(2)}m`);
    }
  });
}

test('세이렌이 뒤쪽 벽에 붙어 돌아도 바닥으로 내려온다 (#154 재현)', () => {
  const game = newGame('mermaid');
  for (const d of game.dolls) d.body.collisionFilterGroup = 0;
  const big = game.dolls.find((d) => d.data.id === 'mermaid-big');
  big.body.collisionFilterGroup = 2; // GROUP.DOLL
  const { body } = big;
  body.wakeUp();
  // 여러 판 시뮬레이션에서 세이렌이 뒤쪽 벽을 타고 오르기 시작한 순간의 상태 (상자 벽일 때 0.8m까지 올라갔다)
  body.position.set(0.3479, PLAY_FLOOR_Y + 0.2055, -0.377);
  body.quaternion.set(0.065, -0.6091, 0.7803, -0.1261).normalize();
  body.velocity.set(0.6158, 1.3708, -0.7067);
  body.angularVelocity.set(-9.4703, 5.3375, -0.963);
  let highest = 0;
  for (let i = 0; i < 8 * 60; i++) {
    game.update(1 / 60);
    highest = Math.max(highest, body.position.y - PLAY_FLOOR_Y);
  }
  assert.ok(highest < 0.35, `가장 높이 ${highest.toFixed(2)}m`);
  assert.ok(body.position.y - PLAY_FLOOR_Y < 0.15, `8초 뒤 ${(body.position.y - PLAY_FLOOR_Y).toFixed(2)}m`);
});

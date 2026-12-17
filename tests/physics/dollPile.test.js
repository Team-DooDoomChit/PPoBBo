import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { ClawGame } from '../../src/physics/ClawGame.js';
import { isInChute } from '../../src/physics/MachineColliders.js';
import { MACHINES } from '../../src/data/machines.js';
import { MACHINE_SPEC, PLAY_FLOOR_Y } from '../../src/three/machineSpec.js';

const newGame = (id) => new ClawGame({ config: { id }, group: new THREE.Group(), setClawPosition() {}, setCableLength() {}, setProngOpen() {} });
const uprightRatio = (dolls) => {
  const upright = dolls.filter(({ body: { quaternion: q } }) => 1 - 2 * (q.x * q.x + q.z * q.z) > Math.cos(Math.PI / 6));
  return upright.length / dolls.length;
};

for (const { id } of MACHINES) {
  test(`${id}: 인형 30개가 쓰러져 쌓이고, 저절로 배출구에 들어가지 않는다`, () => {
    const game = newGame(id);
    for (let i = 0; i < 120; i++) game.update(1 / 60);
    assert.equal(game.dolls.length, 30);
    assert.ok(game.dolls.every((d) => !isInChute(d.body.position)));
    assert.ok(uprightRatio(game.dolls) < 0.7, `똑바로 선 비율 ${uprightRatio(game.dolls)}`);
  });
}

const { chute } = MACHINE_SPEC;
const chuteMidZ = (chute.minZ + chute.maxZ) / 2;

test('집게가 칸막이 바로 위로 내려오면 보이는 칸막이 끝에서 멈춘다', () => {
  const game = newGame('bear');
  for (const d of game.dolls) d.body.collisionFilterGroup = 0; // 인형 없이 칸막이만 본다
  game.claw.startRound();
  game.claw.x = chute.minX;
  game.claw.z = chuteMidZ;
  game.claw.drop();
  for (let i = 0; i < 600 && game.claw.state === 'descending'; i++) game.update(1 / 60);
  assert.equal(game.claw.state, 'grabbing');
  const height = game.claw.body.position.y - PLAY_FLOOR_Y;
  assert.ok(height < chute.wallHeight + 0.15, `칸막이 위 멈춘 높이 ${height}`);
});

test('보이는 칸막이보다 높이 날아온 인형도 배출구로 넘어가지 못한다', () => {
  const game = newGame('bear');
  const { body } = game.dolls[0];
  body.wakeUp();
  body.position.set(chute.minX - 0.12, PLAY_FLOOR_Y + chute.wallHeight + 0.09, chuteMidZ);
  body.velocity.set(1.5, 0, 0);
  for (let i = 0; i < 30; i++) game.update(1 / 60);
  assert.ok(body.position.x < chute.minX, `인형 x ${body.position.x}`);
});

test('여러 판 해도 인형이 집게에 밀려 끼어 위로 떠 있지 않는다 (#146)', () => {
  const random = Math.random;
  let seed = 9; // main(#146 전)에서는 2판째에 인형이 0.25m 넘게 떠 있던 순서
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  try {
    const game = newGame('bear');
    const dt = 1 / 30;
    for (let round = 0; round < 6; round++) {
      game.claw.startRound();
      game.claw.setMoveInput(Math.random() * 2 - 1, Math.random() * 2 - 1);
      for (let i = 0; i < 0.8 / dt; i++) game.update(dt);
      game.claw.setMoveInput(0, 0);
      game.claw.drop();
      for (let i = 0; i < 12 / dt && game.claw.state !== 'idle'; i++) game.update(dt);
      for (let i = 0; i < 2 / dt; i++) game.update(dt);
      const highest = Math.max(...game.dolls.map((d) => d.body.position.y - PLAY_FLOOR_Y));
      assert.ok(highest < 0.25, `${round + 1}판 뒤 가장 높은 인형 ${highest.toFixed(2)}m`);
    }
  } finally {
    Math.random = random;
  }
});

test('물리 진행: 프레임 시간과 상관없이 고정 간격으로 진행하고, 화면 물체는 두 스텝 사이를 보간한다 (#146)', () => {
  const game = newGame('bear');
  const doll = game.dolls[0];
  doll.body.wakeUp();
  doll.body.velocity.set(0, 0, 0.5);
  doll.body.collisionResponse = false; // 다른 인형에 막히지 않고 일정하게 움직이게
  game.physics.world.gravity.set(0, 0, 0);
  const z0 = doll.body.position.z;
  const alpha = game.physics.advance(1 / 240 + 1 / 120); // 한 스텝 반
  assert.ok(Math.abs(alpha - 0.5) < 1e-6, `남은 비율 ${alpha}`);
  const moved = doll.body.position.z - z0;
  assert.ok(Math.abs(moved - 0.5 / 120) < 1e-4, `물리는 한 스텝만 ${moved}`);
  assert.ok(Math.abs(doll.mesh.position.z - z0 - moved * 0.5) < 1e-4, '화면은 직전 스텝과 이번 스텝의 중간');
});

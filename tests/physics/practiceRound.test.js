import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { eventBus } from '../../src/core/EventBus.js';
import { useStorageBackend } from '../../src/logic/storage.js';
import { pity } from '../../src/logic/pity.js';
import { ClawGame } from '../../src/physics/ClawGame.js';
import { CLAW_STATE } from '../../src/physics/ClawController.js';
import { MACHINE_SPEC, PLAY_FLOOR_Y } from '../../src/three/machineSpec.js';

const newGame = (id) => new ClawGame({ config: { id }, group: new THREE.Group(), setClawPosition() {}, setCableLength() {}, setProngOpen() {} });
const { chute } = MACHINE_SPEC;

/** 인형 하나를 배출구 위에서 떨어뜨린다 */
function dropIntoChute(game) {
  const { body } = game.dolls[0];
  body.wakeUp();
  body.velocity.set(0, 0, 0);
  body.position.set((chute.minX + chute.maxX) / 2, PLAY_FLOOR_Y + 0.3, (chute.minZ + chute.maxZ) / 2);
  for (let i = 0; i < 90; i++) game.update(1 / 60);
}

let events;
let offs;
beforeEach(() => {
  useStorageBackend();
  pity.resetRounds();
  events = [];
  offs = ['doll:won', 'practice:won', 'claw:round-end', 'claw:state', 'pity:changed'].map((name) =>
    eventBus.on(name, (payload) => events.push([name, payload])),
  );
});
afterEach(() => offs.forEach((off) => off()));

test('연습 판: 시간 제한 없이 움직이고, 배출구에 들어간 인형은 practice:won (도감·천장 반영 없음)', () => {
  const game = newGame('bear');
  game.practice = true;
  assert.equal(game.claw.startRound({ time: Infinity }), true);
  for (let i = 0; i < 60 * 30; i++) game.claw.update(1 / 60); // 30초가 지나도 저절로 내려가지 않는다
  assert.equal(game.claw.state, CLAW_STATE.READY);
  assert.ok(events.some(([name, p]) => name === 'claw:state' && p.state === 'ready' && p.practice === true));

  game.claw.drop();
  dropIntoChute(game);
  assert.ok(events.some(([name]) => name === 'practice:won'));
  assert.ok(!events.some(([name]) => name === 'doll:won'));
});

test('연습 판이 끝나도 claw:round-end를 내지 않아 천장 실패로 세지 않는다', () => {
  const game = newGame('bear');
  game.practice = true;
  game.claw.startRound({ time: Infinity });
  game.claw.x = 0.3; // 배출구에서 먼 곳
  game.claw.drop();
  for (let i = 0; i < 60 * 20 && game.claw.isPlaying; i++) game.update(1 / 60);
  assert.equal(game.claw.state, CLAW_STATE.IDLE);
  assert.ok(!events.some(([name]) => name === 'claw:round-end'));
  assert.equal(pity.get('bear').failures, 0);
});

test('연습을 그만두고 나서 늦게 떨어진 연습 판 인형도 도감에 넣지 않는다', () => {
  const game = newGame('bear');
  game.practice = true;
  game.claw.startRound({ time: Infinity });
  game.claw.drop();
  for (let i = 0; i < 10; i++) game.update(1 / 60); // 내리는 중
  game.practice = false;
  dropIntoChute(game);
  assert.ok(!events.some(([name]) => name === 'doll:won'));
  assert.ok(events.some(([name]) => name === 'practice:won'));
});

test('cancelRound: 내리기 전에만 판을 그만두고, 다음 진짜 판은 평소처럼 센다', () => {
  const game = newGame('bear');
  game.practice = true;
  game.claw.startRound({ time: Infinity });
  assert.equal(game.cancelRound(), true);
  assert.equal(game.claw.state, CLAW_STATE.IDLE);
  assert.equal(game.cancelRound(), false, '이미 대기 중');
  game.practice = false;

  events.length = 0;
  game.claw.startRound();
  const ready = events.find(([name, p]) => name === 'claw:state' && p.state === 'ready');
  assert.equal(ready[1].practice, undefined, '진짜 판에는 practice가 붙지 않는다');
  game.claw.drop();
  assert.equal(game.cancelRound(), false, '내리기 시작하면 그만둘 수 없다');
  for (let i = 0; i < 60 * 20 && game.claw.isPlaying; i++) game.update(1 / 60);
  assert.ok(events.some(([name]) => name === 'claw:round-end'));
});

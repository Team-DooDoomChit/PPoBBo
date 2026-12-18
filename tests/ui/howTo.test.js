import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_CONTROLS, KEY_CONTROLS } from '../../src/ui/modals/HowToModal.js';

test('조작 방법: 손짓·키보드 모두 이동·내리기·코인·시점을 알려 준다', () => {
  for (const list of [MOTION_CONTROLS.map((r) => r.at(-1)), KEY_CONTROLS.map((r) => r.at(-1))]) {
    const text = list.join(' ');
    for (const word of ['이동', '내리기', '코인', '시점']) assert.match(text, new RegExp(word));
  }
});

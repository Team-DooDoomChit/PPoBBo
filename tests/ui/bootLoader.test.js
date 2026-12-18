import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBootLoader, nextFrame } from '../../src/ui/bootLoader.js';

/** #boot 화면 흉내: 진행 막대·문구·속성·클래스만 */
function fakeBoot() {
  const fill = { style: {} };
  const sound = { hidden: true };
  const text = { textContent: '' };
  const attrs = {};
  const classes = new Set();
  const listeners = {};
  const root = {
    removed: false,
    querySelector: (sel) => ({ '.boot-fill': fill, '.boot-text': text, '.boot-sound': sound })[sel] ?? null,
    setAttribute: (k, v) => (attrs[k] = v),
    classList: { add: (c) => classes.add(c) },
    addEventListener: (type, fn) => (listeners[type] = fn),
    remove() {
      this.removed = true;
    },
  };
  return { root, fill, text, sound, attrs, classes, listeners };
}

test('step: 진행 막대·문구·aria 값을 바꾼다', () => {
  const b = fakeBoot();
  const boot = createBootLoader(b.root);
  boot.step(0.25, '기계 들여놓는 중');
  assert.equal(b.fill.style.transform, 'scaleX(0.25)');
  assert.equal(b.text.textContent, '기계 들여놓는 중');
  assert.equal(b.attrs['aria-valuenow'], '25');
});

test('step: 진행률은 뒤로 가지 않고 0~1 밖으로 나가지 않는다, 문구가 없으면 그대로', () => {
  const b = fakeBoot();
  const boot = createBootLoader(b.root);
  boot.step(0.5, '반');
  boot.step(0.3);
  assert.equal(boot.progress, 0.5);
  assert.equal(b.text.textContent, '반');
  boot.step(3);
  assert.equal(boot.progress, 1);
});

test('done: 막대를 채우고 셔터 클래스를 붙인 뒤, 셔터 자체의 전환이 끝나야 지운다', () => {
  const b = fakeBoot();
  const boot = createBootLoader(b.root);
  boot.showSoundHint(true);
  boot.done();
  assert.equal(b.fill.style.transform, 'scaleX(1)');
  assert.ok(b.classes.has('boot-done'));
  assert.equal(b.attrs['aria-busy'], 'false');
  assert.equal(b.sound.hidden, true);
  b.listeners.transitionend({ target: b.text }); // 안쪽 글자의 전환 끝: 아직 지우지 않는다
  assert.ok(!b.root.removed);
  b.listeners.transitionend({ target: b.root });
  assert.ok(b.root.removed);
  boot.step(0.2, '늦게 온 단계');
  assert.notEqual(b.text.textContent, '늦게 온 단계'); // 끝난 뒤의 단계는 무시
});

test('fail: 안내 문구를 띄우고 이후 단계는 무시한다', () => {
  const b = fakeBoot();
  const boot = createBootLoader(b.root);
  boot.step(0.4, '조명 켜는 중');
  boot.fail();
  assert.ok(b.classes.has('boot-error'));
  assert.match(b.text.textContent, /새로고침/);
  boot.step(0.9, '다음 단계');
  boot.done();
  assert.ok(!b.classes.has('boot-done'));
  assert.equal(boot.progress, 0.4);
});

test('showSoundHint: 음악 안내를 보이고 숨긴다', () => {
  const b = fakeBoot();
  const boot = createBootLoader(b.root);
  boot.showSoundHint(true);
  assert.equal(b.sound.hidden, false);
  boot.showSoundHint(false);
  assert.equal(b.sound.hidden, true);
});

test('#boot가 없어도 오류 없이 지나간다', () => {
  const boot = createBootLoader(null);
  boot.step(0.5, 'x');
  boot.showSoundHint(true);
  boot.done();
  assert.equal(boot.progress, 1);
});

test('nextFrame: 프레임이 오지 않는 환경(숨은 탭 등)에서도 잠시 뒤 넘어간다', async () => {
  const started = Date.now();
  await nextFrame(20);
  assert.ok(Date.now() - started < 1000);
});

test('showPanel: 로딩이 끝나면 막대 자리에 로그인 안내를 넣고, null이면 막대로 돌아간다 (#37)', () => {
  const panel = { children: [], replaceChildren(...c) { this.children = c; } };
  const attrs = {};
  const classes = new Set();
  const root = {
    querySelector: (sel) => (sel === '.boot-panel' ? panel : null),
    setAttribute: (k, v) => (attrs[k] = v),
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    addEventListener() {},
    remove() {},
  };
  const boot = createBootLoader(root);
  const content = { tag: 'login' };
  assert.equal(boot.showPanel(content), true);
  assert.deepEqual(panel.children, [content]);
  assert.ok(classes.has('boot-login'));
  assert.equal(attrs.role, 'dialog');

  assert.equal(boot.showPanel(null), true);
  assert.deepEqual(panel.children, []);
  assert.ok(!classes.has('boot-login'));
  assert.equal(attrs.role, 'progressbar');

  boot.done();
  assert.equal(boot.showPanel(content), false, '셔터가 올라간 뒤에는 쓰지 않는다');
  assert.equal(createBootLoader(null).showPanel(content), false, '#boot가 없으면 false');
});

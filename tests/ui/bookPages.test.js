import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPages, spreadStart, PER_PAGE } from '../../src/ui/screens/bookPages.js';
import { DOLLS } from '../../src/data/dolls.js';

test('도감 책: 첫 쪽은 목차, 모든 인형이 한 번씩 기계(장) 순서대로 들어간다', () => {
  const pages = buildPages();
  assert.equal(pages[0].type, 'contents');
  const ids = pages.slice(1).flatMap((p) => p.dolls.map((d) => d.id));
  assert.equal(ids.length, DOLLS.length);
  assert.equal(new Set(ids).size, DOLLS.length);
  for (const p of pages.slice(1)) {
    assert.ok(p.dolls.length > 0 && p.dolls.length <= PER_PAGE);
    assert.ok(p.dolls.every((d) => d.machineId === p.machine.id), '한 쪽에는 한 기계의 인형만');
  }
});

test('도감 책: 한 쪽보다 많은 기계는 여러 쪽으로 나누고 몇 번째 쪽인지 표시', () => {
  const machines = [{ id: 'a' }, { id: 'b' }];
  const dolls = [...Array(8)].map((_, i) => ({ id: `a${i}`, machineId: 'a' })).concat([{ id: 'b0', machineId: 'b' }]);
  const pages = buildPages(dolls, machines, 6);
  assert.deepEqual(
    pages.map((p) => (p.type === 'contents' ? 'toc' : `${p.machine.id}${p.part + 1}/${p.parts}:${p.dolls.length}`)),
    ['toc', 'a1/2:6', 'a2/2:2', 'b1/1:1'],
  );
});

test('펼친 면 첫 쪽: 두 쪽씩이면 짝수 쪽부터, 범위를 벗어나지 않는다', () => {
  assert.equal(spreadStart(0, 2, 6), 0);
  assert.equal(spreadStart(3, 2, 6), 2);
  assert.equal(spreadStart(5, 2, 6), 4);
  assert.equal(spreadStart(9, 2, 6), 4);
  assert.equal(spreadStart(-2, 2, 6), 0);
  assert.equal(spreadStart(3, 1, 6), 3);
  assert.equal(spreadStart(0, 2, 0), 0);
});

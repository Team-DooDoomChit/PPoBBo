import { DOLLS } from '../../data/dolls.js';
import { MACHINES } from '../../data/machines.js';

/** 도감 책(CollectionScreen)의 쪽 나누기. DOM을 쓰지 않아 테스트에서 바로 확인한다. */

/** 한 쪽에 들어가는 인형 수 (3 × 2) */
export const PER_PAGE = 6;

/**
 * 도감 책의 쪽 목록: 첫 쪽은 목차, 그 뒤로 기계(장)마다 인형을 PER_PAGE개씩 나눈 쪽.
 * @returns {Array<{ type: 'contents' } | { type: 'dolls', machine, dolls, part, parts }>}
 */
export function buildPages(dolls = DOLLS, machines = MACHINES, perPage = PER_PAGE) {
  const pages = [{ type: 'contents' }];
  for (const machine of machines) {
    const list = dolls.filter((d) => d.machineId === machine.id);
    const parts = Math.ceil(list.length / perPage);
    for (let part = 0; part < parts; part++) {
      pages.push({ type: 'dolls', machine, dolls: list.slice(part * perPage, (part + 1) * perPage), part, parts });
    }
  }
  return pages;
}

/** 펼친 면의 첫 쪽 번호 (두 쪽씩 볼 때는 짝수 쪽부터) */
export const spreadStart = (page, perView, total) => {
  const clamped = Math.min(Math.max(page, 0), Math.max(total - 1, 0));
  return clamped - (clamped % perView);
};


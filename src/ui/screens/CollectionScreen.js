import { DOLLS, RARITY } from '../../data/dolls.js';
import { MACHINES, getMachine } from '../../data/machines.js';
import { getDollThumbnail, createDollViewer } from '../../three/DollPreview.js';
import { gameApi } from '../../integration/gameApi.js';
import { eventBus } from '../../core/EventBus.js';
import { h, formatGold } from '../dom.js';
import { toast } from '../toast.js';
import { isModalOpen } from '../modal.js';
import { failText } from '../failText.js';
import { buildPages, spreadStart } from './bookPages.js';

/** 이 너비 이상이면 두 쪽(펼친 면)씩, 좁으면 한 쪽씩 */
const SPREAD_QUERY = '(min-width: 760px)';

const chapterName = (machine) => machine.name.replace(/\s*시리즈$/, '');
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

const formatDate = (time) => new Date(time).toLocaleDateString('ko-KR');

/** 인형 도감: 쪽을 넘기는 책 + 360° 뷰어, 중복 인형 분해·조각 교환 (#91) */
export function CollectionScreen(ctx) {
  const { router } = ctx;
  // 책과 수집률을 같은 스냅샷으로 계산해, 중간에 다른 탭에서 바뀌어도 서로 어긋나지 않게 한다
  let collection = gameApi.getCollection();
  const rates = gameApi.getShardRates();
  const shardValue = h('span', {}, formatGold(gameApi.getShards()));
  const rateText = h('span');
  const rateFill = h('div');

  const pages = buildPages();
  const firstPageOf = new Map();
  pages.forEach((p, i) => p.type === 'dolls' && !firstPageOf.has(p.machine.id) && firstPageOf.set(p.machine.id, i));

  const spreadMedia = globalThis.matchMedia?.(SPREAD_QUERY);
  const perView = () => (spreadMedia?.matches ? 2 : 1);
  let start = 0; // 지금 펼친 면의 첫 쪽
  let turning = null; // 넘기는 중인 애니메이션

  const leftSlot = h('div', { class: 'book-page-slot left' });
  const rightSlot = h('div', { class: 'book-page-slot right' });
  const spread = h('div', { class: 'book-spread' }, leftSlot, rightSlot);
  const prevBtn = h('button', { class: 'book-nav-btn', onClick: () => turn(-1), 'aria-label': '앞쪽으로 넘기기' }, '◀');
  const nextBtn = h('button', { class: 'book-nav-btn', onClick: () => turn(1), 'aria-label': '뒤쪽으로 넘기기' }, '▶');
  const pageText = h('span', { class: 'book-page-text' });

  // 책 오른쪽 옆 색인 탭: 목차 + 기계(장)마다
  const indexTabs = [
    { id: 'contents', label: '목차', color: '#f48fb4', page: 0 },
    ...MACHINES.filter((m) => firstPageOf.has(m.id)).map((m) => ({ id: m.id, label: chapterName(m), color: hex(m.color ?? 0xf6c9d8), page: firstPageOf.get(m.id) })),
  ].map((t) =>
    h('button', { class: 'book-index-tab', style: { '--chapter': t.color }, 'data-id': t.id, title: t.label, onClick: () => goTo(t.page) }, t.label),
  );

  // ---------- 쪽 그리기 ----------

  function dollCard(doll) {
    const entry = collection[doll.id];
    return h(
      'button',
      {
        class: `doll-card ${entry ? 'owned' : 'locked'}`,
        title: entry ? doll.name : `조각 ${rates.exchange[doll.rarity]}개로 교환할 수 있어요`,
        onClick: () => (entry ? openViewer(doll) : openExchange(doll)),
      },
      h('img', { src: getDollThumbnail(doll), alt: entry ? doll.name : '미획득' }),
      h('div', { class: 'doll-card-name' }, entry ? doll.name : '???'),
      h('div', { class: `rarity rarity-${doll.rarity}` }, RARITY[doll.rarity].label),
      entry && h('div', { class: 'doll-count' }, `×${entry.count}`),
      !entry && h('div', { class: 'doll-cost' }, `🧩 ${formatGold(rates.exchange[doll.rarity])}`),
    );
  }

  const ownedCount = (list) => list.filter((d) => collection[d.id]).length;

  function contentsPage() {
    const rows = MACHINES.filter((m) => firstPageOf.has(m.id)).map((m) => {
      const list = DOLLS.filter((d) => d.machineId === m.id);
      const owned = ownedCount(list);
      return h(
        'button',
        { class: 'contents-row', style: { '--chapter': hex(m.color ?? 0xf6c9d8) }, onClick: () => goTo(firstPageOf.get(m.id)) },
        h('span', { class: 'contents-name' }, m.name),
        h('span', { class: 'contents-dots', 'aria-hidden': 'true' }),
        h('span', { class: 'contents-count' }, `${owned}/${list.length}`),
        h('span', { class: 'contents-page' }, `${firstPageOf.get(m.id) + 1}쪽`),
      );
    });
    return [
      h('div', { class: 'page-title' }, '📖 목차'),
      h('div', { class: 'contents-rate' }, rateText, h('div', { class: 'rate-bar' }, rateFill)),
      h('div', { class: 'contents-list' }, rows),
      h('p', { class: 'contents-hint' }, '◀ ▶ 버튼·방향키·밀기로 쪽을 넘겨요'),
    ];
  }

  function renderPage(index) {
    const page = pages[index];
    if (!page) return h('div', { class: 'book-page empty' });
    const body =
      page.type === 'contents'
        ? contentsPage()
        : [
            h(
              'div',
              { class: 'page-title', style: { '--chapter': hex(page.machine.color ?? 0xf6c9d8) } },
              h('span', { class: 'page-chapter' }, page.machine.name),
              page.parts > 1 && h('span', { class: 'page-part' }, `${page.part + 1}/${page.parts}`),
              h('span', { class: 'page-owned', title: '이 쪽에서 모은 인형' }, `🧸 ${ownedCount(page.dolls)}/${page.dolls.length}`),
            ),
            h('div', { class: 'page-grid' }, page.dolls.map(dollCard)),
          ];
    return h('div', { class: `book-page ${page.type}` }, body, h('div', { class: 'page-number' }, `${index + 1}`));
  }

  function renderRate() {
    const owned = ownedCount(DOLLS);
    const rate = DOLLS.length ? Math.round((owned / DOLLS.length) * 100) : 0;
    rateText.textContent = `${owned} / ${DOLLS.length} 수집 (${rate}%)`;
    rateFill.style.width = `${rate}%`;
  }

  function renderSpread() {
    renderRate();
    const n = perView();
    spread.classList.toggle('single', n === 1);
    leftSlot.replaceChildren(renderPage(start));
    rightSlot.replaceChildren(n === 2 ? renderPage(start + 1) : '');
    renderNav();
  }

  function renderNav() {
    const n = perView();
    const last = Math.min(start + n, pages.length);
    pageText.textContent = n === 2 && last - start === 2 ? `${start + 1}-${last} / ${pages.length}쪽` : `${start + 1} / ${pages.length}쪽`;
    prevBtn.disabled = start <= 0;
    nextBtn.disabled = start + n >= pages.length;
    const visible = pages.slice(start, start + n);
    for (const tab of indexTabs) {
      const id = tab.dataset.id;
      tab.classList.toggle('active', visible.some((p) => (id === 'contents' ? p.type === 'contents' : p.machine?.id === id)));
    }
  }

  // ---------- 쪽 넘기기 ----------

  const reduceMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function turn(dir) {
    goTo(start + dir * perView());
  }

  function goTo(page) {
    const n = perView();
    const next = spreadStart(page, n, pages.length);
    if (next === start || turning) return;
    const dir = next > start ? 1 : -1;
    const prev = start;
    start = next;
    if (reduceMotion() || typeof spread.animate !== 'function') return renderSpread();
    animateTurn(prev, dir, n);
  }

  /** 종이 한 장이 책등을 축으로 넘어가는 애니메이션. 뒤에는 새 쪽을 미리 깔아 둔다 */
  function animateTurn(prev, dir, n) {
    renderRate();
    const sheet = h('div', { class: `turn-sheet ${dir > 0 ? 'to-left' : 'to-right'} ${n === 1 ? 'single' : ''}` });
    const front = h('div', { class: 'turn-face front' });
    const back = h('div', { class: 'turn-face back' });
    sheet.append(front, back);

    let keyframes;
    if (n === 2) {
      if (dir > 0) {
        // 오른쪽 쪽이 왼쪽으로 넘어간다: 앞면 = 지금 오른쪽, 뒷면 = 새 왼쪽. 아래 오른쪽엔 새 오른쪽
        front.append(renderPage(prev + 1));
        back.append(renderPage(start));
        rightSlot.replaceChildren(renderPage(start + 1));
        keyframes = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }];
      } else {
        front.append(renderPage(prev));
        back.append(renderPage(start + 1));
        leftSlot.replaceChildren(renderPage(start));
        keyframes = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }];
      }
    } else if (dir > 0) {
      // 한 쪽씩: 지금 쪽이 왼쪽으로 젖혀지며 사라지고 아래의 새 쪽이 보인다
      front.append(renderPage(prev));
      leftSlot.replaceChildren(renderPage(start));
      keyframes = [{ transform: 'rotateY(0deg)', opacity: 1 }, { transform: 'rotateY(-95deg)', opacity: 0.6 }];
    } else {
      // 앞쪽으로: 새 쪽이 왼쪽에서 젖혀져 들어온다
      front.append(renderPage(start));
      keyframes = [{ transform: 'rotateY(-95deg)', opacity: 0.6 }, { transform: 'rotateY(0deg)', opacity: 1 }];
    }
    spread.append(sheet);
    renderNav();
    turning = sheet.animate(keyframes, { duration: n === 2 ? 620 : 380, easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)', fill: 'forwards' });
    const finish = () => {
      sheet.remove();
      turning = null;
      renderSpread();
    };
    turning.onfinish = finish;
    turning.oncancel = finish;
  }

  // 방향키·밀기로 넘기기 (뷰어·교환 창이 열려 있으면 그 창이 먼저)
  const onKey = (e) => {
    if (closePanel || isModalOpen() || e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight') turn(1);
    else if (e.key === 'ArrowLeft') turn(-1);
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  let swipeX = null;
  let swiped = false; // 밀어서 넘겼으면 뒤따르는 click(인형 카드 열기)을 막는다
  spread.addEventListener('pointerdown', (e) => {
    swipeX = e.clientX;
    swiped = false;
  });
  spread.addEventListener('pointerup', (e) => {
    if (swipeX === null) return;
    const dx = e.clientX - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 60) {
      swiped = true;
      turn(dx < 0 ? 1 : -1);
    }
  });
  spread.addEventListener(
    'click',
    (e) => {
      if (!swiped) return;
      swiped = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  // 화면 너비가 바뀌어 한 쪽 ↔ 두 쪽이 바뀌면 지금 쪽이 보이도록 다시 맞춘다
  const onMedia = () => {
    turning?.cancel();
    start = spreadStart(start, perView(), pages.length);
    renderSpread();
  };
  spreadMedia?.addEventListener?.('change', onMedia);

  let viewer = null;
  let closePanel = null; // 열려 있는 뷰어·교환 창 닫기
  let refreshPanel = null; // 도감·조각이 바뀌면 열려 있는 창 갱신

  function openViewer(doll) {
    const canvas = h('canvas', { class: 'viewer-canvas' });
    const autoBtn = h('button', { class: 'btn btn-ghost', onClick: toggleAuto }, '⏸ 자동 회전');
    let auto = true;
    function toggleAuto() {
      auto = !auto;
      viewer.setAutoRotate(auto);
      autoBtn.textContent = auto ? '⏸ 자동 회전' : '▶ 자동 회전';
    }
    // 중복 분해 (#91): 1개는 남긴다
    const countText = h('p');
    const dismantleBtn = h('button', { class: 'btn btn-ghost', onClick: dismantle });
    const dismantleHint = h('p', { class: 'hint' });
    function dismantle() {
      const result = gameApi.dismantleDoll(doll.id);
      if (result.ok) toast(`🔨 분해해서 조각 ${result.gained}개를 받았어요`, { type: 'good' });
      else toast(failText(result.reason), { type: 'warn' });
    }
    const render = () => {
      const entry = collection[doll.id];
      if (!entry) return close(); // 다른 탭에서 기록이 사라진 경우
      countText.textContent = `보유 ${entry.count}개 · 첫 획득 ${formatDate(entry.obtainedAt)}`;
      dismantleBtn.textContent = `🔨 1개 분해 (+🧩 ${rates.dismantle[doll.rarity]})`;
      dismantleBtn.disabled = entry.count <= 1;
      dismantleHint.textContent = entry.count <= 1 ? '같은 인형이 2개 이상이면 1개를 남기고 분해할 수 있어요' : '';
    };
    const close = () => {
      viewer?.dispose();
      viewer = null;
      overlay.remove();
      closePanel = refreshPanel = null;
    };
    const overlay = h(
      'div',
      { class: 'viewer-overlay', onClick: (e) => e.target === overlay && close() },
      h(
        'div',
        { class: 'viewer-panel' },
        h('button', { class: 'btn-close', onClick: close, 'aria-label': '닫기' }, '✕'),
        canvas,
        h('div', { class: 'viewer-info' },
          h('h3', {}, doll.name),
          h('div', { class: `rarity rarity-${doll.rarity}` }, RARITY[doll.rarity].label),
          countText,
          h('p', { class: 'hint' }, '드래그해서 360° 돌려보기 · 휠로 확대'),
          autoBtn,
          dismantleBtn,
          dismantleHint,
        ),
      ),
    );
    el.append(overlay);
    viewer = createDollViewer(canvas, doll);
    closePanel = close;
    refreshPanel = render;
    render();
  }

  /** 조각 교환 (#91): 미보유 인형을 조각으로 얻는다. 이름은 얻기 전까지 숨긴다 */
  function openExchange(doll) {
    const cost = rates.exchange[doll.rarity];
    const haveText = h('p');
    const exchangeBtn = h('button', { class: 'btn btn-primary', onClick: exchange }, `🧩 ${formatGold(cost)}개로 교환`);
    function exchange() {
      const result = gameApi.exchangeDoll(doll.id);
      if (!result.ok) return toast(failText(result.reason), { type: 'warn' });
      toast(`🎉 ${doll.name}을(를) 얻었어요!`, { type: 'good' });
      close();
      openViewer(doll);
    }
    const render = () => {
      const shards = gameApi.getShards();
      haveText.textContent = `가진 조각 ${formatGold(shards)}개 / 필요 ${formatGold(cost)}개`;
      exchangeBtn.disabled = shards < cost;
      if (collection[doll.id]) close(); // 다른 탭에서 얻은 경우
    };
    const close = () => {
      overlay.remove();
      closePanel = refreshPanel = null;
    };
    const overlay = h(
      'div',
      { class: 'viewer-overlay', onClick: (e) => e.target === overlay && close() },
      h(
        'div',
        { class: 'viewer-panel exchange-panel' },
        h('button', { class: 'btn-close', onClick: close, 'aria-label': '닫기' }, '✕'),
        h('img', { class: 'exchange-silhouette', src: getDollThumbnail(doll), alt: '미획득 인형' }),
        h('div', { class: 'viewer-info' },
          h('h3', {}, '???'),
          h('div', { class: `rarity rarity-${doll.rarity}` }, RARITY[doll.rarity].label),
          h('p', {}, `${getMachine(doll.machineId)?.name ?? ''} 인형`),
          haveText,
          exchangeBtn,
          h('p', { class: 'hint' }, '중복 인형을 분해하면 조각을 모을 수 있어요'),
        ),
      ),
    );
    el.append(overlay);
    closePanel = close;
    refreshPanel = render;
    render();
  }

  const offs = [
    eventBus.on('collection:changed', () => {
      collection = gameApi.getCollection();
      if (!turning) renderSpread();
      refreshPanel?.();
    }),
    eventBus.on('shards:changed', ({ shards }) => {
      shardValue.textContent = formatGold(shards);
      refreshPanel?.();
    }),
  ];

  const el = h(
    'div',
    { class: 'collection-overlay' },
    h(
      'div',
      { class: 'book-wrap' },
      h(
        'div',
        { class: 'collection-header' },
        h('h2', {}, '📖 인형 도감'),
        h('div', { class: 'shard-pill', title: '중복 인형을 분해해 모은 조각. 없는 인형과 교환할 수 있어요' }, '🧩 ', shardValue),
        h('button', { class: 'btn-close', onClick: () => router.back(), 'aria-label': '닫기' }, '✕'),
      ),
      h('div', { class: 'book' }, spread, h('div', { class: 'book-index' }, indexTabs)),
      h('div', { class: 'book-nav' }, prevBtn, pageText, nextBtn),
    ),
  );

  renderSpread();

  return {
    el,
    dispose() {
      offs.forEach((off) => off());
      document.removeEventListener('keydown', onKey);
      spreadMedia?.removeEventListener?.('change', onMedia);
      turning?.cancel();
      closePanel?.();
    },
  };
}

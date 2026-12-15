import { DOLLS, RARITY } from '../../data/dolls.js';
import { MACHINES, getMachine } from '../../data/machines.js';
import { getDollThumbnail, createDollViewer } from '../../three/DollPreview.js';
import { gameApi } from '../../integration/gameApi.js';
import { eventBus } from '../../core/EventBus.js';
import { h, formatGold } from '../dom.js';
import { toast } from '../toast.js';
import { failText } from '../failText.js';

const formatDate = (time) => new Date(time).toLocaleDateString('ko-KR');

/** 인형 도감: 보유/미보유 그리드 + 360° 뷰어, 중복 인형 분해·조각 교환 (#91) */
export function CollectionScreen(ctx) {
  const { router } = ctx;
  // 그리드와 수집률을 같은 스냅샷으로 계산해, 중간에 다른 탭에서 바뀌어도 서로 어긋나지 않게 한다
  let collection = gameApi.getCollection();
  let filter = 'all';
  const rateText = h('span');
  const rateFill = h('div');
  const rates = gameApi.getShardRates();
  const shardValue = h('span', {}, formatGold(gameApi.getShards()));

  const grid = h('div', { class: 'collection-grid' });
  const tabs = [{ id: 'all', name: '전체' }, ...MACHINES].map((m) =>
    h('button', { class: 'tab', onClick: () => setFilter(m.id), 'data-id': m.id }, m.name),
  );

  function setFilter(id) {
    filter = id;
    tabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.id === id));
    renderGrid();
  }

  function renderGrid() {
    const dolls = DOLLS.filter((d) => filter === 'all' || d.machineId === filter);
    // 선택한 탭(기계) 기준 수집률
    const owned = dolls.filter((d) => collection[d.id]).length;
    const rate = dolls.length ? Math.round((owned / dolls.length) * 100) : 0;
    rateText.textContent = `${owned} / ${dolls.length} 수집 (${rate}%)`;
    rateFill.style.width = `${rate}%`;
    grid.replaceChildren(
      ...dolls.map((doll) => {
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
      }),
    );
  }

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
      renderGrid();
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
      { class: 'collection-panel' },
      h(
        'div',
        { class: 'collection-header' },
        h('h2', {}, '📖 인형 도감'),
        h('div', { class: 'collection-rate' }, rateText, h('div', { class: 'rate-bar' }, rateFill)),
        h('div', { class: 'shard-pill', title: '중복 인형을 분해해 모은 조각. 없는 인형과 교환할 수 있어요' }, '🧩 ', shardValue),
        h('button', { class: 'btn-close', onClick: () => router.back(), 'aria-label': '닫기' }, '✕'),
      ),
      h('div', { class: 'tabs' }, tabs),
      grid,
    ),
  );

  setFilter('all');

  return {
    el,
    dispose() {
      offs.forEach((off) => off());
      closePanel?.();
    },
  };
}

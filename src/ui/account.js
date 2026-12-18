import { eventBus } from '../core/EventBus.js';
import { readGuestSummary } from '../logic/cloudSync.js';
import { h } from './dom.js';
import { openModal, setScreenBlocked } from './modal.js';
import { toast } from './toast.js';
import {
  signInFailText,
  syncStatusText,
  summaryLines,
  savedAtText,
  guestMovedText,
  signOutText,
  gateView,
  isSettledStatus,
} from './accountText.js';

// 저장된 로그인 확인이 오래 걸리면(SDK 로드 실패) 로그인 화면으로, 첫 기록 받기가 오래 걸리면 다시 시도 안내
const READY_TIMEOUT_MS = 8000;
const LOADING_TIMEOUT_MS = 10000;

/**
 * 구글 로그인 UI (#37). 로직은 auth(#38)가 맡고, 여기서는 화면·안내만 한다.
 *
 * 로그인 필수: 로그인하기 전에는 게임 위를 로그인 화면이 덮는다.
 * - 이 기기에 있던 기록(예전 게스트 기록)은 처음 로그인할 때 계정으로 옮겨진다 (auth:guest-moved 안내)
 * - 이 기기·계정 기록이 둘 다 있으면 로그인 화면에서 어느 쪽으로 이어 할지 고른다 (고르기 전에는 닫을 수 없음)
 * - 로그인 후 첫 기록 받기가 끝나면 화면이 걷히고 'auth:play-ready'를 낸다 (출석체크 창은 그 뒤에)
 * - 로그인 상태: HUD에 프로필 버튼(사진·첫 글자) + 동기화 점. 누르면 계정 창(상태·로그아웃)
 * - auth.enabled가 false면(Firebase 설정 없음: 로컬 개발·테스트) 로그인 화면 없이 지금처럼 게스트로 플레이
 */
export function setupAccount(hud, auth) {
  if (!auth?.enabled) return null;

  let user = auth.getUser();
  let status = auth.getSyncStatus();
  let authReady = auth.isReady();
  let settled = false; // 이번 로그인에서 첫 기록 받기가 끝났는지
  let pendingMerge = null; // auth:needs-merge payload
  let signingIn = false;
  let welcome = false; // 이번 접속에서 버튼으로 로그인했을 때만 환영 인사
  let choosing = false;
  let view = null;
  let loadingTimer = null;
  let loadingSlow = false; // 첫 기록 받기가 오래 걸림 → 다시 시도 버튼
  let gateError = null; // 로그인 실패 안내 (로딩 화면이 토스트를 덮으므로 로그인 화면 안에 보인다)
  const pendingToasts = []; // 로딩 화면이 떠 있는 동안 생긴 안내는 걷힌 뒤에 보인다

  const slot = h('div', { class: 'hud-account' });
  hud.actions.append(slot);

  // 로그인 화면은 두 곳에 그린다.
  // - 'boot': 첫 로딩 화면(#boot). 로딩이 끝나면 진행 막대 자리에 로그인 버튼·안내 (main.js가 untilPlayable로 넘겨줌)
  // - 'overlay': 그 뒤(로그아웃 등). 로딩 화면과 같은 모양의 셔터가 내려온다
  // - 'none': 아직 로딩 중 (아무것도 그리지 않는다)
  let host = 'none';
  let boot = null;
  const waiters = [];
  const gateSlot = h('div', { class: 'login-gate-slot' });
  const gate = h(
    'div',
    { class: 'login-gate', role: 'dialog', 'aria-modal': 'true', 'aria-label': '로그인' },
    h('img', { class: 'boot-logo', src: '/logo.webp', alt: 'PPoBBo', width: 640, height: 512, draggable: 'false' }),
    h('div', { class: 'boot-sub' }, '3D 인형뽑기 오락실'),
    gateSlot,
  );
  document.getElementById('ui').append(gate);

  /** 로그인 화면 내용 보이기 (null이면 걷기) */
  function present(content) {
    if (host === 'boot' && boot.showPanel(content)) return;
    if (host === 'boot') host = 'overlay'; // 로딩 화면이 없으면 셔터 화면으로
    if (host !== 'overlay') return;
    if (content) gateSlot.replaceChildren(content);
    gate.classList.toggle('open', Boolean(content));
  }

  // 로딩 화면에서 로그인이 끝나면 셔터 화면으로 넘기고 기다리던 main.js를 깨운다
  function releaseBoot() {
    if (host === 'boot') host = 'overlay';
    boot = null;
    while (waiters.length) waiters.shift()();
    if (pendingToasts.length) setTimeout(() => pendingToasts.splice(0).forEach((args) => toast(...args)), 700);
  }

  function notify(...args) {
    if (host === 'boot' || host === 'none') pendingToasts.push(args);
    else toast(...args);
  }

  // ---------- 상태 → 화면 ----------

  function update() {
    // 계정 기록을 실제로 받은 뒤에만 연다 (그 전에 열면 출석 등이 게스트 영역에 기록된다)
    if (user && !settled && isSettledStatus(status) && auth.isPulled()) settled = true;
    const next = gateView({ enabled: true, authReady, user, status, settled });

    clearTimeout(loadingTimer);
    if (next !== 'loading') loadingSlow = false;
    else if (!loadingSlow) {
      loadingTimer = setTimeout(() => {
        loadingSlow = true; // 화면을 걷지 않고 다시 시도 안내
        renderGate();
      }, LOADING_TIMEOUT_MS);
    }

    const changed = next !== view;
    const wasHidden = view === 'hidden';
    view = next;
    renderHud();
    if (changed || next === 'login') renderGate();
    setScreenBlocked(next !== 'hidden');
    if (next === 'hidden') releaseBoot();
    if (next === 'hidden' && changed && !wasHidden) eventBus.emit('auth:play-ready', { user: auth.getUser() });
  }

  // ---------- 로그인 화면 ----------

  async function signIn() {
    if (signingIn) return;
    signingIn = true;
    welcome = true;
    gateError = null;
    update();
    const result = await auth.signInWithGoogle();
    signingIn = false;
    if (!result.ok) {
      welcome = false;
      const { text, type } = signInFailText(result.reason);
      gateError = text;
    }
    update();
  }

  const panel = (...children) => h('div', { class: 'login-panel' }, ...children);
  const spinner = (text) => h('div', { class: 'login-wait' }, h('span', { class: 'login-spinner', 'aria-hidden': 'true' }), text);

  function renderGate() {
    if (view === 'hidden') return present(null);
    if (view === 'checking') return present(panel(spinner('로그인 확인 중…')));
    if (view === 'loading' && loadingSlow) {
      const retry = () => {
        loadingSlow = false;
        auth.retrySync();
        update();
        renderGate();
      };
      return present(
        panel(
          h('p', { class: 'login-lead' }, '계정 기록을 아직 받지 못했어요'),
          h('p', { class: 'login-sub' }, '인터넷 연결을 확인하고 다시 시도해 주세요'),
          h('button', { class: 'btn btn-primary btn-lg', onClick: retry }, '🔄 다시 시도'),
        ),
      );
    }
    if (view === 'loading') return present(panel(spinner('계정 기록 불러오는 중…')));
    if (view === 'merge') return present(panel(mergeChoice()));

    const guest = readGuestSummary();
    const button = h(
      'button',
      { class: 'btn btn-primary btn-lg login-google', disabled: signingIn, onClick: signIn },
      h('span', { class: 'g-mark', 'aria-hidden': 'true' }, 'G'),
      signingIn ? ' 로그인 중…' : ' Google로 로그인',
    );
    present(
      panel(
        h('p', { class: 'login-lead' }, '로그인하고 인형뽑기를 시작해요!'),
        h('p', { class: 'login-sub' }, '골드·도감·출석 기록이 계정에 저장돼서', h('br'), '어느 기기에서든 이어 할 수 있어요.'),
        button,
        gateError && h('p', { class: 'login-error', role: 'alert' }, gateError),
        guest &&
          h(
            'div',
            { class: 'login-guest' },
            h('strong', {}, '💻 이 기기에 있던 기록도 그대로 가져가요'),
            h('span', {}, summaryLines(guest).join(' · ')),
          ),
      ),
    );
    if (!signingIn) queueMicrotask(() => button.focus());
  }

  function mergeChoice() {
    const { guest, cloud } = pendingMerge ?? auth.getPendingMerge() ?? { guest: {}, cloud: {} };
    const card = (title, summary, extra) =>
      h(
        'div',
        { class: 'merge-card' },
        h('div', { class: 'merge-card-title' }, title),
        summaryLines(summary).map((line) => h('div', { class: 'merge-line' }, line)),
        extra && h('div', { class: 'merge-saved' }, extra),
      );
    const savedAt = savedAtText(cloud.savedAt);
    const upload = h(
      'button',
      { class: 'btn btn-primary merge-btn', disabled: choosing, onClick: () => choose('upload') },
      '💻 → ☁️ 이 기기 기록을 계정으로 옮기기',
      h('small', {}, '골드·출석은 이 기기 기록으로, 도감은 둘을 합쳐요'),
    );
    const useCloud = h(
      'button',
      { class: 'btn merge-btn', disabled: choosing, onClick: () => choose('use-cloud') },
      '☁️ 계정에 있던 기록으로 이어 하기',
      h('small', {}, '이 기기 기록은 지우지 않고 이 기기에 보관해요'),
    );
    // 되돌릴 수 없는 '옮기기'에 Enter가 바로 먹지 않도록 기본 포커스는 '계정 기록으로 이어 하기'
    queueMicrotask(() => useCloud.focus());
    return h(
      'div',
      { class: 'merge-choice' },
      h('p', { class: 'merge-lead' }, '이 기기에도, 계정에도 플레이 기록이 있어요.', h('br'), '어느 기록으로 이어 할까요?'),
      h('div', { class: 'merge-cards' }, card('💻 이 기기', guest), card('☁️ 계정', cloud, savedAt && `마지막 저장 ${savedAt}`)),
      upload,
      useCloud,
    );
  }

  async function choose(choice) {
    if (choosing) return;
    choosing = true;
    renderGate();
    const result = await auth.migrateGuestData(choice);
    choosing = false;
    if (!result.ok) {
      notify('기록을 고르지 못했어요. 다시 시도해 주세요', { type: 'warn' });
      renderGate();
      return;
    }
    pendingMerge = null;
    settled = true;
    status = auth.getSyncStatus();
    update();
    if (choice === 'use-cloud') notify('☁️ 계정에 있던 기록으로 이어 해요', { type: 'good', duration: 2600 });
  }

  // ---------- HUD 프로필 ----------

  function avatar(u, size = '') {
    const initial = (u.name || '?').trim().charAt(0).toUpperCase() || '?';
    const fallback = h('span', { class: 'avatar-initial' }, initial);
    if (!u.photoUrl) return h('span', { class: `avatar ${size}` }, fallback);
    // 사진을 못 불러오면 첫 글자로
    const img = h('img', { src: u.photoUrl, alt: '', referrerpolicy: 'no-referrer', onError: () => img.replaceWith(fallback) });
    return h('span', { class: `avatar ${size}` }, img);
  }

  function renderHud() {
    slot.replaceChildren();
    if (!user) return;
    const s = syncStatusText(status);
    slot.append(
      h(
        'button',
        {
          class: `side-tab hud-profile sync-${status}`,
          title: `${user.name || '내 계정'} · ${s.label}`,
          'aria-label': `${user.name || '내 계정'} 계정 메뉴 (${s.label})`,
          onClick: openAccountModal,
        },
        h('span', { class: 'side-tab-icon profile-icon' }, avatar(user), h('span', { class: 'sync-dot', 'aria-hidden': 'true' })),
        h('span', { class: 'side-tab-label' }, `${user.name || '내 계정'} · ${s.label}`),
      ),
    );
  }

  // ---------- 계정 창 ----------

  function openAccountModal() {
    const s = syncStatusText(status);
    const logoutBtn = h('button', { class: 'btn btn-ghost account-logout', onClick: () => logout() }, '로그아웃');
    const modal = openModal({ title: '👤 내 계정', className: 'modal-account' });

    async function logout() {
      logoutBtn.disabled = true;
      logoutBtn.textContent = '저장하고 로그아웃 중…';
      const result = await auth.signOut();
      modal.close();
      const { text, type, duration } = signOutText(result);
      toast(text, { type, duration });
    }

    modal.body.append(
      h('div', { class: 'account-head' }, avatar(user, 'avatar-lg'), h('div', { class: 'account-name' }, user.name || '내 계정')),
      h('div', { class: `account-sync sync-${status}` }, h('strong', {}, `${s.icon} ${s.label}`), h('span', {}, s.hint)),
      h('p', { class: 'account-note' }, '골드·도감·출석 기록이 계정에 저장돼서 다른 기기에서도 이어 할 수 있어요.'),
      logoutBtn,
    );
  }

  // ---------- 이벤트 ----------

  eventBus.on('auth:changed', ({ user: next }) => {
    const wasGuest = !user;
    user = next;
    settled = false;
    pendingMerge = null;
    status = auth.getSyncStatus();
    update();
    if (next && wasGuest && welcome) {
      welcome = false;
      notify(`${next.name ? `${next.name}님, ` : ''}반가워요! 기록이 계정에 저장돼요`, { type: 'good', duration: 2600 });
    }
  });

  eventBus.on('sync:status', ({ status: next }) => {
    status = next;
    update();
  });

  eventBus.on('auth:needs-merge', (payload) => {
    pendingMerge = payload;
    status = 'needs-merge';
    update();
    renderGate(); // 요약이 바뀌었을 수 있다
  });

  eventBus.on('auth:guest-moved', () => {
    const moved = auth.takeGuestMoved();
    if (moved) notify(guestMovedText(moved.guest), { type: 'good', duration: 3400 });
  });
  // 이 화면이 만들어지기 전에 지나간 안내 (auth는 main.js 맨 위에서 먼저 시작한다)
  const missedMove = auth.takeGuestMoved();
  if (missedMove) notify(guestMovedText(missedMove.guest), { type: 'good', duration: 3400 });

  // 이 브라우저에 남은 로그인 확인 (Firebase SDK를 못 불러오면 잠시 뒤 로그인 화면으로)
  const markReady = () => {
    if (authReady) return;
    authReady = true;
    user = auth.getUser();
    status = auth.getSyncStatus();
    update();
  };
  auth.whenReady().then(markReady);
  setTimeout(markReady, READY_TIMEOUT_MS);

  update();
  return {
    el: slot,
    gate,
    /**
     * 첫 로딩이 끝나면 main.js가 부른다. 로그인이 필요하면 로딩 화면의 진행 막대 자리에 로그인 버튼·안내를 띄우고,
     * 로그인과 첫 기록 받기가 끝나면 resolve (그 뒤 main.js가 셔터를 올린다).
     */
    untilPlayable(bootLoader) {
      if (view === 'hidden') {
        host = 'overlay'; // 이미 로그인돼 있고 기록도 받았다. 이후 로그아웃하면 셔터 화면으로
        releaseBoot();
        return Promise.resolve();
      }
      boot = bootLoader;
      host = 'boot';
      renderGate();
      return new Promise((resolve) => waiters.push(resolve));
    },
  };
}

import { eventBus } from '../core/EventBus.js';
import { h } from './dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { signInFailText, syncStatusText, summaryLines, savedAtText, guestMovedText, signOutText } from './accountText.js';

/**
 * 구글 로그인 UI (#37). 로직은 auth(#38)가 맡고, 여기서는 버튼·모달·안내만 한다.
 *
 * - 게스트가 기본: auth.enabled가 false면(Firebase 설정 없음) 아무것도 그리지 않는다.
 * - 로그아웃 상태: HUD에 '로그인' 버튼
 * - 로그인 상태: 프로필 버튼(사진·첫 글자) + 동기화 점. 누르면 계정 창(상태·로그아웃)
 * - 처음 로그인: 이 기기 기록이 계정으로 옮겨졌다고 알려 준다 (auth:guest-moved)
 * - 이 기기·계정 모두 기록이 있으면: 어느 쪽으로 이어 할지 고르는 창 (auth:needs-merge)
 */
export function setupAccount(hud, auth) {
  if (!auth?.enabled) return null;

  let user = auth.getUser();
  let status = auth.getSyncStatus();
  let pendingMerge = null; // auth:needs-merge payload (고르기 전까지 보관)
  let signingIn = false;
  let welcomeOnLogin = false; // 이번 접속에서 버튼으로 로그인했을 때만 환영 인사

  const slot = h('div', { class: 'hud-account' });
  hud.actions.append(slot);

  // ---------- HUD 버튼 ----------

  async function signIn() {
    if (signingIn) return;
    signingIn = true;
    welcomeOnLogin = true;
    render();
    const result = await auth.signInWithGoogle();
    signingIn = false;
    if (!result.ok) {
      welcomeOnLogin = false;
      const { text, type } = signInFailText(result.reason);
      if (text) toast(text, { type, duration: 3200 });
    }
    render();
  }

  function avatar(u, size = '') {
    const initial = (u.name || '?').trim().charAt(0).toUpperCase() || '?';
    const fallback = h('span', { class: 'avatar-initial' }, initial);
    if (!u.photoUrl) return h('span', { class: `avatar ${size}` }, fallback);
    // 사진을 못 불러오면 첫 글자로
    const img = h('img', { src: u.photoUrl, alt: '', referrerpolicy: 'no-referrer', onError: () => img.replaceWith(fallback) });
    return h('span', { class: `avatar ${size}` }, img);
  }

  function render() {
    slot.replaceChildren();
    if (!user) {
      slot.append(
        h(
          'button',
          {
            class: 'hud-btn hud-login',
            title: 'Google로 로그인하고 기록을 계정에 저장하기',
            'aria-label': 'Google로 로그인',
            disabled: signingIn,
            onClick: signIn,
          },
          h('span', { class: 'g-mark', 'aria-hidden': 'true' }, 'G'),
          h('span', { class: 'hud-btn-text' }, signingIn ? ' 로그인 중…' : ' Google로 로그인'),
        ),
      );
      return;
    }
    const s = syncStatusText(pendingMerge ? 'needs-merge' : status);
    slot.append(
      h(
        'button',
        {
          class: `hud-profile sync-${pendingMerge ? 'needs-merge' : status}`,
          title: `${user.name || '내 계정'} · ${s.label}`,
          'aria-label': `${user.name || '내 계정'} 계정 메뉴 (${s.label})`,
          onClick: () => (pendingMerge ? openMergeModal() : openAccountModal()),
        },
        avatar(user),
        h('span', { class: 'sync-dot', 'aria-hidden': 'true' }, pendingMerge ? '!' : ''),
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
      h(
        'div',
        { class: `account-sync sync-${status}` },
        h('strong', {}, `${s.icon} ${s.label}`),
        h('span', {}, s.hint),
      ),
      h('p', { class: 'account-note' }, '골드·도감·출석 기록이 계정에 저장돼서 다른 기기에서도 이어 할 수 있어요.'),
      logoutBtn,
    );
  }

  // ---------- 기록 고르기 창 ----------

  function openMergeModal() {
    if (!pendingMerge) return;
    const { guest, cloud } = pendingMerge;
    let chosen = false;
    const modal = openModal({
      title: '☁️ 기록 옮기기',
      className: 'modal-merge',
      onClose: () => {
        if (!chosen && pendingMerge) toast('지금은 이 기기 기록으로 플레이해요. 오른쪽 위 프로필에서 다시 고를 수 있어요', { duration: 3600 });
      },
    });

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
      { class: 'btn btn-primary modal-action merge-btn', onClick: () => choose('upload') },
      '💻 → ☁️ 이 기기 기록을 계정으로 옮기기',
      h('small', {}, '골드·출석은 이 기기 기록으로, 도감은 둘을 합쳐요'),
    );
    const useCloud = h(
      'button',
      { class: 'btn merge-btn', onClick: () => choose('use-cloud') },
      '☁️ 계정에 있던 기록으로 이어 하기',
      h('small', {}, '이 기기 기록은 지우지 않고 보관해요 (로그아웃하면 다시 보여요)'),
    );

    async function choose(choice) {
      upload.disabled = useCloud.disabled = true;
      const result = await auth.migrateGuestData(choice);
      if (!result.ok) {
        upload.disabled = useCloud.disabled = false;
        toast('기록을 고르지 못했어요. 다시 시도해 주세요', { type: 'warn' });
        return;
      }
      chosen = true;
      pendingMerge = null;
      render();
      modal.close();
      if (choice === 'use-cloud') toast('☁️ 계정에 있던 기록으로 이어 해요', { type: 'good', duration: 2600 });
    }

    modal.body.append(
      h('p', { class: 'merge-lead' }, '이 기기에도, 계정에도 플레이 기록이 있어요.', h('br'), '어느 기록으로 이어 할까요?'),
      h(
        'div',
        { class: 'merge-cards' },
        card('💻 이 기기', guest),
        card('☁️ 계정', cloud, savedAt && `마지막 저장 ${savedAt}`),
      ),
      upload,
      useCloud,
    );
  }

  // ---------- 이벤트 ----------

  eventBus.on('auth:changed', ({ user: next }) => {
    const wasGuest = !user;
    user = next;
    if (!next) pendingMerge = null;
    status = auth.getSyncStatus();
    render();
    if (next && wasGuest && welcomeOnLogin) {
      welcomeOnLogin = false;
      toast(`${next.name || '반가워요'}${next.name ? '님, 반가워요!' : '!'} 이제 기록이 계정에 저장돼요`, { type: 'good', duration: 2600 });
    }
  });

  eventBus.on('sync:status', ({ status: next }) => {
    status = next;
    render();
  });

  eventBus.on('auth:needs-merge', (payload) => {
    pendingMerge = payload;
    render();
    openMergeModal();
  });

  eventBus.on('auth:guest-moved', ({ guest }) => {
    toast(guestMovedText(guest), { type: 'good', duration: 3400 });
  });

  render();
  return { el: slot };
}

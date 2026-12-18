/**
 * 첫 로딩 화면 (index.html의 #boot).
 * 화면은 index.html에 바로 들어 있어서 JS를 받기 전부터 보이고, 여기서는 진행 막대·문구만 바꾼다.
 * 무거운 준비(장면·물리)는 화면을 멈추게 하므로, 단계마다 nextFrame()으로 한 번 쉬어 막대가 그려지게 한다.
 */
export function createBootLoader(root = globalThis.document?.getElementById('boot')) {
  const fill = root?.querySelector('.boot-fill');
  const text = root?.querySelector('.boot-text');
  const soundHint = root?.querySelector('.boot-sound');
  let progress = 0;
  let finished = false;

  const set = (p, message) => {
    progress = Math.min(1, Math.max(progress, p)); // 뒤로 가지 않는다
    if (fill) fill.style.transform = `scaleX(${progress})`;
    if (text && message) text.textContent = message;
    root?.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  };

  return {
    get progress() {
      return progress;
    },

    /** 진행률(0~1)과 지금 하는 일 */
    step(p, message) {
      if (!finished) set(p, message);
    },

    /** '화면을 누르면 음악이 나와요' 안내 (소리가 막혀 있는 동안만) */
    showSoundHint(visible) {
      if (soundHint) soundHint.hidden = !visible;
    },

    /** 다 끝나면 막대를 채우고 셔터처럼 위로 올라간 뒤 지운다 */
    done() {
      if (finished) return;
      set(1, '준비 완료!');
      finished = true;
      if (!root) return;
      if (soundHint) soundHint.hidden = true;
      root.setAttribute('aria-busy', 'false');
      root.classList.add('boot-done');
      // 안쪽 글자들의 전환 끝(transitionend가 거품처럼 올라온다)은 건너뛰고, 셔터 자체가 다 올라가면 지운다
      const onEnd = (e) => {
        if (e?.target === root) root.remove();
      };
      root.addEventListener('transitionend', onEnd);
      setTimeout(() => root.remove(), 1600); // transitionend가 안 오는 경우(탭이 숨겨짐 등)
    },

    /**
     * 로딩이 끝난 뒤 진행 막대 대신 보여 줄 내용 (로그인 버튼·안내 등, #37). null이면 다시 막대로.
     * 셔터가 올라가기 전(done 전)에만 쓴다.
     */
    showPanel(content, label = '로그인') {
      const slot = root?.querySelector('.boot-panel');
      if (finished || !slot) return false;
      if (!content) {
        slot.replaceChildren();
        root.classList.remove('boot-login');
        root.setAttribute('role', 'progressbar');
        root.setAttribute('aria-label', '게임 불러오는 중');
        return true;
      }
      slot.replaceChildren(content);
      root.classList.add('boot-login');
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', label);
      return true;
    },

    /** 준비하다 실패하면 막대 대신 안내를 띄운다 (계속 로딩 중인 것처럼 보이지 않게) */
    fail(message = '불러오지 못했어요. 새로고침해 주세요') {
      if (finished) return;
      finished = true;
      if (text) text.textContent = message;
      root?.setAttribute('aria-busy', 'false');
      root?.classList.add('boot-error');
    },
  };
}

/**
 * 브라우저가 한 프레임 그리게 쉰다 (그 사이 진행 막대가 바뀐다).
 * 뒤에 숨은 탭에서는 프레임이 오지 않으므로 잠깐 기다려도 안 오면 그냥 넘어간다 (로딩이 멈추지 않게).
 */
export const nextFrame = (maxWait = 100) =>
  new Promise((resolve) => {
    let settled = false;
    const go = () => {
      if (settled) return;
      settled = true;
      setTimeout(resolve, 0);
    };
    setTimeout(go, maxWait);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
  });

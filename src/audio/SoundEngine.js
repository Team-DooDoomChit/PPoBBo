import { TRACKS, compileTrack, noteToFreq } from './music.js';
import {
  renderPluck, renderModal, renderKick, renderClap, renderHat, renderShaker, renderImpulse,
  MARIMBA, GLOCK, TOY_PIANO,
} from './instruments.js';

/**
 * Web Audio 소리 엔진 (#83). 음원 파일 없이 instruments.js로 악기 소리를 미리 계산해 쓴다.
 *
 *   master ─┬─ bgm (배경음 음량) ← duck (팡파레 때 잠깐 줄이기) ← track (곡 바꿀 때 페이드)
 *           ├─ sfx (효과음 음량) ← 효과음, 집게 모터
 *           └─ 잔향(리버브)은 bgm·sfx 안에 각각 하나씩 (음량을 따로 따르게)
 *
 * 브라우저는 사용자가 한 번 누르기 전에는 소리를 막는다: unlock()을 첫 클릭·키 입력에서 부른다.
 * 그 전에 부른 효과음은 조용히 무시하고, 배경음은 기억해 뒀다가 연다.
 */

const LOOKAHEAD = 0.15; // 초: 이만큼 앞까지 미리 예약
const LONG_LOOKAHEAD = 6; // 초: 화면이 몇 초씩 멈추는 동안(첫 로딩)에는 이만큼 앞까지
const TICK_MS = 25;
const TRACK_FADE = 0.35;
const BGM_BASE = 0.32; // 배경음 100%일 때 실제 크기 (잔잔하게 깔리도록)
const SFX_BASE = 0.55; // 효과음 100%일 때 실제 크기
const STRUM = 0.014; // 우쿨렐레 줄 사이 간격 (초)

/** 0~100% → 귀로 듣기에 고른 크기 */
const volumeToGain = (percent) => (Math.max(0, Math.min(100, percent)) / 100) ** 1.6;

/** 악기 이름 → 소리 만들기 (음 없는 타악기는 freq를 쓰지 않는다) */
const RENDER = {
  marimba: (f, sr) => renderModal(f, sr, MARIMBA, { dur: 1.0, click: 0.25 }),
  glock: (f, sr) => renderModal(f, sr, GLOCK, { dur: 1.8, click: 0.06 }),
  toypiano: (f, sr) => renderModal(f, sr, TOY_PIANO, { dur: 1.2, click: 0.12 }),
  uke: (f, sr) => renderPluck(f, sr, { dur: 1.1, damping: 0.996, bright: 0.75 }),
  bass: (f, sr) => renderPluck(f, sr, { dur: 0.9, damping: 0.994, bright: 0.32 }),
  kick: (_, sr) => renderKick(sr),
  clap: (_, sr) => renderClap(sr),
  hat: (_, sr) => renderHat(sr),
  openhat: (_, sr) => renderHat(sr, { open: true }),
  shaker: (_, sr) => renderShaker(sr),
};
const PITCHED = new Set(['marimba', 'glock', 'toypiano', 'uke', 'bass']);

export class SoundEngine {
  ctx = null;
  #buses = null;
  #noise = null;
  #samples = new Map(); // 'marimba:440.00' → { buffer, rate }
  #motor = null;
  #settings = { soundMuted: false, bgmVolume: 50, sfxVolume: 80 };

  #track = null; // { name, voices, ticks, tickTime, out, verb } | { pending } | { preparing }
  #longLookahead = false;
  #wantedTrack = null;
  #tick = 0;
  #nextTickTime = 0;
  #switchAt = 0;
  #timer = null;

  get unlocked() {
    return this.ctx !== null;
  }

  /** 첫 사용자 입력에서 부른다. 두 번째부터는 멈춰 있던 컨텍스트만 다시 깨운다 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = (this.ctx = new AudioCtx());

    const gain = (value, to) => {
      const node = ctx.createGain();
      node.gain.value = value;
      if (to) node.connect(to);
      return node;
    };
    // 소리가 겹쳐도 찢어지지 않게 마지막에 살짝 눌러 준다
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    limiter.connect(ctx.destination);
    const master = gain(1, limiter);
    const bgm = gain(1, master);
    const duck = gain(1, bgm);
    const track = gain(1, duck);
    const sfx = gain(1, master);

    // 잔향: 공기감이 생겨 '기계음' 느낌이 확 줄어든다
    const [left, right] = renderImpulse(ctx.sampleRate);
    const ir = ctx.createBuffer(2, left.length, ctx.sampleRate);
    ir.copyToChannel(left, 0);
    ir.copyToChannel(right, 1);
    const reverb = (out) => {
      const conv = ctx.createConvolver();
      conv.buffer = ir;
      conv.connect(out);
      return gain(1, conv);
    };
    this.#buses = { master, bgm, duck, track, sfx, trackVerb: reverb(track), sfxVerb: reverb(sfx) };

    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.#noise = buffer;

    this.#buildMotor();
    this.#applyVolumes(0);
    this.#timer = setInterval(() => this.#schedule(), TICK_MS);
    document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
    if (this.#wantedTrack) this.playTrack(this.#wantedTrack);
  }

  /**
   * 화면이 몇 초씩 멈추는 동안(첫 로딩) 배경음이 끊기지 않게: 음을 몇 초 앞까지 미리 예약하고,
   * 악기 소리도 나눠 계산하지 않고 한 번에 만든다. 끄면 평소대로 (이미 예약한 음은 그대로 연주된다)
   */
  setLongLookahead(enabled) {
    this.#longLookahead = enabled;
  }

  /** 음소거·음량 반영 ({ soundMuted, bgmVolume, sfxVolume }) */
  setSettings(settings) {
    this.#settings = { ...this.#settings, ...settings };
    if (this.ctx) this.#applyVolumes(0.08);
  }

  #applyVolumes(smooth) {
    const { master, bgm, sfx } = this.#buses;
    const { soundMuted, bgmVolume, sfxVolume } = this.#settings;
    const t = this.ctx.currentTime;
    const set = (param, value) => (smooth ? param.setTargetAtTime(value, t, smooth) : param.setValueAtTime(value, t));
    set(master.gain, soundMuted ? 0 : 1);
    set(bgm.gain, volumeToGain(bgmVolume) * BGM_BASE);
    set(sfx.gain, volumeToGain(sfxVolume) * SFX_BASE);
  }

  // ---------- 악기 소리 ----------

  /** 미리 계산한 소리 (처음 쓸 때 한 번만 계산) */
  #sample(name, freq = 0) {
    const key = `${name}:${freq.toFixed(2)}`;
    let s = this.#samples.get(key);
    if (!s) {
      const sr = this.ctx.sampleRate;
      const { data, rate } = RENDER[name](freq, sr);
      const buffer = this.ctx.createBuffer(1, data.length, sr);
      buffer.copyToChannel(data, 0);
      s = { buffer, rate };
      this.#samples.set(key, s);
    }
    return s;
  }

  #playSample(name, freq, { at, gain = 0.5, pan = 0, reverb = 0, rate = 1, out, verb }) {
    const { buffer, rate: tune } = this.#sample(name, freq);
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = tune * rate;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(amp);
    amp.connect(panner);
    panner.connect(out);
    let send = null;
    if (reverb > 0) {
      send = ctx.createGain();
      send.gain.value = reverb;
      panner.connect(send);
      send.connect(verb);
    }
    src.start(at);
    src.onended = () => {
      panner.disconnect();
      send?.disconnect();
    };
  }

  /** 반짝이는 신스 화음: 톱니파 3개를 살짝 어긋나게 겹치고, 박마다 쿵쿵 펌핑 */
  #playSaw(freqs, { at, dur, gain = 0.2, pan = 0, reverb = 0, out, verb }) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(5200, at);
    filter.frequency.exponentialRampToValueAtTime(1400, at + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    filter.connect(env);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    env.connect(panner);
    panner.connect(out);
    if (reverb > 0) {
      const send = ctx.createGain();
      send.gain.value = reverb;
      panner.connect(send);
      send.connect(verb);
    }
    const each = 1 / (freqs.length * 3);
    for (const f of freqs) {
      for (const cents of [-14, 0, 14]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.detune.value = cents;
        const g = ctx.createGain();
        g.gain.value = each;
        osc.connect(g);
        g.connect(filter);
        osc.start(at);
        osc.stop(at + dur + 0.02);
      }
    }
    setTimeout(() => panner.disconnect(), (at - ctx.currentTime + dur + 0.3) * 1000);
  }

  // ---------- 배경음 ----------

  /** 곡 바꾸기 (같은 곡이면 그대로 둔다). null이면 멈춤 */
  playTrack(name) {
    this.#wantedTrack = name;
    if (!this.ctx || this.#track?.name === name) return;
    const now = this.ctx.currentTime;
    const fade = this.#buses.track.gain;
    fade.cancelScheduledValues(now);
    fade.setValueAtTime(fade.value, now);
    if (!this.#track) {
      this.#startTrack(name, now + 0.05);
      return;
    }
    fade.linearRampToValueAtTime(0, now + TRACK_FADE);
    this.#silence(this.#track, now + TRACK_FADE);
    this.#track = { name: null, pending: name };
    this.#switchAt = now + TRACK_FADE;
  }

  #startTrack(name, at) {
    if (!name || !TRACKS[name]) {
      this.#track = null;
      return;
    }
    const track = TRACKS[name];
    const voices = compileTrack(track);
    // 곡에 나오는 소리를 미리 계산해 둔다 (연주 중에 계산하느라 끊기지 않게).
    // 한 번에 다 하면 화면이 멈추므로 8ms씩 나눠서 하고, 다 되면 시작한다.
    const todo = [];
    for (const v of voices) {
      if (v.instrument === 'saw') continue;
      for (const e of v.byTick.values()) for (const f of PITCHED.has(v.instrument) ? e.freqs : [0]) todo.push([v.instrument, f]);
    }
    const preparing = { name, preparing: true };
    this.#track = preparing;
    const budget = this.#longLookahead ? Infinity : 8; // 멈추는 동안엔 나눠 하면 오히려 늦게 시작한다
    const step = () => {
      if (this.#track !== preparing) return; // 그 사이 다른 곡으로 바뀜
      const started = performance.now();
      while (todo.length && performance.now() - started < budget) this.#sample(...todo.pop());
      if (todo.length) setTimeout(step, 0);
      else this.#beginTrack(name, voices, track);
    };
    step();
  }

  #beginTrack(name, voices, track) {
    const at = this.ctx.currentTime + 0.05;
    // 곡마다 자기 출구를 둔다: 멀리 미리 예약해 둔 음도 곡을 바꿀 때 이 출구만 막으면 같이 멈춘다
    const out = this.ctx.createGain();
    out.connect(this.#buses.track);
    const verb = this.ctx.createGain();
    verb.connect(this.#buses.trackVerb);
    this.#track = {
      name,
      voices,
      ticks: Math.max(...voices.map((v) => v.ticks)),
      tickTime: 60 / track.bpm / track.stepsPerBeat,
      out,
      verb,
    };
    this.#tick = 0;
    this.#nextTickTime = at;
    const fade = this.#buses.track.gain;
    fade.cancelScheduledValues(at);
    fade.setValueAtTime(0, at);
    fade.linearRampToValueAtTime(1, at + 0.25);
  }

  #schedule() {
    const ctx = this.ctx;
    if (ctx.state !== 'running' || !this.#track || this.#track.preparing) return;
    const now = ctx.currentTime;
    if (this.#track.pending !== undefined) {
      if (now >= this.#switchAt) this.#startTrack(this.#track.pending, now + 0.05);
      return;
    }
    const { voices, ticks, tickTime } = this.#track;
    const lookahead = this.#longLookahead ? LONG_LOOKAHEAD : LOOKAHEAD;
    // 탭이 오래 멈췄다 돌아오면 밀린 음을 몰아 치지 않고 지금부터 이어 간다
    if (this.#nextTickTime < now - 0.25) this.#nextTickTime = now + 0.05;
    while (this.#nextTickTime < now + lookahead) {
      for (const voice of voices) {
        const event = voice.byTick.get(this.#tick % voice.ticks);
        if (event) this.#instrument(voice, event, this.#nextTickTime, tickTime);
      }
      this.#tick = (this.#tick + 1) % ticks;
      this.#nextTickTime += tickTime;
    }
  }

  /** 곡의 출구를 at에 막고 조금 뒤 떼어 낸다 (미리 예약해 둔 음까지 조용해진다) */
  #silence(track, at) {
    if (!track?.out) return;
    for (const node of [track.out, track.verb]) node.gain.setValueAtTime(0, at);
    setTimeout(() => {
      track.out.disconnect();
      track.verb.disconnect();
    }, (at - this.ctx.currentTime + 0.1) * 1000);
  }

  #instrument({ instrument, gain, pan, reverb }, { freqs, len }, at, tickTime) {
    const { out, verb } = this.#track;
    if (instrument === 'saw') {
      this.#playSaw(freqs, { at, dur: len * tickTime * 0.95, gain, pan, reverb, out, verb });
    } else if (!PITCHED.has(instrument)) {
      this.#playSample(instrument, 0, { at, gain, pan, reverb, out, verb });
    } else {
      // 화음은 줄을 위에서 아래로 긁듯 살짝씩 늦게, 좌우로 조금씩 퍼뜨린다
      const strum = instrument === 'uke' ? STRUM : 0;
      freqs.forEach((f, i) =>
        this.#playSample(instrument, f, { at: at + i * strum, gain: gain / Math.sqrt(freqs.length), pan: pan + (i - (freqs.length - 1) / 2) * 0.12, reverb, out, verb }),
      );
    }
  }

  /** 배경음을 잠깐 줄였다가 되돌린다 (팡파레가 잘 들리게) */
  duck(amount = 0.25, hold = 1.6) {
    if (!this.ctx) return;
    const g = this.#buses.duck.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(amount, t, 0.04);
    g.setTargetAtTime(1, t + hold, 0.35);
  }

  // ---------- 효과음 재료 (시간 at은 지금부터의 초) ----------

  /** 악기 한 음: inst('glock', 'E6', { at, gain, pan, reverb, rate }) — 음 이름이나 Hz */
  inst(name, note, { at = 0, ...rest } = {}) {
    if (!this.ctx) return;
    const freq = PITCHED.has(name) ? (typeof note === 'number' ? note : noteToFreq(note)) : 0;
    this.#playSample(name, freq, { at: this.ctx.currentTime + at, out: this.#buses.sfx, verb: this.#buses.sfxVerb, ...rest });
  }

  /** 신스 화음 한 번: saw(['C5','E5','G5'], { at, dur, gain }) */
  saw(notes, { at = 0, dur = 0.4, ...rest } = {}) {
    if (!this.ctx) return;
    const freqs = notes.map((n) => (typeof n === 'number' ? n : noteToFreq(n)));
    this.#playSaw(freqs, { at: this.ctx.currentTime + at, dur, out: this.#buses.sfx, verb: this.#buses.sfxVerb, ...rest });
  }

  /**
   * 미끄러지는 음 하나 (휘파람·띠용). slideTo: 끝 주파수, vibrato: [속도 Hz, 깊이 Hz], decay: 지수로 사라짐
   */
  tone({ freq, at = 0, type = 'sine', dur = 0.15, gain = 0.3, attack = 0.005, decay = false, slideTo, slideTime, vibrato, pan = 0, reverb = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + (slideTime ?? dur));
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    if (!decay) env.gain.setValueAtTime(gain, t + Math.max(attack, dur - 0.06));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    osc.connect(env);
    env.connect(panner);
    panner.connect(this.#buses.sfx);
    if (reverb > 0) {
      const send = ctx.createGain();
      send.gain.value = reverb;
      panner.connect(send);
      send.connect(this.#buses.sfxVerb);
    }
    if (vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = vibrato[0];
      depth.gain.value = vibrato[1];
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.02);
    }
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => panner.disconnect();
  }

  /** 잡음 한 번: 휘익(sweepTo로 필터가 움직임)·짤랑·쿵 */
  noise({ at = 0, dur = 0.05, gain = 0.2, attack = 0.001, filter = 'bandpass', freq = 1000, sweepTo, q = 1, pan = 0, reverb = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.#noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    src.connect(f);
    f.connect(env);
    env.connect(panner);
    panner.connect(this.#buses.sfx);
    if (reverb > 0) {
      const send = ctx.createGain();
      send.gain.value = reverb;
      panner.connect(send);
      send.connect(this.#buses.sfxVerb);
    }
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
    src.onended = () => panner.disconnect();
  }

  // ---------- 집게 모터 ----------

  /** 장난감 모터처럼 작게 '위잉'. setMotor(0~1)로 크기만 바꾼다 */
  #buildMotor() {
    const ctx = this.ctx;
    const level = ctx.createGain();
    level.gain.value = 0;
    level.connect(this.#buses.sfx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 600;
    filter.Q.value = 1.2;
    filter.connect(level);
    const whir = ctx.createOscillator();
    whir.type = 'triangle';
    whir.frequency.value = 240;
    const wobble = ctx.createOscillator(); // 살짝 떨리는 '위이잉'
    wobble.frequency.value = 9;
    const wobbleDepth = ctx.createGain();
    wobbleDepth.gain.value = 12;
    wobble.connect(wobbleDepth);
    wobbleDepth.connect(whir.frequency);
    whir.connect(filter);
    whir.start();
    wobble.start();
    this.#motor = { level, whir };
  }

  setMotor(amount) {
    if (!this.#motor) return;
    const t = this.ctx.currentTime;
    this.#motor.level.gain.setTargetAtTime(amount * 0.035, t, 0.06);
    this.#motor.whir.frequency.setTargetAtTime(220 + amount * 90, t, 0.1);
  }
}

import { InputState, RunSummary } from '../types';
import { TICKER_HEADLINES, formatTaka, toBnDigits } from '../config/headlines';

export interface HudCallbacks {
  onPause: () => void;
  onCameraCycle: () => void;
  onLookBack: (held: boolean) => void;
  onHorn: () => void;
  onSoundBomb: () => void;
  onMapOpen: () => void;
  onRestart: () => void;
  onHome: () => void;
}

export class GameHUD {
  public readonly el: HTMLElement;
  public readonly paperEl: HTMLElement;
  public readonly minimapCanvas: HTMLCanvasElement;
  private scoreVal: HTMLElement;
  private moneyVal: HTMLElement;
  private speedVal: HTMLElement;
  private districtVal: HTMLElement;
  private missionVal: HTMLElement;
  private fpsVal: HTMLElement;
  private dmgVal: HTMLElement;
  private paxVal: HTMLElement;
  private prevPaxCount = -1;
  private battPill: HTMLElement;
  private battFill: HTMLElement;
  private battText: HTMLElement;
  private chgDist: HTMLElement;
  private chgArrow: HTMLElement;
  private nitroFill: HTMLElement;
  private bombBtn: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer = 0;
  private input: InputState;
  private cb: HudCallbacks;

  constructor(container: HTMLElement, input: InputState, cb: HudCallbacks) {
    this.input = input;
    this.cb = cb;

    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-score-label">জাতীয় ক্ষতি</div>
        <div class="hud-score-val" id="hudScore">৳০</div>
        <div class="hud-meta-row">
          <span class="hud-chip" id="hudMoney">৳০</span>
          <span class="hud-chip" id="hudSpeed">০ কিমি/ঘ</span>
          <span class="hud-chip" id="hudDmg">স্বাস্থ্য ১০০%</span>
          <span class="hud-chip" id="hudPax">🧍 যাত্রী: ০/৩</span>
          <span class="hud-chip" id="hudFps" hidden>60 FPS</span>
        </div>
        <div class="hud-meta-row">
          <span class="hud-chip" id="hudDistrict">মতিঝিল</span>
          <span class="hud-chip mission" id="hudMission" hidden></span>
        </div>
      </div>

      <div class="hud-toast" id="hudToast">টান দেন: গতি বাড়ে, চার্জও বেশি যায়!</div>

      <div class="hud-top-right">
        <div class="hud-status-row">
          <div class="charger-pill" id="hudCharger">
            <span class="charger-arrow" id="hudChgArrow">➤</span>
            <span>⚡</span>
            <span id="hudChgDist">৪০ মি</span>
          </div>
          <div class="battery-pill" id="hudBattPill">
            <div class="battery-pill-fill" id="hudBattFill" style="width:100%"></div>
            <span id="hudBattText">⚡ ১০০%</span>
          </div>
        </div>
        <div class="minimap-wrap" id="hudMapBtn" title="সম্পূর্ণ ম্যাপ দেখুন">
          <canvas id="minimapCanvas" width="160" height="160"></canvas>
        </div>
        <div class="hud-side-btns">
          <button class="hud-round-btn" id="hudPauseBtn" aria-label="বিরতি">⏸</button>
          <button class="hud-round-btn gold" id="hudCamBtn" aria-label="ক্যামেরা">📷</button>
          <button class="hud-round-btn" id="hudLookBackBtn" aria-label="পিছনে দেখুন">↺</button>
        </div>
      </div>

      <div class="hud-controls">
        <div class="ctrl-cluster-left">
          <div class="ctrl-row">
            <button class="gbtn gbtn-horn" id="btnHorn" aria-label="হর্ন">
              <span style="font-size:20px">📢</span>
              <span>হর্ন</span>
            </button>
            <button class="gbtn gbtn-bomb" id="btnBomb" aria-label="শব্দবোমা">
              <span style="font-size:20px">💣</span>
              <span id="bombLabel">শব্দবোমা</span>
            </button>
          </div>
          <div class="ctrl-row">
            <button class="gbtn gbtn-steer" id="btnLeft" aria-label="বামে">
              <span class="ico">‹</span>
              <span>বামে</span>
            </button>
            <button class="gbtn gbtn-steer" id="btnRight" aria-label="ডানে">
              <span class="ico">›</span>
              <span>ডানে</span>
            </button>
            <button class="gbtn gbtn-brake" id="btnBrake" aria-label="ব্রেক">
              <span style="font-size:20px;line-height:1">⌄</span>
              <span>ব্রেক</span>
            </button>
          </div>
        </div>

        <div class="ctrl-cluster-right">
          <div class="ctrl-right-stack">
            <button class="gbtn gbtn-gas" id="btnGas" aria-label="চালান">
              <span style="font-size:24px;line-height:1">⌃</span>
              <span>চালান</span>
            </button>
          </div>
          <button class="gbtn gbtn-nitro" id="btnNitro" aria-label="টান">
            <div class="nitro-fill" id="nitroFill" style="height:100%"></div>
            <span style="font-size:24px">⚡</span>
            <span>টান</span>
          </button>
        </div>
      </div>

      <div class="ticker-bar">
        <span class="ticker-tag">● সর্বশেষ</span>
        <div class="ticker-track" id="tickerText">${TICKER_HEADLINES.join('  ✦  ')}</div>
      </div>
    `;
    container.appendChild(this.el);

    this.paperEl = document.createElement('div');
    this.paperEl.className = 'paper-screen';
    this.paperEl.hidden = true;
    container.appendChild(this.paperEl);

    this.minimapCanvas = this.el.querySelector('#minimapCanvas')!;
    this.scoreVal = this.el.querySelector('#hudScore')!;
    this.moneyVal = this.el.querySelector('#hudMoney')!;
    this.speedVal = this.el.querySelector('#hudSpeed')!;
    this.districtVal = this.el.querySelector('#hudDistrict')!;
    this.missionVal = this.el.querySelector('#hudMission')!;
    this.fpsVal = this.el.querySelector('#hudFps')!;
    this.dmgVal = this.el.querySelector('#hudDmg')!;
    this.paxVal = this.el.querySelector('#hudPax')!;
    this.battPill = this.el.querySelector('#hudBattPill')!;
    this.battFill = this.el.querySelector('#hudBattFill')!;
    this.battText = this.el.querySelector('#hudBattText')!;
    this.chgDist = this.el.querySelector('#hudChgDist')!;
    this.chgArrow = this.el.querySelector('#hudChgArrow')!;
    this.nitroFill = this.el.querySelector('#nitroFill')!;
    this.bombBtn = this.el.querySelector('#btnBomb')!;
    this.toastEl = this.el.querySelector('#hudToast')!;

    this.bindControls();
  }

  private bindHold(el: HTMLElement, onChange: (held: boolean) => void): void {
    const start = (e: Event) => {
      e.preventDefault();
      el.classList.add('pressed');
      onChange(true);
    };
    const end = (e: Event) => {
      e.preventDefault();
      el.classList.remove('pressed');
      onChange(false);
    };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', end);
  }

  private bindControls(): void {
    this.bindHold(this.el.querySelector('#btnLeft')!, (h) => (this.input.left = h));
    this.bindHold(this.el.querySelector('#btnRight')!, (h) => (this.input.right = h));
    this.bindHold(this.el.querySelector('#btnGas')!, (h) => (this.input.accelerate = h));
    this.bindHold(this.el.querySelector('#btnBrake')!, (h) => (this.input.brake = h));
    this.bindHold(this.el.querySelector('#btnNitro')!, (h) => (this.input.nitro = h));
    this.bindHold(this.el.querySelector('#hudLookBackBtn')!, (h) => this.cb.onLookBack(h));

    this.el.querySelector('#btnHorn')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onHorn();
    });
    this.bombBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onSoundBomb();
    });
    this.el.querySelector('#hudPauseBtn')?.addEventListener('click', () => this.cb.onPause());
    this.el.querySelector('#hudCamBtn')?.addEventListener('click', () => this.cb.onCameraCycle());
    this.el.querySelector('#hudMapBtn')?.addEventListener('click', () => this.cb.onMapOpen());
  }

  public showToast(msg: string, sec = 3.2): void {
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    this.toastTimer = sec;
  }

  public show(): void {
    this.el.hidden = false;
    this.paperEl.hidden = true;
    this.showToast('টান দেন: গতি বাড়ে, চার্জও বেশি যায়!', 4.2);
  }

  public hide(): void {
    this.el.hidden = true;
  }

  public update(
    dt: number,
    data: {
      score: number;
      money: number;
      speedKmh: number;
      battery: number;
      batteryLow: boolean;
      charging: boolean;
      integrity: number;
      nitro: number;
      bombCooldown: number;
      chargerDist: number;
      chargerRelAngleDeg: number;
      districtBn: string;
      missionText: string;
      fps: number;
      showFps: boolean;
      paxCount: number;
    },
  ): void {
    this.scoreVal.textContent = formatTaka(data.score);
    this.moneyVal.textContent = formatTaka(data.money);
    this.speedVal.textContent = `${toBnDigits(Math.round(Math.abs(data.speedKmh)))} কিমি/ঘ`;
    this.districtVal.textContent = data.districtBn.split(' ')[0];
    this.dmgVal.textContent = `অটো ${toBnDigits(Math.round(data.integrity))}%`;
    this.dmgVal.className = data.integrity < 35 ? 'hud-chip warn' : 'hud-chip';

    const pax = Math.max(0, Math.min(3, data.paxCount));
    this.paxVal.textContent = `🧍 যাত্রী: ${toBnDigits(pax)}/৩`;
    this.paxVal.className = pax >= 3 ? 'hud-chip warn' : 'hud-chip';
    if (pax !== this.prevPaxCount) {
      if (this.prevPaxCount >= 0) {
        this.paxVal.animate(
          [{ transform: 'scale(1.45)' }, { transform: 'scale(1)' }],
          { duration: 320, easing: 'ease-out' },
        );
      }
      this.prevPaxCount = pax;
    }

    if (data.missionText) {
      this.missionVal.hidden = false;
      this.missionVal.textContent = data.missionText;
    } else {
      this.missionVal.hidden = true;
    }

    this.fpsVal.hidden = !data.showFps;
    if (data.showFps) this.fpsVal.textContent = `${data.fps} FPS`;

    const pct = Math.max(0, Math.min(100, Math.round(data.battery)));
    this.battFill.style.width = `${pct}%`;
    this.battText.textContent = `${data.charging ? '🔌' : '⚡'} ${toBnDigits(pct)}%`;
    this.battPill.classList.toggle('low', data.batteryLow);

    this.chgDist.textContent = `${toBnDigits(Math.round(data.chargerDist))} মি`;
    this.chgArrow.style.transform = `rotate(${Math.round(data.chargerRelAngleDeg)}deg)`;

    this.nitroFill.style.height = `${Math.max(0, Math.min(100, Math.round(data.nitro)))}%`;

    const cooling = data.bombCooldown > 0.05;
    this.bombBtn.classList.toggle('cooling', cooling);
    const lbl = this.bombBtn.querySelector('#bombLabel')!;
    lbl.textContent = cooling ? `${toBnDigits(Math.ceil(data.bombCooldown))}s` : 'শব্দবোমা';

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.hidden = true;
    }
  }

  public showGameOver(summary: RunSummary): void {
    this.el.hidden = true;
    const today = new Date().toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' });
    this.paperEl.innerHTML = `
      <article class="np">
        <div class="np-mast">
          <div class="np-ear"><small>যানজট</small><b>১০/১০</b></div>
          <div class="np-name">দৈনিক যানজট</div>
          <div class="np-ear"><small>বায়ুমান</small><b>ঝুঁকিপূর্ণ</b></div>
        </div>
        <div class="np-meta">
          <span>${today}</span>
          <span>মামার রাস্তা স্পেশাল সংখ্যা</span>
          <span>মূল্য: ১০ টাকা</span>
        </div>
        <div class="np-kicker">🔴 ব্রেকিং নিউজ • ${summary.districtNameBn}</div>
        <h2>${summary.headlineBn}</h2>
        <div class="np-photo">
          🛺💥
          <div class="np-stamp">
            <small>${summary.isNewBest ? 'নতুন রেকর্ড!' : 'জাতীয় ক্ষতি'}</small>
            <b>${formatTaka(summary.score)}</b>
          </div>
        </div>
        <div class="np-stats">
          <div class="np-stat-box"><span>কারণ</span><b>${summary.reasonBn}</b></div>
          <div class="np-stat-box"><span>আয় করেছেন</span><b>${formatTaka(summary.moneyEarned)}</b></div>
          <div class="np-stat-box"><span>অতিক্রান্ত দূরত্ব</span><b>${toBnDigits(Math.round(summary.distanceM))} মি</b></div>
          <div class="np-stat-box"><span>সর্বোচ্চ গতি</span><b>${toBnDigits(Math.round(summary.maxSpeedKmh))} কিমি/ঘ</b></div>
          <div class="np-stat-box"><span>ধাক্কা সংখ্যা</span><b>${toBnDigits(summary.hits)} টি</b></div>
          <div class="np-stat-box"><span>সেরা স্কোর</span><b>${formatTaka(summary.bestScore)}</b></div>
        </div>
        <div class="np-actions">
          <button class="np-btn" id="npAgain">আবার চালান</button>
          <button class="np-btn alt" id="npHome">মূল মেনু</button>
        </div>
        <p style="font-size:12px;opacity:.7;margin-top:14px;border-top:1px solid rgba(0,0,0,.2);padding-top:8px">
          ঘটনা তদন্তে তিন সদস্যের একটি কমিটি গঠন করা হয়েছে। পথচারীদের বক্তব্য: "রাস্তা কি আপনার মামার?"
        </p>
      </article>
    `;
    this.paperEl.querySelector('#npAgain')?.addEventListener('click', () => {
      this.paperEl.hidden = true;
      this.cb.onRestart();
    });
    this.paperEl.querySelector('#npHome')?.addEventListener('click', () => {
      this.paperEl.hidden = true;
      this.cb.onHome();
    });
    this.paperEl.hidden = false;
  }

  public hidePaper(): void {
    this.paperEl.hidden = true;
  }
}

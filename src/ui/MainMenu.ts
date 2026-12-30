import { SaveData } from '../types';
import { formatTaka, toBnDigits } from '../config/headlines';
import { getDistrictById } from '../config/districts';

export interface MainMenuCallbacks {
  onStart: () => void;
  onContinue: () => void;
  onDistrictPick: () => void;
  onMissions: () => void;
  onGarage: () => void;
  onDaily: () => void;
  onSettings: () => void;
  onLeaderboard: () => void;
  onHowTo: () => void;
  onMapModeToggle: () => void;
}

export class MainMenu {
  public readonly el: HTMLElement;
  private howtoOpen = true;
  private cb: MainMenuCallbacks;

  constructor(container: HTMLElement, cb: MainMenuCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'main-menu';
    this.el.hidden = true;
    container.appendChild(this.el);
  }

  public show(save: SaveData, selectedDistrictId: string): void {
    const dist = getDistrictById(selectedDistrictId);
    const doneDaily = save.dailyTasks.filter((t) => t.current >= t.target).length;
    const pips = save.dailyTasks
      .map((t) => (t.current >= t.target ? '●' : '○'))
      .join(' ');

    this.el.innerHTML = `
      <div class="menu-topbar">
        <div class="menu-top-group">
          <span class="pill-badge gold">৳ ${toBnDigits(Math.round(save.money))}</span>
          <span class="pill-badge">লেভেল ${toBnDigits(save.level)}</span>
        </div>
        <div class="menu-top-group">
          <button class="icon-circle" id="mmSettings" aria-label="সেটিংস">⚙️</button>
          <button class="pill-badge wanted" id="mmWanted">মোস্ট ওয়ান্টেড</button>
        </div>
      </div>

      <div class="menu-center">
        <div>
          <h1 class="brand-title">মামার রাস্তা</h1>
          <p class="brand-sub" style="text-align:center">রাস্তা কি আপনার মামার?</p>
        </div>

        <div class="howto-card">
          <div class="bunting-strip"></div>
          <button class="howto-head" id="mmHowtoToggle">
            <span>কীভাবে খেলবেন</span>
            <span>${this.howtoOpen ? '⌃' : '⌄'}</span>
          </button>
          <div class="howto-body" ${this.howtoOpen ? '' : 'hidden'}>
            <div class="howto-row">
              <span>💥</span>
              <div><b>ধাক্কা দেন</b><span>গাড়ি, বাইক, সিএনজি: যত ভাঙবেন, তত জাতীয় ক্ষতি ও টাকা</span></div>
            </div>
            <div class="howto-row">
              <span>🚌</span>
              <div><b>বাস-ট্রাক ছুঁলেই শেষ</b><span>নিচে লাল আলো মানে দূরে থাকেন!</span></div>
            </div>
            <div class="howto-row">
              <span>⚡</span>
              <div><b>চার্জ ও টান (নাইট্রো)</b><span>সবুজ চার্জিং স্টেশনে ঢুকে ব্যাটারি রিচার্জ করুন</span></div>
            </div>
          </div>
        </div>

        <button class="cta-start" id="mmStart">রাস্তায় নামেন</button>
        <button class="cta-continue" id="mmMapMode" style="${save.settings.mapMode === 'geo' ? 'border-color:var(--cyan);color:var(--cyan)' : ''}">
          ${save.settings.mapMode === 'geo' ? '🗺️ ঢাকা OSM ম্যাপ (আসল রোড) — বদলাতে ট্যাপ করুন' : '🏙️ গ্রিড সিটি ম্যাপ — OSM ঢাকায় যেতে ট্যাপ করুন'}
        </button>
        ${save.lastSession ? `<button class="cta-continue" id="mmContinue">▶ চালিয়ে যান (${toBnDigits(Math.round(save.lastSession.battery))}% চার্জ)</button>` : ''}

        <div class="menu-grid">
          <button class="menu-tile" id="mmStand">
            <span class="tile-icon">📍</span>
            <div>
              <div class="tile-title">স্ট্যান্ড</div>
              <div class="tile-sub">${dist.nameBn.split(' ')[0]} ▾</div>
            </div>
          </button>
          <button class="menu-tile" id="mmMissions">
            <span class="tile-icon">🏁</span>
            <div>
              <div class="tile-title">রেস ও মিশন</div>
              <div class="tile-sub">${toBnDigits(save.completedMissions.length)}/৮ শেষ</div>
            </div>
          </button>
          <button class="menu-tile" id="mmGarage">
            <span class="tile-badge">৳</span>
            <span class="tile-icon">🛺</span>
            <div>
              <div class="tile-title">গ্যারেজ</div>
              <div class="tile-sub">রং, লাইট ও আপগ্রেড</div>
            </div>
          </button>
          <button class="menu-tile" id="mmDaily">
            <span class="tile-icon">📋</span>
            <div>
              <div class="tile-title">আজকের কাজ</div>
              <div class="tile-sub">${pips} (${toBnDigits(doneDaily)}/৩)</div>
            </div>
          </button>
        </div>

        <div class="pill-badge">সেরা জাতীয় ক্ষতি: ${formatTaka(save.bestScore)}</div>
      </div>

      <div class="menu-footer">
        <div class="menu-footer-links">
          <button id="mmGuide">গাইড ও কন্ট্রোল</button>
          <button id="mmLeader">লিডারবোর্ড</button>
        </div>
        <span>Mamar Rasta BD v2.0 · OSM © contributors</span>
      </div>
    `;

    this.el.querySelector('#mmStart')?.addEventListener('click', () => this.cb.onStart());
    this.el.querySelector('#mmMapMode')?.addEventListener('click', () => this.cb.onMapModeToggle());
    this.el.querySelector('#mmContinue')?.addEventListener('click', () => this.cb.onContinue());
    this.el.querySelector('#mmStand')?.addEventListener('click', () => this.cb.onDistrictPick());
    this.el.querySelector('#mmMissions')?.addEventListener('click', () => this.cb.onMissions());
    this.el.querySelector('#mmGarage')?.addEventListener('click', () => this.cb.onGarage());
    this.el.querySelector('#mmDaily')?.addEventListener('click', () => this.cb.onDaily());
    this.el.querySelector('#mmSettings')?.addEventListener('click', () => this.cb.onSettings());
    this.el.querySelector('#mmWanted')?.addEventListener('click', () => this.cb.onLeaderboard());
    this.el.querySelector('#mmLeader')?.addEventListener('click', () => this.cb.onLeaderboard());
    this.el.querySelector('#mmGuide')?.addEventListener('click', () => this.cb.onHowTo());
    this.el.querySelector('#mmHowtoToggle')?.addEventListener('click', () => {
      this.howtoOpen = !this.howtoOpen;
      this.show(save, selectedDistrictId);
    });

    this.el.hidden = false;
  }

  public hide(): void {
    this.el.hidden = true;
  }
}

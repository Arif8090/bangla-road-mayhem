import { MissionDef, SaveData } from '../types';
import { DISTRICTS } from '../config/districts';
import { MISSIONS } from '../config/missions';
import { formatTaka, toBnDigits } from '../config/headlines';

export interface MissionsUICallbacks {
  onSelectDistrict: (id: string) => void;
  onStartMission: (m: MissionDef) => void;
  onClaimDaily: (id: string) => void;
}

export class MissionsUI {
  public readonly el: HTMLElement;
  private cb: MissionsUICallbacks;

  constructor(container: HTMLElement, cb: MissionsUICallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'modal-overlay';
    this.el.hidden = true;
    container.appendChild(this.el);
  }

  public showDistricts(selectedId: string): void {
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>📍 স্ট্যান্ড নির্বাচন করুন</h3>
          <button class="icon-btn" id="mClose">✕</button>
        </div>
        ${DISTRICTS.map(
          (d) => `<button class="list-item" data-dist="${d.id}" style="width:100%;text-align:left;${d.id === selectedId ? 'border-color:var(--gold)' : ''}">
            <div>
              <b>${d.nameBn}</b>
              <small>${d.descBn}</small>
            </div>
            <span class="chip-btn ${d.id === selectedId ? 'active' : ''}">${d.id === selectedId ? 'নির্বাচিত' : 'বাছুন'}</span>
          </button>`,
        ).join('')}
      </div>
    `;
    this.bindClose();
    this.el.querySelectorAll('[data-dist]').forEach((b) =>
      b.addEventListener('click', () => {
        this.cb.onSelectDistrict((b as HTMLElement).dataset.dist!);
        this.hide();
      }),
    );
    this.el.hidden = false;
  }

  public showMissions(save: SaveData): void {
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>🏁 গেম মোড ও মিশন</h3>
          <button class="icon-btn" id="mClose">✕</button>
        </div>
        ${MISSIONS.map((m) => {
          const done = save.completedMissions.includes(m.id);
          return `<div class="list-item">
            <div>
              <b>${m.icon} ${m.titleBn} ${done ? '✅' : ''}</b>
              <small>${m.descBn}</small>
              ${m.rewardMoney > 0 ? `<small style="color:var(--gold)">পুরস্কার: ${formatTaka(m.rewardMoney)}</small>` : ''}
            </div>
            <button class="chip-btn active" data-mission="${m.id}">খেলুন</button>
          </div>`;
        }).join('')}
      </div>
    `;
    this.bindClose();
    this.el.querySelectorAll('[data-mission]').forEach((b) =>
      b.addEventListener('click', () => {
        const m = MISSIONS.find((x) => x.id === (b as HTMLElement).dataset.mission)!;
        this.hide();
        this.cb.onStartMission(m);
      }),
    );
    this.el.hidden = false;
  }

  public showDaily(save: SaveData): void {
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>📋 আজকের কাজ</h3>
          <button class="icon-btn" id="mClose">✕</button>
        </div>
        ${save.dailyTasks
          .map((t) => {
            const ready = t.current >= t.target;
            return `<div class="list-item">
              <div>
                <b>${t.titleBn}</b>
                <small>অগ্রগতি: ${toBnDigits(Math.min(t.target, Math.round(t.current)))}/${toBnDigits(t.target)} • পুরস্কার: ${formatTaka(t.reward)}</small>
              </div>
              <button class="chip-btn ${ready && !t.claimed ? 'active' : ''}" data-claim="${t.id}" ${!ready || t.claimed ? 'disabled' : ''}>
                ${t.claimed ? 'সংগৃহীত' : ready ? 'নিন!' : 'চলছে'}
              </button>
            </div>`;
          })
          .join('')}
      </div>
    `;
    this.bindClose();
    this.el.querySelectorAll('[data-claim]').forEach((b) =>
      b.addEventListener('click', () => {
        this.cb.onClaimDaily((b as HTMLElement).dataset.claim!);
        this.showDaily(save);
      }),
    );
    this.el.hidden = false;
  }

  public showLeaderboard(save: SaveData): void {
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>🏆 মোস্ট ওয়ান্টেড</h3>
          <button class="icon-btn" id="mClose">✕</button>
        </div>
        ${save.leaderboard
          .map(
            (e, i) => `<div class="list-item">
              <div>
                <b>#${toBnDigits(i + 1)} ${e.name}</b>
                <small>${e.district} • ${toBnDigits(e.distance)} মি • ${e.date}</small>
              </div>
              <b style="color:var(--gold)">${formatTaka(e.score)}</b>
            </div>`,
          )
          .join('')}
      </div>
    `;
    this.bindClose();
    this.el.hidden = false;
  }

  public showGuide(): void {
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>📖 খেলার নিয়ম ও কন্ট্রোল</h3>
          <button class="icon-btn" id="mClose">✕</button>
        </div>
        <div class="list-item"><div><b>মোবাইল কন্ট্রোল</b><small>বামে/ডানে ঘোরান, চালান (সবুজ), ব্রেক/রিভার্স (লাল), টান নাইট্রো (হলুদ), হর্ন ও শব্দবোমা দিয়ে রাস্তা ফাঁকা করুন।</small></div></div>
        <div class="list-item"><div><b>কীবোর্ড (PC)</b><small>W/A/S/D বা Arrow = ড্রাইভ • Shift = নাইট্রো • H/Space = হর্ন • B = শব্দবোমা • C = ক্যামেরা • V = পিছনে দেখুন • P/Esc = বিরতি</small></div></div>
        <div class="list-item"><div><b>গেমপ্যাড / Xbox</b><small>বাম স্টিক = স্টিয়ারিং • RT = এক্সেলেটর • LT = ব্রেক • A = নাইট্রো • B = হর্ন • X = শব্দবোমা • Y = ক্যামেরা</small></div></div>
        <div class="list-item"><div><b>টিপস</b><small>লাল আন্ডারগ্লো বাস ও ট্রাক থেকে দূরে থাকুন! ব্যাটারি কমে গেলে সবুজ চার্জিং স্টেশনে ঢুকুন।</small></div></div>
      </div>
    `;
    this.bindClose();
    this.el.hidden = false;
  }

  private bindClose(): void {
    this.el.querySelector('#mClose')?.addEventListener('click', () => this.hide());
  }

  public hide(): void {
    this.el.hidden = true;
  }
}

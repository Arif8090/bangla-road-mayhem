import { SaveData } from '../types';
import { formatTaka, toBnDigits } from '../config/headlines';

/** Bengali wallet / economy panel (opened from the pause menu). */
export class EconomyPanel {
  public readonly el: HTMLElement;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'modal-overlay';
    this.el.hidden = true;
    container.appendChild(this.el);
  }

  public show(save: SaveData, runEarned = 0): void {
    const stats = save.passengerStats;
    const balance = save.money + runEarned;
    const net = stats.totalFareEarned - stats.totalChargingCost;
    const today = new Date().toISOString().slice(0, 10);
    const todayFare = stats.todayDate === today ? stats.todayFare : 0;

    const tripRows = save.tripHistory.slice(0, 8).map((t) => `
      <div class="list-item">
        <div><b>${t.destBn}</b><small>${t.status === 'completed' ? 'সম্পন্ন' : 'বাতিল'} • ${toBnDigits(Math.round(t.distanceM))} মি • ${t.date}</small></div>
        <b style="color:var(--green)">+${formatTaka(t.fare)}</b>
      </div>`).join('');
    const txnRows = save.transactions.slice(0, 8).map((t) => `
      <div class="list-item">
        <div><b>${t.labelBn}</b><small>${t.type} • ${t.date}</small></div>
        <b style="color:${t.amount >= 0 ? 'var(--green)' : '#ff8a8a'}">${t.amount >= 0 ? '+' : '−'}${formatTaka(Math.abs(t.amount))}</b>
      </div>`).join('');

    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>💰 আমার অর্থনীতি</h3>
          <button class="icon-btn" id="ecoClose">✕</button>
        </div>
        <div class="np-stats" style="margin-top:0">
          <div class="np-stat-box" style="background:rgba(255,203,31,.12);color:#f7efe0;border-color:rgba(255,203,31,.4)"><span>বর্তমান টাকা</span><b style="color:var(--gold)">${formatTaka(balance)}</b></div>
          <div class="np-stat-box" style="background:rgba(255,255,255,.06);color:#f7efe0"><span>আজকের আয়</span><b>${formatTaka(todayFare)}</b></div>
          <div class="np-stat-box" style="background:rgba(255,255,255,.06);color:#f7efe0"><span>মোট ট্রিপ</span><b>${toBnDigits(stats.tripsCompleted)}টি</b></div>
          <div class="np-stat-box" style="background:rgba(255,255,255,.06);color:#f7efe0"><span>মোট ভাড়া আয়</span><b>${formatTaka(stats.totalFareEarned)}</b></div>
          <div class="np-stat-box" style="background:rgba(255,255,255,.06);color:#f7efe0"><span>চার্জিং খরচ</span><b>${formatTaka(stats.totalChargingCost)}</b></div>
          <div class="np-stat-box" style="background:rgba(255,255,255,.06);color:#f7efe0"><span>মোট লাভ</span><b style="color:${net >= 0 ? 'var(--green)' : '#ff8a8a'}">${formatTaka(net)}</b></div>
        </div>
        ${tripRows ? `<h4 style="margin:4px 0;color:var(--gold)">🧍 যাত্রী ভ্রমণ</h4>${tripRows}` : ''}
        ${txnRows ? `<h4 style="margin:4px 0;color:var(--gold)">🧾 সাম্প্রতিক লেনদেন</h4>${txnRows}` : ''}
        ${!tripRows && !txnRows ? '<p style="opacity:.75;font-size:13px">এখনো কোনো যাত্রী পরিবহন বা চার্জিং লেনদেন হয়নি। রাস্তায় যাত্রী তুলুন!</p>' : ''}
      </div>
    `;
    this.el.querySelector('#ecoClose')?.addEventListener('click', () => this.hide());
    this.el.hidden = false;
  }

  public hide(): void {
    this.el.hidden = true;
  }
}

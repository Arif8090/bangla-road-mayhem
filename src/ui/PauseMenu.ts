export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onMap: () => void;
  onSettings: () => void;
  onEconomy: () => void;
  onHome: () => void;
}

export class PauseMenu {
  public readonly el: HTMLElement;

  constructor(container: HTMLElement, cb: PauseCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'modal-overlay';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>⏸️ বিরতি</h3>
          <button class="icon-btn" id="pClose">✕</button>
        </div>
        <button class="primary-btn" id="pResume">▶ চালিয়ে যান</button>
        <button class="secondary-btn" id="pRestart">🔄 আবার শুরু করুন</button>
        <button class="secondary-btn" id="pMap">🗺️ সম্পূর্ণ ম্যাপ দেখুন</button>
        <button class="secondary-btn" id="pEconomy">💰 অর্থনীতি ও ওয়ালেট</button>
        <button class="secondary-btn" id="pSettings">⚙️ সেটিংস</button>
        <button class="secondary-btn danger-btn" id="pHome">🏠 মূল মেনু</button>
      </div>
    `;
    container.appendChild(this.el);

    this.el.querySelector('#pClose')?.addEventListener('click', cb.onResume);
    this.el.querySelector('#pResume')?.addEventListener('click', cb.onResume);
    this.el.querySelector('#pRestart')?.addEventListener('click', cb.onRestart);
    this.el.querySelector('#pMap')?.addEventListener('click', cb.onMap);
    this.el.querySelector('#pEconomy')?.addEventListener('click', cb.onEconomy);
    this.el.querySelector('#pSettings')?.addEventListener('click', cb.onSettings);
    this.el.querySelector('#pHome')?.addEventListener('click', cb.onHome);
  }

  public show(): void {
    this.el.hidden = false;
  }

  public hide(): void {
    this.el.hidden = true;
  }
}

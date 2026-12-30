export interface DialogButton {
  label: string;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface DialogSpec {
  title: string;
  message: string;
  infoHtml?: string;
  buttons: DialogButton[];
}

/**
 * Bottom-centre interaction card used for passenger pickup offers and
 * charging-station dialogs. Buttons are real and wired by the caller.
 */
export class InteractionDialog {
  public readonly el: HTMLElement;
  private titleEl: HTMLElement;
  private msgEl: HTMLElement;
  private infoEl: HTMLElement;
  private btnRow: HTMLElement;
  private progressWrap: HTMLElement;
  private progressBar: HTMLElement;
  private progressText: HTMLElement;
  private stopBtn: HTMLButtonElement;
  private onStop: (() => void) | null = null;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'interaction-dialog';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="id-title" id="idTitle"></div>
      <div class="id-message" id="idMessage"></div>
      <div class="id-info" id="idInfo" hidden></div>
      <div class="id-progress-wrap" id="idProgressWrap" hidden>
        <div class="id-progress-track"><div class="id-progress-bar" id="idProgressBar"></div></div>
        <div class="id-progress-text" id="idProgressText"></div>
      </div>
      <div class="id-buttons" id="idButtons"></div>
      <button class="id-btn danger" id="idStopBtn" hidden>■ বন্ধ করুন</button>
    `;
    container.appendChild(this.el);
    this.titleEl = this.el.querySelector('#idTitle')!;
    this.msgEl = this.el.querySelector('#idMessage')!;
    this.infoEl = this.el.querySelector('#idInfo')!;
    this.btnRow = this.el.querySelector('#idButtons')!;
    this.progressWrap = this.el.querySelector('#idProgressWrap')!;
    this.progressBar = this.el.querySelector('#idProgressBar')!;
    this.progressText = this.el.querySelector('#idProgressText')!;
    this.stopBtn = this.el.querySelector('#idStopBtn')!;
    this.stopBtn.addEventListener('click', () => this.onStop?.());
  }

  public get visible(): boolean {
    return !this.el.hidden;
  }

  public show(spec: DialogSpec): void {
    this.titleEl.textContent = spec.title;
    this.msgEl.textContent = spec.message;
    if (spec.infoHtml) {
      this.infoEl.innerHTML = spec.infoHtml;
      this.infoEl.hidden = false;
    } else {
      this.infoEl.hidden = true;
      this.infoEl.innerHTML = '';
    }
    this.progressWrap.hidden = true;
    this.stopBtn.hidden = true;
    this.btnRow.innerHTML = '';
    for (const btn of spec.buttons) {
      const b = document.createElement('button');
      b.className = 'id-btn' + (btn.primary ? ' primary' : '') + (btn.danger ? ' danger' : '');
      b.textContent = btn.label;
      b.disabled = !!btn.disabled;
      b.addEventListener('click', () => btn.onClick());
      this.btnRow.appendChild(b);
    }
    this.el.hidden = false;
  }

  public showProgress(opts: {
    title: string;
    percent: number; // 0..100 charged amount relative to target achieved
    currentPct: number;
    targetPct: number;
    speedText: string;
    etaText: string;
    costText: string;
    onStop: () => void;
  }): void {
    this.titleEl.textContent = opts.title;
    this.msgEl.textContent = `বর্তমান চার্জ: ${Math.round(opts.currentPct)}% → লক্ষ্য ${opts.targetPct}%`;
    this.infoEl.hidden = true;
    this.btnRow.innerHTML = '';
    this.progressWrap.hidden = false;
    this.progressBar.style.width = `${Math.max(0, Math.min(100, opts.percent))}%`;
    this.progressText.textContent = `${opts.speedText} • ${opts.etaText} • ${opts.costText}`;
    this.onStop = opts.onStop;
    this.stopBtn.hidden = false;
    this.el.hidden = false;
  }

  public hide(): void {
    this.el.hidden = true;
    this.onStop = null;
  }
}

import { GraphicsPreset, SettingsState, TrafficDensity, WeatherMode } from '../types';

export interface SettingsCallbacks {
  onChange: () => void;
  onResetSave: () => void;
  onClose?: () => void;
}

export class SettingsUI {
  public readonly el: HTMLElement;
  private cb: SettingsCallbacks;
  private backendLabel = 'WebGL2';
  private rapierActive = false;

  constructor(container: HTMLElement, cb: SettingsCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'modal-overlay';
    this.el.hidden = true;
    container.appendChild(this.el);
  }

  public show(settings: SettingsState, backend: string, rapierActive: boolean): void {
    this.backendLabel = backend;
    this.rapierActive = rapierActive;
    this.render(settings);
    this.el.hidden = false;
  }

  private render(s: SettingsState): void {
    const graphics: Array<{ id: GraphicsPreset; label: string }> = [
      { id: 'low', label: 'লো' },
      { id: 'medium', label: 'মিডিয়াম' },
      { id: 'high', label: 'হাই' },
      { id: 'ultra', label: 'আল্ট্রা' },
    ];
    const densities: Array<{ id: TrafficDensity; label: string }> = [
      { id: 'low', label: 'কম' },
      { id: 'medium', label: 'মাঝারি' },
      { id: 'high', label: 'বেশি' },
      { id: 'extreme', label: 'চরম' },
    ];
    const weathers: Array<{ id: WeatherMode; label: string }> = [
      { id: 'sunny', label: '☀️ রোদ' },
      { id: 'cloudy', label: '☁️ মেঘলা' },
      { id: 'evening', label: '🌇 সন্ধ্যা' },
      { id: 'rain', label: '🌧️ বৃষ্টি' },
    ];

    this.el.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>⚙️ সেটিংস</h3>
          <button class="icon-btn" id="setClose">✕</button>
        </div>

        <div class="pill-badge" style="justify-content:center">
          রেন্ডার ইঞ্জিন: <b>${this.backendLabel}</b> • ফিজিক্স: <b>${this.rapierActive ? 'Rapier3D' : 'Analytical'}</b>
        </div>

        <div class="setting-row">
          <label>গ্রাফিক্স কোয়ালিটি</label>
          <div class="setting-opts">
            ${graphics.map((g) => `<button class="chip-btn ${s.graphics === g.id ? 'active' : ''}" data-gfx="${g.id}">${g.label}</button>`).join('')}
          </div>
        </div>

        <div class="setting-row">
          <label>ট্রাফিকের ঘনত্ব</label>
          <div class="setting-opts">
            ${densities.map((d) => `<button class="chip-btn ${s.trafficDensity === d.id ? 'active' : ''}" data-trf="${d.id}">${d.label}</button>`).join('')}
          </div>
        </div>

        <div class="setting-row">
          <label>আবহাওয়া</label>
          <div class="setting-opts">
            ${weathers.map((w) => `<button class="chip-btn ${s.weather === w.id ? 'active' : ''}" data-wth="${w.id}">${w.label}</button>`).join('')}
          </div>
        </div>

        <div class="setting-row">
          <label><span>মাস্টার ভলিউম</span><span>${Math.round(s.masterVolume * 100)}%</span></label>
          <input id="volMaster" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" />
        </div>

        <div class="setting-row">
          <label><span>ইঞ্জিন সাউন্ড</span><span>${Math.round(s.engineVolume * 100)}%</span></label>
          <input id="volEngine" type="range" min="0" max="1" step="0.05" value="${s.engineVolume}" />
        </div>

        <div class="setting-opts">
          <button class="chip-btn ${s.muted ? 'active' : ''}" id="toggleMute">${s.muted ? '🔇 মিউট চালু' : '🔊 সাউন্ড চালু'}</button>
          <button class="chip-btn ${s.vibration ? 'active' : ''}" id="toggleVib">${s.vibration ? '📳 ভাইব্রেশন চালু' : 'ভাইব্রেশন বন্ধ'}</button>
          <button class="chip-btn ${s.showFps ? 'active' : ''}" id="toggleFps">${s.showFps ? 'FPS দেখাবে' : 'FPS লুকাবে'}</button>
          <button class="chip-btn ${s.showDebug ? 'active' : ''}" id="toggleDebug">${s.showDebug ? '🐛 ডিবাগ চালু' : '🐛 ডিবাগ বন্ধ'}</button>
        </div>
        <div class="setting-row">
          <label>ম্যাপ মোড</label>
          <div class="setting-opts">
            <button class="chip-btn ${s.mapMode === 'grid' ? 'active' : ''}" id="mapGrid">🏙️ গ্রিড সিটি</button>
            <button class="chip-btn ${s.mapMode === 'geo' ? 'active' : ''}" id="mapGeo">🗺️ ঢাকা OSM (আসল রোড)</button>
          </div>
          <small style="opacity:.65;font-size:11px">OSM ডেটা © OpenStreetMap contributors (ODbL). ট্রাফিক সম্পূর্ণ সিমুলেটেড।</small>
        </div>

        <button class="secondary-btn danger-btn" id="resetSaveBtn">🗑️ সেভ ডেটা রিসেট করুন</button>
      </div>
    `;

    this.el.querySelector('#setClose')?.addEventListener('click', () => this.hide());
    this.el.querySelectorAll('[data-gfx]').forEach((b) =>
      b.addEventListener('click', () => {
        s.graphics = (b as HTMLElement).dataset.gfx as GraphicsPreset;
        this.cb.onChange();
        this.render(s);
      }),
    );
    this.el.querySelectorAll('[data-trf]').forEach((b) =>
      b.addEventListener('click', () => {
        s.trafficDensity = (b as HTMLElement).dataset.trf as TrafficDensity;
        this.cb.onChange();
        this.render(s);
      }),
    );
    this.el.querySelectorAll('[data-wth]').forEach((b) =>
      b.addEventListener('click', () => {
        s.weather = (b as HTMLElement).dataset.wth as WeatherMode;
        this.cb.onChange();
        this.render(s);
      }),
    );
    this.el.querySelector('#volMaster')?.addEventListener('input', (e) => {
      s.masterVolume = Number((e.target as HTMLInputElement).value);
      this.cb.onChange();
    });
    this.el.querySelector('#volEngine')?.addEventListener('input', (e) => {
      s.engineVolume = Number((e.target as HTMLInputElement).value);
      this.cb.onChange();
    });
    this.el.querySelector('#toggleMute')?.addEventListener('click', () => {
      s.muted = !s.muted;
      this.cb.onChange();
      this.render(s);
    });
    this.el.querySelector('#toggleVib')?.addEventListener('click', () => {
      s.vibration = !s.vibration;
      this.cb.onChange();
      this.render(s);
    });
    this.el.querySelector('#toggleFps')?.addEventListener('click', () => {
      s.showFps = !s.showFps;
      this.cb.onChange();
      this.render(s);
    });
    this.el.querySelector('#toggleDebug')?.addEventListener('click', () => {
      s.showDebug = !s.showDebug;
      this.cb.onChange();
      this.render(s);
    });
    this.el.querySelector('#mapGrid')?.addEventListener('click', () => {
      s.mapMode = 'grid';
      this.cb.onChange();
      this.render(s);
    });
    this.el.querySelector('#mapGeo')?.addEventListener('click', () => {
      s.mapMode = 'geo';
      this.cb.onChange();
      this.render(s);
    });
    this.el.querySelector('#resetSaveBtn')?.addEventListener('click', () => {
      this.cb.onResetSave();
      this.hide();
    });
  }

  public hide(): void {
    this.el.hidden = true;
    this.cb.onClose?.();
  }
}

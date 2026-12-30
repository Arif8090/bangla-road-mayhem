import { SaveData } from '../types';
import {
  BODY_COLORS,
  DEFAULT_PLATE_OPTIONS,
  HORN_OPTIONS,
  LED_OPTIONS,
  ROOF_COLORS,
  ROOF_STYLES,
  STICKER_OPTIONS,
  UPGRADE_DEFS,
  getUpgradeCost,
} from '../config/catalog';
import { formatTaka, toBnDigits } from '../config/headlines';

type GarageTab = 'body' | 'roof' | 'stickers' | 'leds' | 'horns' | 'plate' | 'upgrades';

export interface GarageCallbacks {
  onClose: () => void;
  onChanged: () => void;
  onPreviewHorn: (hornId: string) => void;
}

export class GarageUI {
  public readonly el: HTMLElement;
  private tab: GarageTab = 'body';
  private save: SaveData | null = null;
  private cb: GarageCallbacks;

  constructor(container: HTMLElement, cb: GarageCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'garage-overlay';
    this.el.hidden = true;
    container.appendChild(this.el);
  }

  public show(save: SaveData): void {
    this.save = save;
    this.el.hidden = false;
    this.render();
  }

  public hide(): void {
    this.el.hidden = true;
  }

  private buyOrEquip(id: string, price: number, apply: () => void): void {
    if (!this.save) return;
    const owned = this.save.customization.ownedItems.includes(id);
    if (!owned) {
      if (this.save.money < price) {
        alertBanner(this.el, 'পর্যাপ্ত টাকা নেই! রাস্তায় নেমে আরও আয় করুন।');
        return;
      }
      this.save.money -= price;
      this.save.customization.ownedItems.push(id);
    }
    apply();
    this.cb.onChanged();
    this.render();
  }

  private render(): void {
    if (!this.save) return;
    const s = this.save;
    const c = s.customization;

    const tabs: Array<{ id: GarageTab; label: string }> = [
      { id: 'body', label: 'রং' },
      { id: 'roof', label: 'হুড ও ছাদ' },
      { id: 'stickers', label: 'আর্ট' },
      { id: 'leds', label: 'লাইট' },
      { id: 'horns', label: 'হর্ন' },
      { id: 'plate', label: 'প্লেট' },
      { id: 'upgrades', label: 'আপগ্রেড' },
    ];

    let bodyHtml = '';
    if (this.tab === 'body') {
      bodyHtml = `<div class="swatch-grid">${BODY_COLORS.map((item) => {
        const owned = c.ownedItems.includes(item.id);
        const active = c.bodyColor === item.hex;
        return `<button class="swatch-card ${active ? 'active' : ''}" data-body="${item.id}">
          <span class="swatch-dot" style="background:${item.hex}"></span>
          <span>${item.nameBn}</span>
          <small>${active ? 'ব্যবহৃত' : owned ? 'মালিকানাধীন' : formatTaka(item.price)}</small>
        </button>`;
      }).join('')}</div>`;
    } else if (this.tab === 'roof') {
      bodyHtml = `
        <div class="swatch-grid" style="margin-bottom:10px">${ROOF_STYLES.map((st) => {
          const owned = c.ownedItems.includes(st.id);
          const active = c.roofStyle === st.id;
          return `<button class="swatch-card ${active ? 'active' : ''}" data-rstyle="${st.id}">
            <span>🛖 ${st.nameBn}</span>
            <small>${active ? 'ব্যবহৃত' : owned ? 'মালিকানাধীন' : formatTaka(st.price)}</small>
          </button>`;
        }).join('')}</div>
        <div class="swatch-grid">${ROOF_COLORS.map((rc) => {
          const owned = c.ownedItems.includes(rc.id);
          const active = c.roofColor === rc.hex;
          return `<button class="swatch-card ${active ? 'active' : ''}" data-rcol="${rc.id}">
            <span class="swatch-dot" style="background:${rc.hex}"></span>
            <span>${rc.nameBn}</span>
            <small>${active ? 'ব্যবহৃত' : owned ? 'মালিকানাধীন' : formatTaka(rc.price)}</small>
          </button>`;
        }).join('')}</div>`;
    } else if (this.tab === 'stickers') {
      bodyHtml = `<div class="swatch-grid">${STICKER_OPTIONS.map((st) => {
        const owned = c.ownedItems.includes(st.id);
        const active = c.stickerId === st.id;
        return `<button class="swatch-card ${active ? 'active' : ''}" data-stk="${st.id}">
          <span class="swatch-dot" style="background:${st.bg};border-color:${st.accent}"></span>
          <span>${st.nameBn}</span>
          <small>${active ? 'ব্যবহৃত' : owned ? 'মালিকানাধীন' : formatTaka(st.price)}</small>
        </button>`;
      }).join('')}</div>`;
    } else if (this.tab === 'leds') {
      bodyHtml = `<div class="swatch-grid">${LED_OPTIONS.map((l) => {
        const owned = c.ownedItems.includes(l.id);
        const active = c.ledColor === l.hex && c.ledMode === l.mode;
        return `<button class="swatch-card ${active ? 'active' : ''}" data-led="${l.id}">
          <span class="swatch-dot" style="background:${l.mode === 'rainbow' ? 'conic-gradient(red,yellow,lime,cyan,magenta,red)' : l.hex}"></span>
          <span>${l.nameBn}</span>
          <small>${active ? 'ব্যবহৃত' : owned ? 'মালিকানাধীন' : formatTaka(l.price)}</small>
        </button>`;
      }).join('')}</div>`;
    } else if (this.tab === 'horns') {
      bodyHtml = `<div style="display:grid;gap:8px">${HORN_OPTIONS.map((h) => {
        const owned = c.ownedItems.includes(h.id);
        const active = c.hornId === h.id;
        return `<div class="list-item">
          <div><b>${h.nameBn}</b><small>${active ? 'ব্যবহৃত' : owned ? 'কেনা আছে' : formatTaka(h.price)}</small></div>
          <div style="display:flex;gap:6px">
            <button class="chip-btn" data-hplay="${h.id}">🔊 শুনুন</button>
            <button class="chip-btn ${active ? 'active' : ''}" data-hbuy="${h.id}">${active ? 'নির্বাচিত' : owned ? 'ব্যবহার' : 'কিনুন'}</button>
          </div>
        </div>`;
      }).join('')}</div>`;
    } else if (this.tab === 'plate') {
      bodyHtml = `
        <div style="display:grid;gap:8px">
          <div class="list-item">
            <input id="plateInput" type="text" maxlength="22" value="${c.plateText}" style="flex:1;padding:9px;border-radius:8px;border:1px solid #555;background:#0d1210;color:#fff;font:inherit" />
            <button class="chip-btn active" id="plateSave">সংরক্ষণ</button>
          </div>
          <div class="setting-opts">${DEFAULT_PLATE_OPTIONS.map(
            (p) => `<button class="chip-btn" data-plate="${p}">${p}</button>`,
          ).join('')}</div>
        </div>
      `;
    } else {
      bodyHtml = `<div style="display:grid;gap:8px">${UPGRADE_DEFS.map((u) => {
        const lvl = s.upgrades[u.key];
        const maxed = lvl >= u.max;
        const cost = getUpgradeCost(u.key, lvl);
        return `<div class="list-item">
          <div>
            <b>${u.nameBn} (লেভেল ${toBnDigits(lvl)}/${toBnDigits(u.max)})</b>
            <small>${u.descBn}</small>
          </div>
          <button class="chip-btn ${maxed ? '' : 'active'}" data-upg="${u.key}" ${maxed ? 'disabled' : ''}>
            ${maxed ? 'সর্বোচ্চ' : formatTaka(cost)}
          </button>
        </div>`;
      }).join('')}</div>`;
    }

    this.el.innerHTML = `
      <div class="garage-top">
        <button class="pill-badge" id="gBack">‹ ফিরে যান</button>
        <span class="pill-badge gold">৳ ${toBnDigits(Math.round(s.money))}</span>
      </div>
      <div class="garage-sheet">
        <div class="tab-row">
          ${tabs.map((t) => `<button class="chip-btn ${t.id === this.tab ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
        </div>
        <div id="garageAlert" style="color:#ff8a8a;font-size:13px;font-weight:700;margin-bottom:6px" hidden></div>
        ${bodyHtml}
        <p style="font-size:11px;opacity:.65;margin:10px 0 0;text-align:center">অটোরিকশা ঘুরাতে স্ক্রিনে ড্র্যাগ করুন • জুম করতে পিঞ্চ বা স্ক্রল</p>
      </div>
    `;

    this.el.querySelector('#gBack')?.addEventListener('click', () => this.cb.onClose());
    this.el.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        this.tab = (b as HTMLElement).dataset.tab as GarageTab;
        this.render();
      }),
    );

    this.el.querySelectorAll('[data-body]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = BODY_COLORS.find((x) => x.id === (b as HTMLElement).dataset.body)!;
        this.buyOrEquip(item.id, item.price, () => (c.bodyColor = item.hex));
      }),
    );
    this.el.querySelectorAll('[data-rstyle]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = ROOF_STYLES.find((x) => x.id === (b as HTMLElement).dataset.rstyle)!;
        this.buyOrEquip(item.id, item.price, () => (c.roofStyle = item.id));
      }),
    );
    this.el.querySelectorAll('[data-rcol]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = ROOF_COLORS.find((x) => x.id === (b as HTMLElement).dataset.rcol)!;
        this.buyOrEquip(item.id, item.price, () => (c.roofColor = item.hex));
      }),
    );
    this.el.querySelectorAll('[data-stk]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = STICKER_OPTIONS.find((x) => x.id === (b as HTMLElement).dataset.stk)!;
        this.buyOrEquip(item.id, item.price, () => (c.stickerId = item.id));
      }),
    );
    this.el.querySelectorAll('[data-led]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = LED_OPTIONS.find((x) => x.id === (b as HTMLElement).dataset.led)!;
        this.buyOrEquip(item.id, item.price, () => {
          c.ledColor = item.hex;
          c.ledMode = item.mode;
        });
      }),
    );
    this.el.querySelectorAll('[data-hplay]').forEach((b) =>
      b.addEventListener('click', () => this.cb.onPreviewHorn((b as HTMLElement).dataset.hplay!)),
    );
    this.el.querySelectorAll('[data-hbuy]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = HORN_OPTIONS.find((x) => x.id === (b as HTMLElement).dataset.hbuy)!;
        this.buyOrEquip(item.id, item.price, () => {
          c.hornId = item.id;
          this.cb.onPreviewHorn(item.id);
        });
      }),
    );
    this.el.querySelector('#plateSave')?.addEventListener('click', () => {
      const val = (this.el.querySelector('#plateInput') as HTMLInputElement).value.trim();
      if (val) {
        c.plateText = val;
        this.cb.onChanged();
      }
    });
    this.el.querySelectorAll('[data-plate]').forEach((b) =>
      b.addEventListener('click', () => {
        c.plateText = (b as HTMLElement).dataset.plate!;
        this.cb.onChanged();
        this.render();
      }),
    );
    this.el.querySelectorAll('[data-upg]').forEach((b) =>
      b.addEventListener('click', () => {
        const key = (b as HTMLElement).dataset.upg as keyof typeof s.upgrades;
        const lvl = s.upgrades[key];
        if (lvl >= 5) return;
        const cost = getUpgradeCost(key, lvl);
        if (s.money < cost) {
          alertBanner(this.el, 'পর্যাপ্ত টাকা নেই! আরও আয় করে আপগ্রেড করুন।');
          return;
        }
        s.money -= cost;
        s.upgrades[key] = lvl + 1;
        this.cb.onChanged();
        this.render();
      }),
    );
  }
}

function alertBanner(root: HTMLElement, msg: string): void {
  const el = root.querySelector('#garageAlert') as HTMLElement | null;
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  window.setTimeout(() => (el.hidden = true), 2600);
}

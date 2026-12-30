import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export class ProceduralTextures {
  public readonly roadAsphalt: THREE.CanvasTexture;
  public readonly roadRoughness: THREE.CanvasTexture;
  public readonly sidewalkBrick: THREE.CanvasTexture;
  public readonly curbStripe: THREE.CanvasTexture;
  public readonly waterTex: THREE.CanvasTexture;
  public readonly facadeTextures: THREE.CanvasTexture[] = [];
  public readonly shopSignTextures: THREE.CanvasTexture[] = [];
  public readonly billboardTextures: THREE.CanvasTexture[] = [];

  constructor() {
    const [rColor, rRough] = this.buildRoadTextures();
    this.roadAsphalt = rColor;
    this.roadRoughness = rRough;
    this.sidewalkBrick = this.buildBrickTexture();
    this.curbStripe = this.buildCurbTexture();
    this.waterTex = this.buildWaterTexture();

    const palettes = [
      { wall: '#d8cbb5', trim: '#8c745c', accent: '#3d6e70', win: '#2c3d48' },
      { wall: '#c9a38c', trim: '#704d3c', accent: '#2e5d4b', win: '#283238' },
      { wall: '#d6d2c9', trim: '#66757f', accent: '#b83f44', win: '#2b3b4e' },
      { wall: '#d4be8a', trim: '#7a6334', accent: '#1e5078', win: '#2f3a3a' },
      { wall: '#b9c9c4', trim: '#4b6b66', accent: '#c96f32', win: '#26393d' },
      { wall: '#d9b5be', trim: '#7a4d5c', accent: '#3a668a', win: '#2e2b3d' },
    ];
    for (const p of palettes) {
      this.facadeTextures.push(this.buildFacadeTexture(p.wall, p.trim, p.accent, p.win));
    }

    const signs = [
      { text: 'মামার চা স্টল', sub: 'মালাই চা • বিস্কুট', bg: '#7c2d12', fg: '#fde047' },
      { text: 'হাজীর বিরিয়ানি', sub: 'কাচ্চি • তেহারি', bg: '#991b1b', fg: '#fef08a' },
      { text: 'জনতা ফার্মেসি', sub: '২৪ ঘণ্টা খোলা', bg: '#065f46', fg: '#ffffff' },
      { text: 'মোবাইল জোন', sub: 'সার্ভিস ও বিকাশ', bg: '#1e3a8a', fg: '#7dd3fc' },
      { text: 'মালেক হার্ডওয়্যার', sub: 'রং ও ইলেকট্রিক', bg: '#713f12', fg: '#fef3c7' },
      { text: 'নিউ ফ্যাশন টেলর', sub: 'শার্ট • পাঞ্জাবি', bg: '#701a75', fg: '#f5d0fe' },
      { text: 'রহমান বেকারি', sub: 'পাউরুটি • কেক', bg: '#b45309', fg: '#ffffff' },
      { text: 'ব্যাটারি চার্জ পয়েন্ট', sub: 'অটো ও ইজিবাইক', bg: '#0f766e', fg: '#86efac' },
    ];
    for (const s of signs) {
      this.shopSignTextures.push(this.buildSignTexture(s.text, s.sub, s.bg, s.fg));
    }

    const boards = [
      { title: 'টেলিকম ফাইভ-জি', sub: 'সারাদেশে দ্রুত নেট', bg: '#0b4f8c', fg: '#ffcb1f' },
      { title: 'স্বপ্ন আবাসন', sub: 'নিজের ফ্ল্যাট ঢাকায়', bg: '#125c3e', fg: '#ffffff' },
      { title: 'পাওয়ার ব্যাটারি', sub: 'এক চার্জে ১২০ কিমি!', bg: '#9b1c1c', fg: '#fde047' },
    ];
    for (const b of boards) {
      this.billboardTextures.push(this.buildSignTexture(b.title, b.sub, b.bg, b.fg, 512, 220));
    }
  }

  private buildRoadTextures(): [THREE.CanvasTexture, THREE.CanvasTexture] {
    const [c, ctx] = makeCanvas(512, 512);
    const [rc, rctx] = makeCanvas(512, 512);

    ctx.fillStyle = '#3c3f42';
    ctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#dcdcdc';
    rctx.fillRect(0, 0, 512, 512);

    // Asphalt aggregate grain + worn tire tracks
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = 1 + Math.random() * 2.5;
      const v = 46 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
      ctx.fillRect(x, y, s, s);
    }

    // Subtle darker worn tire lanes
    ctx.fillStyle = 'rgba(20,22,24,0.22)';
    ctx.fillRect(88, 0, 62, 512);
    ctx.fillRect(190, 0, 62, 512);
    ctx.fillRect(268, 0, 62, 512);
    ctx.fillRect(366, 0, 62, 512);

    rctx.fillStyle = '#999999';
    rctx.fillRect(88, 0, 62, 512);
    rctx.fillRect(366, 0, 62, 512);

    // Dusty edge grime near curbs
    const leftDust = ctx.createLinearGradient(0, 0, 58, 0);
    leftDust.addColorStop(0, 'rgba(130,115,92,0.52)');
    leftDust.addColorStop(1, 'rgba(130,115,92,0)');
    ctx.fillStyle = leftDust;
    ctx.fillRect(0, 0, 58, 512);

    const rightDust = ctx.createLinearGradient(512, 0, 454, 0);
    rightDust.addColorStop(0, 'rgba(130,115,92,0.52)');
    rightDust.addColorStop(1, 'rgba(130,115,92,0)');
    ctx.fillStyle = rightDust;
    ctx.fillRect(454, 0, 58, 512);

    // Tar patches & cracks
    ctx.fillStyle = 'rgba(28,30,32,0.55)';
    ctx.fillRect(140, 120, 46, 72);
    ctx.fillRect(320, 340, 58, 54);
    ctx.strokeStyle = 'rgba(16,16,18,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(100, 30);
    ctx.lineTo(125, 85);
    ctx.lineTo(118, 130);
    ctx.lineTo(148, 180);
    ctx.stroke();

    // Potholes: dark sunken ellipses with a pale broken rim
    const potholes: Array<[number, number, number]> = [[150, 300, 26], [390, 180, 20], [240, 430, 30], [455, 360, 16]];
    for (const [px, py, pr] of potholes) {
      ctx.fillStyle = 'rgba(122,114,99,0.18)';
      ctx.beginPath();
      ctx.ellipse(px, py, pr + 5, pr * 0.72 + 4, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(35,37,39,0.88)';
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.72, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90,95,100,0.35)';
      ctx.beginPath();
      ctx.ellipse(px - pr * 0.25, py - pr * 0.2, pr * 0.4, pr * 0.25, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Branching cracks + dark oil stains
    ctx.strokeStyle = 'rgba(18,19,21,0.32)';
    ctx.lineWidth = 1.1;
    for (const [sx, sy] of [[330, 60], [80, 380], [420, 470]] as Array<[number, number]>) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 14, sy + 22);
      ctx.lineTo(sx + 8, sy + 42);
      ctx.moveTo(sx + 14, sy + 22);
      ctx.lineTo(sx + 34, sy + 32);
      ctx.stroke();
    }
    for (const [ox, oy, orr] of [[210, 140, 34], [360, 300, 26]] as Array<[number, number, number]>) {
      const grad = ctx.createRadialGradient(ox, oy, 2, ox, oy, orr);
      grad.addColorStop(0, 'rgba(12,13,15,0.5)');
      grad.addColorStop(1, 'rgba(12,13,15,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(ox, oy, orr, orr * 0.7, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wet patch roughness hint
    rctx.fillStyle = '#555555';
    rctx.beginPath();
    rctx.ellipse(295, 210, 48, 28, 0.2, 0, Math.PI * 2);
    rctx.fill();

    // Shoulder white lines
    ctx.fillStyle = 'rgba(242,238,225,0.82)';
    ctx.fillRect(22, 0, 10, 512);
    ctx.fillRect(480, 0, 10, 512);

    // Center double yellow dashes (Dhaka avenue style)
    ctx.fillStyle = 'rgba(248,200,45,0.88)';
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(247, y, 7, 54);
      ctx.fillRect(259, y, 7, 54);
    }

    // Subtle white lane divider dashes
    ctx.fillStyle = 'rgba(242,238,225,0.55)';
    for (let y = 0; y < 512; y += 128) {
      ctx.fillRect(136, y + 20, 6, 46);
      ctx.fillRect(370, y + 20, 6, 46);
    }

    const colorTex = new THREE.CanvasTexture(c);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.wrapS = THREE.RepeatWrapping;
    colorTex.wrapT = THREE.RepeatWrapping;
    colorTex.anisotropy = 4;

    const roughTex = new THREE.CanvasTexture(rc);
    roughTex.wrapS = THREE.RepeatWrapping;
    roughTex.wrapT = THREE.RepeatWrapping;

    return [colorTex, roughTex];
  }

  private buildBrickTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#8b6a52';
    ctx.fillRect(0, 0, 256, 256);
    const bh = 24;
    const bw = 56;
    for (let row = 0; row * bh < 256; row++) {
      const offset = (row % 2) * (bw / 2);
      for (let col = -1; col * bw < 256 + bw; col++) {
        const shade = Math.floor(Math.random() * 26) - 13;
        ctx.fillStyle = `rgb(${156 + shade},${108 + shade * 0.7},${82 + shade * 0.6})`;
        ctx.fillRect(col * bw + offset + 2, row * bh + 2, bw - 4, bh - 4);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 12);
    return tex;
  }

  private buildCurbTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 32);
    for (let x = 0; x < 256; x += 64) {
      ctx.fillStyle = '#1b1d1f';
      ctx.fillRect(x, 0, 32, 32);
      ctx.fillStyle = '#f2be1a';
      ctx.fillRect(x + 32, 0, 32, 32);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private buildWaterTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#1e5b70');
    g.addColorStop(0.5, '#26758c');
    g.addColorStop(1, '#184b5c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(200,240,255,0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 42; i++) {
      const y = (i * 19) % 256;
      const x = (i * 53) % 210;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 28 + (i % 20), y);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 18);
    return tex;
  }

  private buildFacadeTexture(wall: string, trim: string, accent: string, win: string): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 512);
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 256, 512);

    // Subtle weathering streaks
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = 'rgba(50,42,32,0.06)';
      ctx.fillRect((i * 19) % 256, 0, 12, 512);
    }

    // Floors from top down (leaving ground floor for shops)
    const floors = 5;
    const floorH = 82;
    for (let f = 0; f < floors; f++) {
      const y = 16 + f * floorH;
      // Floor ledge
      ctx.fillStyle = trim;
      ctx.fillRect(0, y + floorH - 10, 256, 8);

      // Windows & balcony grilles
      for (let col = 0; col < 3; col++) {
        const x = 18 + col * 78;
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(x - 3, y + 8, 62, 58);

        ctx.fillStyle = win;
        ctx.fillRect(x, y + 10, 56, 48);

        // Window reflection diagonal
        ctx.fillStyle = 'rgba(180,220,245,0.22)';
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 54);
        ctx.lineTo(x + 26, y + 14);
        ctx.lineTo(x + 36, y + 14);
        ctx.lineTo(x + 14, y + 54);
        ctx.closePath();
        ctx.fill();

        // Warm interior glow in some windows
        if ((f + col) % 3 === 0) {
          ctx.fillStyle = 'rgba(255,220,140,0.28)';
          ctx.fillRect(x + 6, y + 16, 44, 34);
        }

        // Balcony bars
        ctx.fillStyle = accent;
        ctx.fillRect(x - 4, y + 46, 64, 16);
        ctx.strokeStyle = 'rgba(25,25,25,0.5)';
        ctx.lineWidth = 2;
        for (let bx = x; bx < x + 58; bx += 8) {
          ctx.beginPath();
          ctx.moveTo(bx, y + 46);
          ctx.lineTo(bx, y + 62);
          ctx.stroke();
        }
      }
    }

    // Ground floor rolling shutters
    const gy = 426;
    ctx.fillStyle = accent;
    ctx.fillRect(0, gy - 6, 256, 12);
    for (let s = 0; s < 3; s++) {
      const sx = 12 + s * 80;
      ctx.fillStyle = '#4e5b61';
      ctx.fillRect(sx, gy + 6, 70, 80);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let ly = gy + 12; ly < gy + 82; ly += 8) {
        ctx.fillRect(sx + 2, ly, 66, 2);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private buildSignTexture(
    title: string,
    sub: string,
    bg: string,
    fg: string,
    w = 384,
    h = 128,
  ): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(w, h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(h * 0.36)}px "Baloo Da 2", "Noto Sans Bengali", sans-serif`;
    ctx.fillText(title, w / 2, h * 0.42);
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.round(h * 0.2)}px "Anek Bangla", "Noto Sans Bengali", sans-serif`;
    ctx.fillText(sub, w / 2, h * 0.75);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public dispose(): void {
    this.roadAsphalt.dispose();
    this.roadRoughness.dispose();
    this.sidewalkBrick.dispose();
    this.curbStripe.dispose();
    this.waterTex.dispose();
    this.facadeTextures.forEach((t) => t.dispose());
    this.shopSignTextures.forEach((t) => t.dispose());
    this.billboardTextures.forEach((t) => t.dispose());
  }
}

export function buildRickshawArtTexture(slogan: string, bg: string, accent: string, plateText: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  // Rich painted background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Ornamental border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);
  ctx.strokeStyle = '#ff3fa4';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, 468, 212);

  // Decorative lotus/flower medallions on sides
  const drawFlower = (cx: number, cy: number) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#ff3fa4' : '#2ee6ff';
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 12, 7, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffcb1f';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  };
  drawFlower(70, 95);
  drawFlower(442, 95);

  // Center banner text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Baloo Da 2", "Noto Sans Bengali", sans-serif';
  ctx.fillText('মামার রাস্তা', 256, 72);

  ctx.fillStyle = accent;
  ctx.font = 'bold 28px "Anek Bangla", "Noto Sans Bengali", sans-serif';
  ctx.fillText(slogan, 256, 126);

  // Bottom number plate box
  ctx.fillStyle = '#f8f9fa';
  ctx.fillRect(126, 166, 260, 52);
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 4;
  ctx.strokeRect(126, 166, 260, 52);
  ctx.fillStyle = '#065f46';
  ctx.font = 'bold 23px "Anek Bangla", "Noto Sans Bengali", sans-serif';
  ctx.fillText(plateText, 256, 193);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

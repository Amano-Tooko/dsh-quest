import * as THREE from 'three';

const FONT = '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif';

function wrap(ctx, text, maxWidth) {
  const lines = [];
  let cur = '';
  for (const ch of String(text || '')) {
    if (ctx.measureText(cur + ch).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** 一张节点拍立得：象牙白厚相纸 + 烫金边 + 深绿窗 */
export function makeCardTexture(node, domain) {
  const W = 224, H = 280;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  // ivory paper
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#fffdf4');
  bg.addColorStop(0.6, '#f9efd8');
  bg.addColorStop(1, '#efdfc0');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  // gold outer borders
  g.strokeStyle = '#b8943f'; g.lineWidth = 6; g.strokeRect(4, 4, W - 8, H - 8);
  g.strokeStyle = '#efd88f'; g.lineWidth = 1.5; g.strokeRect(10, 10, W - 20, H - 20);

  // deep green window
  const wx = 20, wy = 22, ww = W - 40, wh = 154;
  const wg = g.createLinearGradient(0, wy, 0, wy + wh);
  wg.addColorStop(0, '#0d3327');
  wg.addColorStop(1, '#1c5c45');
  g.fillStyle = wg;
  g.beginPath();
  g.roundRect ? g.roundRect(wx, wy, ww, wh, 10) : g.rect(wx, wy, ww, wh);
  g.fill();
  g.strokeStyle = '#d9ba63'; g.lineWidth = 2;
  g.beginPath();
  g.roundRect ? g.roundRect(wx, wy, ww, wh, 10) : g.rect(wx, wy, ww, wh);
  g.stroke();

  // domain name (big, centered in window)
  const dname = String(domain?.name || '—');
  let fs = 30;
  let lines;
  for (; fs >= 17; fs -= 2) {
    g.font = `bold ${fs}px ${FONT}`;
    lines = wrap(g, dname, ww - 22);
    if (lines.length <= 3) break;
  }
  g.fillStyle = '#ffe9a8';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lh = fs + 6;
  const startY = wy + wh / 2 - ((lines.length - 1) * lh) / 2;
  lines.slice(0, 3).forEach((ln, k) => g.fillText(ln, W / 2, startY + k * lh));

  // node name (small, dark, below window)
  const nname = String(node?.i || '');
  g.font = `600 15px ${FONT}`;
  g.fillStyle = '#3b3a33';
  g.textAlign = 'left';
  const nlines = wrap(g, nname, W - 48).slice(0, 4);
  nlines.forEach((ln, k) => g.fillText(ln, 24, 200 + k * 19));

  // tiny verdict dot
  const v = node?.v ?? 4;
  const dot = v === 0 ? '#2f9e6f' : v === 1 ? '#c99a1e' : v === 2 ? '#c2534b' : v === 3 ? '#8b8b8b' : '#5b6b7a';
  g.fillStyle = dot;
  g.beginPath(); g.arc(W - 30, H - 30, 6, 0, Math.PI * 2); g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 树顶发光五角星（含光晕） */
export function makeStarTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(255,244,205,0.95)');
  rg.addColorStop(0.22, 'rgba(255,210,110,0.55)');
  rg.addColorStop(0.55, 'rgba(255,180,60,0.14)');
  rg.addColorStop(1, 'rgba(255,170,30,0)');
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  g.beginPath();
  const spikes = 5, outer = 82, inner = 36;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + i * Math.PI / spikes;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  const sg = g.createRadialGradient(0, 0, 2, 0, 0, outer);
  sg.addColorStop(0, '#fffbe8'); sg.addColorStop(0.6, '#fff0b0'); sg.addColorStop(1, '#ffd45e');
  g.fillStyle = sg; g.shadowColor = '#ffd45e'; g.shadowBlur = 20;
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

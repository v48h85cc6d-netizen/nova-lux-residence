import * as THREE from 'three'

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}

function toTex(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Seeded PRNG so procedural textures are stable between visits. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}

/**
 * Large-format honed stone cladding (warm cream travertine look), 1 texture
 * unit = `panel` metres. Joints are drawn every panel.
 */
export function stoneCladding(seed = 7): { map: THREE.Texture; rough: THREE.Texture } {
  const S = 1024
  const [c, g] = canvas(S, S)
  const r = rng(seed)
  g.fillStyle = '#e8dccb'
  g.fillRect(0, 0, S, S)
  // panel colour variation, 2 cols × 4 rows (each panel 0.6 m wide × 0.3 m)
  const cols = 2
  const rows = 4
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const v = (r() - 0.5) * 14
      g.fillStyle = `rgb(${232 + v},${220 + v},${203 + v * 0.9})`
      g.fillRect((x * S) / cols, (y * S) / rows, S / cols, S / rows)
    }
  // fine travertine veining
  for (let i = 0; i < 1600; i++) {
    const x = r() * S
    const y = r() * S
    const l = 8 + r() * 60
    g.strokeStyle = `rgba(${150 + r() * 40},${130 + r() * 30},${100 + r() * 30},${0.05 + r() * 0.08})`
    g.lineWidth = 0.6 + r() * 1.6
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + l, y + (r() - 0.5) * 4)
    g.stroke()
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(90,70,50,${r() * 0.05})`
    g.fillRect(r() * S, r() * S, 1.5, 1.5)
  }
  // joints
  g.strokeStyle = 'rgba(120,104,84,0.55)'
  g.lineWidth = 3
  for (let x = 0; x <= cols; x++) {
    g.beginPath()
    g.moveTo((x * S) / cols, 0)
    g.lineTo((x * S) / cols, S)
    g.stroke()
  }
  for (let y = 0; y <= rows; y++) {
    g.beginPath()
    g.moveTo(0, (y * S) / rows)
    g.lineTo(S, (y * S) / rows)
    g.stroke()
  }
  const map = toTex(c, true, true)
  // roughness: joints rougher
  const [c2, g2] = canvas(256, 256)
  g2.fillStyle = 'rgb(150,150,150)'
  g2.fillRect(0, 0, 256, 256)
  g2.strokeStyle = 'rgb(240,240,240)'
  g2.lineWidth = 2
  for (let x = 0; x <= cols; x++) {
    g2.beginPath()
    g2.moveTo((x * 256) / cols, 0)
    g2.lineTo((x * 256) / cols, 256)
    g2.stroke()
  }
  for (let y = 0; y <= rows; y++) {
    g2.beginPath()
    g2.moveTo(0, (y * 256) / rows)
    g2.lineTo(256, (y * 256) / rows)
    g2.stroke()
  }
  return { map, rough: toTex(c2, false, true) }
}

/** Polished dark marble with gold veins (core cladding). */
export function darkMarble(seed = 3): THREE.Texture {
  const S = 1024
  const [c, g] = canvas(S, S)
  const r = rng(seed)
  const grad = g.createLinearGradient(0, 0, S, S)
  grad.addColorStop(0, '#141416')
  grad.addColorStop(1, '#1d1c1e')
  g.fillStyle = grad
  g.fillRect(0, 0, S, S)
  for (let k = 0; k < 14; k++) {
    let x = r() * S
    let y = r() * S
    g.beginPath()
    g.moveTo(x, y)
    for (let i = 0; i < 40; i++) {
      x += (r() - 0.35) * 40
      y += (r() - 0.5) * 40
      g.lineTo(x, y)
    }
    g.strokeStyle = r() > 0.6 ? `rgba(196,160,96,${0.25 + r() * 0.3})` : `rgba(210,210,210,${0.05 + r() * 0.12})`
    g.lineWidth = 0.6 + r() * 1.8
    g.stroke()
  }
  return toTex(c, true, true)
}

/**
 * Warm interior seen through glazing at dusk: sheer curtains, a cove-lit
 * ceiling and soft furniture silhouettes. `kind` changes the composition.
 */
export function interiorCard(seed: number, kind: 'home' | 'cafe' | 'boutique' | 'lobby' = 'home'): THREE.Texture {
  const W = 512
  const H = 384
  const [c, g] = canvas(W, H)
  const r = rng(seed)
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#ffcf8a')
  bg.addColorStop(0.18, '#e9a85c')
  bg.addColorStop(0.65, '#8a5a2c')
  bg.addColorStop(1, '#3b2614')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  // ceiling glow pools
  for (let i = 0; i < 4; i++) {
    const x = (i + 0.5) * (W / 4) + (r() - 0.5) * 30
    const rg = g.createRadialGradient(x, 10, 2, x, 30, 140)
    rg.addColorStop(0, 'rgba(255,240,210,0.95)')
    rg.addColorStop(1, 'rgba(255,200,120,0)')
    g.fillStyle = rg
    g.fillRect(0, 0, W, H)
  }
  if (kind === 'home' || kind === 'lobby') {
    // pendant ring light
    if (r() > 0.4) {
      g.strokeStyle = 'rgba(255,236,200,0.95)'
      g.lineWidth = 3
      g.beginPath()
      g.ellipse(W * (0.35 + r() * 0.3), 70, 40, 8, 0, 0, Math.PI * 2)
      g.stroke()
    }
    // sofa silhouette
    g.fillStyle = 'rgba(70,45,25,0.85)'
    const sx = W * (0.15 + r() * 0.3)
    g.fillRect(sx, H * 0.68, W * 0.4, H * 0.14)
    g.fillRect(sx, H * 0.6, W * 0.06, H * 0.22)
    g.fillStyle = 'rgba(240,226,205,0.55)'
    g.fillRect(sx + 20, H * 0.62, W * 0.32, H * 0.08)
    // lamp
    g.fillStyle = 'rgba(255,230,180,0.9)'
    g.fillRect(W * 0.8, H * 0.45, 26, 30)
  } else if (kind === 'cafe') {
    for (let i = 0; i < 5; i++) {
      const x = 40 + i * 95 + r() * 10
      g.fillStyle = 'rgba(60,38,20,0.9)'
      g.fillRect(x, H * 0.7, 60, 8)
      g.fillRect(x + 27, H * 0.7, 6, 60)
      g.strokeStyle = 'rgba(255,230,180,0.9)'
      g.lineWidth = 2
      g.beginPath()
      g.ellipse(x + 30, 60 + (i % 2) * 18, 26, 6, 0, 0, Math.PI * 2)
      g.stroke()
    }
  } else {
    // boutique: clothing rails
    for (let k = 0; k < 3; k++) {
      const y = H * 0.38 + k * 6
      const x0 = 30 + k * 160
      g.fillStyle = 'rgba(215,178,110,0.95)'
      g.fillRect(x0, y, 140, 4)
      for (let i = 0; i < 14; i++) {
        const t = r()
        g.fillStyle = t > 0.6 ? 'rgba(25,22,20,0.95)' : t > 0.3 ? 'rgba(220,210,195,0.95)' : 'rgba(120,90,60,0.95)'
        g.fillRect(x0 + 4 + i * 9.5, y + 4, 8, 90 + r() * 40)
      }
    }
  }
  // sheer curtains at the sides
  for (let i = 0; i < 2; i++) {
    const x = i === 0 ? 0 : W - 70
    const cg = g.createLinearGradient(x, 0, x + 70, 0)
    cg.addColorStop(0, 'rgba(255,246,230,0.55)')
    cg.addColorStop(1, 'rgba(255,246,230,0.15)')
    g.fillStyle = cg
    g.fillRect(x, 0, 70, H)
    for (let k = 0; k < 9; k++) {
      g.fillStyle = 'rgba(255,255,255,0.08)'
      g.fillRect(x + k * 8, 0, 3, H)
    }
  }
  return toTex(c)
}

/** Building signage: building icon + NOVA LUX + RESIDENCE (gold, emissive). */
export function signage(): THREE.Texture {
  const W = 1024
  const H = 512
  const [c, g] = canvas(W, H)
  g.clearRect(0, 0, W, H)
  const gold = g.createLinearGradient(0, 0, 0, H)
  gold.addColorStop(0, '#fff2cf')
  gold.addColorStop(0.5, '#f1cf86')
  gold.addColorStop(1, '#d6a85a')
  g.strokeStyle = gold
  g.fillStyle = gold
  g.lineWidth = 6
  g.lineJoin = 'round'
  // icon
  const cx = W / 2
  g.beginPath()
  g.moveTo(cx - 90, 180)
  g.lineTo(cx - 90, 110)
  g.lineTo(cx - 55, 110)
  g.moveTo(cx - 55, 180)
  g.lineTo(cx - 55, 50)
  g.lineTo(cx + 5, 50)
  g.lineTo(cx + 5, 180)
  g.moveTo(cx + 5, 85)
  g.lineTo(cx + 55, 85)
  g.lineTo(cx + 55, 180)
  g.moveTo(cx + 55, 125)
  g.lineTo(cx + 90, 125)
  g.lineTo(cx + 90, 180)
  g.stroke()
  for (let i = 0; i < 4; i++) {
    g.fillRect(cx - 40, 68 + i * 26, 12, 12)
    g.fillRect(cx - 18, 68 + i * 26, 12, 12)
  }
  g.beginPath()
  g.moveTo(cx - 170, 196)
  g.quadraticCurveTo(cx, 170, cx + 170, 196)
  g.stroke()
  g.textAlign = 'center'
  g.textBaseline = 'alphabetic'
  g.font = '600 150px "Cormorant Garamond", Georgia, serif'
  g.fillText('NOVA LUX', cx, 352)
  g.font = '500 54px "Manrope", Arial, sans-serif'
  ;(g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '22px'
  g.fillText('RESIDENCE', cx + 11, 440)
  return toTex(c)
}

/** Soft vertical wash used for up/down wall lights and LED glow. */
export function washTexture(): THREE.Texture {
  const W = 128
  const H = 512
  const [c, g] = canvas(W, H)
  const id = g.createImageData(W, H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2)
      const dy = Math.abs(y - H / 2) / (H / 2)
      const spread = 0.25 + 0.75 * dy
      const a = Math.max(0, 1 - Math.abs(dx) / spread) ** 2 * Math.max(0, 1 - dy) ** 1.4
      const i = (y * W + x) * 4
      id.data[i] = 255
      id.data[i + 1] = 214
      id.data[i + 2] = 150
      id.data[i + 3] = Math.min(255, a * 255)
    }
  g.putImageData(id, 0, 0)
  return toTex(c)
}

export function radialGlow(): THREE.Texture {
  const S = 128
  const [c, g] = canvas(S, S)
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  rg.addColorStop(0, 'rgba(255,225,170,1)')
  rg.addColorStop(0.35, 'rgba(255,200,130,0.35)')
  rg.addColorStop(1, 'rgba(255,190,120,0)')
  g.fillStyle = rg
  g.fillRect(0, 0, S, S)
  return toTex(c)
}

/** Hand-loomed rug with a subtle border. */
export function rugTexture(seed: number, base: string, line: string): THREE.Texture {
  const S = 512
  const [c, g] = canvas(S, S)
  const r = rng(seed)
  g.fillStyle = base
  g.fillRect(0, 0, S, S)
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.06})`
    g.fillRect(r() * S, r() * S, 2, 2)
  }
  g.strokeStyle = line
  g.lineWidth = 10
  g.strokeRect(26, 26, S - 52, S - 52)
  g.lineWidth = 3
  g.strokeRect(48, 48, S - 96, S - 96)
  return toTex(c)
}

/** Fabric weave (used tinted for upholstery). */
export function weaveTexture(): THREE.Texture {
  const S = 256
  const [c, g] = canvas(S, S)
  const r = rng(11)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, S, S)
  for (let y = 0; y < S; y += 2)
    for (let x = 0; x < S; x += 2) {
      const v = 220 + ((x + y) % 4 === 0 ? 20 : 0) + r() * 15
      g.fillStyle = `rgb(${v},${v},${v})`
      g.fillRect(x, y, 2, 2)
    }
  return toTex(c, true, true)
}

/** Artwork canvas for walls. */
export function artTexture(seed: number): THREE.Texture {
  const W = 384
  const H = 512
  const [c, g] = canvas(W, H)
  const r = rng(seed)
  const palettes = [
    ['#e9e1d4', '#c9a45c', '#2b2a28', '#8c6f4e'],
    ['#efe8dc', '#1e1e1f', '#b98d55', '#d8cbb8'],
    ['#f2ede4', '#6d5a46', '#c4a26a', '#262423'],
  ]
  const p = palettes[seed % palettes.length]
  g.fillStyle = p[0]
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 5; i++) {
    g.fillStyle = p[1 + (i % 3)]
    g.globalAlpha = 0.55 + r() * 0.4
    g.beginPath()
    if (r() > 0.5) g.arc(r() * W, r() * H, 40 + r() * 120, 0, Math.PI * 2)
    else g.rect(r() * W * 0.7, r() * H * 0.7, 40 + r() * 160, 40 + r() * 200)
    g.fill()
  }
  g.globalAlpha = 1
  return toTex(c)
}

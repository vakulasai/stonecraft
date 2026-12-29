import * as THREE from 'three';

function seededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface MaterialConfig {
  map: THREE.CanvasTexture;
  roughness: number;
  metalness: number;
}

export function createSurfaceTexture(
  style: string,
  baseHex: string,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): MaterialConfig {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(style.length * 913 + baseHex.charCodeAt(1) * 37);

  ctx.fillStyle = baseHex || '#e6dfd4';
  ctx.fillRect(0, 0, size, size);

  let roughness = 0.55;
  let metalness = 0.04;

  if (style.startsWith('marble_')) {
    roughness = style === 'marble_calacatta' ? 0.22 : 0.18;
    metalness = 0.06;

    // Subtle tonal clouds
    for (let i = 0; i < 24; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 60 + rand() * 140;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      const shade = style === 'marble_crema' ? 'rgba(182,160,132,0.16)' : 'rgba(155,148,138,0.12)';
      g.addColorStop(0, shade);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Flowing organic marble veins
    const veinCount = style === 'marble_crema' ? 10 : 14;
    for (let v = 0; v < veinCount; v++) {
      ctx.beginPath();
      let x = rand() * size;
      let y = 0;
      ctx.moveTo(x, y);
      while (y < size) {
        x += (rand() - 0.42) * 58;
        y += 24 + rand() * 34;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle =
        style === 'marble_crema'
          ? `rgba(148,120,86,${0.14 + rand() * 0.2})`
          : `rgba(110,104,98,${0.12 + rand() * 0.24})`;
      ctx.lineWidth = 0.8 + rand() * 3.2;
      ctx.stroke();
    }

    // Delicate large-format slab grout seams
    ctx.strokeStyle = 'rgba(105,98,88,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size / 2, size / 2);
    ctx.strokeRect(size / 2, 0, size / 2, size / 2);
    ctx.strokeRect(0, size / 2, size / 2, size / 2);
    ctx.strokeRect(size / 2, size / 2, size / 2, size / 2);
  } else if (style.startsWith('granite_')) {
    roughness = style === 'granite_black_gold' ? 0.34 : 0.24;
    metalness = 0.1;

    // Fine mineral grain speckles
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 2.5;
      const isDark = style === 'granite_black_gold';
      if (isDark) {
        const pick = rand();
        ctx.fillStyle =
          pick > 0.94
            ? 'rgba(186,144,92,0.55)'
            : pick > 0.65
              ? 'rgba(85,82,78,0.35)'
              : 'rgba(18,17,16,0.45)';
      } else {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(90,85,80,0.22)' : 'rgba(245,242,238,0.45)';
      }
      ctx.fillRect(x, y, w, w);
    }

    if (style === 'granite_black_gold') {
      for (let v = 0; v < 6; v++) {
        ctx.beginPath();
        let x = rand() * size;
        let y = 0;
        ctx.moveTo(x, y);
        while (y < size) {
          x += (rand() - 0.5) * 75;
          y += 30 + rand() * 40;
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(176,136,84,${0.25 + rand() * 0.25})`;
        ctx.lineWidth = 1.2 + rand() * 1.8;
        ctx.stroke();
      }
    }
  } else if (style === 'panel_fluted_walnut') {
    roughness = 0.68;
    metalness = 0.02;
    const slats = 16;
    const slatW = size / slats;
    for (let i = 0; i < slats; i++) {
      const x = i * slatW;
      const g = ctx.createLinearGradient(x, 0, x + slatW, 0);
      g.addColorStop(0, 'rgba(38,24,14,0.65)');
      g.addColorStop(0.28, 'rgba(130,92,62,0.22)');
      g.addColorStop(0.65, 'rgba(110,76,48,0.12)');
      g.addColorStop(1, 'rgba(30,18,10,0.72)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, slatW, size);
    }
  } else if (style === 'tile_oak') {
    roughness = 0.62;
    metalness = 0.03;
    const planks = 6;
    const pH = size / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * pH;
      const toneShift = (rand() - 0.5) * 24;
      ctx.fillStyle = `rgba(${150 + toneShift},${118 + toneShift * 0.8},${84 + toneShift * 0.6},0.42)`;
      ctx.fillRect(0, y, size, pH);
      for (let g = 0; g < 18; g++) {
        ctx.strokeStyle = `rgba(76,52,32,${0.08 + rand() * 0.1})`;
        ctx.beginPath();
        const gy = y + rand() * pH;
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(size * 0.3, gy + (rand() - 0.5) * 8, size * 0.7, gy + (rand() - 0.5) * 8, size, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(48,34,22,0.35)';
      ctx.fillRect(0, y, size, 2);
      const jointX = ((p * 173) % size);
      ctx.fillRect(jointX, y, 2, pH);
    }
  } else {
    // Travertine / Porcelain tile grid
    roughness = 0.6;
    metalness = 0.03;
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(130,115,96,0.09)';
      ctx.fillRect(rand() * size, rand() * size, 12 + rand() * 44, 1.5 + rand() * 3);
    }
    ctx.strokeStyle = 'rgba(118,108,94,0.28)';
    ctx.lineWidth = 3;
    for (let r = 0; r <= 2; r++) {
      ctx.beginPath();
      ctx.moveTo(0, (r * size) / 2);
      ctx.lineTo(size, (r * size) / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((r * size) / 2, 0);
      ctx.lineTo((r * size) / 2, size);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  tex.needsUpdate = true;

  return { map: tex, roughness, metalness };
}

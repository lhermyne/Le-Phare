import {createHash} from 'node:crypto';
import {existsSync, writeFileSync} from 'node:fs';

const profile = {
  version: 1,
  width: 1200,
  original: 0.25,
  pitch: 4.5,
  contrast: 1.25,
  brightness: 0.03,
  gamma: 1.10,
  gain: 0.015,
  grain: 3,
  ink: [41, 34, 25],
  paper: [234, 216, 183]
};

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function makeRadialCoverageTable(size = 128) {
  const distances = new Float64Array(size * size);
  let index = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      distances[index++] = dx * dx + dy * dy;
    }
  }
  return distances.sort();
}

function sampleBilinear(gray, width, height, x, y) {
  x = Math.max(0, Math.min(width - 1, x));
  y = Math.max(0, Math.min(height - 1, y));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const fx = x - x0, fy = y - y0;
  const top = gray[y0 * width + x0] * (1 - fx)
    + gray[y0 * width + x1] * fx;
  const bottom = gray[y1 * width + x0] * (1 - fx)
    + gray[y1 * width + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

function deterministicGrain(x, y) {
  let n = Math.imul(x + 1, 374761393)
    ^ Math.imul(y + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}

/**
 * Trame à 45° du démonstrateur. La couverture est calculée une fois par cellule.
 * @param {Float32Array} gray Lumière corrigée, de 0 à 1.
 * @param {number} width Largeur en pixels.
 * @param {number} height Hauteur en pixels.
 * @param {number} pitch Pas de la trame.
 */
function screen(gray, width, height, pitch) {
  const distances = makeRadialCoverageTable();
  const scale = pitch / Math.SQRT2;
  const stride = Math.ceil((width + height) / (2 * scale)) + 1;
  const cells = new Float32Array(stride * stride).fill(NaN);
  const sample = (x, y) => sampleBilinear(gray, width, height, x, y);

  return function inkAt(x, y) {
    const u = (x + y) / (2 * scale);
    const v = (y - x) / (2 * scale);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const key = i * stride + j + Math.ceil(width / (2 * scale));
    if (Number.isNaN(cells[key])) {
      const cx = (i - j) * scale - 0.5;
      const cy = (i + j + 1) * scale - 0.5;
      const d = pitch * 0.23;
      const light = (2 * sample(cx, cy)
        + sample(cx - d, cy) + sample(cx + d, cy)
        + sample(cx, cy - d) + sample(cx, cy + d)) / 6;
      const coverage = clamp01(1 - light + profile.gain * 4 * light * (1 - light));
      cells[key] = coverage === 0 ? -1 : distances[Math.floor(coverage * (distances.length - 1))];
    }
    const dx = u - i - 0.5;
    const dy = v - j - 0.5;
    return dx * dx + dy * dy <= cells[key] ? 1 : 0;
  };
}

/**
 * @param {Buffer} rgb Pixels RGB sur fond blanc, sans canal alpha.
 * @param {number} width Largeur du tirage.
 * @param {number} height Hauteur du tirage.
 * @returns {Buffer} Nouveau tampon RGB, sans modification de l’original.
 */
export function printPhoto(rgb, width, height) {
  const gray = new Float32Array(width * height);
  for (let k = 0; k < gray.length; k++) {
    const i = k * 3;
    const luma = (0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2]) / 255;
    const light = clamp01((luma - 0.5) * profile.contrast + 0.5 + profile.brightness);
    gray[k] = light ** (1 / profile.gamma);
  }

  const inkAt = screen(gray, width, height, Math.max(2.5, profile.pitch * width / 1080));
  const output = Buffer.alloc(rgb.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Quatre sous-pixels sans allouer une seconde photo à double résolution.
      const ink = (inkAt(x + .25, y + .25) + inkAt(x + .75, y + .25)
        + inkAt(x + .25, y + .75) + inkAt(x + .75, y + .75)) / 4;
      const grain = deterministicGrain(x, y) * profile.grain;
      for (let c = 0; c < 3; c++) {
        const index = (y * width + x) * 3 + c;
        const print = profile.paper[c] * (1 - ink) + profile.ink[c] * ink + grain;
        output[index] = Math.round(print * (1 - profile.original) + rgb[index] * profile.original);
      }
    }
  }
  return output;
}

/**
 * @param {Buffer} bytes Photo d’origine téléchargée auprès du média.
 * @param {string} [previous] Empreinte du dernier tirage disponible.
 * @returns {Promise<{hash:string,width:number,height:number}>} Référence du tirage.
 */
export async function develop(bytes, previous) {
  const {default: sharp} = await import('sharp');
  const source = sharp(bytes, {limitInputPixels: 32000000, failOn: 'error'});
  const meta = await source.metadata();
  if (!['jpeg', 'png', 'webp', 'heif', 'gif'].includes(meta.format) || meta.pages > 1) {
    throw new Error('Format non photographique ou animé');
  }
  const rotated = meta.orientation >= 5;
  const width = Math.min(profile.width, rotated ? meta.height : meta.width);
  const height = Math.round(width * (rotated ? meta.width / meta.height : meta.height / meta.width));
  if (width < 320 || height < 100 || height > 2400) throw new Error('Dimensions hors limites');

  const hash = createHash('sha256').update(bytes).update(JSON.stringify({profile, width})).digest('hex');
  const file = 'site/une.webp';
  if (hash !== previous || !existsSync(file)) {
    const rgb = await source.rotate().resize(width, height, {fit: 'fill'})
      .flatten({background: 'white'}).toColourspace('srgb').raw().toBuffer();
    const encoded = await sharp(printPhoto(rgb, width, height), {raw: {width, height, channels: 3}})
      .webp({quality: 94, smartSubsample: true}).toBuffer();
    writeFileSync(file, encoded);
  }
  return {hash, width, height};
}

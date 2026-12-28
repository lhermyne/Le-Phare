import {createHash} from 'node:crypto';
import {existsSync, writeFileSync} from 'node:fs';
import {profile, printPhoto} from '../../site/similigravure.mjs';
export {printPhoto};

/**
 * @param {Buffer} bytes Photo d’origine téléchargée auprès du média.
 * @param {string} [previous] Empreinte du dernier tirage disponible.
 * @param {string} [file] Destination du tirage.
 * @returns {Promise<{hash:string,width:number,height:number}>} Référence du tirage.
 */
export async function develop(bytes, previous, file = 'site/une.webp') {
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

  if (hash !== previous || !existsSync(file)) {
    const rgb = await source.rotate().resize(width, height, {fit: 'fill'})
      .flatten({background: 'white'}).toColourspace('srgb').raw().toBuffer();
    const encoded = await sharp(printPhoto(rgb, width, height), {raw: {width, height, channels: 3}})
      .webp({quality: 94, smartSubsample: true}).toBuffer();
    writeFileSync(file, encoded);
  }
  return {hash, width, height};
}

import {printPhoto} from './similigravure.mjs';

/** Applique la trame en mémoire sur l’appareil du lecteur.
 * @param {HTMLImageElement} image
 * @returns {HTMLCanvasElement}
 */
export function printImage(image) {
  const w=Math.min(image.naturalWidth,1200);
  const h=Math.round(image.naturalHeight*w/image.naturalWidth);
  if(!w||!h||h>3200)throw Error('Dimensions');
  const sheet=document.createElement('canvas');
  sheet.width=w;sheet.height=h;
  const pen=sheet.getContext('2d');
  pen.fillStyle='white';pen.fillRect(0,0,w,h);
  pen.drawImage(image,0,0,w,h);
  const pixels=pen.getImageData(0,0,w,h);
  const rgb=new Uint8Array(w*h*3);
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4){
    rgb[i]=pixels.data[j];rgb[i+1]=pixels.data[j+1];rgb[i+2]=pixels.data[j+2];
  }
  const printed=printPhoto(rgb,w,h);
  for(let i=0,j=0;i<printed.length;i+=3,j+=4){
    pixels.data[j]=printed[i];pixels.data[j+1]=printed[i+1];pixels.data[j+2]=printed[i+2];
  }
  pen.putImageData(pixels,0,0);
  return sheet;
}

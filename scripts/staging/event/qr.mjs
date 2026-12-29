import {crc32, deflateSync} from 'node:zlib';
import {drawReferralQR} from '../../../portal/affiliate-office/referral-qr.mjs';

// A lossless grayscale raster of the existing local QR encoder. Preserve its
// four-module quiet zone. No service receives the event or customer URL.
function word(n){ const b=Buffer.alloc(4); b.writeUInt32BE(n); return b; }
function chunk(type,bytes){
  const body=Buffer.concat([Buffer.from(type),bytes]);
  return Buffer.concat([word(bytes.length),body,word(crc32(body))]);
}
export function png(url){
  let rows;
  const ctx={fillRect(x,y,w,h){
    if (!rows)rows=Array.from({length:h},()=>Buffer.alloc(w+1));
    for(let i=y;i<y+h;i++)rows[i].fill(this.fillStyle==='#ffffff'?255:0,x+1,x+1+w);
  }};
  const canvas={getContext:()=>ctx};
  drawReferralQR(url,canvas);
  const header=Buffer.concat([word(canvas.width),word(canvas.height),Buffer.from([8,0,0,0,0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.concat(rows))),chunk('IEND',Buffer.alloc(0))]);
}

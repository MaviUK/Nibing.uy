"use strict";
const {deflateSync}=require("node:zlib");
const FONT = {
 A:'0e11111f111111', B:'1e11111e11111e', C:'0f10101010100f',
 D:'1e11111111111e', E:'1f10101e10101f', F:'1f10101e101010',
 G:'0f10101311110f', H:'1111111f111111', I:'0e04040404040e',
 J:'0702020212120c', K:'11121418141211', L:'1010101010101f',
 M:'111b1515111111', N:'11191915131311', O:'0e11111111110e',
 P:'1e11111e101010', Q:'0e11111115120d', R:'1e11111e141211',
 S:'0f10100e01011e', T:'1f040404040404', U:'1111111111110e',
 V:'11111111110a04', W:'11111115151b11', X:'11110a040a1111',
 Y:'11110a04040404', Z:'1f01020408101f',
 '0':'0e11131519110e','1':'040c040404040e','2':'0e11010204081f',
 '3':'1e01010e01011e','4':'02060a121f0202','5':'1f10101e01011e',
 '6':'0e10101e11110e','7':'1f010204080808','8':'0e11110e11110e',
 '9':'0e11110f01010e',
 '?':'0e110102040004','!':'04040404040004',
 "'":'04040800000000', '-':'0000001f000000',
 ',':'00000000000408', '.':'00000000000004', ':':'00040000040000',
 '+':'0004041f040400', '(':'02040808080402', ')':'08040202020408',
 ' ':'00000000000000'
};


function crc32(buffer) {
  let crc = 0xffffffff;
  for (const b of buffer) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}


// Only render a validated, minimal award payload. No identity or history.
const GOLD=[255,207,74], NAVY=[16,19,49], PANEL=[32,40,76],
 WHITE=[255,255,255], MINT=[134,228,172];
const colours={Black:[85,85,85],Brown:[153,100,70],Blue:[48,123,216],Green:[40,134,74]};
function renderStreakCard(award){
 const rows=award.rows;
 const W=1080,H=rows.length?310+rows.length*112+(award.perfect?90:0):150;
  const raw = Buffer.alloc(H * (W * 3 + 1));
  const stride = W * 3 + 1;
  function rect(x, y, w, h, color) {
    for (let row = Math.max(0,y); row < Math.min(H,y+h); row++) {
      let offset = row * stride + 1 + Math.max(0,x) * 3;
      for (let col = Math.max(0,x); col < Math.min(W,x+w); col++) {
        raw[offset++] = color[0];
        raw[offset++] = color[1];
        raw[offset++] = color[2];
      }
    }
  }
  function line(text, y, scale, color) {
    const width = (text.length * 6 - 1) * scale;
    let x = Math.floor((W - width) / 2);
    for (const char of text) {
      const glyph = FONT[char] || FONT['?'];
      for (let r=0; r<7; r++) {
        const bits = parseInt(glyph.slice(r*2, r*2+2),16);
        for (let c=0; c<5; c++) {
          if (bits & (1 << (4-c))) rect(x+c*scale, y+r*scale, scale, scale, color);
        }
      }
      x += 6 * scale;
    }
  }

 function text(s,y,scale,color){line(s.toUpperCase(),y,scale,color);}
 rect(0,0,W,H,NAVY);
 if(!rows.length){
  text("THANK YOU FOR YOUR SUPPORT!",52,6,GOLD);
 } else {
  rect(0,0,W,75,GOLD);
  text("ACHIEVEMENT UNLOCKED",16,6,NAVY);
  text("CONGRATULATIONS!",98,8,GOLD);
  text("YOU'RE ON A STREAK!",178,7,WHITE);
  for(let i=0;i<rows.length;i++){
   const row=rows[i],y=248+i*112;
   rect(24,y,W-48,96,PANEL);
   const c=colours[row.label]||[110,120,140];
   rect(44,y+15,42,52,c);rect(40,y+10,50,9,c);
   rect(50,y+69,12,10,[0,0,0]);rect(72,y+69,12,10,[0,0,0]);
   // Keep the two lines readable even for mixed-colour legacy jobs.
   const labelScale=Math.max(3,Math.min(5,Math.floor((W-220)/(row.display.length*6))));
   text(row.display,y+10,labelScale,WHITE);
   text(String(row.streak)+" CONSECUTIVE CLEANS",y+51,5,GOLD);
  }
  let y=248+rows.length*112;
  if(award.perfect){text("PERFECT STREAK!",y+8,8,MINT);y+=90;}
  text("KEEP IT GOING IN 2027!",y+12,5,MINT);
 }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W,0);
  ihdr.writeUInt32BE(H,4);
  ihdr[8]=8; ihdr[9]=2; // RGB, eight bits per channel
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',ihdr),
    chunk('IDAT',deflateSync(raw)),
    chunk('IEND',Buffer.alloc(0))
  ]);
}
module.exports={renderStreakCard};

"use strict";
const {deflateSync}=require("node:zlib");
const {formatVisitDate}=require("./christmasYearReview.js");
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



// Email-safe original retro pixel lettering. The height follows the number
// of verified subscription rows; no remote fonts or browser scripts.
const NAVY=[16,19,49], PANEL=[32,40,76], GOLD=[255,207,74],
 WHITE=[255,255,255], MINT=[134,228,172], ICE=[178,211,244], RED=[169,47,69];
const COLORS={Black:[85,85,85],Brown:[153,100,70],Blue:[48,123,216],Green:[40,134,74]};
function renderYearReview(card,{summaryOnly=false,detailedGrid=false}={}){
 const gridMode=summaryOnly||detailedGrid;
 const rows=card?.rows||[];
 if(rows.length>50)throw Error("review_too_many_rows_for_email");
 // Bound image memory for exceptional histories; the HTML review lists all visits.
 const visits=!summaryOnly&&card?.skips>0?(card.skipVisits?.length?card.skipVisits.slice(0,100).map(v=>v.label+" - "+formatVisitDate(v.date)):["Bin and date details not verified"]):[];
 if(!summaryOnly&&card?.skipVisits?.length>100)visits.push((card.skipVisits.length-100)+" MORE RECORDED VISITS");
 const reasonHeight=visits.length?68+visits.length*43:0;
 const W=1080, H=card?(gridMode?622:752)+Math.max(1,rows.length)*124+reasonHeight:164;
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
  function line(text, y, scale, color, center=W/2) {
    const width = (text.length * 6 - 1) * scale;
    let x = Math.floor(center - width / 2);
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

 function text(s,y,scale,color,center=W/2,available=W-64){s=String(s).toUpperCase();line(s,y,Math.max(1,Math.min(scale,Math.floor(available/(6*Math.max(1,s.length))))),color,center);}
 rect(0,0,W,H,NAVY);
 if(!card){
  text("THANK YOU FOR YOUR SUPPORT!",29,6,GOLD);
  text("MERRY CHRISTMAS FROM NI BIN GUY",99,5,WHITE);
 }else{
  rect(0,0,W,84,GOLD);
  text("YOUR 2026 YEAR IN REVIEW",18,6,NAVY);
  function stat(label,value,y){
   rect(25,y,W-50,102,PANEL);
   text(label,y+10,5,ICE);
   text(value,y+53,6,GOLD);
  }
  if(gridMode){
   const tile=(x,y,labelA,labelB,value)=>{
    const width=506,center=x+width/2;
    rect(x,y,width,150,PANEL);
    text(labelA,y+12,5,ICE,center,width-30);
    text(labelB,y+53,5,ICE,center,width-30);
    text(value,y+96,7,GOLD,center,width-30);
   };
   tile(25,101,"BIN CLEANS","COMPLETED",card.cleans);
   tile(549,101,"RECORDED SKIPPED","VISITS",card.skips);
   tile(25,267,"BEST STREAK","IN 2026",card.best);
   tile(549,267,"ACTIVE FOUR-WEEKLY","BINS",card.activeBins===null?"NOT VERIFIED":card.activeBins);
   if(visits.length){
    rect(25,435,W-50,reasonHeight-14,PANEL);
    text("MISSED BIN CLEANS IN 2026",446,5,ICE);
    visits.forEach((visit,i)=>text(visit,490+i*43,5,WHITE));
   }
  }else{
  stat("BIN CLEANS COMPLETED",card.cleans,101);
  stat("RECORDED SKIPPED VISITS",card.skips,217);
  if(visits.length){
   rect(25,333,W-50,reasonHeight-14,PANEL);
   text("SKIPPED VISITS THIS YEAR",344,5,ICE);
   visits.forEach((visit,i)=>text(visit,388+i*43,5,WHITE));
  }
  stat("BEST STREAK IN 2026",card.best+" CLEANS",333+reasonHeight);
  stat("ACTIVE FOUR-WEEKLY BINS",card.activeBins===null?"NOT VERIFIED":card.activeBins,449+reasonHeight);
  }
  const offset=gridMode?-130:0;
  text("CURRENT STREAKS BY BIN",574+reasonHeight+offset,6,WHITE);
  if(!rows.length){
   rect(25,635+reasonHeight+offset,W-50,105,PANEL);
   text(card.activeJobs===null?"SUBSCRIPTIONS NOT VERIFIED":"NO ACTIVE FOUR-WEEKLY JOBS",666+reasonHeight+offset,5,ICE);
  } else rows.forEach((r,i)=>{
   const y=635+reasonHeight+offset+i*124;
   rect(25,y,W-50,106,PANEL);
   rect(48,y+23,42,56,COLORS[r.label]||ICE);
   rect(43,y+17,52,10,COLORS[r.label]||ICE);
   rect(53,y+80,10,9,NAVY);rect(76,y+80,10,9,NAVY);
   text(r.display,y+11,5,WHITE);
   text(r.streak===null?"NOT VERIFIED":r.streak+" CLEANS",y+56,6,GOLD);
  });
  const y=635+reasonHeight+offset+Math.max(1,rows.length)*124;
  rect(25,y,W-50,52,RED);
  text(card.perfect?"PERFECT CURRENT STREAK":card.badge,y+8,5,WHITE);
  text("DATA THROUGH "+card.asOf,y+65,4,ICE);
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
module.exports={renderYearReview};

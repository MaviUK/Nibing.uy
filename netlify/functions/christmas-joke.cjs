const { createHash, randomInt } = require('node:crypto');
const { deflateSync } = require('node:zlib');

// Christmas 2026 campaign. Append new jokes in a new campaign version;
// changing the order here would change a returning customer's assigned joke.
const JOKES = Object.freeze([
  ["Why did Santa give the wheelie bin a Christmas present?", "Because it had bin good all year!"],
  ["Why was the wheelie bin on Santa's naughty list?", "It kept talking rubbish!"],
  ["What do wheelie bins sing at Christmas?", "We wheelie wish you a Merry Christmas!"],
  ["What do you call a snowman who cleans wheelie bins?", "Frosty the Bin Man!"],
  ["Why does the recycling bin love Boxing Day?", "Because it gets all the boxes!"],
  ["What did the bin say when it opened its present?", "I've bin waiting all year for this!"],
  ["What's a wheelie bin's favourite Christmas film?", "The Grinch Who Stole Bin Day!"],
  ["Why did the bin get a Christmas bonus?", "It put up with everyone's rubbish all year!"],
  ["What do wheelie bins want for Christmas?", "A lid-tle peace and quiet!"],
  ["How did the bin get home from the Christmas party?", "It rolled home!"],
  ["What do you call a bin cleaner who helps Santa?", "S-elf-employed!"],
  ["Why did Santa take a green bin to the North Pole?", "He wanted a greener Christmas!"],
  ["Why did the bin love the Christmas crackers?", "It always got the rubbish jokes!"],
  ["What did the wrapping paper say to the recycling bin?", "That's a wrap!"],
  ["What did Santa say to the freshly cleaned bin?", "Ho ho ho, that's wheelie clean!"],
  ["Why did the bin refuse to sing Christmas carols?", "It didn't want to sound rubbish!"],
  ["Why did Santa clean his wheelie bin?", "He wanted a fresh Claus!"],
  ["Why did the wheelie bin wear a scarf?", "It was a little bin chilly!"],
  ["What did the bin say on New Year's Eve?", "Out with the old rubbish!"],
  ["What's a wheelie bin's New Year's resolution?", "To stop carrying last year's rubbish!"]
]);

// No customer records are accessed. A reference is only a stable seed for
// selection. Do not log it or use it for open tracking.
function pickJoke(ref) {
  if (typeof ref !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(ref)) {
    return randomInt(JOKES.length);
  }
  return createHash('sha256')
    .update('ni-bin-guy/christmas-2026:')
    .update(ref.toUpperCase())
    .digest().readUInt32BE(0) % JOKES.length;
}

// Compact, original 5x7 pixel lettering. Each pair of hexadecimal digits
// encodes one row. Render a PNG (not SVG, script or an HTML iframe) for mail.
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
 ' ':'00000000000000'
};

function wrap(text, limit) {
  const lines = [];
  let line = '';
  for (const word of text.toUpperCase().split(/\s+/)) {
    if (line && line.length + 1 + word.length > limit) {
      lines.push(line);
      line = '';
    }
    line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  return lines;
}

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

function renderJoke(index) {
  const [question, answer] = JOKES[index];
  const q = wrap(question, 25);
  const a = wrap(answer, 22);
  const W = 1080;
  const qStep = 63, aStep = 72;
  const H = 76 + q.length * qStep + a.length * aStep;
  const colors = {
    cream: [255,243,206], navy: [25,36,58],
    green: [23,99,68], gold: [231,185,68]
  };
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
  rect(0,0,W,H,colors.cream);
  q.forEach((t,i)=>line(t,22+i*qStep,7,colors.navy));
  const dividerY=24+q.length*qStep;
  rect(440,dividerY,200,6,colors.gold);
  a.forEach((t,i)=>line(t,dividerY+25+i*aStep,8,colors.green));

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
const cached = new Map();

async function handler(event) {
  const headers = {
    'Content-Type':'image/png',
    'Cache-Control':'private, no-store, max-age=0',
    'Netlify-CDN-Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff'
  };
  const method = event.httpMethod || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    return { statusCode:405, headers:{Allow:'GET, HEAD'}, body:'Method not allowed' };
  }
  const index = pickJoke(event.queryStringParameters?.ref);
  if (!cached.has(index)) cached.set(index,renderJoke(index).toString('base64'));
  return {statusCode:200,headers,isBase64Encoded:true,body:method==='HEAD'?'':cached.get(index)};
}
module.exports = { handler, pickJoke, renderJoke, JOKES };

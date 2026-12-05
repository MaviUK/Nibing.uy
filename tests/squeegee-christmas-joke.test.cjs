const test = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');
const { handler, pickJoke, renderJoke, JOKES } = require('../netlify/functions/christmas-joke.cjs');

test('Christmas campaign contains 20 different joke pairs and assigns stable variants', () => {
  assert.equal(JOKES.length,20);
  assert.equal(new Set(JOKES.map(([q])=>q)).size,20);
  const assignments = new Set();
  for(let i=0;i<300;i++){
    const ref='CUS'+(10000000+i);
    const index=pickJoke(ref);
    assert.ok(index>=0 && index<20);
    assert.equal(index,pickJoke(ref));
    assignments.add(index);
  }
  assert.equal(assignments.size,20);
});

test('all 20 Christmas joke PNGs are valid, distinct RGB raster images', () => {
  const images = new Set();
  for (let index=0;index<JOKES.length;index++){
    const png=renderJoke(index);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    const width=png.readUInt32BE(16), height=png.readUInt32BE(20);
    assert.equal(width,1080);
    assert.ok(height>=200 && height<=700);
    const chunks=[];
    let offset=8;
    while(offset<png.length){
      const len=png.readUInt32BE(offset);
      const type=png.toString('ascii',offset+4,offset+8);
      if(type==='IDAT') chunks.push(png.subarray(offset+8,offset+8+len));
      offset+=12+len;
    }
    assert.equal(offset,png.length);
    assert.equal(inflateSync(Buffer.concat(chunks)).length,(width*3+1)*height);
    images.add(png.toString('base64'));
  }
  assert.equal(images.size,20);
});

test('email endpoint serves image/png with caching disabled and no account data lookup', async () => {
  const event={httpMethod:'GET',queryStringParameters:{ref:'CUS40768366'}};
  const a=await handler(event);
  const b=await handler(event);
  assert.equal(a.statusCode,200);
  assert.equal(a.headers['Content-Type'],'image/png');
  assert.match(a.headers['Cache-Control'],/no-store/);
  assert.equal(a.isBase64Encoded,true);
  assert.equal(a.body,b.body);
  assert.equal((await handler({httpMethod:'GET',queryStringParameters:{ref:'[customerRef]'}})).statusCode,200);
  assert.equal((await handler({httpMethod:'GET'})).statusCode,200);
  assert.equal((await handler({httpMethod:'POST'})).statusCode,405);
});
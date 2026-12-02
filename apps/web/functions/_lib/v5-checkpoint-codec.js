// Inside AES-GCM only: encoding for large V5 private R2 checkpoints.
// Historic checkpoints contain raw UTF-8 JSON. New large checkpoints use a
// distinct binary header followed by gzip. Never compress before consent,
// expose public storage, or depend on external libraries/CPU-heavy loops.
const enc=new TextEncoder(),dec=new TextDecoder();
const HEADER=enc.encode('HHBA-V5-GZIP-1\n');
const MIN_BYTES=4096,MAX_DECODED_BYTES=32*1024*1024;
const tagged=bytes=>bytes.length>=HEADER.length&&HEADER.every((value,i)=>bytes[i]===value);

export async function v5CheckpointEncode(json,{minBytes=MIN_BYTES}={}){
 const bytes=enc.encode(json);
 if(bytes.length<minBytes||typeof CompressionStream!=='function')return bytes;
 // Cloudflare Workers and Node 22 implement Web CompressionStream.
 const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
 const zipped=new Uint8Array(await new Response(stream).arrayBuffer());
 // Don't increase R2 cost for already compact/incompressible documents.
 if(zipped.length+HEADER.length>=bytes.length*0.90)return bytes;
 const packed=new Uint8Array(HEADER.length+zipped.length);
 packed.set(HEADER,0);packed.set(zipped,HEADER.length);
 return packed;
}

export async function v5CheckpointDecode(bytes){
 if(!tagged(bytes))return dec.decode(bytes); // pre-migration snapshots
 if(typeof DecompressionStream!=='function')throw Error('V5_CHECKPOINT_CODEC_UNAVAILABLE');
 // Bound decompressed bytes while streaming to avoid a crafted or corrupt
 // compressed object allocating unbounded memory in a 128 MB Worker.
 const stream=new Blob([bytes.subarray(HEADER.length)])
  .stream().pipeThrough(new DecompressionStream('gzip'));
 const reader=stream.getReader(),pieces=[];
 let total=0;
 try{
  while(true){
   const chunk=await reader.read();
   if(chunk.done)break;
   total+=chunk.value.byteLength;
   if(total>MAX_DECODED_BYTES)throw Error('V5_CHECKPOINT_TOO_LARGE');
   pieces.push(chunk.value);
  }
 }finally{reader.releaseLock();}
 const decoded=new Uint8Array(total);
 let offset=0;
 for(const piece of pieces){decoded.set(piece,offset);offset+=piece.byteLength;}
 return dec.decode(decoded);
}

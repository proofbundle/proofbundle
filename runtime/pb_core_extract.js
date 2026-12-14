/* ProofBundle core for Node — extracted verbatim by extract_core.mjs from proofbundle.html
   (sha256 ae98029620317f9c7b153b3341aec7a5b17e1fe19696b08695628b35c6e50e42). pbkeccak and pb_core scripts whole; 56 top-level declarations of the main script. Do not edit: regenerate. */

/* ── PBKECCAK — from-scratch FIPS 202 (Keccak-f[1600], SHA-3, SHAKE) ──
   Written from the specification. No external crypto library, no WebCrypto.
   Verified 88/88 against node:crypto, and byte-identical to the previously
   bundled SHA-3 across 13 message lengths incl. every rate boundary.
   Source of truth: crypto/keccak.mjs (hash-pinned in crypto/MANIFEST.json). */
var pbkeccak=(function(){
// From-scratch Keccak-f[1600] and the FIPS 202 sponge functions.
// Pure JS, no external crypto library, no WebCrypto, no noble-*.
//
// Provides: SHA3-256, SHA3-384, SHA3-512, SHAKE128, SHAKE256.
// ML-KEM (FIPS 203) requires SHAKE128, SHAKE256, SHA3-256 and SHA3-512
// internally, so this module is a prerequisite for building that from scratch.
//
// Spec: FIPS 202 (SHA-3 Standard: Permutation-Based Hash and Extendable-Output
// Functions), sections 3.2 (step mappings), 5.1 (padding), 6.1/6.2 (SHA-3, SHAKE).
//
// TEST RESULT 2026-07-27: 102 pass, 0 fail
//   verified against node:crypto (sha3-256/384/512, shake128, shake256)
//   across 11 message lengths incl. rate boundaries and a 100KB stress case,
//   11 SHAKE output lengths incl. squeeze-boundary crossings,
//   plus 3 hardcoded FIPS 202 known-answer values.

const mask64 = (1n << 64n) - 1n;

// Round constants RC[i] for the iota step (FIPS 202 section 3.2.5).
const rc = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808An, 0x8000000080008000n,
  0x000000000000808Bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008An, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000An,
  0x000000008000808Bn, 0x800000000000008Bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800An, 0x800000008000000An,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

// Rotation offsets for rho, flattened as index = x + 5*y (FIPS 202 section 3.2.2).
const rot = [
   0,  1, 62, 28, 27,
  36, 44,  6, 55, 20,
   3, 10, 43, 25, 39,
  41, 45, 15, 21,  8,
  18,  2, 61, 56, 14,
];

function rotl64(x, n) {
  if (n === 0) return x;
  const b = BigInt(n);
  return ((x << b) | (x >> (64n - b))) & mask64;
}

// The Keccak-f[1600] permutation: 24 rounds of theta, rho, pi, chi, iota.
// Operates in place on a 25-lane state (each lane a 64-bit BigInt).
function keccak_f1600(a) {
  const c = new Array(5);
  const d = new Array(5);
  const b = new Array(25);

  for (let round = 0; round < 24; round++) {
    // theta
    for (let x = 0; x < 5; x++) {
      c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
    }
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) a[x + 5 * y] ^= d[x];
    }

    // rho (rotate each lane) and pi (permute lane positions), combined
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl64(a[x + 5 * y], rot[x + 5 * y]);
      }
    }

    // chi
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        a[x + 5 * y] = b[x + 5 * y] ^
          ((~b[((x + 1) % 5) + 5 * y] & mask64) & b[((x + 2) % 5) + 5 * y]);
      }
    }

    // iota
    a[0] ^= rc[round];
  }
  return a;
}

// Sponge construction (FIPS 202 section 4) with multi-rate padding (section 5.1).
//   rate_bytes - block size in bytes (1600 bits minus capacity, over 8)
//   suffix    - domain separation byte: 0x06 for SHA-3, 0x1F for SHAKE
//   outLen    - requested output length in bytes
// Absorb exactly one rate-sized block into the state (XOR as little-endian
// lanes, then permute). Shared by the one-shot sponge() and the streaming
// SpongeStream below so the two can never diverge.
function absorb_block(a, block, lanes_per_block) {
  for (let i = 0; i < lanes_per_block; i++) {
    let lane = 0n;
    for (let b = 7; b >= 0; b--) {
      lane = (lane << 8n) | BigInt(block[i * 8 + b]);
    }
    a[i] ^= lane;
  }
  keccak_f1600(a);
}

function squeeze(a, lanes_per_block, output_len) {
  const out = new Uint8Array(output_len);
  let produced = 0;
  while (produced < output_len) {
    for (let i = 0; i < lanes_per_block && produced < output_len; i++) {
      const lane = a[i];
      for (let b = 0; b < 8 && produced < output_len; b++) {
        out[produced++] = Number((lane >> BigInt(8 * b)) & 0xFFn);
      }
    }
    if (produced < output_len) keccak_f1600(a);
  }
  return out;
}

function sponge(rate_bytes, suffix, msg, output_len) {
  if (typeof msg === 'string') msg = new TextEncoder().encode(msg);

  const a = new Array(25).fill(0n);

  // pad10*1 with domain suffix: suffix byte, zeros, then high bit of final byte
  const pad_len = rate_bytes - (msg.length % rate_bytes);
  const padded = new Uint8Array(msg.length + pad_len);
  padded.set(msg);
  padded[msg.length] = suffix;
  padded[padded.length - 1] |= 0x80;

  const lanes_per_block = rate_bytes / 8;
  for (let off = 0; off < padded.length; off += rate_bytes) {
    absorb_block(a, padded.subarray(off, off + rate_bytes), lanes_per_block);
  }
  return squeeze(a, lanes_per_block, output_len);
}

// Streaming/incremental sponge: update() any number of times with chunks of
// any size, then digest() once. Byte-identical to the one-shot function on
// the concatenation of all update() calls -- checked chunk-boundary by
// chunk-boundary in crypto/t_keccak.mjs, not assumed.
class sponge_stream {
  constructor(rate_bytes, suffix, output_len) {
    this.rate_bytes = rate_bytes;
    this.suffix = suffix;
    this.outLen = output_len;
    this.lanes_per_block = rate_bytes / 8;
    this.a = new Array(25).fill(0n);
    this.buf = new Uint8Array(0);
    this.done = false;
  }
  update(bytes) {
    if (this.done) throw new Error('SpongeStream: update() after digest()');
    if (typeof bytes === 'string') bytes = new TextEncoder().encode(bytes);
    const combined = new Uint8Array(this.buf.length + bytes.length);
    combined.set(this.buf, 0);
    combined.set(bytes, this.buf.length);
    let off = 0;
    while (combined.length - off >= this.rate_bytes) {
      absorb_block(this.a, combined.subarray(off, off + this.rate_bytes), this.lanes_per_block);
      off += this.rate_bytes;
    }
    this.buf = combined.slice(off);
    return this;
  }
  digest() {
    if (this.done) throw new Error('SpongeStream: digest() called twice');
    this.done = true;
    const pad_len = this.rate_bytes - (this.buf.length % this.rate_bytes);
    const padded = new Uint8Array(this.buf.length + pad_len);
    padded.set(this.buf, 0);
    padded[this.buf.length] = this.suffix;
    padded[padded.length - 1] |= 0x80;
    for (let off = 0; off < padded.length; off += this.rate_bytes) {
      absorb_block(this.a, padded.subarray(off, off + this.rate_bytes), this.lanes_per_block);
    }
    return squeeze(this.a, this.lanes_per_block, this.outLen);
  }
}

function make_stream(rate_bytes, suffix, output_len) {
  return () => new sponge_stream(rate_bytes, suffix, output_len);
}

// Rate = (1600 - 2*outputBits) / 8 for SHA-3; SHAKE uses its security level.
function sha3_256(msg) { return sponge(136, 0x06, msg, 32); }
function sha3_384(msg) { return sponge(104, 0x06, msg, 48); }
function sha3_512(msg) { return sponge(72,  0x06, msg, 64); }
function shake128(msg, output_len) { return sponge(168, 0x1F, msg, output_len); }
function shake256(msg, output_len) { return sponge(136, 0x1F, msg, output_len); }

// .create() on each hash function, so
// call sites written against `X.create().update(a).update(b).digest()`
// work unchanged against this from-scratch implementation.
sha3_256.create = make_stream(136, 0x06, 32);
sha3_384.create = make_stream(104, 0x06, 48);
sha3_512.create = make_stream(72,  0x06, 64);
shake128.create = (output_len) => make_stream(168, 0x1F, output_len)();
shake256.create = (output_len) => make_stream(136, 0x1F, output_len)();

function to_hex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

return {sha3_256:sha3_256,sha3_384:sha3_384,sha3_512:sha3_512,shake128:shake128,shake256:shake256,to_hex:to_hex};
})();

/* ── PBSHA256 — from-scratch FIPS 180-4 ──
   Written from the specification, no WebCrypto. Verified 6/6 against
   node:crypto (empty string, "abc", the FIPS "abc" KAT, a 1,000,000-char
   string, and two raw byte vectors).
   Source of truth: crypto/sha256.mjs (hash-pinned in crypto/MANIFEST.json). */
var pbsha256=(function(){
  const k_round=new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ]);
  const h0=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
  function pad(msg_bytes){
    const bit_len=BigInt(msg_bytes.length)*8n;
    const k=(55-msg_bytes.length)%64; const pad_len=k<0?k+64:k;
    const out=new Uint8Array(msg_bytes.length+1+pad_len+8);
    out.set(msg_bytes,0); out[msg_bytes.length]=0x80;
    const dv=new DataView(out.buffer); dv.setBigUint64(out.length-8,bit_len,false);
    return out;
  }
  function sha256(msg_bytes){
    if(!(msg_bytes instanceof Uint8Array)) msg_bytes=new TextEncoder().encode(msg_bytes);
    const m=pad(msg_bytes); const h_state=h0.slice(); const w=new Uint32Array(64);
    const dv=new DataView(m.buffer);
    for(let block=0;block<m.length;block+=64){
      for(let t=0;t<16;t++) w[t]=dv.getUint32(block+t*4,false);
      for(let t=16;t<64;t++){
        const s0=rotr(w[t-15],7)^rotr(w[t-15],18)^(w[t-15]>>>3);
        const s1=rotr(w[t-2],17)^rotr(w[t-2],19)^(w[t-2]>>>10);
        w[t]=(w[t-16]+s0+w[t-7]+s1)|0;
      }
      let [a,b,c,d,e,f,g,h]=h_state;
      for(let t=0;t<64;t++){
        const s1=rotr(e,6)^rotr(e,11)^rotr(e,25);
        const ch=(e&f)^(~e&g);
        const t1=(h+s1+ch+k_round[t]+w[t])|0;
        const s0=rotr(a,2)^rotr(a,13)^rotr(a,22);
        const maj=(a&b)^(a&c)^(b&c);
        const t2=(s0+maj)|0;
        h=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;
      }
      h_state[0]=(h_state[0]+a)|0;h_state[1]=(h_state[1]+b)|0;h_state[2]=(h_state[2]+c)|0;h_state[3]=(h_state[3]+d)|0;
      h_state[4]=(h_state[4]+e)|0;h_state[5]=(h_state[5]+f)|0;h_state[6]=(h_state[6]+g)|0;h_state[7]=(h_state[7]+h)|0;
    }
    const out=new Uint8Array(32); const out_dv=new DataView(out.buffer);
    for(let i=0;i<8;i++) out_dv.setUint32(i*4,h_state[i],false);
    return out;
  }
  return {sha256:sha256};
})();


const pb_core = Object.create(null);
pb_core["crypto/sha256.mjs"]=(()=>{
// From-scratch SHA-256 (FIPS 180-4). No crypto library import in this file;
// node:crypto is used only as an external yardstick in t_sha256.mjs.

const k_round = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
]);

const h0 = new Uint32Array([
  0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19,
]);

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

function pad(msg_bytes) {
  const bit_len = BigInt(msg_bytes.length) * 8n;
  const k = (55 - msg_bytes.length) % 64;
  const pad_len = k < 0 ? k + 64 : k;
  const out = new Uint8Array(msg_bytes.length + 1 + pad_len + 8);
  out.set(msg_bytes, 0);
  out[msg_bytes.length] = 0x80;
  const dv = new DataView(out.buffer);
  dv.setBigUint64(out.length - 8, bit_len, false);
  return out;
}

function sha2(msg_bytes, initial, output_bytes) { return streaming_hash(initial, output_bytes).update(msg_bytes).digest(); }
function compress_block(h_state, block) {
  const w = new Uint32Array(64);
  const dv = new DataView(block.buffer,block.byteOffset,block.byteLength);
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }

    let [a, b, c, d, e, f, g, h] = h_state;
    for (let t = 0; t < 64; t++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + k_round[t] + w[t]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h_state[0] = (h_state[0] + a) | 0; h_state[1] = (h_state[1] + b) | 0; h_state[2] = (h_state[2] + c) | 0; h_state[3] = (h_state[3] + d) | 0;
    h_state[4] = (h_state[4] + e) | 0; h_state[5] = (h_state[5] + f) | 0; h_state[6] = (h_state[6] + g) | 0; h_state[7] = (h_state[7] + h) | 0;

}
function streaming_hash(initial, output_length) {
 const h=initial.slice(),pending=new Uint8Array(64);let used=0,total=0n,done=false;
 const api={update(input){if(done)throw new Error('Hash already finalized');if(!(input instanceof Uint8Array))input=new TextEncoder().encode(input);total+=BigInt(input.length);let at=0;
  while(at<input.length){const n=Math.min(64-used,input.length-at);pending.set(input.subarray(at,at+n),used);used+=n;at+=n;if(used===64){compress_block(h,pending);used=0;}}return api;},
 digest(){if(done)throw new Error('Hash already finalized');done=true;const bits=total*8n;if(bits>=(1n<<64n))throw new RangeError('Hash length overflow');const tail=new Uint8Array(used+1+((64-8-1-used)%64+64)%64+8);tail.set(pending.subarray(0,used));tail[used]=128;const view=new DataView(tail.buffer);view.setBigUint64(tail.length-8,bits,false);
  for(let at=0;at<tail.length;at+=64)compress_block(h,tail.subarray(at,at+64));const result=new Uint8Array(32),out=new DataView(result.buffer);for(let i=0;i<8;i++)out.setUint32(i*4,h[i],false);return result.slice(0,output_length);}};return api;
}


function sha256(msg_bytes) { return sha2(msg_bytes, h0, 32); }
function create_sha256() { return streaming_hash(h0,32); }
function sha224(msg_bytes) {
  return sha2(msg_bytes, new Uint32Array([0xc1059ed8,0x367cd507,0x3070dd17,0xf70e5939,
    0xffc00b31,0x68581511,0x64f98fa7,0xbefa4fa4]), 28);
}

function sha256hex(msg_bytes) {
  return Array.from(sha256(msg_bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
}

return {sha224,sha256,sha256hex,create_sha256};})();
pb_core["crypto/sha512.mjs"]=(()=>{
// From-scratch SHA-512 (FIPS 180-4). No crypto library import in this file;
// node:crypto is used only as an external yardstick in t_sha512.mjs.
// Uses BigInt for 64-bit lanes (JS has no native uint64 arithmetic).

const mask64 = (1n << 64n) - 1n;

const k_round = [
  0x428a2f98d728ae22n,0x7137449123ef65cdn,0xb5c0fbcfec4d3b2fn,0xe9b5dba58189dbbcn,
  0x3956c25bf348b538n,0x59f111f1b605d019n,0x923f82a4af194f9bn,0xab1c5ed5da6d8118n,
  0xd807aa98a3030242n,0x12835b0145706fben,0x243185be4ee4b28cn,0x550c7dc3d5ffb4e2n,
  0x72be5d74f27b896fn,0x80deb1fe3b1696b1n,0x9bdc06a725c71235n,0xc19bf174cf692694n,
  0xe49b69c19ef14ad2n,0xefbe4786384f25e3n,0x0fc19dc68b8cd5b5n,0x240ca1cc77ac9c65n,
  0x2de92c6f592b0275n,0x4a7484aa6ea6e483n,0x5cb0a9dcbd41fbd4n,0x76f988da831153b5n,
  0x983e5152ee66dfabn,0xa831c66d2db43210n,0xb00327c898fb213fn,0xbf597fc7beef0ee4n,
  0xc6e00bf33da88fc2n,0xd5a79147930aa725n,0x06ca6351e003826fn,0x142929670a0e6e70n,
  0x27b70a8546d22ffcn,0x2e1b21385c26c926n,0x4d2c6dfc5ac42aedn,0x53380d139d95b3dfn,
  0x650a73548baf63den,0x766a0abb3c77b2a8n,0x81c2c92e47edaee6n,0x92722c851482353bn,
  0xa2bfe8a14cf10364n,0xa81a664bbc423001n,0xc24b8b70d0f89791n,0xc76c51a30654be30n,
  0xd192e819d6ef5218n,0xd69906245565a910n,0xf40e35855771202an,0x106aa07032bbd1b8n,
  0x19a4c116b8d2d0c8n,0x1e376c085141ab53n,0x2748774cdf8eeb99n,0x34b0bcb5e19b48a8n,
  0x391c0cb3c5c95a63n,0x4ed8aa4ae3418acbn,0x5b9cca4f7763e373n,0x682e6ff3d6b2b8a3n,
  0x748f82ee5defb2fcn,0x78a5636f43172f60n,0x84c87814a1f0ab72n,0x8cc702081a6439ecn,
  0x90befffa23631e28n,0xa4506cebde82bde9n,0xbef9a3f7b2c67915n,0xc67178f2e372532bn,
  0xca273eceea26619cn,0xd186b8c721c0c207n,0xeada7dd6cde0eb1en,0xf57d4f7fee6ed178n,
  0x06f067aa72176fban,0x0a637dc5a2c898a6n,0x113f9804bef90daen,0x1b710b35131c471bn,
  0x28db77f523047d84n,0x32caab7b40c72493n,0x3c9ebe0a15c9bebcn,0x431d67c49c100d4cn,
  0x4cc5d4becb3e42b6n,0x597f299cfc657e2an,0x5fcb6fab3ad6faecn,0x6c44198c4a475817n,
];

const h0 = [
  0x6a09e667f3bcc908n,0xbb67ae8584caa73bn,0x3c6ef372fe94f82bn,0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n,0x9b05688c2b3e6c1fn,0x1f83d9abfb41bd6bn,0x5be0cd19137e2179n,
];

const rotr = (x, n) => ((x >> n) | (x << (64n - n))) & mask64;
const shr = (x, n) => x >> n;

function pad(msg_bytes) {
  const bit_len = BigInt(msg_bytes.length) * 8n; // fits in the low 64 bits of the 128-bit length field
  const k = (111 - msg_bytes.length) % 128;
  const pad_len = k < 0 ? k + 128 : k;
  const out = new Uint8Array(msg_bytes.length + 1 + pad_len + 16);
  out.set(msg_bytes, 0);
  out[msg_bytes.length] = 0x80;
  const dv = new DataView(out.buffer);
  dv.setBigUint64(out.length - 16, 0n, false); // high 64 bits of length: always 0 here
  dv.setBigUint64(out.length - 8, bit_len, false);
  return out;
}

// SHA-384 shares SHA-512's compression function exactly (FIPS 180-4 §5.3.4)
// — only the initial hash value differs, and the output is truncated to the
// first 384 bits (48 bytes) of the resulting 512-bit state.
const h0_384 = [
  0xcbbb9d5dc1059ed8n, 0x629a292a367cd507n, 0x9159015a3070dd17n, 0x152fecd8f70e5939n,
  0x67332667ffc00b31n, 0x8eb44a8768581511n, 0xdb0c2e0d64f98fa7n, 0x47b5481dbefa4fa4n,
];

function compress(msg_bytes, init_h, output_len) { return streaming_hash(init_h, output_len).update(msg_bytes).digest(); }
function compress_block(h_state, block) {
  const w = new Array(80);
  const dv = new DataView(block.buffer,block.byteOffset,block.byteLength);
    for (let t = 0; t < 16; t++) w[t] = dv.getBigUint64(t * 8, false);
    for (let t = 16; t < 80; t++) {
      const s0 = rotr(w[t - 15], 1n) ^ rotr(w[t - 15], 8n) ^ shr(w[t - 15], 7n);
      const s1 = rotr(w[t - 2], 19n) ^ rotr(w[t - 2], 61n) ^ shr(w[t - 2], 6n);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) & mask64;
    }

    let [a, b, c, d, e, f, g, h] = h_state;
    for (let t = 0; t < 80; t++) {
      const s1 = rotr(e, 14n) ^ rotr(e, 18n) ^ rotr(e, 41n);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + k_round[t] + w[t]) & mask64;
      const s0 = rotr(a, 28n) ^ rotr(a, 34n) ^ rotr(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) & mask64;
      h = g; g = f; f = e; e = (d + t1) & mask64;
      d = c; c = b; b = a; a = (t1 + t2) & mask64;
    }
    h_state[0] = (h_state[0] + a) & mask64; h_state[1] = (h_state[1] + b) & mask64; h_state[2] = (h_state[2] + c) & mask64; h_state[3] = (h_state[3] + d) & mask64;
    h_state[4] = (h_state[4] + e) & mask64; h_state[5] = (h_state[5] + f) & mask64; h_state[6] = (h_state[6] + g) & mask64; h_state[7] = (h_state[7] + h) & mask64;

}
function streaming_hash(initial, output_length) {
 const h=initial.slice(),pending=new Uint8Array(128);let used=0,total=0n,done=false;
 const api={update(input){if(done)throw new Error('Hash already finalized');if(!(input instanceof Uint8Array))input=new TextEncoder().encode(input);total+=BigInt(input.length);let at=0;
  while(at<input.length){const n=Math.min(128-used,input.length-at);pending.set(input.subarray(at,at+n),used);used+=n;at+=n;if(used===128){compress_block(h,pending);used=0;}}return api;},
 digest(){if(done)throw new Error('Hash already finalized');done=true;const bits=total*8n;if(bits>=(1n<<128n))throw new RangeError('Hash length overflow');const tail=new Uint8Array(used+1+((128-16-1-used)%128+128)%128+16);tail.set(pending.subarray(0,used));tail[used]=128;const view=new DataView(tail.buffer);view.setBigUint64(tail.length-16,bits>>64n,false);view.setBigUint64(tail.length-8,bits&((1n<<64n)-1n),false);
  for(let at=0;at<tail.length;at+=128)compress_block(h,tail.subarray(at,at+128));const result=new Uint8Array(64),out=new DataView(result.buffer);for(let i=0;i<8;i++)out.setBigUint64(i*8,h[i],false);return result.slice(0,output_length);}};return api;
}


function sha512(msg_bytes) {
  return compress(msg_bytes, h0, 64);
}

function sha384(msg_bytes) {
  return compress(msg_bytes, h0_384, 48);
}
function create_sha384() { return streaming_hash(h0_384,48); }
function create_sha512() { return streaming_hash(h0,64); }

// FIPS 180-4 section 5.3.6: generate the distinct SHA-512/t initial state.
function truncation_iv(bits) {
  const modified = h0.map(x => x ^ 0xa5a5a5a5a5a5a5a5n);
  const digest = compress(new TextEncoder().encode(`SHA-512/${bits}`), modified, 64);
  const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  return Array.from({length:8}, (_,i) => view.getBigUint64(i * 8, false));
}
const h0_224 = truncation_iv(224), h0_256 = truncation_iv(256);
function sha512_224(msg_bytes) { return compress(msg_bytes, h0_224, 64).slice(0,28); }
function sha512_256(msg_bytes) { return compress(msg_bytes, h0_256, 64).slice(0,32); }

function sha512hex(msg_bytes) {
  return Array.from(sha512(msg_bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function sha384hex(msg_bytes) {
  return Array.from(sha384(msg_bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
}

return {sha384,sha512,sha512_224,sha512_256,create_sha384,create_sha512};})();
pb_core["crypto/keccak.mjs"]=(()=>{
// From-scratch Keccak-f[1600] and the FIPS 202 sponge functions.
// Pure JS, no external crypto library, no WebCrypto, no noble-*.
//
// Provides: SHA3-224, SHA3-256, SHA3-384, SHA3-512, SHAKE128, SHAKE256.
// ML-KEM (FIPS 203) requires SHAKE128, SHAKE256, SHA3-256 and SHA3-512
// internally, so this module is a prerequisite for building that from scratch.
//
// Spec: FIPS 202 (SHA-3 Standard: Permutation-Based Hash and Extendable-Output
// Functions), sections 3.2 (step mappings), 5.1 (padding), 6.1/6.2 (SHA-3, SHAKE).
//
// TEST RESULT 2026-08-25: 146 pass, 0 fail (was 102 on 2026-07-27, before
//   SHA3-224 was added)
//   verified against node:crypto (sha3-224/256/384/512, shake128, shake256)
//   across 11 message lengths incl. rate boundaries and a 100KB stress case,
//   11 SHAKE output lengths incl. squeeze-boundary crossings,
//   plus 3 hardcoded FIPS 202 known-answer values.

const mask64 = (1n << 64n) - 1n;

// Round constants RC[i] for the iota step (FIPS 202 section 3.2.5).
const rc = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808An, 0x8000000080008000n,
  0x000000000000808Bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008An, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000An,
  0x000000008000808Bn, 0x800000000000008Bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800An, 0x800000008000000An,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

// Rotation offsets for rho, flattened as index = x + 5*y (FIPS 202 section 3.2.2).
const rot = [
   0,  1, 62, 28, 27,
  36, 44,  6, 55, 20,
   3, 10, 43, 25, 39,
  41, 45, 15, 21,  8,
  18,  2, 61, 56, 14,
];

function rotl64(x, n) {
  if (n === 0) return x;
  const b = BigInt(n);
  return ((x << b) | (x >> (64n - b))) & mask64;
}

// The Keccak-f[1600] permutation: 24 rounds of theta, rho, pi, chi, iota.
// Operates in place on a 25-lane state (each lane a 64-bit BigInt).
function keccak_f1600(a) {
  const c = new Array(5);
  const d = new Array(5);
  const b = new Array(25);

  for (let round = 0; round < 24; round++) {
    // theta
    for (let x = 0; x < 5; x++) {
      c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
    }
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) a[x + 5 * y] ^= d[x];
    }

    // rho (rotate each lane) and pi (permute lane positions), combined
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl64(a[x + 5 * y], rot[x + 5 * y]);
      }
    }

    // chi
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        a[x + 5 * y] = b[x + 5 * y] ^
          ((~b[((x + 1) % 5) + 5 * y] & mask64) & b[((x + 2) % 5) + 5 * y]);
      }
    }

    // iota
    a[0] ^= rc[round];
  }
  return a;
}

// Sponge construction (FIPS 202 section 4) with multi-rate padding (section 5.1).
//   rate_bytes - block size in bytes (1600 bits minus capacity, over 8)
//   suffix    - domain separation byte: 0x06 for SHA-3, 0x1F for SHAKE
//   outLen    - requested output length in bytes
// Absorb exactly one rate-sized block into the state (XOR as little-endian
// lanes, then permute). Shared by the one-shot sponge() and the streaming
// SpongeStream below so the two can never diverge.
function absorb_block(a, block, lanes_per_block) {
  for (let i = 0; i < lanes_per_block; i++) {
    let lane = 0n;
    for (let b = 7; b >= 0; b--) {
      lane = (lane << 8n) | BigInt(block[i * 8 + b]);
    }
    a[i] ^= lane;
  }
  keccak_f1600(a);
}

function squeeze(a, lanes_per_block, output_len) {
  const out = new Uint8Array(output_len);
  let produced = 0;
  while (produced < output_len) {
    for (let i = 0; i < lanes_per_block && produced < output_len; i++) {
      const lane = a[i];
      for (let b = 0; b < 8 && produced < output_len; b++) {
        out[produced++] = Number((lane >> BigInt(8 * b)) & 0xFFn);
      }
    }
    if (produced < output_len) keccak_f1600(a);
  }
  return out;
}

function sponge(rate_bytes, suffix, msg, output_len) {
  if (typeof msg === 'string') msg = new TextEncoder().encode(msg);

  const a = new Array(25).fill(0n);

  // pad10*1 with domain suffix: suffix byte, zeros, then high bit of final byte
  const pad_len = rate_bytes - (msg.length % rate_bytes);
  const padded = new Uint8Array(msg.length + pad_len);
  padded.set(msg);
  padded[msg.length] = suffix;
  padded[padded.length - 1] |= 0x80;

  const lanes_per_block = rate_bytes / 8;
  for (let off = 0; off < padded.length; off += rate_bytes) {
    absorb_block(a, padded.subarray(off, off + rate_bytes), lanes_per_block);
  }
  return squeeze(a, lanes_per_block, output_len);
}

// Streaming/incremental sponge: update() any number of times with chunks of
// any size, then digest() once. Produces byte-identical output to calling
// the one-shot function on the concatenation of all update() calls -- this
// is what make_stream()'s own test suite checks, chunk-boundary case by case,
// not assumed.
class sponge_stream {
  constructor(rate_bytes, suffix, output_len) {
    this.rate_bytes = rate_bytes;
    this.suffix = suffix;
    this.outLen = output_len;
    this.lanes_per_block = rate_bytes / 8;
    this.a = new Array(25).fill(0n);
    this.buf = new Uint8Array(0);
    this.done = false;
  }
  update(bytes) {
    if (this.done) throw new Error('SpongeStream: update() after digest()');
    if (typeof bytes === 'string') bytes = new TextEncoder().encode(bytes);
    const combined = new Uint8Array(this.buf.length + bytes.length);
    combined.set(this.buf, 0);
    combined.set(bytes, this.buf.length);
    let off = 0;
    while (combined.length - off >= this.rate_bytes) {
      absorb_block(this.a, combined.subarray(off, off + this.rate_bytes), this.lanes_per_block);
      off += this.rate_bytes;
    }
    this.buf = combined.slice(off);
    return this;
  }
  digest() {
    if (this.done) throw new Error('SpongeStream: digest() called twice');
    this.done = true;
    const pad_len = this.rate_bytes - (this.buf.length % this.rate_bytes);
    const padded = new Uint8Array(this.buf.length + pad_len);
    padded.set(this.buf, 0);
    padded[this.buf.length] = this.suffix;
    padded[padded.length - 1] |= 0x80;
    for (let off = 0; off < padded.length; off += this.rate_bytes) {
      absorb_block(this.a, padded.subarray(off, off + this.rate_bytes), this.lanes_per_block);
    }
    return squeeze(this.a, this.lanes_per_block, this.outLen);
  }
}

function make_stream(rate_bytes, suffix, output_len) {
  return () => new sponge_stream(rate_bytes, suffix, output_len);
}

// Rate = (1600 - 2*outputBits) / 8 for SHA-3; SHAKE uses its security level.
function sha3_256(msg) { return sponge(136, 0x06, msg, 32); }
function sha3_384(msg) { return sponge(104, 0x06, msg, 48); }
function sha3_224(msg) { return sponge(144, 0x06, msg, 28); }
function sha3_512(msg) { return sponge(72,  0x06, msg, 64); }
function shake128(msg, output_len) { return sponge(168, 0x1F, msg, output_len); }
function shake256(msg, output_len) { return sponge(136, 0x1F, msg, output_len); }

// .create() on each hash function, so
// call sites written against `X.create().update(a).update(b).digest()`
// work unchanged against this from-scratch implementation.
sha3_224.create = make_stream(144, 0x06, 28);
sha3_256.create = make_stream(136, 0x06, 32);
sha3_384.create = make_stream(104, 0x06, 48);
sha3_512.create = make_stream(72,  0x06, 64);
shake128.create = (output_len) => make_stream(168, 0x1F, output_len)();
shake256.create = (output_len) => make_stream(136, 0x1F, output_len)();

function to_hex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

return {sha3_224,sha3_256,sha3_384,sha3_512,shake128,shake256};})();
pb_core["crypto/blake2.mjs"]=(()=>{
// From-scratch BLAKE2b and BLAKE2s (RFC 7693), no external crypto library.
// No WebCrypto, no noble-*, no node:crypto (that's for the *.test.mjs files
// only, as an independent yardstick).
//
// BLAKE2b: 64-bit words, BigInt with a 64-bit mask (as crypto-core/keccak.mjs
//          uses for Keccak-f[1600]'s 64-bit lanes), 128-byte blocks, up to
//          64-byte output, up to 64-byte key. IV equals SHA-512's H0.
// BLAKE2s: 32-bit words, Uint32Array with `>>> 0` (as crypto-core/sha256.mjs
//          uses for SHA-256), 64-byte blocks, up to 32-byte output, up to
//          32-byte key. IV equals SHA-256's H0 (RFC 7693 section 2.6).

const mask64 = (1n << 64n) - 1n;

// Message word permutation schedule, shared by both variants (RFC 7693
// section 2.7). BLAKE2b runs 12 rounds indexed by `round % 10` (rounds 10-11
// reuse SIGMA[0..1]); BLAKE2s runs exactly 10 rounds, SIGMA[0..9] in order.
const sigma = [
  [ 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [ 7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [ 9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [ 2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [ 6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];

// Split (key || message) into zero-padded `bb`-byte blocks per RFC 7693
// section 3.3: a padded key block (if any) comes first, then the message
// split into full blocks with the last one zero-padded. An unkeyed empty
// message still yields exactly one all-zero block.
function build_blocks(msg, key, bb) {
  const kk = key ? key.length : 0;
  const ll = msg.length;
  const blocks = [];
  if (kk > 0) {
    const kb = new Uint8Array(bb);
    kb.set(key);
    blocks.push(kb);
  }
  if (ll > 0) {
    for (let off = 0; off < ll; off += bb) {
      const blk = new Uint8Array(bb);
      blk.set(msg.subarray(off, Math.min(off + bb, ll)));
      blocks.push(blk);
    }
  } else if (kk === 0) {
    blocks.push(new Uint8Array(bb));
  }
  return blocks;
}

/* --------------------------- BLAKE2b (64-bit) --------------------------- */

const iv_b = [
  0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n,
];

function rotr64(x, n) {
  const bn = BigInt(n);
  return ((x >> bn) | (x << (64n - bn))) & mask64;
}

// Mixing function G (RFC 7693 section 3.1) with BLAKE2b's rotation
// constants (R1,R2,R3,R4) = (32,24,16,63) (section 2.1).
function g_b(v, a, b, c, d, x, y) {
  v[a] = (v[a] + v[b] + x) & mask64;
  v[d] = rotr64(v[d] ^ v[a], 32);
  v[c] = (v[c] + v[d]) & mask64;
  v[b] = rotr64(v[b] ^ v[c], 24);
  v[a] = (v[a] + v[b] + y) & mask64;
  v[d] = rotr64(v[d] ^ v[a], 16);
  v[c] = (v[c] + v[d]) & mask64;
  v[b] = rotr64(v[b] ^ v[c], 63);
}

function bytes_to_words_le64(block) {
  const dv = new DataView(block.buffer, block.byteOffset, block.byteLength);
  const words = new Array(16);
  for (let i = 0; i < 16; i++) words[i] = dv.getBigUint64(i * 8, true);
  return words;
}

// Compression function F (RFC 7693 section 3.2), 12 rounds for BLAKE2b.
function f_b(h, m, t, is_last) {
  const v = new Array(16);
  for (let i = 0; i < 8; i++) v[i] = h[i];
  for (let i = 0; i < 8; i++) v[8 + i] = iv_b[i];
  v[12] ^= t & mask64;
  v[13] ^= (t >> 64n) & mask64;
  if (is_last) v[14] ^= mask64;

  for (let round = 0; round < 12; round++) {
    const s = sigma[round % 10];
    g_b(v, 0, 4, 8, 12, m[s[0]], m[s[1]]);
    g_b(v, 1, 5, 9, 13, m[s[2]], m[s[3]]);
    g_b(v, 2, 6, 10, 14, m[s[4]], m[s[5]]);
    g_b(v, 3, 7, 11, 15, m[s[6]], m[s[7]]);
    g_b(v, 0, 5, 10, 15, m[s[8]], m[s[9]]);
    g_b(v, 1, 6, 11, 12, m[s[10]], m[s[11]]);
    g_b(v, 2, 7, 8, 13, m[s[12]], m[s[13]]);
    g_b(v, 3, 4, 9, 14, m[s[14]], m[s[15]]);
  }
  for (let i = 0; i < 8; i++) h[i] = (h[i] ^ v[i] ^ v[8 + i]) & mask64;
}

function blake2b_core(msg, key, output_len) {
  if (typeof msg === 'string') msg = new TextEncoder().encode(msg);
  if (!Number.isInteger(output_len) || output_len < 1 || output_len > 64) {
    throw new RangeError('blake2b outLen must be an integer in 1..64');
  }
  if (key && key.length > 64) throw new RangeError('blake2b key must be <= 64 bytes');

  const bb = 128;
  const kk = key ? key.length : 0;
  const ll = msg.length;
  const blocks = build_blocks(msg, key, bb);

  const h = iv_b.slice();
  // Parameter block p[0] (RFC 7693 section 2.5): digest length, key length,
  // fanout=1, depth=1, mixed into h[0] as a little-endian 64-bit word.
  h[0] ^= 0x01010000n ^ (BigInt(kk) << 8n) ^ BigInt(output_len);

  const dd = blocks.length;
  for (let i = 0; i < dd - 1; i++) {
    f_b(h, bytes_to_words_le64(blocks[i]), BigInt((i + 1) * bb), false);
  }
  const t = kk === 0 ? BigInt(ll) : BigInt(ll) + BigInt(bb);
  f_b(h, bytes_to_words_le64(blocks[dd - 1]), t, true);

  const out = new Uint8Array(64);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) dv.setBigUint64(i * 8, h[i], true);
  return out.slice(0, output_len);
}

/* --------------------------- BLAKE2s (32-bit) --------------------------- */

const iv_s = Uint32Array.from([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function rotr32(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }

// Mixing function G with BLAKE2s's rotation constants (R1,R2,R3,R4) =
// (16,12,8,7) (RFC 7693 section 2.1).
function g_s(v, a, b, c, d, x, y) {
  v[a] = (v[a] + v[b] + x) >>> 0;
  v[d] = rotr32(v[d] ^ v[a], 16);
  v[c] = (v[c] + v[d]) >>> 0;
  v[b] = rotr32(v[b] ^ v[c], 12);
  v[a] = (v[a] + v[b] + y) >>> 0;
  v[d] = rotr32(v[d] ^ v[a], 8);
  v[c] = (v[c] + v[d]) >>> 0;
  v[b] = rotr32(v[b] ^ v[c], 7);
}

function bytes_to_words_le32(block) {
  const dv = new DataView(block.buffer, block.byteOffset, block.byteLength);
  const words = new Uint32Array(16);
  for (let i = 0; i < 16; i++) words[i] = dv.getUint32(i * 4, true);
  return words;
}

// Compression function F, 10 rounds for BLAKE2s. The byte counter t is kept
// as a BigInt (RFC 7693 allows input lengths up to 2**64 even for BLAKE2s)
// and narrowed to two 32-bit words only when mixed into the state.
function f_s(h, m, t, is_last) {
  const v = new Uint32Array(16);
  for (let i = 0; i < 8; i++) v[i] = h[i];
  for (let i = 0; i < 8; i++) v[8 + i] = iv_s[i];
  const t0 = Number(t & 0xffffffffn) >>> 0;
  const t1 = Number((t >> 32n) & 0xffffffffn) >>> 0;
  v[12] = (v[12] ^ t0) >>> 0;
  v[13] = (v[13] ^ t1) >>> 0;
  if (is_last) v[14] = ~v[14] >>> 0;

  for (let round = 0; round < 10; round++) {
    const s = sigma[round % 10];
    g_s(v, 0, 4, 8, 12, m[s[0]], m[s[1]]);
    g_s(v, 1, 5, 9, 13, m[s[2]], m[s[3]]);
    g_s(v, 2, 6, 10, 14, m[s[4]], m[s[5]]);
    g_s(v, 3, 7, 11, 15, m[s[6]], m[s[7]]);
    g_s(v, 0, 5, 10, 15, m[s[8]], m[s[9]]);
    g_s(v, 1, 6, 11, 12, m[s[10]], m[s[11]]);
    g_s(v, 2, 7, 8, 13, m[s[12]], m[s[13]]);
    g_s(v, 3, 4, 9, 14, m[s[14]], m[s[15]]);
  }
  for (let i = 0; i < 8; i++) h[i] = (h[i] ^ v[i] ^ v[8 + i]) >>> 0;
}

function blake2s_core(msg, key, output_len) {
  if (typeof msg === 'string') msg = new TextEncoder().encode(msg);
  if (!Number.isInteger(output_len) || output_len < 1 || output_len > 32) {
    throw new RangeError('blake2s outLen must be an integer in 1..32');
  }
  if (key && key.length > 32) throw new RangeError('blake2s key must be <= 32 bytes');

  const bb = 64;
  const kk = key ? key.length : 0;
  const ll = msg.length;
  const blocks = build_blocks(msg, key, bb);

  const h = iv_s.slice();
  h[0] = (h[0] ^ 0x01010000 ^ (kk << 8) ^ output_len) >>> 0;

  const dd = blocks.length;
  for (let i = 0; i < dd - 1; i++) {
    f_s(h, bytes_to_words_le32(blocks[i]), BigInt((i + 1) * bb), false);
  }
  const t = kk === 0 ? BigInt(ll) : BigInt(ll) + BigInt(bb);
  f_s(h, bytes_to_words_le32(blocks[dd - 1]), t, true);

  const out = new Uint8Array(32);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) dv.setUint32(i * 4, h[i], true);
  return out.slice(0, output_len);
}

/* -------------------------------- Exports -------------------------------- */

function blake2b(msg, output_len = 64) {
  return blake2b_core(msg, null, output_len);
}
function create_blake2b(output_len=64) {
  if(!Number.isInteger(output_len)||output_len<1||output_len>64)throw new RangeError('BLAKE2b output length');
  const h=iv_b.slice(),pending=new Uint8Array(128);h[0]^=0x01010000n^BigInt(output_len);
  let used=0,total=0n,done=false;
  const api={update(input){if(done)throw new Error('Hash already finalized');if(!(input instanceof Uint8Array))input=new TextEncoder().encode(input);let at=0;
    while(at<input.length){if(used===128){f_b(h,bytes_to_words_le64(pending),total,false);used=0;}
      const n=Math.min(128-used,input.length-at);pending.set(input.subarray(at,at+n),used);used+=n;total+=BigInt(n);at+=n;}return api;},
    digest(){if(done)throw new Error('Hash already finalized');done=true;pending.fill(0,used);f_b(h,bytes_to_words_le64(pending),total,true);const out=new Uint8Array(64),view=new DataView(out.buffer);for(let i=0;i<8;i++)view.setBigUint64(i*8,h[i],true);return out.slice(0,output_len);}};
  return api;
}
function blake2b_keyed(msg, key, output_len = 64) {
  if (typeof key === 'string') key = new TextEncoder().encode(key);
  return blake2b_core(msg, key, output_len);
}
function blake2s(msg, output_len = 32) {
  return blake2s_core(msg, null, output_len);
}
function blake2s_keyed(msg, key, output_len = 32) {
  if (typeof key === 'string') key = new TextEncoder().encode(key);
  return blake2s_core(msg, key, output_len);
}

return {blake2b,blake2s,create_blake2b};})();
pb_core["crypto/blake3.mjs"]=(()=>{
// From-scratch BLAKE3, per the official BLAKE3 specification
// (github.com/BLAKE3-team/BLAKE3-specs, "BLAKE3" paper, and the project's
// reference_impl.rs pseudocode). Pure JS, 32-bit lane arithmetic via >>> 0,
// no external crypto library, no WebCrypto, no noble-*, no node:crypto
// (that's for blake3.test.mjs only, as an independent yardstick where
// possible -- Node has no native BLAKE3, so that file leans on hardcoded
// known-answer vectors plus structural checks instead).
//
// BLAKE3 reuses the BLAKE2s/ChaCha quarter-round "G" function over a 16-word
// (32-bit lanes) compression state, run for 7 rounds with a fixed message
// permutation between rounds -- see crypto-core/sha256.mjs for the same
// 32-bit rotate/add-mod-2^32 style, and crypto-core/keccak.mjs for how this
// codebase handles the *other* lane width (64-bit, via BigInt) when a spec
// calls for it. BLAKE3 only ever needs 32-bit lanes.
//
// Tree shape: input is split into 1024-byte chunks; each chunk is hashed
// chunk-internally (chained CHUNK_START..CHUNK_END blocks of 64 bytes) to a
// single 32-byte chaining value; chaining values are combined pairwise by
// PARENT nodes into a binary tree that is *left-complete* -- built
// incrementally with a stack, merging two adjacent equal-size subtrees
// whenever the running chunk count's low bits allow it (spec section 5.1.2).
// The final node (a lone chunk if the whole input is one chunk, otherwise
// the root parent) gets the ROOT flag and is the only node ever asked for
// more than 32 bytes of output -- extendable output (XOF) works by
// re-invoking the compression function on that same fixed input with an
// increasing output-block counter standing in for the chunk/parent counter.

const chunk_start = 1 << 0;
const chunk_end = 1 << 1;
const parent = 1 << 2;
const root = 1 << 3;
const keyed_hash = 1 << 4;
const derive_key_context = 1 << 5;
const derive_key_material = 1 << 6;

const blake3_block_len = 64;   // bytes per compression block (16 words)
const chunk_len = 1024; // bytes per chunk (16 blocks)
const out_len = 32;     // default/inner (chaining value and context-key) length

// IV: identical to SHA-256's initial hash values (FIPS 180-4 section 5.3.3).
const iv = Uint32Array.from([
  0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A,
  0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19,
]);

// Message-word permutation applied to the block between rounds (spec section 2.3).
const msg_permutation = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];

function rotr32(x, n) { return (x >>> n) | (x << (32 - n)); }

// The G mixing function (spec section 2.2): mixes message words mx, my into
// four state positions a, b, c, d.
function g(state, a, b, c, d, mx, my) {
  state[a] = (state[a] + state[b] + mx) >>> 0;
  state[d] = rotr32(state[d] ^ state[a], 16);
  state[c] = (state[c] + state[d]) >>> 0;
  state[b] = rotr32(state[b] ^ state[c], 12);
  state[a] = (state[a] + state[b] + my) >>> 0;
  state[d] = rotr32(state[d] ^ state[a], 8);
  state[c] = (state[c] + state[d]) >>> 0;
  state[b] = rotr32(state[b] ^ state[c], 7);
}

// One round: mix the four columns, then the four diagonals.
function round(state, m) {
  g(state, 0, 4, 8, 12, m[0], m[1]);
  g(state, 1, 5, 9, 13, m[2], m[3]);
  g(state, 2, 6, 10, 14, m[4], m[5]);
  g(state, 3, 7, 11, 15, m[6], m[7]);
  g(state, 0, 5, 10, 15, m[8], m[9]);
  g(state, 1, 6, 11, 12, m[10], m[11]);
  g(state, 2, 7, 8, 13, m[12], m[13]);
  g(state, 3, 4, 9, 14, m[14], m[15]);
}

function permute(m) {
  const t = new Uint32Array(16);
  for (let i = 0; i < 16; i++) t[i] = m[msg_permutation[i]];
  m.set(t);
}

// The compression function (spec section 2.4): 8-word chaining value + 16-word
// message block + counter + block length + flags -> 16-word output. Words
// 0..7 of the output are the new chaining value; the full 16 words are used
// as a 64-byte XOF keystream block when this call is the root.
//
// counter is a plain JS number (safe integer, up to 2^53), split into low/high
// 32-bit halves the same way sha256.mjs's pad() splits a >32-bit bit-length:
// `>>> 0` performs the spec's mod-2^32 truncation even on the full-size number.
function compress(cv, block_words, counter, block_len, flags) {
  const state = new Uint32Array(16);
  state.set(cv, 0);
  state.set(iv.subarray(0, 4), 8);
  state[12] = counter >>> 0;
  state[13] = Math.floor(counter / 0x100000000) >>> 0;
  state[14] = block_len >>> 0;
  state[15] = flags >>> 0;

  const m = Uint32Array.from(block_words);
  for (let r = 0; r < 7; r++) {
    round(state, m);
    if (r < 6) permute(m);
  }

  const out = new Uint32Array(16);
  for (let i = 0; i < 8; i++) {
    out[i] = state[i] ^ state[i + 8];
    out[i + 8] = state[i + 8] ^ cv[i];
  }
  return out;
}

// Reads up to word_count*4 bytes of `bytes` as little-endian u32 words,
// zero-padding any remainder -- covers both the 64-byte message block case
// and the 32-byte key/context-key case. Copies into a fresh zero-filled
// buffer first so a DataView over it never has to worry about the source's
// byteOffset (matters when `bytes` is a Buffer/subarray view).
function words_from_bytes_le(bytes, word_count) {
  const buf = new Uint8Array(word_count * 4);
  buf.set(bytes.subarray(0, Math.min(bytes.length, buf.length)));
  const dv = new DataView(buf.buffer);
  const words = new Uint32Array(word_count);
  for (let i = 0; i < word_count; i++) words[i] = dv.getUint32(i * 4, true);
  return words;
}

function to_bytes(x) {
  if (typeof x === 'string') return new TextEncoder().encode(x);
  if (x instanceof Uint8Array) return x;
  return Uint8Array.from(x);
}

// An "Output" -- the deferred final compression of a chunk or parent node.
// Kept unevaluated (spec section 2.5) so the same inputs can be turned into
// either a chaining value (chaining_value, no ROOT flag) or, only for the
// single overall root node, an arbitrary-length XOF byte stream
// (root_output_bytes, ROOT flag set on every block).
function chaining_value(output) {
  const words = compress(output.cv, output.block_words, output.counter, output.block_len, output.flags);
  return words.slice(0, 8);
}

function root_output_bytes(output, output_len) {
  const out = new Uint8Array(output_len);
  const block_buf = new Uint8Array(blake3_block_len);
  const dv = new DataView(block_buf.buffer);
  let counter = 0;
  let offset = 0;
  while (offset < output_len) {
    const words = compress(output.cv, output.block_words, counter, output.block_len, output.flags | root);
    for (let i = 0; i < 16; i++) dv.setUint32(i * 4, words[i], true);
    const take = Math.min(blake3_block_len, output_len - offset);
    out.set(block_buf.subarray(0, take), offset);
    offset += take;
    counter++;
  }
  return out;
}

// Chains the (up to 16) 64-byte blocks of one chunk, returning the deferred
// Output for the *last* block -- CHUNK_START is set only on block 0,
// CHUNK_END only on the last block (spec section 2.5's ChunkState).
function chunk_output(chunk_bytes, chunk_counter, key_words, base_flags) {
  const num_blocks = chunk_bytes.length === 0 ? 1 : Math.ceil(chunk_bytes.length / blake3_block_len);
  let cv = key_words;
  let result = null;
  for (let b = 0; b < num_blocks; b++) {
    const start = b * blake3_block_len;
    const block_len = Math.min(blake3_block_len, chunk_bytes.length - start);
    const block_words = words_from_bytes_le(chunk_bytes.subarray(start, start + block_len), 16);
    let flags = base_flags;
    if (b === 0) flags |= chunk_start;
    if (b === num_blocks - 1) flags |= chunk_end;
    if (b === num_blocks - 1) {
      result = { cv, block_words, counter: chunk_counter, block_len, flags };
    } else {
      cv = chaining_value({ cv, block_words, counter: chunk_counter, block_len, flags });
    }
  }
  return result;
}

// A PARENT node's "message" is just its two children's chaining values
// concatenated; counter is always 0 and block_len is always BLOCK_LEN (spec
// section 2.5, parent_output).
function parent_output(left_cv, right_cv, key_words, base_flags) {
  const block_words = new Uint32Array(16);
  block_words.set(left_cv, 0);
  block_words.set(right_cv, 8);
  return { cv: key_words, block_words, counter: 0, block_len: blake3_block_len, flags: base_flags | parent };
}

function parent_cv(left_cv, right_cv, key_words, base_flags) {
  return chaining_value(parent_output(left_cv, right_cv, key_words, base_flags));
}

// Core one-shot hasher shared by blake3/blake3_keyed/the two derive_key
// passes: splits input into chunks, folds completed chunk chaining values
// into a stack of subtree CVs (spec section 5.1.2's "add_chunk_chaining_value"
// merge-on-trailing-zero-bits algorithm, which is what makes the tree shape
// canonical for a given input length), then unwinds the stack against the
// still-deferred last chunk's Output to reach the root, and finally expands
// that root to outLen bytes.
function blake3_core(input_bytes, key_words, base_flags, output_len) {
  const num_chunks = input_bytes.length === 0 ? 1 : Math.ceil(input_bytes.length / chunk_len);
  const stack = [];
  let output;

  for (let i = 0; i < num_chunks; i++) {
    const start = i * chunk_len;
    const end = Math.min(start + chunk_len, input_bytes.length);
    const out = chunk_output(input_bytes.subarray(start, end), i, key_words, base_flags);

    if (i === num_chunks - 1) {
      output = out;
    } else {
      let new_cv = chaining_value(out);
      let total_chunks = i + 1;
      while (total_chunks % 2 === 0) {
        const left = stack.pop();
        new_cv = parent_cv(left, new_cv, key_words, base_flags);
        total_chunks = Math.floor(total_chunks / 2);
      }
      stack.push(new_cv);
    }
  }

  while (stack.length > 0) {
    const left = stack.pop();
    output = parent_output(left, chaining_value(output), key_words, base_flags);
  }

  return root_output_bytes(output, output_len);
}

function blake3(input, output_len = 32) {
  return blake3_core(to_bytes(input), iv, 0, output_len);
}

function blake3_keyed(input, key32, output_len = 32) {
  const key_bytes = to_bytes(key32);
  if (key_bytes.length !== 32) throw new Error('blake3Keyed: key must be exactly 32 bytes');
  const key_words = words_from_bytes_le(key_bytes, 8);
  return blake3_core(to_bytes(input), key_words, keyed_hash, output_len);
}

// Key derivation (spec section 5.4): hash the context string under
// DERIVE_KEY_CONTEXT to get a 32-byte context key, then use that as the key
// for hashing key_material under DERIVE_KEY_MATERIAL.
function blake3_derive_key(context, key_material, output_len = 32) {
  const context_key_bytes = blake3_core(to_bytes(context), iv, derive_key_context, out_len);
  const context_key_words = words_from_bytes_le(context_key_bytes, 8);
  return blake3_core(to_bytes(key_material), context_key_words, derive_key_material, output_len);
}

function blake3_hex(input, output_len = 32) {
  return Array.from(blake3(input,output_len), b=>b.toString(16).padStart(2,'0')).join('');
}

return {blake3};})();
pb_core["crypto/ed25519.mjs"]=(()=>{
/**
 * Ed25519 — Executable Specification, from scratch (RFC 8032 §5.1).
 *
 * No external elliptic-curve library. Field arithmetic is plain BigInt
 * modular arithmetic over p = 2^255 - 19. Point arithmetic uses extended
 * twisted Edwards coordinates (Hisil–Wong–Carter–Dawson, unified add
 * formula, complete for this curve since d is a non-square mod p — no
 * exceptional cases to special-case). Hashing is our own from-scratch
 * `sha512` (crypto/sha512.mjs) — no node:crypto, no @noble.
 *
 * Curve: twisted Edwards  -x^2 + y^2 = 1 + d x^2 y^2  over F_p,
 *   p = 2^255 - 19,  d = -121665/121666 mod p.
 * Base point B, order L = 2^252 + 27742317777372353535851937790883648493.
 */
const { sha512 } = pb_core["crypto/sha512.mjs"];

const p = (1n << 255n) - 19n;
const l = (1n << 252n) + 27742317777372353535851937790883648493n;

const mod = (a, m = p) => ((a % m) + m) % m;

function inv_mod(a, m = p) {
  // Fermat's little theorem: a^(m-2) mod m, since p and L are prime.
  return pow_mod(mod(a, m), m - 2n, m);
}

function pow_mod(base, exp, m) {
  base = mod(base, m);
  let result = 1n;
  while (exp > 0n) {
    if (exp & 1n) result = mod(result * base, m);
    base = mod(base * base, m);
    exp >>= 1n;
  }
  return result;
}

const d = mod(-121665n * inv_mod(121666n));
const d2 = mod(2n * d);

// Extended coordinates: (X, Y, Z, T) represents affine (X/Z, Y/Z), T = XY/Z.
const identity = { x: 0n, y: 1n, z: 1n, t: 0n };

function point_add(p_point, q) {
  // Unified addition formula (RFC 8032 / Hisil et al.), complete on this curve.
  const a = mod((p_point.y - p_point.x) * (q.y - q.x));
  const b = mod((p_point.y + p_point.x) * (q.y + q.x));
  const c = mod(p_point.t * d2 % p * q.t);
  const dd = mod(2n * p_point.z * q.z);
  const ee = mod(b - a);
  const f = mod(dd - c);
  const g = mod(dd + c);
  const h = mod(b + a);
  return { x: mod(ee * f), y: mod(g * h), z: mod(f * g), t: mod(ee * h) };
}

function point_double(p) {
  return point_add(p, p);
}

function scalar_mul(scalar, p) {
  let result = identity;
  let addend = p;
  let k = scalar;
  while (k > 0n) {
    if (k & 1n) result = point_add(result, addend);
    addend = point_double(addend);
    k >>= 1n;
  }
  return result;
}

// Recover x from y using the curve equation: x^2 = (y^2-1) / (d y^2 + 1).
function x_recover(y) {
  const y2 = mod(y * y);
  const u = mod(y2 - 1n);
  const v = mod(d * y2 + 1n);
  const v_inv = inv_mod(v);
  const x2 = mod(u * v_inv);
  // p ≡ 5 (mod 8): candidate sqrt is x2^((p+3)/8).
  let x = pow_mod(x2, (p + 3n) / 8n, p);
  if (mod(x * x) !== mod(x2)) {
    // multiply by sqrt(-1) mod p
    const sqrt_m1 = pow_mod(2n, (p - 1n) / 4n, p);
    x = mod(x * sqrt_m1);
  }
  if (mod(x * x) !== mod(x2)) throw new Error('ed25519: no square root — invalid point');
  if (x === 0n && (y2 !== 1n || v === 0n)) throw new Error('ed25519: invalid point (x=0 disallowed here)');
  return x;
}

const by = mod(4n * inv_mod(5n));
const bx = x_recover_positive(by);
function x_recover_positive(y) {
  let x = x_recover(y);
  if(x===0n&&sign_bit)throw new Error('ed25519: noncanonical zero-x sign bit');
  if ((x & 1n) !== 0n) x = mod(p - x); // RFC 8032 base point has even x
  return x;
}
const base_point = { x: bx, y: by, z: 1n, t: mod(bx * by) };

// ── encode / decode ──
function bytes_to_le(bytes) {
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]);
  return v;
}
function le_to_bytes(v, len) {
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

function point_to_affine(p) {
  const z_inv = inv_mod(p.z);
  return { x: mod(p.x * z_inv), y: mod(p.y * z_inv) };
}

function encode_point(p) {
  const { x, y } = point_to_affine(p);
  const bytes = le_to_bytes(y, 32);
  if (x & 1n) bytes[31] |= 0x80;
  return bytes;
}

function decode_point(bytes) {
  if (bytes.length !== 32) throw new Error('ed25519: point must be 32 bytes');
  const sign_bit = (bytes[31] & 0x80) !== 0;
  const y_bytes = bytes.slice();
  y_bytes[31] &= 0x7f;
  const y = bytes_to_le(y_bytes);
  if (y >= p) throw new Error('ed25519: invalid point (y >= p)');
  let x = x_recover(y);
  if ((x & 1n) !== BigInt(sign_bit ? 1 : 0)) x = mod(p - x);
  return { x: x, y: y, z: 1n, t: mod(x * y) };
}

// ── RFC 8032 §5.1.5 key generation ──
function clamp_scalar(bytes32) {
  const b = bytes32.slice();
  b[0] &= 0xf8;
  b[31] &= 0x7f;
  b[31] |= 0x40;
  return bytes_to_le(b);
}

/** @param {Uint8Array} seed 32-byte secret seed. @returns {{public_key:Uint8Array, secret_key:Uint8Array}} secret_key is the 32-byte seed (RFC 8032 convention). */
function key_pair_from_seed(seed) {
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new Error('ed25519: seed must be 32 bytes');
  const h = sha512(seed);
  const scalar = clamp_scalar(h.slice(0, 32));
  const a = scalar_mul(scalar, base_point);
  return { public_key: encode_point(a), secret_key: seed };
}

function concat_bytes(...arrs) {
  const total = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}

/** RFC 8032 §5.1.6 sign. @returns {Uint8Array} 64-byte signature (R || S). */
function sign(message, seed) {
  if (!(message instanceof Uint8Array)) message = new TextEncoder().encode(message);
  const h = sha512(seed);
  const scalar = clamp_scalar(h.slice(0, 32));
  const prefix = h.slice(32, 64);
  const a = encode_point(scalar_mul(scalar, base_point));

  const r_hash = sha512(concat_bytes(prefix, message));
  const r = mod(bytes_to_le(r_hash), l);
  const r_point = scalar_mul(r, base_point);
  const renc = encode_point(r_point);

  const k_hash = sha512(concat_bytes(renc, a, message));
  const k = mod(bytes_to_le(k_hash), l);
  const s = mod(r + k * scalar, l);

  return concat_bytes(renc, le_to_bytes(s, 32));
}

/** RFC 8032 §5.1.7 verify. @returns {boolean} */
function verify(signature, message, public_key) {
  if(!(signature instanceof Uint8Array)||!(public_key instanceof Uint8Array)||
    !(message instanceof Uint8Array)&&typeof message!=='string')return false;
  if (!(message instanceof Uint8Array)) message = new TextEncoder().encode(message);
  if (signature.length !== 64) return false;
  const renc = signature.slice(0, 32);
  const sbytes = signature.slice(32, 64);
  const s = bytes_to_le(sbytes);
  if (s >= l) return false; // reject non-canonical S (RFC 8032 malleability guard)

  let a, r;
  try {
    a = decode_point(public_key);
    r = decode_point(renc);
  } catch {
    return false;
  }

  // Identity/low-order public keys admit trivial forgeries under a cofactored
  // equation. This application's identity profile rejects both low-order
  // keys and low-order R encodings before checking that equation.
  for(const point of [a,r]){
    const q=point_to_affine(scalar_mul(8n,point));
    if(q.x===0n&&q.y===1n)return false;
  }

  const k_hash = sha512(concat_bytes(renc, public_key, message));
  const k = mod(bytes_to_le(k_hash), l);

  // Check S*B == R + k*A, via the equivalent 8*S*B == 8*R + 8*k*A (cofactor-safe,
  // matches RFC 8032's recommended batch-safe verification equation).
  const lhs = scalar_mul(mod(8n * s, l), base_point);
  const rhs = point_add(scalar_mul(8n, r), scalar_mul(mod(8n * k, l), a));
  const la = point_to_affine(lhs), ra = point_to_affine(rhs);
  return la.x === ra.x && la.y === ra.y;
}

const _internal = { p, l, base: base_point, encode_point, decode_point, scalar_mul, point_add };

return {key_pair_from_seed,sign,verify};})();
pb_core["crypto/ecdsa.mjs"]=(()=>{
// From-scratch ECDSA (FIPS 186-4 appendix D.1.2 / SEC1 v2.0) over the NIST
// short-Weierstrass curves P-256, P-384 and P-521.
// Pure JS BigInt field arithmetic, Jacobian-coordinate point arithmetic,
// RFC 6979 deterministic nonce generation via an HMAC construction built
// here on top of the scratch SHA-2 implementations. No external crypto library, no WebCrypto,
// no node:crypto (that's for *.test.mjs only, as an independent yardstick).
//
// Spec references:
//   FIPS 186-4  Appendix D.1.2  -- curve domain parameters
//   SEC 1 v2.0  section 2.2.1   -- Jacobian coordinate arithmetic
//   SEC 1 v2.0  section 2.3     -- point-to-octet-string encoding
//   SEC 1 v2.0  section 4.1     -- ECDSA sign / verify
//   RFC 6979                    -- deterministic nonce generation (HMAC-DRBG)
//   RFC 6979 section 2.4        -- ECDSA-Sig-Value DER (SEQUENCE of two INTEGERs)
//
// Both NIST curves use a = -3 (mod p), which is what the doubling formula
// below is specialized for -- this is the standard NIST/SEC1 choice, made
// because it lets point doubling use a cheaper formula than a general `a`.
//
// RFC6979 uses the same curve-selected hash for the message digest and
// nonce HMAC: SHA-256, SHA-384, SHA-512 for P-256, P-384, P-521.
// Published RFC6979 sample/test signatures are pinned in vectors/rfc6979.json.
//
// Constant-time-shaped scalar multiplication: the ladder in scalar_mul below
// performs exactly one point addition and one point doubling per scalar
// bit, unconditionally, and only the bookkeeping of which of the two
// ladder registers receives which precomputed result depends on the bit
// (the same shape used for the X25519-style ladder in ed25519.mjs elsewhere
// in this codebase). This is "constant-time-shaped": the sequence and count
// of field/curve operations executed never depends on secret bits. It is
// NOT a hardware/timing side-channel guarantee -- pure JS running on a
// JIT with BigInt, GC, and no control over the compiler cannot promise
// that. Within that ladder, the Jacobian point-addition formula (add-2007-bl)
// is the standard (non-"complete") formula: it defensively branches to
// return the mathematically correct result when handed the identity, two
// equal points, or a point and its negation, because the explicit point-
// arithmetic-identity tests in ecdsa.test.mjs call it directly with exactly
// such inputs (P + (-P), 2P vs P+P) and correctness there is mandatory, not
// optional. Inside the ladder itself those degenerate cases are not reached
// through the "equal points" path (the ladder's invariant R1 - R0 = fixed
// input point holds throughout, so the two operands handed to the add step
// are never equal), and reaching the "point equals its own negation" path
// would require an astronomically specific relationship between the secret
// scalar prefix and the base point's order. This residual is the same
// known, explicitly-flagged limitation shared by most EC implementations
// that use the classical Jacobian formulas instead of a fully "complete"
// addition law (Renes-Costello-Batina) -- it is called out here rather than
// silently assumed away.

const { sha256 } = pb_core["crypto/sha256.mjs"];
const { sha384, sha512 } = pb_core["crypto/sha512.mjs"];

// ---------------------------------------------------------------------------
// Prime-field arithmetic mod p, generic over the field prime.
// Inverse via Fermat's little theorem (p prime for both curves): a^(p-2).
// The exponent (p-2) is a fixed public constant, so the square-and-multiply
// loop's branch pattern depends only on public bits, never on the secret
// base being inverted -- i.e. it does not branch on secret data, even
// though it is a plain square-and-multiply rather than a specialized
// constant-time ladder.
// ---------------------------------------------------------------------------

function make_field(p) {
  const mod = (a) => { const r = a % p; return r < 0n ? r + p : r; };
  const add = (a, b) => mod(a + b);
  const sub = (a, b) => mod(a - b);
  const mul = (a, b) => mod(a * b);
  function pow(a, e) {
    let r = 1n, b = mod(a), x = e;
    while (x > 0n) {
      if (x & 1n) r = mod(r * b);
      b = mod(b * b);
      x >>= 1n;
    }
    return r;
  }
  const inv = (a) => pow(a, p - 2n); // Fermat's little theorem
  const sqrt = (a) => pow(a, (p + 1n) / 4n); // valid since p == 3 (mod 4) for both curves
  return { p, mod, add, sub, mul, pow, inv, sqrt };
}

// ---------------------------------------------------------------------------
// Byte <-> BigInt helpers (big-endian, fixed width)
// ---------------------------------------------------------------------------

function bytes_to_big(bytes) {
  let v = 0n;
  for (let i = 0; i < bytes.length; i++) v = (v << 8n) | BigInt(bytes[i]);
  return v;
}

function big_to_bytes(v, width) {
  const out = new Uint8Array(width);
  let x = v;
  for (let i = width - 1; i >= 0; i--) { out[i] = Number(x & 0xffn); x >>= 8n; }
  return out;
}

function concat_bytes(...arrs) {
  let n = 0;
  for (const a of arrs) n += a.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}

// ---------------------------------------------------------------------------
// Curve parameters (FIPS 186-4 Appendix D.1.2 / SEC1 recommended curves).
// a = -3 (mod p) for both. Cofactor h = 1 for both, so the curve's full
// point order equals n (prime) -- consequently neither curve has any point
// of order 2 (2 does not divide the prime n), so point doubling never needs
// to special-case Y = 0 for a point actually on the curve.
// ---------------------------------------------------------------------------

function define_curve({ name, p_hex, b_hex, gx_hex, gy_hex, n_hex, byte_len }) {
  const p = BigInt('0x' + p_hex);
  const b = BigInt('0x' + b_hex);
  const a = p - 3n; // a = -3 mod p
  const n = BigInt('0x' + n_hex);
  const f = make_field(p);
  const gx = BigInt('0x' + gx_hex);
  const gy = BigInt('0x' + gy_hex);
  const g = [gx, gy, 1n]; // Jacobian, Z=1
  return { name, p, a, b, n, f, gx, gy, g, byte_len };
}

const p256 = define_curve({
  name: 'P-256',
  byte_len: 32,
  p_hex: 'FFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF',
  b_hex: '5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B',
  gx_hex: '6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296',
  gy_hex: '4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5',
  n_hex: 'FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551',
});

const p384 = define_curve({
  name: 'P-384',
  byte_len: 48,
  p_hex: 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFFFF0000000000000000FFFFFFFF',
  b_hex: 'B3312FA7E23EE7E4988E056BE3F82D19181D9C6EFE8141120314088F5013875AC656398D8A2ED19D2A85C8EDD3EC2AEF',
  gx_hex: 'AA87CA22BE8B05378EB1C71EF320AD746E1D3B628BA79B9859F741E082542A385502F25DBF55296C3A545E3872760AB7',
  gy_hex: '3617DE4A96262C6F5D9E98BF9292DC29F8F41DBD289A147CE9DA3113B5F0B8C00A60B1CE1D7E819D7A431D7C90EA0E5F',
  n_hex: 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFC7634D81F4372DDF581A0DB248B0A77AECEC196ACCC52973',
});

const p521 = define_curve({
  name:'P-521',byte_len:66,
  p_hex:'01'+'FF'.repeat(65),
  b_hex:'0051953EB9618E1C9A1F929A21A0B68540EEA2DA725B99B315F3B8B489918EF109E156193951EC7E937B1652C0BD3BB1BF073573DF883D2C34F1EF451FD46B503F00',
  gx_hex:'00C6858E06B70404E9CD9E3ECB662395B4429C648139053FB521F828AF606B4D3DBAA14B5E77EFE75928FE1DC127A2FFA8DE3348B3C1856A429BF97E7E31C2E5BD66',
  gy_hex:'011839296A789A3BC0045C8A5FB42C7D1BD998F54449579B446817AFBD17273E662C97EE72995EF42640C550B9013FAD0761353C7086A272C24088BE94769FD16650',
  n_hex:'01FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFA51868783BF2F966B7FCC0148F709A5D03BB5C9B8899C47AEBB6FB71E91386409',
});
const curves = { 'P-256': p256, 'P-384': p384, 'P-521':p521 };

function get_curve(curve_name) {
  const c = curves[curve_name];
  if (!c) throw new Error(`unknown curve "${curve_name}" (expected 'P-256', 'P-384', or 'P-521')`);
  return c;
}

// ---------------------------------------------------------------------------
// Jacobian point arithmetic: (X, Y, Z) represents affine (X/Z^2, Y/Z^3).
// Identity (point at infinity) is any point with Z = 0; we normalize to
// (1, 1, 0). Formulas specialized for a = -3, matching both NIST curves.
// ---------------------------------------------------------------------------

const is_infinity = (pt) => pt[2] === 0n;
const infinity = [1n, 1n, 0n];

// dbl-2001-b (Bernstein/Lange), specialized for a = -3.
function point_double(pt, f) {
  if (is_infinity(pt)) return infinity;
  const [x1, y1, z1] = pt;
  const { mul, sub, add } = f;
  const delta = mul(z1, z1);
  const gamma = mul(y1, y1);
  const beta = mul(x1, gamma);
  const alpha = mul(3n, mul(sub(x1, delta), add(x1, delta)));
  const x3 = sub(mul(alpha, alpha), mul(8n, beta));
  const z3 = sub(sub(mul(add(y1, z1), add(y1, z1)), gamma), delta);
  const y3 = sub(mul(alpha, sub(mul(4n, beta), x3)), mul(8n, mul(gamma, gamma)));
  return [x3, y3, z3];
}

// add-2007-bl (Bernstein/Lange), general Jacobian addition, with explicit
// dispatch for the identity / equal-points / negated-points degenerate
// cases (see file header for why these branches are here and why the
// ladder below does not exercise the "equal points" one).
function point_add(p1, p2, f) {
  if (is_infinity(p1)) return p2;
  if (is_infinity(p2)) return p1;
  const [x1, y1, z1] = p1;
  const [x2, y2, z2] = p2;
  const { mul, sub, add } = f;

  const z1z1 = mul(z1, z1);
  const z2z2 = mul(z2, z2);
  const u1 = mul(x1, z2z2);
  const u2 = mul(x2, z1z1);
  const s1 = mul(mul(y1, z2), z2z2);
  const s2 = mul(mul(y2, z1), z1z1);

  if (u1 === u2) {
    if (s1 !== s2) return infinity;      // P1 == -P2
    return point_double(p1, f);           // P1 == P2
  }

  const h = sub(u2, u1);
  const i = mul(mul(2n, h), mul(2n, h));
  const j = mul(h, i);
  const r = mul(2n, sub(s2, s1));
  const v = mul(u1, i);
  const x3 = sub(sub(mul(r, r), j), mul(2n, v));
  const y3 = sub(mul(r, sub(v, x3)), mul(2n, mul(s1, j)));
  const z3sq = sub(sub(mul(add(z1, z2), add(z1, z2)), z1z1), z2z2);
  const z3 = mul(z3sq, h);
  return [x3, y3, z3];
}

function point_equal(p1, p2, f) {
  if (is_infinity(p1) && is_infinity(p2)) return true;
  if (is_infinity(p1) || is_infinity(p2)) return false;
  const [x1, y1, z1] = p1;
  const [x2, y2, z2] = p2;
  const { mul } = f;
  const z1z1 = mul(z1, z1), z2z2 = mul(z2, z2);
  return mul(x1, z2z2) === mul(x2, z1z1) && mul(mul(y1, z2), z2z2) === mul(mul(y2, z1), z1z1);
}

// Constant-time-shaped Montgomery ladder (see file header). One add + one
// double every iteration regardless of the bit; only which ladder register
// ends up holding which precomputed result depends on the bit value.
function scalar_mul(k, pt, curve) {
  const { f, n } = curve;
  k = ((k % n) + n) % n;
  let r0 = infinity;
  let r1 = pt;
  const bit_len = curve.byte_len * 8;
  for (let i = bit_len - 1; i >= 0; i--) {
    const bit = (k >> BigInt(i)) & 1n;
    const a = bit === 1n ? r1 : r0;
    const b = bit === 1n ? r0 : r1;
    const sum = point_add(a, b, f);
    const dbl = point_double(a, f);
    if (bit === 1n) { r1 = dbl; r0 = sum; } else { r0 = dbl; r1 = sum; }
  }
  return r0;
}

function to_affine(pt, f) {
  if (is_infinity(pt)) return null;
  const [x, y, z] = pt;
  const zi = f.inv(z);
  const zi2 = f.mul(zi, zi);
  const zi3 = f.mul(zi2, zi);
  return [f.mul(x, zi2), f.mul(y, zi3)];
}

// y^2 == x^3 + a*x + b (mod p)
function is_on_curve([x, y], curve) {
  const { f, a, b } = curve;
  const lhs = f.mul(y, y);
  const rhs = f.add(f.add(f.mul(f.mul(x, x), x), f.mul(a, x)), b);
  return lhs === rhs;
}

// ---------------------------------------------------------------------------
// Point encoding / decoding (SEC1 section 2.3)
// ---------------------------------------------------------------------------

// Uncompressed (0x04 || X || Y) or compressed (0x02/0x03 || X) form.
function encode_point(pt, curve, compressed) {
  const affine = to_affine(pt, curve.f);
  if (!affine) throw new Error('cannot encode point at infinity');
  const [x, y] = affine;
  const xb = big_to_bytes(x, curve.byte_len);
  if (!compressed) {
    return concat_bytes(Uint8Array.of(0x04), xb, big_to_bytes(y, curve.byte_len));
  }
  return concat_bytes(Uint8Array.of((y & 1n) === 0n ? 0x02 : 0x03), xb);
}

// Returns Jacobian point (Z=1) or throws on invalid encoding / off-curve point.
function decode_point(bytes, curve) {
  const { f, byte_len } = curve;
  if (bytes.length === 2 * byte_len + 1 && bytes[0] === 0x04) {
    const x = bytes_to_big(bytes.slice(1, 1 + byte_len));
    const y = bytes_to_big(bytes.slice(1 + byte_len, 1 + 2 * byte_len));
    if (x >= f.p || y >= f.p) throw new Error('coordinate out of range');
    const pt = [x, y, 1n];
    if (!is_on_curve([x, y], curve)) throw new Error('point not on curve');
    return pt;
  }
  if (bytes.length === byte_len + 1 && (bytes[0] === 0x02 || bytes[0] === 0x03)) {
    const x = bytes_to_big(bytes.slice(1, 1 + byte_len));
    if (x >= f.p) throw new Error('coordinate out of range');
    const rhs = f.add(f.add(f.mul(f.mul(x, x), x), f.mul(curve.a, x)), curve.b);
    let y = f.sqrt(rhs);
    if (f.mul(y, y) !== rhs) throw new Error('x is not on curve (no square root)');
    const want_odd = bytes[0] === 0x03;
    if ((y & 1n) !== (want_odd ? 1n : 0n)) y = f.sub(0n, y);
    return [x, y, 1n];
  }
  throw new Error('invalid point encoding length/tag');
}

// ---------------------------------------------------------------------------
// HMAC, built from scratch on top of ./sha256.mjs (block size 64 bytes,
// output 32 bytes) -- FIPS 198-1.
// ---------------------------------------------------------------------------

const sha256_block = 64;

function hmac_sha256(key, msg) {
  if (key.length > sha256_block) key = sha256(key);
  const k = new Uint8Array(sha256_block);
  k.set(key);
  const ipad = new Uint8Array(sha256_block);
  const opad = new Uint8Array(sha256_block);
  for (let i = 0; i < sha256_block; i++) { ipad[i] = k[i] ^ 0x36; opad[i] = k[i] ^ 0x5c; }
  const inner = sha256(concat_bytes(ipad, msg));
  return sha256(concat_bytes(opad, inner));
}

// ---------------------------------------------------------------------------
// RFC 6979 deterministic nonce generation (HMAC-DRBG), generic over the
// group order n / its byte length rlen, driven by hmac_sha256 throughout
// with the selected message hash. h1_bytes is the message-digest bytes (curve-
// appropriate hash of the message) to bind the nonce to.
// ---------------------------------------------------------------------------

function bits2int(bytes, qlen_bits) {
  let v = bytes_to_big(bytes);
  const blen = bytes.length * 8;
  if (blen > qlen_bits) v >>= BigInt(blen - qlen_bits);
  return v;
}

function int2octets(v, rlen) { return big_to_bytes(v, rlen); }

function bits2octets(bytes, n, qlen_bits, rlen) {
  const z1 = bits2int(bytes, qlen_bits) % n;
  return int2octets(z1, rlen);
}

function hmac_nonce(curve,key,message){
 const block=curve.name==='P-256'?64:128,hash=input=>hash_for_curve(curve.name,input);
 if(key.length>block)key=hash(key);const padded=new Uint8Array(block);padded.set(key);const inner=padded.map(x=>x^0x36),outer=padded.map(x=>x^0x5c);return hash(concat_bytes(outer,hash(concat_bytes(inner,message))));
}
function rfc6979_generate_k(curve, private_scalar, h1_bytes, is_valid_candidate) {
  const { n, byte_len: rlen } = curve;
  const qlen_bits = n.toString(2).length;
  const x_octets = int2octets(private_scalar, rlen);
  const h1_octets = bits2octets(h1_bytes, n, qlen_bits, rlen);

  const output_length=hash_for_curve(curve.name,new Uint8Array()).length;
  let v = new Uint8Array(output_length).fill(0x01);
  let k_hmac = new Uint8Array(output_length).fill(0x00);
  k_hmac = hmac_nonce(curve,k_hmac, concat_bytes(v, Uint8Array.of(0x00), x_octets, h1_octets));
  v = hmac_nonce(curve,k_hmac, v);
  k_hmac = hmac_nonce(curve,k_hmac, concat_bytes(v, Uint8Array.of(0x01), x_octets, h1_octets));
  v = hmac_nonce(curve,k_hmac, v);

  for (;;) {
    let t = new Uint8Array(0);
    while (t.length * 8 < qlen_bits) {
      v = hmac_nonce(curve,k_hmac, v);
      t = concat_bytes(t, v);
    }
    const k = bits2int(t, qlen_bits);
    if (k >= 1n && k < n && is_valid_candidate(k)) return k;
    k_hmac = hmac_nonce(curve,k_hmac, concat_bytes(v, Uint8Array.of(0x00)));
    v = hmac_nonce(curve,k_hmac, v);
  }
}

// ---------------------------------------------------------------------------
// DER encoding for ECDSA-Sig-Value ::= SEQUENCE { r INTEGER, s INTEGER }
// (RFC 6979 section 2.4 / X9.62). Handles both short- and long-form DER
// lengths for generality, though r/s for these two curves never exceed 49
// content bytes, so short form (< 0x80) always suffices in practice.
// ---------------------------------------------------------------------------

function der_len(n) {
  if (n < 0x80) return Uint8Array.of(n);
  const bytes = [];
  let x = n;
  while (x > 0) { bytes.unshift(x & 0xff); x >>= 8; }
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

function der_integer(v) {
  let bytes;
  if (v === 0n) { bytes = Uint8Array.of(0); }
  else {
    const hex = v.toString(16);
    const hex_padded = hex.length % 2 ? '0' + hex : hex;
    bytes = Uint8Array.from(hex_padded.match(/../g),x=>parseInt(x,16));
    if (bytes[0] & 0x80) bytes = concat_bytes(Uint8Array.of(0x00), bytes);
  }
  return concat_bytes(Uint8Array.of(0x02), der_len(bytes.length), bytes);
}

function encode_der(r, s) {
  const body = concat_bytes(der_integer(r), der_integer(s));
  return concat_bytes(Uint8Array.of(0x30), der_len(body.length), body);
}

function read_der_len(bytes, offset) {
  const first = bytes[offset];
  if ((first & 0x80) === 0) return { len: first, next: offset + 1 };
  const num_bytes = first & 0x7f;
  let len = 0;
  for (let i = 0; i < num_bytes; i++) len = (len << 8) | bytes[offset + 1 + i];
  return { len, next: offset + 1 + num_bytes };
}

function decode_der(bytes) {
  // Strict DER (X.690 sections 8.1.3, 8.3.2, 10.1): definite short- or minimal long-form lengths, minimal
  // positive INTEGERs, and no bytes after the SEQUENCE. Any other encoding of (r, s) is refused.
  const len_at = (o) => {
    if (o >= bytes.length) throw new Error('DER truncated');
    const first = bytes[o];
    if (first < 0x80) return { len: first, next: o + 1 };
    const n = first & 0x7f;
    if (n === 0 || n > 2 || o + 1 + n > bytes.length) throw new Error('DER length form');
    let len = 0; for (let i = 0; i < n; i++) len = len * 256 + bytes[o + 1 + i];
    if (len < 0x80 || (n === 2 && len < 0x100)) throw new Error('DER non-minimal length');
    return { len, next: o + 1 + n };
  };
  const int_at = (o) => {
    if (bytes[o] !== 0x02) throw new Error('DER expected INTEGER');
    const { len, next } = len_at(o + 1);
    if (len === 0 || next + len > bytes.length) throw new Error('DER INTEGER length');
    const v = bytes.slice(next, next + len);
    if (v[0] & 0x80) throw new Error('DER negative INTEGER');
    if (len > 1 && v[0] === 0 && !(v[1] & 0x80)) throw new Error('DER non-minimal INTEGER');
    return { v, next: next + len };
  };
  if (bytes[0] !== 0x30) throw new Error('not a DER SEQUENCE');
  const seq = len_at(1);
  if (seq.next + seq.len !== bytes.length) throw new Error('DER SEQUENCE length mismatch');
  const r = int_at(seq.next), s = int_at(r.next);
  if (s.next !== bytes.length) throw new Error('DER trailing data in SEQUENCE');
  return { r: bytes_to_big(r.v), s: bytes_to_big(s.v) };
}

// ---------------------------------------------------------------------------
// Message digest: SHA-256 for P-256, SHA-384 for P-384 (FIPS 186-4's
// natural pairing -- both give a digest exactly as wide as the curve's
// order, so the "leftmost N bits" truncation below is a no-op for both,
// but is implemented generically rather than assumed.
// ---------------------------------------------------------------------------

function hash_for_curve(curve_name, message) {
  if (typeof message === 'string') message = new TextEncoder().encode(message);
  return curve_name === 'P-521' ? sha512(message) : curve_name === 'P-384' ? sha384(message) : sha256(message);
}

// leftmost min(bitlen(hash), bitlen(n)) bits of the hash, as an integer.
function hash_to_z(hash_bytes, curve) {
  const n_bits = curve.n.toString(2).length;
  return bits2int(hash_bytes, n_bits);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// private_key_bytes: big-endian scalar d, 1 <= d <= n-1, fixed width for the
// curve (32 bytes for P-256, 48 for P-384).
function ecdsa_keygen(private_key_bytes, curve_name) {
  const curve = get_curve(curve_name);
  if (private_key_bytes.length !== curve.byte_len) {
    throw new Error(`private key must be ${curve.byte_len} bytes for ${curve_name}`);
  }
  const d = bytes_to_big(private_key_bytes);
  if (d < 1n || d >= curve.n) throw new Error('private scalar out of range [1, n-1]');
  const q = scalar_mul(d, curve.g, curve);
  return {
    private_key: Uint8Array.from(private_key_bytes),
    public_key: encode_point(q, curve, false), // uncompressed 0x04 form
  };
}

// Returns { r, s, raw, der }: raw is fixed-width r||s (SEC1 "IEEE P1363"
// style), der is the ASN.1 DER ECDSA-Sig-Value encoding. Both are exposed.
function ecdsa_sign(private_key, message, curve_name) {
  const curve = get_curve(curve_name);
  if (private_key.length !== curve.byte_len) {
    throw new Error(`private key must be ${curve.byte_len} bytes for ${curve_name}`);
  }
  const d = bytes_to_big(private_key);
  if (d < 1n || d >= curve.n) throw new Error('private scalar out of range [1, n-1]');

  const hash_bytes = hash_for_curve(curve_name, message);
  const z = hash_to_z(hash_bytes, curve);
  const { n, g } = curve;

  let r = 0n, s = 0n;
  let h1 = hash_bytes;
  for (;;) {
    const k = rfc6979_generate_k(curve, d, h1, (cand) => {
      const r = scalar_mul(cand, g, curve);
      if (is_infinity(r)) return false;
      const [rx] = to_affine(r, curve.f);
      return (rx % n) !== 0n;
    });
    const r_point = scalar_mul(k, g, curve);
    const [rx] = to_affine(r_point, curve.f);
    r = ((rx % n) + n) % n;
    if (r === 0n) { h1 = concat_bytes(h1, Uint8Array.of(0)); continue; } // defensive; see is_valid_candidate above
    const k_inv = mod_inverse(k, n);
    s = ((k_inv * ((z + r * d) % n)) % n + n) % n;
    if (s !== 0n) break;
    h1 = concat_bytes(h1, Uint8Array.of(0)); // defensive retry path, not expected to trigger
  }

  const raw = concat_bytes(big_to_bytes(r, curve.byte_len), big_to_bytes(s, curve.byte_len));
  const der = encode_der(r, s);
  return { r, s, raw, der };
}

// signature may be: { der } / { raw } / { r, s } object, or a bare
// Uint8Array (auto-detected: 0x30-prefixed => DER, else fixed-width raw).
function ecdsa_verify(public_key, message, signature, curve_name) {
  try {
    const curve = get_curve(curve_name);
    const { n, g, f, byte_len } = curve;

    let r, s;
    if (signature && typeof signature === 'object' && !(signature instanceof Uint8Array)) {
      if (signature.r !== undefined && signature.s !== undefined) {
        r = BigInt(signature.r); s = BigInt(signature.s);
      } else if (signature.der) {
        ({ r, s } = decode_der(to_u8(signature.der)));
      } else if (signature.raw) {
        const raw = to_u8(signature.raw);
        r = bytes_to_big(raw.slice(0, byte_len)); s = bytes_to_big(raw.slice(byte_len, 2 * byte_len));
      } else return false;
    } else {
      const bytes = to_u8(signature);
      if (bytes.length === 2 * byte_len) {
        r = bytes_to_big(bytes.slice(0, byte_len));
        s = bytes_to_big(bytes.slice(byte_len, 2 * byte_len));
      } else if (bytes[0] === 0x30) {
        ({ r, s } = decode_der(bytes));
      } else {
        return false;
      }
    }

    if (r === undefined || s === undefined) return false;
    if (r < 1n || r >= n || s < 1n || s >= n) return false; // explicit range / r=0 / s=0 rejection

    const q = decode_point(to_u8(public_key), curve);
    if (is_infinity(q)) return false;

    const hash_bytes = hash_for_curve(curve_name, message);
    const z = hash_to_z(hash_bytes, curve);

    const w = mod_inverse(s, n);
    const u1 = ((z * w) % n + n) % n;
    const u2 = ((r * w) % n + n) % n;

    const x = point_add(scalar_mul(u1, g, curve), scalar_mul(u2, q, curve), f);
    if (is_infinity(x)) return false;
    const [xx] = to_affine(x, f);
    const v = ((xx % n) + n) % n;
    return v === r;
  } catch {
    return false; // malformed key/signature/point -> reject, never throw
  }
}

function to_u8(x) { return x instanceof Uint8Array ? x : Uint8Array.from(x); }

// n is prime for both curves, so Fermat's little theorem applies here too.
function mod_inverse(a, n) {
  const f = make_field(n);
  return f.inv(((a % n) + n) % n);
}

const _internals = {
  curves, get_curve, make_field,
  point_add, point_double, point_equal, scalar_mul, to_affine, is_on_curve, is_infinity, infinity,
  encode_point, decode_point,
  hmac_sha256, rfc6979_generate_k, bits2int, bits2octets, int2octets,
  encode_der, decode_der, mod_inverse,
  bytes_to_big, big_to_bytes,
};

return {ecdsa_keygen,ecdsa_sign,ecdsa_verify};})();
pb_core["crypto/der.mjs"]=(()=>{
// Small, bounded DER helpers for the key encodings supported by the application.
function concat_bytes(...arrays){const out=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let at=0;for(const a of arrays){out.set(a,at);at+=a.length;}return out;}
function der(tag,body){const lengths=[];for(let n=body.length;n;n>>>=8)lengths.unshift(n&255);return concat_bytes(Uint8Array.of(tag),body.length<128?Uint8Array.of(body.length):Uint8Array.of(128|lengths.length,...lengths),body);}
function der_children(bytes){if(!(bytes instanceof Uint8Array)||bytes.length>16384)throw new Error('DER input limit');const nodes=[];let at=0;while(at<bytes.length){const tag=bytes[at++];let length=bytes[at++];if(length===undefined)throw new Error('DER truncated');if(length&128){const count=length&127;if(!count||count>4||at+count>bytes.length)throw new Error('DER length');length=0;for(let i=0;i<count;i++)length=length*256+bytes[at++];if(length<128)throw new Error('DER nonminimal length');}if(at+length>bytes.length)throw new Error('DER truncated');nodes.push({tag,body:bytes.slice(at,at+length)});at+=length;}return nodes;}
const oid_curve={
 'P-256':Uint8Array.of(6,8,0x2a,0x86,0x48,0xce,0x3d,3,1,7),
 'P-384':Uint8Array.of(6,5,0x2b,0x81,4,0,0x22),
 'P-521':Uint8Array.of(6,5,0x2b,0x81,4,0,0x23),
};
function wrap_ec_private(raw,curve){const oid=oid_curve[curve];if(!oid)throw new Error('Unknown curve');const inner=der(0x30,concat_bytes(Uint8Array.of(2,1,1),der(4,raw),der(0xa0,oid)));return der(0x30,concat_bytes(Uint8Array.of(2,1,0),der(0x30,concat_bytes(Uint8Array.of(6,7,0x2a,0x86,0x48,0xce,0x3d,2,1),oid)),der(4,inner)));}
function unwrap_ec_private(input,curve){const len={'P-256':32,'P-384':48,'P-521':66}[curve];if(input.length===len)return input;const outer=der_children(input);if(outer.length!==1||outer[0].tag!==0x30)throw new Error('EC private DER');const parts=der_children(outer[0].body);if(parts[2]?.tag!==4)throw new Error('EC PKCS8');const oid=oid_curve[curve],alg=parts[1]?.body;if(!alg||!alg.slice(-oid.length).every((x,i)=>x===oid[i]))throw new Error('EC curve mismatch');const inner=der_children(parts[2].body);const secret=der_children(inner[0].body)[1];if(secret?.tag!==4||secret.body.length!==len)throw new Error('EC private length');return secret.body;}

return {wrap_ec_private,unwrap_ec_private};})();
pb_core["crypto/rsa-pss.mjs"]=(()=>{
// Scratch RSA-PSS/SHA-256, RFC 8017. Entropy is supplied by the caller.
// BigInt executable specification; variable-time arithmetic is an open obligation.
const {sha256} = pb_core["crypto/sha256.mjs"];
const {sha384,sha512} = pb_core["crypto/sha512.mjs"];
const cat=(...a)=>{const out=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let at=0;for(const x of a){out.set(x,at);at+=x.length;}return out;};
const big=b=>{let n=0n;for(const x of b)n=n*256n+BigInt(x);return n;};
function bytes(n,len){const a=new Uint8Array(len);for(let i=len-1;i>=0;i--){a[i]=Number(n&255n);n>>=8n;}if(n)throw new RangeError('RSA integer overflow');return a;}
function pow(b,e,m){let a=1n;b%=m;while(e){if(e&1n)a=a*b%m;b=b*b%m;e>>=1n;}return a;}
function inverse(a,m){let [old,r,s,t]=[a,m,1n,0n];while(r){const q=old/r;[old,r]=[r,old-q*r];[s,t]=[t,s-q*t];}if(old!==1n)throw new Error('RSA inverse does not exist');return (s%m+m)%m;}
function random_below(n,random){const len=Math.ceil(n.toString(2).length/8),mask=255>>>(len*8-n.toString(2).length);for(;;){const b=random(len);b[0]&=mask;const x=big(b);if(x<n)return x;}}
const small_primes=[3n,5n,7n,11n,13n,17n,19n,23n,29n,31n,37n,41n,43n,47n,53n,59n,61n,67n,71n,73n,79n,83n,89n,97n];
function probable_prime(n,random){
 if(!(n&1n)||small_primes.some(p=>n%p===0n))return false;let d=n-1n,s=0;while(!(d&1n)){d>>=1n;s++;}
 for(let i=0;i<32;i++){const a=random_below(n-3n,random)+2n;let x=pow(a,d,n);if(x===1n||x===n-1n)continue;let passed=false;for(let j=1;j<s;j++){x=x*x%n;if(x===n-1n){passed=true;break;}}if(!passed)return false;}return true;
}
function prime(bits,random){for(;;){const a=random(bits/8);a[0]|=0xc0;a[a.length-1]|=1;const n=big(a);if((n-1n)%65537n!==0n&&probable_prime(n,random))return n;}}
function der(tag,body){let length=body.length;const h=[];do{h.unshift(length&255);length>>>=8;}while(length);return cat(Uint8Array.of(tag),body.length<128?Uint8Array.of(body.length):Uint8Array.of(0x80|h.length,...h),body);}
function integer(n){let b=bytes(n,Math.max(1,Math.ceil(n.toString(2).length/8)));if(b[0]&128)b=cat(Uint8Array.of(0),b);return der(2,b);}
const seq=(...x)=>der(0x30,cat(...x));
const algorithm=Uint8Array.from([0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00]);
function read(input){
 if(!(input instanceof Uint8Array)||input.length>16384)throw new Error('RSA DER input');
 const list=[];let at=0;while(at<input.length){if(at+2>input.length)throw new Error('RSA DER truncated header');const tag=input[at++];let len=input[at++];if(len&128){const n=len&127;if(!n||n>4||at+n>input.length||input[at]===0)throw new Error('RSA DER length');len=0;for(let i=0;i<n;i++)len=len*256+input[at++];if(len<128)throw new Error('RSA DER nonminimal length');}if(at+len>input.length)throw new Error('RSA DER truncated');list.push({tag,body:input.slice(at,at+len)});at+=len;}return list;
}
function sequence(input){const x=read(input);if(x.length!==1||x[0].tag!==0x30)throw new Error('RSA DER sequence');return read(x[0].body);}
function unsigned(x){if(x?.tag!==2||!x.body.length||(x.body[0]&128)||x.body.length>1&&x.body[0]===0&&!(x.body[1]&128))throw new Error('RSA DER integer');return big(x.body);}
function is_algorithm(x){return x?.tag===0x30&&x.body.length===algorithm.length-2&&x.body.every((b,i)=>b===algorithm[i+2]);}
function validate_public(k){if(![2048,3072,4096].includes(k.n.toString(2).length)||!(k.n&1n)||k.e<3n||!(k.e&1n)||k.e>=k.n)throw new Error('RSA public key bounds');return k;}
function private_parts(input){
 let fields=sequence(input);if(fields[2]?.tag===4){if(fields.length!==3||unsigned(fields[0])!==0n||!is_algorithm(fields[1]))throw new Error('RSA PKCS8 algorithm');fields=sequence(fields[2].body);}
 if(fields.length!==9)throw new Error('RSA private fields');const v=fields.map(unsigned);if(v[0]!==0n)throw new Error('RSA multi-prime unsupported');const k=validate_public({n:v[1],e:v[2],d:v[3],p:v[4],q:v[5],dp:v[6],dq:v[7],qi:v[8]});
 if(k.p<3n||k.q<3n||k.p===k.q||k.p*k.q!==k.n||k.d<1n||k.d>=k.n||k.dp!==k.d%(k.p-1n)||k.dq!==k.d%(k.q-1n)||k.q*k.qi%k.p!==1n||k.e*k.d%(k.p-1n)!==1n||k.e*k.d%(k.q-1n)!==1n)throw new Error('RSA private key consistency');return k;
}
function public_parts(input){let v=sequence(input);if(v[1]?.tag===3){if(v.length!==2||!is_algorithm(v[0])||v[1].body[0]!==0)throw new Error('RSA SPKI algorithm');v=sequence(v[1].body.slice(1));}if(v.length!==2)throw new Error('RSA public fields');return validate_public({n:unsigned(v[0]),e:unsigned(v[1])});}
function rsa_keygen(bits,random){
 if(![2048,3072,4096].includes(bits))throw new RangeError('RSA modulus bits');let p=prime(bits/2,random),q;do{q=prime(bits/2,random);}while(q===p);if(p<q)[p,q]=[q,p];
 const n=p*q,e=65537n,d=inverse(e,(p-1n)*(q-1n)),dp=d%(p-1n),dq=d%(q-1n),qi=inverse(q,p);
 const pkcs1=seq(...[0n,n,e,d,p,q,dp,dq,qi].map(integer));return {private_key:seq(integer(0n),algorithm,der(4,pkcs1)),public_key:seq(algorithm,der(3,cat(Uint8Array.of(0),seq(integer(n),integer(e)))))};
}
function mgf(seed,len){const out=new Uint8Array(len);for(let at=0,i=0;at<len;at+=32,i++){const c=new Uint8Array(4);new DataView(c.buffer).setUint32(0,i,false);out.set(sha256(cat(seed,c)).slice(0,Math.min(32,len-at)),at);}return out;}
function rsa_pss_sign(private_key,message,random){
 const k=private_parts(private_key),bits=k.n.toString(2).length-1,len=Math.ceil(bits/8),salt=random(32),h=sha256(cat(new Uint8Array(8),sha256(message),salt));const db=new Uint8Array(len-33);db[db.length-33]=1;db.set(salt,db.length-32);
 const mask=mgf(h,db.length),masked=db.map((x,i)=>x^mask[i]);masked[0]&=255>>>(len*8-bits);const m=big(cat(masked,h,Uint8Array.of(0xbc)));
 let r;do{r=random_below(k.n-2n,random)+2n;}while(r%k.p===0n||r%k.q===0n);const blinded=m*pow(r,k.e,k.n)%k.n;
 const a=pow(blinded%k.p,k.dp,k.p),b=pow(blinded%k.q,k.dq,k.q),signed=b+k.q*((k.qi*(a-b)%k.p+k.p)%k.p);
 return bytes(signed*inverse(r,k.n)%k.n,Math.ceil(k.n.toString(2).length/8));
}
function rsa_pss_verify(public_key,message,signature){try{
 const k=public_parts(public_key),bits=k.n.toString(2).length-1,len=Math.ceil(bits/8),mod_len=Math.ceil(k.n.toString(2).length/8);
 if(signature.length!==mod_len||big(signature)>=k.n)return false;const em=bytes(pow(big(signature),k.e,k.n),len);if(em[len-1]!==0xbc||len<66)return false;
 const h=em.slice(len-33,len-1),masked=em.slice(0,len-33),top=255>>>(len*8-bits);if(masked[0]&~top)return false;const mask=mgf(h,masked.length),db=masked.map((x,i)=>x^mask[i]);db[0]&=top;
 for(let i=0;i<db.length-33;i++)if(db[i]!==0)return false;if(db[db.length-33]!==1)return false;const expected=sha256(cat(new Uint8Array(8),sha256(message),db.slice(-32)));let diff=0;for(let i=0;i<32;i++)diff|=h[i]^expected[i];return diff===0;
 }catch{return false;}}

/* 2026-11-01: RSA-PSS sign with a selectable hash (EMSA-PSS-ENCODE, RFC 8017 9.1.1): message hash and
   MGF1 with the same hash, salt length = hash length. The signing half of rsa_pss_verify_hashed; the
   1.0.0 parameterization pairs SHA-256/384/512 with 2048/3072/4096-bit keys. */
function rsa_pss_sign_hashed(private_key,message,random,hash_name){
 const hash_fn={'SHA-256':sha256,'SHA-384':sha384,'SHA-512':sha512}[hash_name];if(!hash_fn)throw new Error('RSA-PSS hash');const h_len=hash_fn(new Uint8Array(0)).length;
 const k=private_parts(private_key),bits=k.n.toString(2).length-1,len=Math.ceil(bits/8);if(len<2*h_len+2)throw new Error('RSA modulus too small for '+hash_name);
 const salt=random(h_len),h=hash_fn(cat(new Uint8Array(8),hash_fn(message),salt));const db=new Uint8Array(len-h_len-1);db[db.length-h_len-1]=1;db.set(salt,db.length-h_len);
 const mask=new Uint8Array(db.length);for(let at=0,i=0;at<mask.length;at+=h_len,i++){const c=new Uint8Array(4);new DataView(c.buffer).setUint32(0,i,false);mask.set(hash_fn(cat(h,c)).slice(0,Math.min(h_len,mask.length-at)),at);}
 const masked=db.map((x,i)=>x^mask[i]);masked[0]&=255>>>(len*8-bits);const m=big(cat(masked,h,Uint8Array.of(0xbc)));
 let r;do{r=random_below(k.n-2n,random)+2n;}while(r%k.p===0n||r%k.q===0n);const blinded=m*pow(r,k.e,k.n)%k.n;
 const a=pow(blinded%k.p,k.dp,k.p),b=pow(blinded%k.q,k.dq,k.q),signed=b+k.q*((k.qi*(a-b)%k.p+k.p)%k.p);
 return bytes(signed*inverse(r,k.n)%k.n,Math.ceil(k.n.toString(2).length/8));
}

/* 2026-10-30 corpus-v1: RSA-PSS verify with a selectable hash (EMSA-PSS, RFC 8017 9.1.2), salt length
   = hash length, MGF1 with the same hash. Used by the spec 1.0.0 path, which pairs SHA-384 with
   3072-bit keys and SHA-512 with 4096-bit keys. rsa_pss_verify above is unchanged. */
function rsa_pss_verify_hashed(public_key,message,signature,hash_name){try{
 const hash_fn={'SHA-256':sha256,'SHA-384':sha384,'SHA-512':sha512}[hash_name];
 if(!hash_fn)return false;const h_len=hash_fn(new Uint8Array(0)).length;
 const k=public_parts(public_key),bits=k.n.toString(2).length-1,len=Math.ceil(bits/8),mod_len=Math.ceil(k.n.toString(2).length/8);
 if(!(signature instanceof Uint8Array)||signature.length!==mod_len||big(signature)>=k.n)return false;
 if(len<2*h_len+2)return false;const em=bytes(pow(big(signature),k.e,k.n),len);if(em[len-1]!==0xbc)return false;
 const h=em.slice(len-h_len-1,len-1),masked=em.slice(0,len-h_len-1),top=255>>>(len*8-bits);if(masked[0]&~top)return false;
 const mask=new Uint8Array(masked.length);for(let at=0,i=0;at<mask.length;at+=h_len,i++){const c=new Uint8Array(4);new DataView(c.buffer).setUint32(0,i,false);mask.set(hash_fn(cat(h,c)).slice(0,Math.min(h_len,mask.length-at)),at);}
 const db=masked.map((x,i)=>x^mask[i]);db[0]&=top;const ps=db.length-h_len-1;
 for(let i=0;i<ps;i++)if(db[i]!==0)return false;if(db[ps]!==1)return false;
 const expected=hash_fn(cat(new Uint8Array(8),hash_fn(message),db.slice(ps+1)));let diff=0;for(let i=0;i<h_len;i++)diff|=h[i]^expected[i];return diff===0;
 }catch{return false;}}

return {rsa_keygen,rsa_pss_sign,rsa_pss_sign_hashed,rsa_pss_verify,rsa_pss_verify_hashed};})();
pb_core["crypto/hmac.mjs"]=(()=>{
// HMAC (RFC 2104) - Hash-based Message Authentication Code
// Pure JS implementation using the from-scratch digest modules.
//
// Provides: HMAC-SHA-256, HMAC-SHA-384, HMAC-SHA-512, HMAC-SHA3-256, HMAC-SHA3-384, HMAC-SHA3-512
//
// Spec: RFC 2104 "HMAC: Keyed-Hashing for Message Authentication"
//       FIPS 198-1 "The Keyed-Hash Message Authentication Code (HMAC)"
//
// Algorithm:
//   HMAC(K, m) = H((K' ⊕ opad) || H((K' ⊕ ipad) || m))
//   where K' = H(K) if |K| > block_size, else K padded with zeros to block_size
//         ipad = 0x36 repeated block_size times
//         opad = 0x5c repeated block_size times
//
// TEST RESULT: verified against node:crypto createHmac for SHA-256/384/512

const { sha256 } = pb_core["crypto/sha256.mjs"];
const { sha384, sha512 } = pb_core["crypto/sha512.mjs"];
const { sha3_256, sha3_384, sha3_512 } = pb_core["crypto/keccak.mjs"];

// Block sizes for each hash function (in bytes)
const block_sizes = {
  'SHA-256': 64,
  'SHA-384': 128,
  'SHA-512': 128,
  'SHA3-256': 136,  // rate = 1600 - 2*256 = 1088 bits = 136 bytes
  'SHA3-384': 104,  // rate = 1600 - 2*384 = 832 bits = 104 bytes
  'SHA3-512': 72,   // rate = 1600 - 2*512 = 576 bits = 72 bytes
};

// Hash functions
const hash_fns = {
  'SHA-256': sha256,
  'SHA-384': sha384,
  'SHA-512': sha512,
  'SHA3-256': sha3_256,
  'SHA3-384': sha3_384,
  'SHA3-512': sha3_512,
};

// Output sizes (in bytes)
const output_sizes = {
  'SHA-256': 32,
  'SHA-384': 48,
  'SHA-512': 64,
  'SHA3-256': 32,
  'SHA3-384': 48,
  'SHA3-512': 64,
};

/**
 * Compute HMAC with the specified hash function.
 * @param {string} hash_name - One of: SHA-256, SHA-384, SHA-512, SHA3-256, SHA3-384, SHA3-512
 * @param {Uint8Array} key - The secret key
 * @param {Uint8Array} message - The message to authenticate
 * @returns {Uint8Array} The HMAC tag
 */
function hmac(hash_name, key, message) {
  const block_size = block_sizes[hash_name];
  const hash_fn = hash_fns[hash_name];

  if (!block_size || !hash_fn) {
    throw new Error(`Unsupported hash: ${hash_name}`);
  }

  // Step 1: If key is longer than block size, hash it
  let k_prime;
  if (key.length > block_size) {
    k_prime = hash_fn(key);
  } else {
    k_prime = key;
  }

  // Step 2: Pad key to block size with zeros
  const k_padded = new Uint8Array(block_size);
  k_padded.set(k_prime);

  // Step 3: Create inner and outer padded keys
  const ipad = new Uint8Array(block_size);
  const opad = new Uint8Array(block_size);
  for (let i = 0; i < block_size; i++) {
    ipad[i] = k_padded[i] ^ 0x36;
    opad[i] = k_padded[i] ^ 0x5c;
  }

  // Step 4: inner = H(ipad || message)
  const inner_input = new Uint8Array(block_size + message.length);
  inner_input.set(ipad, 0);
  inner_input.set(message, block_size);
  const inner = hash_fn(inner_input);

  // Step 5: outer = H(opad || inner)
  const outer_input = new Uint8Array(block_size + inner.length);
  outer_input.set(opad, 0);
  outer_input.set(inner, block_size);

  return hash_fn(outer_input);
}

// Convenience functions for each variant
function hmac_sha256(key, message) {
  return hmac('SHA-256', key, message);
}

function hmac_sha384(key, message) {
  return hmac('SHA-384', key, message);
}

function hmac_sha512(key, message) {
  return hmac('SHA-512', key, message);
}

function hmac_sha3_256(key, message) {
  return hmac('SHA3-256', key, message);
}

function hmac_sha3_384(key, message) {
  return hmac('SHA3-384', key, message);
}

function hmac_sha3_512(key, message) {
  return hmac('SHA3-512', key, message);
}

// Self-test against known vectors
function self_test() {
  const tests = [
    // RFC 4231 Test Case 1 for HMAC-SHA-256
    {
      name: 'HMAC-SHA-256 RFC 4231 TC1',
      hash: 'SHA-256',
      key: new Uint8Array(20).fill(0x0b),
      msg: new TextEncoder().encode('Hi There'),
      expected: 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
    },
    // RFC 4231 Test Case 1 for HMAC-SHA-384
    {
      name: 'HMAC-SHA-384 RFC 4231 TC1',
      hash: 'SHA-384',
      key: new Uint8Array(20).fill(0x0b),
      msg: new TextEncoder().encode('Hi There'),
      expected: 'afd03944d84895626b0825f4ab46907f15f9dadbe4101ec682aa034c7cebc59cfaea9ea9076ede7f4af152e8b2fa9cb6'
    },
    // RFC 4231 Test Case 1 for HMAC-SHA-512
    {
      name: 'HMAC-SHA-512 RFC 4231 TC1',
      hash: 'SHA-512',
      key: new Uint8Array(20).fill(0x0b),
      msg: new TextEncoder().encode('Hi There'),
      expected: '87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cdedaa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854'
    },
  ];

  let pass = 0, fail = 0;
  for (const t of tests) {
    const result = hmac(t.hash, t.key, t.msg);
    const hex = Array.from(result).map(b => b.toString(16).padStart(2, '0')).join('');
    if (hex === t.expected) {
      pass++;
    } else {
      fail++;
      console.error(`FAIL: ${t.name}`);
      console.error(`  expected: ${t.expected}`);
      console.error(`  got:      ${hex}`);
    }
  }

  return { pass, fail };
}

// Run self-test if executed directly
return {hmac,hmac_sha256};})();
pb_core["crypto/pbkdf2.mjs"]=(()=>{
// PBKDF2 (RFC 2898 / NIST SP 800-132) - Password-Based Key Derivation Function 2
// Pure JS implementation using the from-scratch HMAC module.
//
// Provides: PBKDF2-HMAC-SHA-256, PBKDF2-HMAC-SHA-512
//
// Spec: RFC 2898 Section 5.2, NIST SP 800-132
//
// Algorithm:
//   DK = T1 || T2 || ... || Tdklen/hlen
//   Ti = F(Password, Salt, c, i) = U1 ^ U2 ^ ... ^ Uc
//   U1 = PRF(Password, Salt || INT(i))
//   Uj = PRF(Password, Uj-1)
//
// TEST RESULT: verified against node:crypto pbkdf2

const { hmac } = pb_core["crypto/hmac.mjs"];

/**
 * PBKDF2 key derivation
 * @param {string} hash_name - Hash function name (SHA-256, SHA-512, etc.)
 * @param {Uint8Array} password - The password
 * @param {Uint8Array} salt - The salt
 * @param {number} iterations - Iteration count (c)
 * @param {number} dk_len - Desired key length in bytes
 * @returns {Uint8Array} Derived key
 */
function pbkdf2(hash_name, password, salt, iterations, dk_len) {
  const hash_lengths = { 'SHA-256': 32, 'SHA-384': 48, 'SHA-512': 64,
                        'SHA3-256': 32, 'SHA3-384': 48, 'SHA3-512': 64 };
  const h_len = hash_lengths[hash_name];
  if (!h_len) throw new Error(`Unsupported hash: ${hash_name}`);

  if (iterations < 1) throw new Error('Iterations must be >= 1');
  if (dk_len > (Math.pow(2, 32) - 1) * h_len) throw new Error('Derived key too long');

  const num_blocks = Math.ceil(dk_len / h_len);
  const dk = new Uint8Array(num_blocks * h_len);

  for (let i = 1; i <= num_blocks; i++) {
    // U1 = PRF(Password, Salt || INT_32_BE(i))
    const salt_with_i = new Uint8Array(salt.length + 4);
    salt_with_i.set(salt, 0);
    salt_with_i[salt.length] = (i >>> 24) & 0xff;
    salt_with_i[salt.length + 1] = (i >>> 16) & 0xff;
    salt_with_i[salt.length + 2] = (i >>> 8) & 0xff;
    salt_with_i[salt.length + 3] = i & 0xff;

    let u = hmac(hash_name, password, salt_with_i);
    let t = new Uint8Array(u);

    // U2 ... Uc
    for (let j = 2; j <= iterations; j++) {
      u = hmac(hash_name, password, u);
      // XOR into T
      for (let k = 0; k < h_len; k++) {
        t[k] ^= u[k];
      }
    }

    dk.set(t, (i - 1) * h_len);
  }

  return dk.slice(0, dk_len);
}

// Convenience functions
function pbkdf2_sha256(password, salt, iterations, dk_len) {
  return pbkdf2('SHA-256', password, salt, iterations, dk_len);
}

function pbkdf2_sha512(password, salt, iterations, dk_len) {
  return pbkdf2('SHA-512', password, salt, iterations, dk_len);
}

// Self-test
function self_test() {
  const tests = [
    {
      name: 'PBKDF2-SHA-256 basic',
      fn: () => {
        const pass = new TextEncoder().encode('password');
        const salt = new TextEncoder().encode('salt');
        const result = pbkdf2_sha256(pass, salt, 1, 32);
        return result.length === 32;
      }
    },
    {
      name: 'PBKDF2-SHA-256 RFC 6070 TC1',
      fn: () => {
        const pass = new TextEncoder().encode('password');
        const salt = new TextEncoder().encode('salt');
        const result = pbkdf2_sha256(pass, salt, 1, 20);
        const hex = Array.from(result).map(b => b.toString(16).padStart(2, '0')).join('');
        // RFC 6070 doesn't have SHA-256 vectors, but this is the known value
        return hex === '120fb6cffcf8b32c43e7225256c4f837a86548c9';
      }
    },
    {
      name: 'PBKDF2-SHA-512 basic',
      fn: () => {
        const pass = new TextEncoder().encode('password');
        const salt = new TextEncoder().encode('salt');
        const result = pbkdf2_sha512(pass, salt, 1, 64);
        return result.length === 64;
      }
    },
    {
      name: 'PBKDF2 different iterations give different output',
      fn: () => {
        const pass = new TextEncoder().encode('password');
        const salt = new TextEncoder().encode('salt');
        const r1 = pbkdf2_sha256(pass, salt, 1, 32);
        const r2 = pbkdf2_sha256(pass, salt, 2, 32);
        const h1 = Array.from(r1).map(b => b.toString(16).padStart(2, '0')).join('');
        const h2 = Array.from(r2).map(b => b.toString(16).padStart(2, '0')).join('');
        return h1 !== h2;
      }
    },
  ];

  let pass = 0, fail = 0;
  for (const t of tests) {
    try {
      if (t.fn()) {
        pass++;
      } else {
        fail++;
        console.error(`FAIL: ${t.name}`);
      }
    } catch (e) {
      fail++;
      console.error(`FAIL: ${t.name} - ${e.message}`);
    }
  }

  return { pass, fail };
}

return {pbkdf2,pbkdf2_sha256,pbkdf2_sha512};})();
pb_core["crypto/hkdf.mjs"]=(()=>{
// HKDF (RFC 5869) - HMAC-based Key Derivation Function
// Pure JS implementation using the from-scratch HMAC module.
//
// Provides: HKDF-SHA-256, HKDF-SHA-384, HKDF-SHA-512
//
// Spec: RFC 5869 "HMAC-based Extract-and-Expand Key Derivation Function (HKDF)"
//
// Two-stage process:
//   Extract: PRK = HMAC-Hash(salt, IKM)  — extracts pseudorandom key from input keying material
//   Expand:  OKM = T(1) || T(2) || ...   — expands PRK to desired length
//          where T(i) = HMAC-Hash(PRK, T(i-1) || info || i)
//
// TEST RESULT: verified against node:crypto hkdf

const { hmac } = pb_core["crypto/hmac.mjs"];

/**
 * HKDF-Extract: extract a pseudorandom key from input keying material
 * @param {string} hash_name - Hash function name (SHA-256, SHA-384, SHA-512, etc.)
 * @param {Uint8Array} salt - Optional salt value (if not provided, uses zero-filled string of hash length)
 * @param {Uint8Array} ikm - Input keying material
 * @returns {Uint8Array} Pseudorandom key (PRK)
 */
function hkdf_extract(hash_name, salt, ikm) {
  // If no salt provided, use a string of HashLen zeros
  const hash_lengths = { 'SHA-256': 32, 'SHA-384': 48, 'SHA-512': 64,
                        'SHA3-256': 32, 'SHA3-384': 48, 'SHA3-512': 64 };
  const hash_len = hash_lengths[hash_name];
  if (!hash_len) throw new Error(`Unsupported hash: ${hash_name}`);

  if (!salt || salt.length === 0) {
    salt = new Uint8Array(hash_len);
  }

  return hmac(hash_name, salt, ikm);
}

/**
 * HKDF-Expand: expand a pseudorandom key to desired length
 * @param {string} hash_name - Hash function name
 * @param {Uint8Array} prk - Pseudorandom key (from Extract, at least HashLen bytes)
 * @param {Uint8Array} info - Optional context and application specific information
 * @param {number} outLen - Length of output keying material in bytes (max 255 * HashLen)
 * @returns {Uint8Array} Output keying material
 */
function hkdf_expand(hash_name, prk, info, output_len) {
  const hash_lengths = { 'SHA-256': 32, 'SHA-384': 48, 'SHA-512': 64,
                        'SHA3-256': 32, 'SHA3-384': 48, 'SHA3-512': 64 };
  const hash_len = hash_lengths[hash_name];
  if (!hash_len) throw new Error(`Unsupported hash: ${hash_name}`);

  if (output_len > 255 * hash_len) {
    throw new Error(`Cannot expand to more than ${255 * hash_len} bytes`);
  }

  if (!info) info = new Uint8Array(0);

  const n = Math.ceil(output_len / hash_len);
  const okm = new Uint8Array(output_len);
  let prev = new Uint8Array(0);
  let offset = 0;

  for (let i = 1; i <= n; i++) {
    // T(i) = HMAC-Hash(PRK, T(i-1) || info || i)
    const input = new Uint8Array(prev.length + info.length + 1);
    input.set(prev, 0);
    input.set(info, prev.length);
    input[prev.length + info.length] = i;

    prev = hmac(hash_name, prk, input);

    const copy_len = Math.min(hash_len, output_len - offset);
    okm.set(prev.slice(0, copy_len), offset);
    offset += copy_len;
  }

  return okm;
}

/**
 * HKDF: combined Extract-then-Expand
 * @param {string} hash_name - Hash function name
 * @param {Uint8Array} ikm - Input keying material
 * @param {number} outLen - Desired output length in bytes
 * @param {Uint8Array} salt - Optional salt
 * @param {Uint8Array} info - Optional context info
 * @returns {Uint8Array} Output keying material
 */
function hkdf(hash_name, ikm, output_len, salt, info) {
  const prk = hkdf_extract(hash_name, salt, ikm);
  return hkdf_expand(hash_name, prk, info, output_len);
}

// Convenience functions
function hkdf_sha256(ikm, output_len, salt, info) {
  return hkdf('SHA-256', ikm, output_len, salt, info);
}

function hkdf_sha384(ikm, output_len, salt, info) {
  return hkdf('SHA-384', ikm, output_len, salt, info);
}

function hkdf_sha512(ikm, output_len, salt, info) {
  return hkdf('SHA-512', ikm, output_len, salt, info);
}

// Self-test
function self_test() {
  const tests = [
    {
      name: 'HKDF-SHA-256 basic',
      fn: () => {
        const ikm = new Uint8Array(32).fill(0x0b);
        const result = hkdf_sha256(ikm, 42);
        return result.length === 42;
      }
    },
    {
      name: 'HKDF-SHA-512 basic',
      fn: () => {
        const ikm = new Uint8Array(32).fill(0x0b);
        const result = hkdf_sha512(ikm, 64);
        return result.length === 64;
      }
    },
    {
      name: 'HKDF with salt and info',
      fn: () => {
        const ikm = new TextEncoder().encode('input keying material');
        const salt = new TextEncoder().encode('salt value');
        const info = new TextEncoder().encode('context info');
        const result = hkdf_sha256(ikm, 32, salt, info);
        return result.length === 32;
      }
    },
    {
      name: 'HKDF different info gives different output',
      fn: () => {
        const ikm = new Uint8Array(16).fill(0xab);
        const r1 = hkdf_sha256(ikm, 32, null, new TextEncoder().encode('info1'));
        const r2 = hkdf_sha256(ikm, 32, null, new TextEncoder().encode('info2'));
        const hex1 = Array.from(r1).map(b => b.toString(16).padStart(2, '0')).join('');
        const hex2 = Array.from(r2).map(b => b.toString(16).padStart(2, '0')).join('');
        return hex1 !== hex2;
      }
    },
  ];

  let pass = 0, fail = 0;
  for (const t of tests) {
    try {
      if (t.fn()) {
        pass++;
      } else {
        fail++;
        console.error(`FAIL: ${t.name}`);
      }
    } catch (e) {
      fail++;
      console.error(`FAIL: ${t.name} - ${e.message}`);
    }
  }

  return { pass, fail };
}

return {hkdf_sha256};})();
pb_core["crypto/mlkem.mjs"]=(()=>{
// From-scratch ML-KEM (FIPS 203) — Module-Lattice-Based Key-Encapsulation Mechanism.
// Pure JS. No external crypto library. Hashing comes from our own keccak.mjs.
//
// Implements ML-KEM-512, ML-KEM-768 and ML-KEM-1024.
// Spec: FIPS 203. Algorithm numbers in comments refer to that document.
//
// TEST RESULT 2026-07-27: 35 pass, 0 fail
//   ML-KEM-512:  ek=800   dk=1632  ct=768   ss=9df17c323fbe4a8d...
//   ML-KEM-768:  ek=1184  dk=2400  ct=1088  ss=7f43f6b312ac6e07...
//   ML-KEM-1024: ek=1568  dk=3168  ct=1568  ss=2211d59a7307ce5b...
//   All sizes match the FIPS 203 Table 2 values exactly.
//
// No reference library is used for verification. Correctness rests on properties
// a broken implementation cannot satisfy:
//   1. NTT invertibility — forward then inverse is the identity (3 seeds)
//   2. NTT-domain multiplication agrees with an INDEPENDENT schoolbook
//      convolution in Z_q[X]/(X^256+1). These share no code. A wrong zeta table,
//      wrong rotation offset, or wrong (2x+3y) mod 5 permutation breaks it.
//   3. Encapsulate/decapsulate agree on the shared secret, all parameter sets
//   4. A single flipped ciphertext bit routes to implicit rejection
//   5. Determinism — same seed, byte-identical output

const { sha3_256, sha3_512, shake128, shake256 } = pb_core["crypto/keccak.mjs"];

const n = 256;          // polynomial degree
const q = 3329;         // modulus
const zeta = 17;        // primitive 256th root of unity mod Q

function mod(a, m) { const r = a % m; return r < 0 ? r + m : r; }

function pow_mod(base, exp, m) {
  let result = 1, b = mod(base, m), e = exp;
  while (e > 0) {
    if (e & 1) result = (result * b) % m;
    b = (b * b) % m;
    e >>>= 1;
  }
  return result;
}

// Bit-reversal of a 7-bit value, per FIPS 203 (BitRev7).
function bit_rev7(i) {
  let r = 0;
  for (let b = 0; b < 7; b++) if (i & (1 << b)) r |= 1 << (6 - b);
  return r;
}

// Derived from first principles rather than transcribed, so a typo in a
// hardcoded table cannot silently corrupt the transform.
const zetas = new Int32Array(128);
const gammas = new Int32Array(128);
for (let i = 0; i < 128; i++) {
  zetas[i] = pow_mod(zeta, bit_rev7(i), q);
  gammas[i] = pow_mod(zeta, 2 * bit_rev7(i) + 1, q);
}

// ── Number-Theoretic Transform (Algorithms 9, 10, 11, 12) ──────────────────
// ML-KEM uses a 7-layer "incomplete" NTT, leaving 128 degree-1 polynomials.

function ntt(f) {
  const a = Int32Array.from(f);
  let i = 1;
  for (let len = 128; len >= 2; len >>= 1) {
    for (let start = 0; start < n; start += 2 * len) {
      const z = zetas[i++];
      for (let j = start; j < start + len; j++) {
        const t = (z * a[j + len]) % q;
        a[j + len] = mod(a[j] - t, q);
        a[j] = (a[j] + t) % q;
      }
    }
  }
  return a;
}

function ntt_inverse(f_hat) {
  const a = Int32Array.from(f_hat);
  let i = 127;
  for (let len = 2; len <= 128; len <<= 1) {
    for (let start = 0; start < n; start += 2 * len) {
      const z = zetas[i--];
      for (let j = start; j < start + len; j++) {
        const t = a[j];
        a[j] = (t + a[j + len]) % q;
        a[j + len] = mod(z * mod(a[j + len] - t, q), q);
      }
    }
  }
  const inv128 = pow_mod(128, q - 2, q);   // 128^-1 mod Q
  for (let j = 0; j < n; j++) a[j] = (a[j] * inv128) % q;
  return a;
}

// BaseCaseMultiply (Alg 12): product of two degree-1 polys mod (X^2 - gamma).
function base_case_multiply(a0, a1, b0, b1, gamma) {
  const c0 = (a0 * b0 + ((a1 * b1) % q) * gamma) % q;
  const c1 = (a0 * b1 + a1 * b0) % q;
  return [c0, c1];
}

// MultiplyNTTs (Alg 11): pointwise product in the NTT domain.
function multiply_nt_ts(a_hat, b_hat) {
  const c = new Int32Array(n);
  for (let i = 0; i < 128; i++) {
    const [c0, c1] = base_case_multiply(
      a_hat[2 * i], a_hat[2 * i + 1], b_hat[2 * i], b_hat[2 * i + 1], gammas[i]);
    c[2 * i] = c0;
    c[2 * i + 1] = c1;
  }
  return c;
}

function poly_add(a, b) {
  const c = new Int32Array(n);
  for (let i = 0; i < n; i++) c[i] = (a[i] + b[i]) % q;
  return c;
}

function poly_sub(a, b) {
  const c = new Int32Array(n);
  for (let i = 0; i < n; i++) c[i] = mod(a[i] - b[i], q);
  return c;
}

// Schoolbook multiplication in Z_q[X]/(X^256 + 1). Not used by ML-KEM itself;
// exported so tests can check the NTT path against a direct computation.
function poly_mul_schoolbook(a, b) {
  const c = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const prod = (a[i] * b[j]) % q;
      const k = i + j;
      if (k < n) c[k] = (c[k] + prod) % q;
      else c[k - n] = mod(c[k - n] - prod, q);   // X^256 = -1
    }
  }
  return c;
}

// ── Sampling (Algorithms 7, 8) ─────────────────────────────────────────────

// SampleNTT: uniform rejection sampling from a 34-byte seed, reading 3 bytes
// at a time as two 12-bit candidates.
function sample_ntt(seed32, i, j) {
  const input = new Uint8Array(34);
  input.set(seed32);
  input[32] = i;
  input[33] = j;

  const a = new Int32Array(n);
  let count = 0;
  let need = 504;                       // three 168-byte SHAKE128 blocks
  let bytes = shake128(input, need);
  let pos = 0;

  while (count < n) {
    if (pos + 3 > bytes.length) {
      need += 504;
      bytes = shake128(input, need);    // SHAKE output is a prefix-stable stream
    }
    const b0 = bytes[pos], b1 = bytes[pos + 1], b2 = bytes[pos + 2];
    pos += 3;
    const d1 = b0 | ((b1 & 0x0F) << 8);
    const d2 = (b1 >> 4) | (b2 << 4);
    if (d1 < q && count < n) a[count++] = d1;
    if (d2 < q && count < n) a[count++] = d2;
  }
  return a;
}

// SamplePolyCBD_eta: centered binomial distribution from 64*eta bytes.
function sample_poly_cbd(bytes, eta) {
  const f = new Int32Array(n);
  const bit = (idx) => (bytes[idx >> 3] >> (idx & 7)) & 1;
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0;
    for (let j = 0; j < eta; j++) {
      x += bit(2 * i * eta + j);
      y += bit(2 * i * eta + eta + j);
    }
    f[i] = mod(x - y, q);
  }
  return f;
}

// PRF: SHAKE256(s || b), producing 64*eta bytes.
function prf(eta, s32, b) {
  const input = new Uint8Array(33);
  input.set(s32);
  input[32] = b;
  return shake256(input, 64 * eta);
}

// ── Encoding / compression (Algorithms 4, 5, 6) ────────────────────────────

function byte_encode(f, d) {
  const out = new Uint8Array(32 * d);
  let bit_pos = 0;
  for (let i = 0; i < n; i++) {
    const v = f[i];
    for (let b = 0; b < d; b++) {
      if ((v >> b) & 1) out[bit_pos >> 3] |= 1 << (bit_pos & 7);
      bit_pos++;
    }
  }
  return out;
}

function byte_decode(bytes, d) {
  const f = new Int32Array(n);
  let bit_pos = 0;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let b = 0; b < d; b++) {
      const bit = (bytes[bit_pos >> 3] >> (bit_pos & 7)) & 1;
      v |= bit << b;
      bit_pos++;
    }
    f[i] = d === 12 ? v % q : v;
  }
  return f;
}

// Compress_d / Decompress_d with round-half-up, in exact integer arithmetic.
function compress(f, d) {
  const out = new Int32Array(n);
  const two_d = 1 << d;
  for (let i = 0; i < n; i++) {
    out[i] = Math.floor((f[i] * two_d * 2 + q) / (2 * q)) % two_d;
  }
  return out;
}

function decompress(f, d) {
  const out = new Int32Array(n);
  const two_d = 1 << d;
  for (let i = 0; i < n; i++) {
    out[i] = Math.floor((f[i] * q * 2 + two_d) / (2 * two_d));
  }
  return out;
}

// ── Parameter sets (FIPS 203 Table 2) ──────────────────────────────────────

const params = {
  'ML-KEM-512':  { k: 2, eta1: 3, eta2: 2, du: 10, dv: 4 },
  'ML-KEM-768':  { k: 3, eta1: 2, eta2: 2, du: 10, dv: 4 },
  'ML-KEM-1024': { k: 4, eta1: 2, eta2: 2, du: 11, dv: 5 },
};

function concat(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) { out.set(a, off); off += a.length; }
  return out;
}

// ── K-PKE (Algorithms 13, 14, 15) ──────────────────────────────────────────

function kpke_key_gen(d, p) {
  const { k, eta1 } = p;
  const g = sha3_512(concat(d, new Uint8Array([k])));
  const rho = g.slice(0, 32);
  const sigma = g.slice(32, 64);

  const a_hat = [];
  for (let i = 0; i < k; i++) {
    const row = [];
    for (let j = 0; j < k; j++) row.push(sample_ntt(rho, j, i));
    a_hat.push(row);
  }

  let nonce = 0;
  const s = [], e = [];
  for (let i = 0; i < k; i++) s.push(sample_poly_cbd(prf(eta1, sigma, nonce++), eta1));
  for (let i = 0; i < k; i++) e.push(sample_poly_cbd(prf(eta1, sigma, nonce++), eta1));

  const s_hat = s.map(ntt);
  const e_hat = e.map(ntt);

  // t_hat = A_hat . s_hat + e_hat
  const t_hat = [];
  for (let i = 0; i < k; i++) {
    let acc = new Int32Array(n);
    for (let j = 0; j < k; j++) acc = poly_add(acc, multiply_nt_ts(a_hat[i][j], s_hat[j]));
    t_hat.push(poly_add(acc, e_hat[i]));
  }

  const ek = concat(...t_hat.map((t) => byte_encode(t, 12)), rho);
  const dk = concat(...s_hat.map((sv) => byte_encode(sv, 12)));
  return { ek, dk };
}

function kpke_encrypt(ek, m32, r32, p) {
  const { k, eta1, eta2, du, dv } = p;

  const t_hat = [];
  for (let i = 0; i < k; i++) t_hat.push(byte_decode(ek.slice(384 * i, 384 * (i + 1)), 12));
  const rho = ek.slice(384 * k, 384 * k + 32);

  const a_hat = [];
  for (let i = 0; i < k; i++) {
    const row = [];
    for (let j = 0; j < k; j++) row.push(sample_ntt(rho, j, i));
    a_hat.push(row);
  }

  let nonce = 0;
  const y = [], e1 = [];
  for (let i = 0; i < k; i++) y.push(sample_poly_cbd(prf(eta1, r32, nonce++), eta1));
  for (let i = 0; i < k; i++) e1.push(sample_poly_cbd(prf(eta2, r32, nonce++), eta2));
  const e2 = sample_poly_cbd(prf(eta2, r32, nonce++), eta2);

  const y_hat = y.map(ntt);

  // u = NTT^-1(A_hat^T . y_hat) + e1
  const u = [];
  for (let i = 0; i < k; i++) {
    let acc = new Int32Array(n);
    for (let j = 0; j < k; j++) acc = poly_add(acc, multiply_nt_ts(a_hat[j][i], y_hat[j]));
    u.push(poly_add(ntt_inverse(acc), e1[i]));
  }

  // v = NTT^-1(t_hat^T . y_hat) + e2 + Decompress_1(m)
  let v_acc = new Int32Array(n);
  for (let j = 0; j < k; j++) v_acc = poly_add(v_acc, multiply_nt_ts(t_hat[j], y_hat[j]));
  const mu = decompress(byte_decode(m32, 1), 1);
  const v = poly_add(poly_add(ntt_inverse(v_acc), e2), mu);

  const c1 = concat(...u.map((uv) => byte_encode(compress(uv, du), du)));
  const c2 = byte_encode(compress(v, dv), dv);
  return concat(c1, c2);
}

function kpke_decrypt(dk, c, p) {
  const { k, du, dv } = p;
  const c1_len = 32 * du * k;

  const u = [];
  for (let i = 0; i < k; i++) {
    const chunk = c.slice(32 * du * i, 32 * du * (i + 1));
    u.push(decompress(byte_decode(chunk, du), du));
  }
  const v = decompress(byte_decode(c.slice(c1_len, c1_len + 32 * dv), dv), dv);

  const s_hat = [];
  for (let i = 0; i < k; i++) s_hat.push(byte_decode(dk.slice(384 * i, 384 * (i + 1)), 12));

  // w = v - NTT^-1(s_hat^T . NTT(u))
  let acc = new Int32Array(n);
  for (let i = 0; i < k; i++) acc = poly_add(acc, multiply_nt_ts(s_hat[i], ntt(u[i])));
  const w = poly_sub(v, ntt_inverse(acc));

  return byte_encode(compress(w, 1), 1);
}

// ── ML-KEM (Algorithms 16, 17, 18) ─────────────────────────────────────────

function key_gen_internal(d, z, param_name = 'ML-KEM-768') {
  const p = params[param_name];
  const { ek, dk: dk_pke } = kpke_key_gen(d, p);
  const dk = concat(dk_pke, ek, sha3_256(ek), z);
  return { encaps_key: ek, decaps_key: dk };
}

function encaps_internal(ek, m, param_name = 'ML-KEM-768') {
  const p = params[param_name];
  const g = sha3_512(concat(m, sha3_256(ek)));
  const k = g.slice(0, 32);
  const r = g.slice(32, 64);
  const c = kpke_encrypt(ek, m, r, p);
  return { shared_secret: k, ciphertext: c };
}

// Decaps, including the implicit-rejection branch.
function decaps_internal(dk, c, param_name = 'ML-KEM-768') {
  const p = params[param_name];
  const { k } = p;
  const dk_pke_len = 384 * k;
  const ek_len = 384 * k + 32;

  const dk_pke = dk.slice(0, dk_pke_len);
  const ek = dk.slice(dk_pke_len, dk_pke_len + ek_len);
  const h = dk.slice(dk_pke_len + ek_len, dk_pke_len + ek_len + 32);
  const z = dk.slice(dk_pke_len + ek_len + 32, dk_pke_len + ek_len + 64);

  const m_prime = kpke_decrypt(dk_pke, c, p);
  const g = sha3_512(concat(m_prime, h));
  const k_prime = g.slice(0, 32);
  const r_prime = g.slice(32, 64);

  // K_bar = J(z || c), the rejection secret, computed UNCONDITIONALLY so that
  // timing does not reveal whether the ciphertext was valid.
  const k_bar = shake256(concat(z, c), 32);

  const c_prime = kpke_encrypt(ek, m_prime, r_prime, p);

  // difference accumulated without early exit
  let diff = 0;
  if (c_prime.length !== c.length) diff = 1;
  else for (let i = 0; i < c.length; i++) diff |= c_prime[i] ^ c[i];

  return diff === 0 ? k_prime : k_bar;
}

// ── Public API ─────────────────────────────────────────────────────────────
// Randomness is supplied by the caller so every operation is reproducible and
// testable; nothing here reaches for an ambient entropy source.

function mlkem_keygen(seed64, param_name = 'ML-KEM-768') {
  if(!params[param_name])throw new Error('Unknown ML-KEM parameter set');
  if (!(seed64 instanceof Uint8Array)||seed64.length !== 64) throw new Error('keygen requires 64 bytes (d || z)');
  return key_gen_internal(seed64.slice(0, 32), seed64.slice(32, 64), param_name);
}

function mlkem_encapsulate(encaps_key, seed32, param_name = 'ML-KEM-768') {
  if(!mlkem_check_encapsulation_key(encaps_key,param_name))throw new Error('ML-KEM encapsulation key check failed');
  if (!(seed32 instanceof Uint8Array)||seed32.length !== 32) throw new Error('encapsulate requires a 32-byte seed');
  return encaps_internal(encaps_key, seed32, param_name);
}

function mlkem_decapsulate(decaps_key, ciphertext, param_name = 'ML-KEM-768') {
  if(!mlkem_check_decapsulation_key(decaps_key,param_name))throw new Error('ML-KEM decapsulation key check failed');
  const p=params[param_name];if(!(ciphertext instanceof Uint8Array)||ciphertext.length!==32*(p.du*p.k+p.dv))throw new Error('ML-KEM ciphertext length');
  return decaps_internal(decaps_key, ciphertext, param_name);
}

function mlkem_check_encapsulation_key(key,param_name='ML-KEM-768'){
 const p=params[param_name];if(!p||!(key instanceof Uint8Array)||key.length!==384*p.k+32)return false;
 for(let at=0;at<384*p.k;at+=3){const a=key[at]|((key[at+1]&15)<<8),b=(key[at+1]>>4)|(key[at+2]<<4);if(a>=3329||b>=3329)return false;}return true;
}
function mlkem_check_decapsulation_key(key,param_name='ML-KEM-768'){
 const p=params[param_name];if(!p||!(key instanceof Uint8Array)||key.length!==768*p.k+96)return false;
 const ek=key.slice(384*p.k,768*p.k+32),expected=sha3_256(ek),stored=key.slice(768*p.k+32,768*p.k+64);let diff=0;for(let i=0;i<32;i++)diff|=expected[i]^stored[i];return diff===0;
}

return {params,mlkem_keygen,mlkem_encapsulate,mlkem_decapsulate,mlkem_check_encapsulation_key,mlkem_check_decapsulation_key};})();
pb_core["crypto/mldsa.mjs"]=(()=>{
// From-scratch ML-DSA (FIPS 204) — Module-Lattice-Based Digital Signature Algorithm
// (the Dilithium-based signature scheme). Pure JS. No external crypto library.
// Hashing comes entirely from our own keccak.mjs (SHAKE128 / SHAKE256).
//
// Implements ML-DSA-44, ML-DSA-65 and ML-DSA-87.
//
// Spec: FIPS 204, https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf
// Algorithm names in comments refer to that document (Power2Round, Decompose,
// MakeHint/UseHint, ExpandA/ExpandS/ExpandMask, SampleInBall, pk_encode/sk_encode/
// sig_encode and their inverses, KeyGen/Sign/Verify internal algorithms).
//
// Unlike ML-KEM (q=3329, 7-layer *incomplete* NTT leaving 128 irreducible
// quadratic factors), ML-DSA's modulus q=8380417 satisfies q ≡ 1 (mod 512),
// so X^256+1 splits completely into 256 linear factors mod q. That means a
// full 8-layer NTT is possible, and multiplication in the NTT domain is
// literally coordinatewise (no 2x2 base-case multiply as in ML-KEM).

const { shake128, shake256,sha3_224,sha3_256,sha3_384,sha3_512 } = pb_core["crypto/keccak.mjs"];
const {sha224,sha256} = pb_core["crypto/sha256.mjs"];
const {sha384,sha512,sha512_224,sha512_256} = pb_core["crypto/sha512.mjs"];

const n_degree = 256;              // polynomial degree
const q = 8380417;          // modulus, 2^23 - 2^13 + 1
const zeta = 1753;          // primitive 512th root of unity mod Q (full NTT)
const d = 13;                // Power2Round / t0 bit-dropping parameter (fixed by spec)

// ---------------------------------------------------------------------------
// Modular arithmetic helpers
// ---------------------------------------------------------------------------

function mod(a, m) { const r = a % m; return r < 0 ? r + m : r; }

// Centered representative: mod±(a, m) in (-m/2, m/2].
function mod_pm(a, m) {
  const r = mod(a, m);
  return r > Math.floor(m / 2) ? r - m : r;
}

function pow_mod(base, exp, m) {
  let result = 1, b = mod(base, m), e = exp;
  while (e > 0) {
    if (e & 1) result = (result * b) % m;
    b = (b * b) % m;
    e >>>= 1;
  }
  return result;
}

// Number of bits needed to represent integer x >= 0 (0 -> 0).
function bitlen(x) {
  let n = 0;
  while (x > 0) { n++; x = Math.floor(x / 2); }
  return n;
}

function concat(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) { out.set(a, off); off += a.length; }
  return out;
}

function eq_bytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function to_bytes(x) {
  return typeof x === 'string' ? new TextEncoder().encode(x) : x;
}

// ---------------------------------------------------------------------------
// Number-Theoretic Transform — full 8-layer NTT (Algorithms "NTT"/"NTT^-1").
// Derived from first principles (bit-reversed powers of zeta), not transcribed
// from a table, so a typo cannot silently corrupt the transform.
// ---------------------------------------------------------------------------

function bit_rev8(i) {
  let r = 0;
  for (let b = 0; b < 8; b++) if (i & (1 << b)) r |= 1 << (7 - b);
  return r;
}

const zetas = new Int32Array(256);
for (let i = 0; i < 256; i++) zetas[i] = pow_mod(zeta, bit_rev8(i), q);

function ntt(f) {
  const a = Int32Array.from(f);
  let k = 0;
  for (let len = 128; len >= 1; len >>= 1) {
    for (let start = 0; start < n_degree; start += 2 * len) {
      const z = zetas[++k];
      for (let j = start; j < start + len; j++) {
        const t = mod(z * a[j + len], q);
        a[j + len] = mod(a[j] - t, q);
        a[j] = mod(a[j] + t, q);
      }
    }
  }
  return a;
}

function ntt_inverse(f_hat) {
  const a = Int32Array.from(f_hat);
  let k = 256;
  for (let len = 1; len <= 128; len <<= 1) {
    for (let start = 0; start < n_degree; start += 2 * len) {
      const z = zetas[--k];
      for (let j = start; j < start + len; j++) {
        const t = a[j];
        a[j] = mod(t + a[j + len], q);
        a[j + len] = mod(z * mod(a[j + len] - t, q), q);
      }
    }
  }
  const inv_n = pow_mod(n_degree, q - 2, q); // N^-1 mod Q
  for (let j = 0; j < n_degree; j++) a[j] = mod(a[j] * inv_n, q);
  return a;
}

// MultiplyNTT: since X^256+1 splits completely (256 distinct linear factors),
// the NTT domain is literally 256 field evaluations, so multiplication there
// is plain coordinatewise product — no base-case 2x2 multiply needed.
function multiply_nt_ts(a_hat, b_hat) {
  const c = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) c[i] = mod(a_hat[i] * b_hat[i], q);
  return c;
}

function poly_add(a, b) {
  const c = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) c[i] = (a[i] + b[i]) % q;
  return c;
}

function poly_sub(a, b) {
  const c = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) c[i] = mod(a[i] - b[i], q);
  return c;
}

// Schoolbook multiplication in Z_q[X]/(X^256+1). Not used by ML-DSA itself;
// exported so tests can check the NTT path against a direct computation.
function poly_mul_schoolbook(a, b) {
  const c = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) {
    for (let j = 0; j < n_degree; j++) {
      const prod = (a[i] * b[j]) % q;
      const k = i + j;
      if (k < n_degree) c[k] = (c[k] + prod) % q;
      else c[k - n_degree] = mod(c[k - n_degree] - prod, q);   // X^256 = -1
    }
  }
  return c;
}

// ---------------------------------------------------------------------------
// Vector helpers (arrays of polynomials)
// ---------------------------------------------------------------------------

const vec_ntt = (v) => v.map(ntt);
const vec_ntt_inverse = (v) => v.map(ntt_inverse);
const vec_add = (a, b) => a.map((p, i) => poly_add(p, b[i]));
const vec_sub = (a, b) => a.map((p, i) => poly_sub(p, b[i]));
const vec_neg = (v) => v.map((p) => { const r = new Int32Array(n_degree); for (let i = 0; i < n_degree; i++) r[i] = mod(-p[i], q); return r; });

// (k x l) matrix (NTT domain) times l-vector (NTT domain) -> k-vector (NTT domain)
function mat_vec_mul_ntt(a, v_hat, k, l) {
  const out = [];
  for (let i = 0; i < k; i++) {
    let acc = new Int32Array(n_degree);
    for (let j = 0; j < l; j++) acc = poly_add(acc, multiply_nt_ts(a[i][j], v_hat[j]));
    out.push(acc);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rounding: Power2Round, Decompose, HighBits/LowBits, MakeHint/UseHint
// ---------------------------------------------------------------------------

// Power2Round(r): r = r1*2^D + r0, r0 in (-2^(D-1), 2^(D-1)]. Exact integer
// reconstruction always holds (no boundary special-case, unlike Decompose).
function power2round(r) {
  const r_plus = mod(r, q);
  const r0 = mod_pm(r_plus, 1 << d);
  const r1 = (r_plus - r0) / (1 << d);
  return [r1, r0];
}

// Decompose(r, gamma2): r = r1*(2*gamma2) + r0 (mod q) — boundary case wraps.
function decompose(r, gamma2) {
  const r_plus = mod(r, q);
  let r0 = mod_pm(r_plus, 2 * gamma2);
  let r1;
  if (r_plus - r0 === q - 1) { r1 = 0; r0 = r0 - 1; }
  else { r1 = (r_plus - r0) / (2 * gamma2); }
  return [r1, r0];
}

function high_bits(r, gamma2) { return decompose(r, gamma2)[0]; }
function low_bits(r, gamma2) { return decompose(r, gamma2)[1]; }

function make_hint(z, r, gamma2) {
  const r1 = high_bits(r, gamma2);
  const v1 = high_bits(mod(r + z, q), gamma2);
  return r1 !== v1 ? 1 : 0;
}

function use_hint(h, r, gamma2) {
  const m = (q - 1) / (2 * gamma2);
  const [r1, r0] = decompose(r, gamma2);
  if (h === 1) {
    if (r0 > 0) return mod(r1 + 1, m);
    return mod(r1 - 1, m);
  }
  return r1;
}

function high_bits_vec(v, gamma2) {
  return v.map((p) => { const r = new Int32Array(n_degree); for (let i = 0; i < n_degree; i++) r[i] = high_bits(p[i], gamma2); return r; });
}
function low_bits_vec(v, gamma2) {
  return v.map((p) => { const r = new Int32Array(n_degree); for (let i = 0; i < n_degree; i++) r[i] = low_bits(p[i], gamma2); return r; });
}
function make_hint_vec(zv, rv, gamma2) {
  return zv.map((zp, idx) => {
    const rp = rv[idx];
    const h = new Int32Array(n_degree);
    for (let i = 0; i < n_degree; i++) h[i] = make_hint(zp[i], rp[i], gamma2);
    return h;
  });
}
function use_hint_vec(hv, rv, gamma2) {
  return hv.map((hp, idx) => {
    const rp = rv[idx];
    const r = new Int32Array(n_degree);
    for (let i = 0; i < n_degree; i++) r[i] = use_hint(hp[i], rp[i], gamma2);
    return r;
  });
}

function norm_inf_poly(p) {
  let m = 0;
  for (let i = 0; i < n_degree; i++) { const c = Math.abs(mod_pm(p[i], q)); if (c > m) m = c; }
  return m;
}
function norm_inf_vec(v) {
  let m = 0;
  for (const p of v) { const n = norm_inf_poly(p); if (n > m) m = n; }
  return m;
}
function count_ones_vec(v) {
  let c = 0;
  for (const p of v) for (let i = 0; i < n_degree; i++) if (p[i]) c++;
  return c;
}

// ---------------------------------------------------------------------------
// Bit packing (Algorithms SimpleBitPack/BitPack and their inverses)
// ---------------------------------------------------------------------------

// Pack N coefficients, each in [0, 2^bits - 1], `bits` bits apiece, LSB first.
function simple_bit_pack(f, bits) {
  const out = new Uint8Array(32 * bits); // 256*bits/8, always exact since 256/8=32
  let bit_pos = 0;
  for (let i = 0; i < n_degree; i++) {
    const v = f[i];
    for (let b = 0; b < bits; b++) {
      if ((v >> b) & 1) out[bit_pos >> 3] |= 1 << (bit_pos & 7);
      bit_pos++;
    }
  }
  return out;
}

function simple_bit_unpack(bytes, bits) {
  const f = new Int32Array(n_degree);
  let bit_pos = 0;
  for (let i = 0; i < n_degree; i++) {
    let v = 0;
    for (let b = 0; b < bits; b++) {
      const bit = (bytes[bit_pos >> 3] >> (bit_pos & 7)) & 1;
      v |= bit << b;
      bit_pos++;
    }
    f[i] = v;
  }
  return f;
}

// Signed packing: coefficient w in [-(bound-off) .. off]-style ranges are
// encoded as (offset - w) in [0, 2^bits - 1], the standard ML-DSA convention
// for s1/s2 (offset=eta), t0 (offset=2^(D-1)) and z (offset=gamma1).
function bit_pack_signed(f, bits, offset) {
  const shifted = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) shifted[i] = offset - f[i];
  return simple_bit_pack(shifted, bits);
}
function bit_unpack_signed(bytes, bits, offset) {
  const v = simple_bit_unpack(bytes, bits);
  const f = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) f[i] = offset - v[i];
  return f;
}

// HintEncode/HintDecode: omega positions (one byte each, run-length grouped
// per polynomial) + k cumulative counts.
function hint_encode(h_vecs, k, omega) {
  const enc = new Uint8Array(omega + k);
  let index = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < n_degree; j++) {
      if (h_vecs[i][j] !== 0) { enc[index] = j; index++; }
    }
    enc[omega + i] = index;
  }
  return enc;
}
function hint_decode(enc, k, omega) {
  if (enc.length !== omega + k) return null;
  const h = [];
  for (let i = 0; i < k; i++) h.push(new Int32Array(n_degree));
  let index = 0;
  for (let i = 0; i < k; i++) {
    const yi = enc[omega + i];
    if (yi < index || yi > omega) return null;
    for (let j = index; j < yi; j++) {
      if (j > index && enc[j] <= enc[j - 1]) return null;
      h[i][enc[j]] = 1;
    }
    index = yi;
  }
  for (let j = index; j < omega; j++) if (enc[j] !== 0) return null;
  return h;
}

function w1_bits(gamma2) { return bitlen(Math.floor((q - 1) / (2 * gamma2)) - 1); }
function w1_encode(w1, gamma2) {
  const bits = w1_bits(gamma2);
  return concat(...w1.map((p) => simple_bit_pack(p, bits)));
}

// ---------------------------------------------------------------------------
// Sampling (ExpandA / ExpandS / ExpandMask / SampleInBall)
// ---------------------------------------------------------------------------

// RejNTTPoly: uniform rejection sampling of an NTT-domain polynomial from a
// 34-byte seed via SHAKE128 — reads 3 bytes (24 bits) at a time, keeps a
// 23-bit candidate if it is < Q. Mirrors ML-KEM's sample_ntt structure.
function rej_ntt_poly(rho, r, s) {
  const seed = new Uint8Array(34);
  seed.set(rho);
  seed[32] = s;
  seed[33] = r;

  const a = new Int32Array(n_degree);
  let count = 0;
  let need = 168 * 3;
  let bytes = shake128(seed, need);
  let pos = 0;

  while (count < n_degree) {
    if (pos + 3 > bytes.length) {
      need += 168 * 3;
      bytes = shake128(seed, need); // prefix-stable stream
    }
    const cand = bytes[pos] | (bytes[pos + 1] << 8) | ((bytes[pos + 2] & 0x7F) << 16);
    pos += 3;
    if (cand < q) a[count++] = cand;
  }
  return a;
}

function expand_a(rho, k, l) {
  const a = [];
  for (let r = 0; r < k; r++) {
    const row = [];
    for (let s = 0; s < l; s++) row.push(rej_ntt_poly(rho, r, s));
    a.push(row);
  }
  return a;
}

// RejBoundedPoly: sample coefficients uniformly in [-eta, eta] from a SHAKE256
// stream keyed on a 64-byte seed plus a 2-byte little-endian nonce.
function rej_bounded_poly(seed64, nonce, eta) {
  const input = new Uint8Array(66);
  input.set(seed64);
  input[64] = nonce & 0xFF;
  input[65] = (nonce >> 8) & 0xFF;

  const a = new Int32Array(n_degree);
  let count = 0;
  let need = 136 * 2;
  let bytes = shake256(input, need);
  let pos = 0;

  while (count < n_degree) {
    if (pos >= bytes.length) {
      need += 136 * 2;
      bytes = shake256(input, need);
    }
    const byte = bytes[pos++];
    const t0 = byte & 0x0F, t1 = byte >> 4;
    if (eta === 2) {
      if (t0 < 15 && count < n_degree) a[count++] = 2 - (t0 % 5);
      if (t1 < 15 && count < n_degree) a[count++] = 2 - (t1 % 5);
    } else { // eta === 4
      if (t0 < 9 && count < n_degree) a[count++] = 4 - t0;
      if (t1 < 9 && count < n_degree) a[count++] = 4 - t1;
    }
  }
  return a;
}

function expand_s(rho_prime, k, l, eta) {
  const s1 = [], s2 = [];
  let nonce = 0;
  for (let i = 0; i < l; i++) s1.push(rej_bounded_poly(rho_prime, nonce++, eta));
  for (let i = 0; i < k; i++) s2.push(rej_bounded_poly(rho_prime, nonce++, eta));
  return { s1, s2 };
}

// ExpandMask: sample y coefficients in (-gamma1, gamma1] directly (2*gamma1
// is a power of 2, so this is a direct bit-unpack, no rejection needed).
function expand_mask_poly(rho_double_prime, nonce, gamma1, bits) {
  const input = new Uint8Array(66);
  input.set(rho_double_prime);
  input[64] = nonce & 0xFF;
  input[65] = (nonce >> 8) & 0xFF;
  const need = 32 * bits;
  const bytes = shake256(input, need);
  const v = simple_bit_unpack(bytes, bits);
  const f = new Int32Array(n_degree);
  for (let i = 0; i < n_degree; i++) f[i] = gamma1 - v[i];
  return f;
}
function expand_mask(rho_double_prime, kappa, l, gamma1) {
  const bits = bitlen(2 * gamma1 - 1);
  const y = [];
  for (let i = 0; i < l; i++) y.push(expand_mask_poly(rho_double_prime, kappa + i, gamma1, bits));
  return y;
}

// SampleInBall: challenge polynomial with exactly tau coefficients in {-1,1},
// the rest 0, derived via a Fisher-Yates-style shuffle seeded from c_tilde.
function sample_in_ball(c_tilde, tau) {
  const c = new Int32Array(n_degree);
  let need = 8 + 136;
  let bytes = shake256(c_tilde, need);
  let signs = 0n;
  for (let i = 0; i < 8; i++) signs |= BigInt(bytes[i]) << BigInt(8 * i);
  let pos = 8;

  for (let i = n_degree - tau; i < n_degree; i++) {
    let b;
    for (;;) {
      if (pos >= bytes.length) { need += 136; bytes = shake256(c_tilde, need); }
      b = bytes[pos++];
      if (b <= i) break;
    }
    c[i] = c[b];
    c[b] = (signs & 1n) ? -1 : 1;
    signs >>= 1n;
  }
  return c;
}

// ---------------------------------------------------------------------------
// Parameter sets (FIPS 204 Table 1) with a self-check that beta == tau*eta,
// so a transcription typo cannot silently corrupt the rejection bound.
// ---------------------------------------------------------------------------

const params = {
  'ML-DSA-44': { k: 4, l: 4, eta: 2, tau: 39, lambda: 128, gamma1: 1 << 17, gamma2: Math.floor((q - 1) / 88), omega: 80, beta: 78 },
  'ML-DSA-65': { k: 6, l: 5, eta: 4, tau: 49, lambda: 192, gamma1: 1 << 19, gamma2: Math.floor((q - 1) / 32), omega: 55, beta: 196 },
  'ML-DSA-87': { k: 8, l: 7, eta: 2, tau: 60, lambda: 256, gamma1: 1 << 19, gamma2: Math.floor((q - 1) / 32), omega: 75, beta: 120 },
};
for (const [name, p] of Object.entries(params)) {
  if (p.beta !== p.tau * p.eta) throw new Error(`${name}: beta != tau*eta`);
}

function poly_bytes(bits) { return 32 * bits; }

function pk_length(prm) { return 32 + prm.k * poly_bytes(10); }
function sk_length(prm) {
  const eta_bits = bitlen(2 * prm.eta);
  return 32 + 32 + 64 + (prm.l + prm.k) * poly_bytes(eta_bits) + prm.k * poly_bytes(d);
}
function sig_length(prm) {
  const z_bits = bitlen(2 * prm.gamma1 - 1);
  return (prm.lambda / 4) + prm.l * poly_bytes(z_bits) + prm.omega + prm.k;
}

// ---------------------------------------------------------------------------
// Encoding: pk = rho || t1 ; sk = rho || K || tr || s1 || s2 || t0 ;
// sig = c_tilde || z || h
// ---------------------------------------------------------------------------

function pk_encode(rho, t1, prm) {
  return concat(rho, ...t1.map((p) => simple_bit_pack(p, 10)));
}
function pk_decode(pk, prm) {
  if (pk.length !== pk_length(prm)) throw new Error('pkDecode: bad length');
  const rho = pk.slice(0, 32);
  const t1 = [];
  let off = 32;
  const pb = poly_bytes(10);
  for (let i = 0; i < prm.k; i++) { t1.push(simple_bit_unpack(pk.slice(off, off + pb), 10)); off += pb; }
  return { rho, t1 };
}

function sk_encode(rho, k, tr, s1, s2, t0, prm) {
  const eta_bits = bitlen(2 * prm.eta);
  const s1b = s1.map((p) => bit_pack_signed(p, eta_bits, prm.eta));
  const s2b = s2.map((p) => bit_pack_signed(p, eta_bits, prm.eta));
  const t0b = t0.map((p) => bit_pack_signed(p, d, 1 << (d - 1)));
  return concat(rho, k, tr, ...s1b, ...s2b, ...t0b);
}
function sk_decode(sk, prm) {
  if (sk.length !== sk_length(prm)) throw new Error('skDecode: bad length');
  const eta_bits = bitlen(2 * prm.eta);
  const eta_pb = poly_bytes(eta_bits);
  const t0_pb = poly_bytes(d);
  let off = 0;
  const rho = sk.slice(0, 32); off += 32;
  const k = sk.slice(off, off + 32); off += 32;
  const tr = sk.slice(off, off + 64); off += 64;
  const s1 = [];
  for (let i = 0; i < prm.l; i++) { s1.push(bit_unpack_signed(sk.slice(off, off + eta_pb), eta_bits, prm.eta)); off += eta_pb; }
  const s2 = [];
  for (let i = 0; i < prm.k; i++) { s2.push(bit_unpack_signed(sk.slice(off, off + eta_pb), eta_bits, prm.eta)); off += eta_pb; }
  const t0 = [];
  for (let i = 0; i < prm.k; i++) { t0.push(bit_unpack_signed(sk.slice(off, off + t0_pb), d, 1 << (d - 1))); off += t0_pb; }
  return { rho, k, tr, s1, s2, t0 };
}

function sig_encode(c_tilde, z, h, prm) {
  const z_bits = bitlen(2 * prm.gamma1 - 1);
  const zb = z.map((p) => bit_pack_signed(p, z_bits, prm.gamma1));
  const hb = hint_encode(h, prm.k, prm.omega);
  return concat(c_tilde, ...zb, hb);
}
function sig_decode(sig, prm) {
  if (sig.length !== sig_length(prm)) return null;
  const z_bits = bitlen(2 * prm.gamma1 - 1);
  const z_pb = poly_bytes(z_bits);
  const ct_len = prm.lambda / 4;
  let off = 0;
  const c_tilde = sig.slice(0, ct_len); off = ct_len;
  const z = [];
  for (let i = 0; i < prm.l; i++) { z.push(bit_unpack_signed(sig.slice(off, off + z_pb), z_bits, prm.gamma1)); off += z_pb; }
  const hb = sig.slice(off, off + prm.omega + prm.k);
  const h = hint_decode(hb, prm.k, prm.omega);
  if (h === null) return null;
  return { c_tilde, z, h };
}

// ---------------------------------------------------------------------------
// ML-DSA internal algorithms (KeyGen_internal, Sign_internal, Verify_internal)
// ---------------------------------------------------------------------------

function keygen_internal(xi, param_name) {
  const prm = params[param_name];
  // Domain-separate by (k,l) so the same seed under different parameter sets
  // cannot yield related keys — mirrors ML-KEM's kpke_key_gen appending k.
  const expanded = shake256(concat(xi, new Uint8Array([prm.k, prm.l])), 128);
  const rho = expanded.slice(0, 32);
  const rho_prime = expanded.slice(32, 96);
  const k = expanded.slice(96, 128);

  const a = expand_a(rho, prm.k, prm.l);
  const { s1, s2 } = expand_s(rho_prime, prm.k, prm.l, prm.eta);
  const s1_hat = vec_ntt(s1);

  const t = vec_add(vec_ntt_inverse(mat_vec_mul_ntt(a, s1_hat, prm.k, prm.l)), s2);
  const t1 = [], t0 = [];
  for (const p of t) {
    const p1 = new Int32Array(n_degree), p0 = new Int32Array(n_degree);
    for (let i = 0; i < n_degree; i++) { const [hi, lo] = power2round(p[i]); p1[i] = hi; p0[i] = lo; }
    t1.push(p1); t0.push(p0);
  }

  const pk = pk_encode(rho, t1, prm);
  const tr = shake256(pk, 64);
  const sk = sk_encode(rho, k, tr, s1, s2, t0, prm);
  return { public_key: pk, private_key: sk };
}

function prepare_message(message,options){
 if(options.internal)return message;
 const context=options.context||new Uint8Array();if(!(context instanceof Uint8Array)||context.length>255)throw new Error('ML-DSA context length');
 if(!options.preHash)return concat(Uint8Array.of(0,context.length),context,message);
 const hashes={'SHA2-256':[1,sha256],'SHA2-384':[2,sha384],'SHA2-512':[3,sha512],'SHA2-224':[4,sha224],'SHA2-512/224':[5,sha512_224],'SHA2-512/256':[6,sha512_256],'SHA3-224':[7,sha3_224],'SHA3-256':[8,sha3_256],'SHA3-384':[9,sha3_384],'SHA3-512':[10,sha3_512],'SHAKE-128':[11,m=>shake128(m,32)],'SHAKE-256':[12,m=>shake256(m,64)]};
 const hash=hashes[options.preHash];if(!hash)throw new Error('Unknown HashML-DSA prehash');
 return concat(Uint8Array.of(1,context.length),context,Uint8Array.of(6,9,0x60,0x86,0x48,1,0x65,3,4,2,hash[0]),hash[1](message));
}
function message_representative(tr,message,options){if(options.externalMu){if(message.length!==64)throw new Error('ML-DSA mu length');return message;}return shake256(concat(tr,prepare_message(message,options)),64);}
function sign_internal(sk, message, rnd, param_name,options={}) {
  const prm = params[param_name];
  const { rho, k, tr, s1, s2, t0 } = sk_decode(sk, prm);
  const s1_hat = vec_ntt(s1), s2_hat = vec_ntt(s2), t0_hat = vec_ntt(t0);

  const mu = message_representative(tr,message,options);
  const rho_double_prime = shake256(concat(k, rnd, mu), 64);
  const a = expand_a(rho, prm.k, prm.l);

  let kappa = 0;
  let result = null;
  const max_attempts = 1000;

  for (let attempt = 0; attempt < max_attempts && !result; attempt++) {
    const y = expand_mask(rho_double_prime, kappa, prm.l, prm.gamma1);
    const w = vec_ntt_inverse(mat_vec_mul_ntt(a, vec_ntt(y), prm.k, prm.l));
    const w1 = high_bits_vec(w, prm.gamma2);
    const c_tilde = shake256(concat(mu, w1_encode(w1, prm.gamma2)), prm.lambda / 4);
    const c = sample_in_ball(c_tilde, prm.tau);
    const c_hat = ntt(c);

    const cs1 = vec_ntt_inverse(s1_hat.map((p) => multiply_nt_ts(c_hat, p)));
    const cs2 = vec_ntt_inverse(s2_hat.map((p) => multiply_nt_ts(c_hat, p)));

    const z_cand = vec_add(y, cs1);
    const w_minus_cs2 = vec_sub(w, cs2);
    const r0 = low_bits_vec(w_minus_cs2, prm.gamma2);

    kappa += prm.l;

    if (norm_inf_vec(z_cand) >= prm.gamma1 - prm.beta) continue;
    if (norm_inf_vec(r0) >= prm.gamma2 - prm.beta) continue;

    const ct0 = vec_ntt_inverse(t0_hat.map((p) => multiply_nt_ts(c_hat, p)));
    if (norm_inf_vec(ct0) >= prm.gamma2) continue;

    const h_cand = make_hint_vec(vec_neg(ct0), vec_add(w_minus_cs2, ct0), prm.gamma2);
    if (count_ones_vec(h_cand) > prm.omega) continue;

    const z = z_cand.map((p) => { const r = new Int32Array(n_degree); for (let i = 0; i < n_degree; i++) r[i] = mod_pm(p[i], q); return r; });
    result = sig_encode(c_tilde, z, h_cand, prm);
  }

  if (!result) throw new Error('ML-DSA sign: exceeded max rejection attempts');
  return result;
}

function verify_internal(pk, message, sig, param_name,options={}) {
  const prm = params[param_name];
  if (pk.length !== pk_length(prm)) return false;
  if (sig.length !== sig_length(prm)) return false;

  const { rho, t1 } = pk_decode(pk, prm);
  const parsed_sig = sig_decode(sig, prm);
  if (parsed_sig === null) return false;
  const { c_tilde, z, h } = parsed_sig;

  if (norm_inf_vec(z) >= prm.gamma1 - prm.beta) return false;
  if (count_ones_vec(h) > prm.omega) return false;

  const tr = shake256(pk, 64);
  const mu = message_representative(tr,message,options);

  const a = expand_a(rho, prm.k, prm.l);
  const c = sample_in_ball(c_tilde, prm.tau);
  const c_hat = ntt(c);

  const az_hat = mat_vec_mul_ntt(a, vec_ntt(z), prm.k, prm.l);
  const t1_shifted = t1.map((p) => { const r = new Int32Array(n_degree); for (let i = 0; i < n_degree; i++) r[i] = mod(p[i] * (1 << d), q); return r; });
  const ct1_hat = vec_ntt(t1_shifted).map((p) => multiply_nt_ts(c_hat, p));

  const w_approx = vec_ntt_inverse(az_hat.map((p, i) => poly_sub(p, ct1_hat[i])));
  const w1p = use_hint_vec(h, w_approx, prm.gamma2);
  const c_tilde_prime = shake256(concat(mu, w1_encode(w1p, prm.gamma2)), prm.lambda / 4);

  return eq_bytes(c_tilde, c_tilde_prime);
}

// ---------------------------------------------------------------------------
// Public API. Randomness is supplied entirely by the caller — nothing here
// reaches for an ambient entropy source — so every operation is reproducible.
// ---------------------------------------------------------------------------

function mldsa_keygen(seed32, param_name = 'ML-DSA-44') {
  if (!params[param_name]) throw new Error(`unknown parameter set "${param_name}"`);
  if (!(seed32 instanceof Uint8Array) || seed32.length !== 32) throw new Error('keygen requires a 32-byte seed');
  return keygen_internal(seed32, param_name);
}

function mldsa_sign(private_key, message, rnd32, param_name = 'ML-DSA-44',options={}) {
  if (!params[param_name]) throw new Error(`unknown parameter set "${param_name}"`);
  if (!(rnd32 instanceof Uint8Array) || rnd32.length !== 32) throw new Error('sign requires a 32-byte rnd');
  if (!(private_key instanceof Uint8Array)) throw new TypeError('ML-DSA private key bytes');
  return sign_internal(private_key, to_bytes(message), rnd32, param_name,options);
}

function mldsa_verify(public_key, message, signature, param_name = 'ML-DSA-44',options={}) {
  if (!params[param_name]) throw new Error(`unknown parameter set "${param_name}"`);
  try {
    if (!(public_key instanceof Uint8Array) || !(signature instanceof Uint8Array)) return false;
    return verify_internal(public_key, to_bytes(message), signature, param_name,options);
  } catch {
    return false;
  }
}

// Public key from an ML-DSA private key (FIPS 204 Alg. 25 sk_decode, then the KeyGen_internal steps
// t = NTT^-1(A o NTT(s1)) + s2, (t1,t0) = Power2Round(t), pk = pk_encode(rho,t1)). The private key is
// accepted only if its stored tr = H(pk,64) and t0 agree with the recomputation. (Added 2026-10-30.)
function mldsa_public_from_private(private_key, param_name = 'ML-DSA-44') {
  const prm = params[param_name];
  if (!prm) throw new Error(`unknown parameter set "${param_name}"`);
  if (!(private_key instanceof Uint8Array)) throw new Error('ML-DSA private key must be bytes');
  const { rho, tr, s1, s2, t0 } = sk_decode(private_key, prm);
  const a = expand_a(rho, prm.k, prm.l);
  const t = vec_add(vec_ntt_inverse(mat_vec_mul_ntt(a, vec_ntt(s1), prm.k, prm.l)), s2);
  const t1 = [];
  for (let j = 0; j < t.length; j++) {
    const p1 = new Int32Array(n_degree);
    for (let i = 0; i < n_degree; i++) { const [hi, lo] = power2round(t[j][i]); p1[i] = hi; if (lo !== t0[j][i]) throw new Error('ML-DSA private key inconsistent (t0)'); }
    t1.push(p1);
  }
  const pk = pk_encode(rho, t1, prm);
  const trc = shake256(pk, 64);
  let diff = 0; for (let i = 0; i < 64; i++) diff |= trc[i] ^ tr[i];
  if (diff) throw new Error('ML-DSA private key inconsistent (tr)');
  return pk;
}

return {mldsa_keygen,mldsa_sign,mldsa_verify,mldsa_public_from_private};})();
pb_core["crypto/x25519.mjs"]=(()=>{
// X25519 - Elliptic Curve Diffie-Hellman on Curve25519
// Pure JS implementation of the X25519 function (RFC 7748).
//
// X25519 performs scalar multiplication on the Montgomery curve Curve25519.
// Given a private key (scalar) and a public key (u-coordinate of a point),
// it computes the shared secret.
//
// Spec: RFC 7748 "Elliptic Curves for Security"
//       RFC 8032 (related, for Ed25519)
//
// TEST RESULT: verified against node:crypto diffieHellman with X25519

// Curve25519 parameters
const p = (1n << 255n) - 19n;  // Prime field
const a24 = 121665n;  // (A - 2) / 4 for the RFC 7748 ladder formula used below.

// Modular arithmetic helpers
function mod(a, m = p) {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function mod_pow(base, exp, m = p) {
  let result = 1n;
  base = mod(base, m);
  while (exp > 0n) {
    if (exp & 1n) result = mod(result * base, m);
    exp >>= 1n;
    base = mod(base * base, m);
  }
  return result;
}

function mod_inverse(a, m = p) {
  return mod_pow(a, m - 2n, m);
}

// Decode a 32-byte little-endian integer
function assert_bytes32(name, bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError(`${name} must be a Uint8Array`);
  if (bytes.length !== 32) throw new RangeError(`${name} must be exactly 32 bytes`);
}

function decode_u_coordinate(bytes) {
  assert_bytes32('publicKey', bytes);
  bytes = bytes.slice(); bytes[31] &= 0x7f; // RFC 7748: ignore the top input bit.
  let u = 0n;
  for (let i = 31; i >= 0; i--) {
    u = (u << 8n) | BigInt(bytes[i]);
  }
  return mod(u);
}

// Encode an integer as 32-byte little-endian
function encode_u_coordinate(u) {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number(u & 0xffn);
    u >>= 8n;
  }
  return bytes;
}

// Decode a scalar (private key) with clamping per RFC 7748
function decode_scalar(bytes) {
  assert_bytes32('privateKey', bytes);
  let k = 0n;
  for (let i = 31; i >= 0; i--) {
    k = (k << 8n) | BigInt(bytes[i]);
  }
  // Clamp
  k &= 0x7ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff8n;
  k |= 0x4000000000000000000000000000000000000000000000000000000000000000n;
  return k;
}

// Conditional swap (constant-time-ish in JS, though JS doesn't guarantee it)
function cswap(swap, x2, x3) {
  const dummy = mod((~(swap - 1n)) & (x2 ^ x3));
  x2 = mod(x2 ^ dummy);
  x3 = mod(x3 ^ dummy);
  return [x2, x3];
}

// X25519 scalar multiplication (Montgomery ladder)
function x25519(k, u) {
  let x1 = u;
  let x2 = 1n;
  let z2 = 0n;
  let x3 = u;
  let z3 = 1n;
  let swap = 0n;

  // Montgomery ladder
  for (let t = 254n; t >= 0n; t--) {
    const kt = (k >> t) & 1n;
    swap ^= kt;
    [x2, x3] = cswap(swap, x2, x3);
    [z2, z3] = cswap(swap, z2, z3);
    swap = kt;

    const a = mod(x2 + z2);
    const aa = mod(a * a);
    const b = mod(x2 - z2);
    const bb = mod(b * b);
    const ee = mod(aa - bb);
    const c = mod(x3 + z3);
    const d = mod(x3 - z3);
    const da = mod(d * a);
    const cb = mod(c * b);
    x3 = mod((da + cb) ** 2n);
    z3 = mod(x1 * mod((da - cb) ** 2n));
    x2 = mod(aa * bb);
    z2 = mod(ee * (aa + a24 * ee));
  }

  [x2, x3] = cswap(swap, x2, x3);
  [z2, z3] = cswap(swap, z2, z3);

  return mod(x2 * mod_inverse(z2));
}

// The base point for X25519 (u = 9)
const basepoint = 9n;

/**
 * Generate an X25519 key pair
 * @param {Uint8Array} private_key - 32-byte random scalar (will be clamped)
 * @returns {{public_key: Uint8Array, private_key: Uint8Array}}
 */
function x25519_keygen(private_key) {
  const k = decode_scalar(private_key);
  const public_key = encode_u_coordinate(x25519(k, basepoint));
  return { public_key, private_key };
}

/**
 * Compute X25519 shared secret
 * @param {Uint8Array} private_key - 32-byte private key
 * @param {Uint8Array} public_key - 32-byte public key (u-coordinate)
 * @returns {Uint8Array} 32-byte shared secret
 */
function x25519_shared(private_key, public_key) {
  const k = decode_scalar(private_key);
  const u = decode_u_coordinate(public_key);
  return encode_u_coordinate(x25519(k, u));
}

// Self-test
function self_test() {
  const tests = [
    {
      name: 'X25519 keygen produces 32-byte public key',
      fn: () => {
        const priv = new Uint8Array(32);
        priv[0] = 5;  // Simple test scalar
        const { public_key } = x25519_keygen(priv);
        return public_key.length === 32;
      }
    },
    {
      name: 'X25519 DH agreement',
      fn: () => {
        // Alice's key
        const alice_priv = new Uint8Array(32).fill(1);
        const alice_pub = x25519_keygen(alice_priv).public_key;

        // Bob's key
        const bob_priv = new Uint8Array(32).fill(2);
        const bob_pub = x25519_keygen(bob_priv).public_key;

        // Shared secrets should match
        const alice_shared = x25519_shared(alice_priv, bob_pub);
        const bob_shared = x25519_shared(bob_priv, alice_pub);

        const a_hex = Array.from(alice_shared).map(b => b.toString(16).padStart(2, '0')).join('');
        const b_hex = Array.from(bob_shared).map(b => b.toString(16).padStart(2, '0')).join('');
        return a_hex === b_hex;
      }
    },
    {
      name: 'X25519 rejects malformed inputs',
      fn: () => {
        try { x25519_shared(new Uint8Array(31), new Uint8Array(32)); return false; }
        catch (e) { if (!(e instanceof RangeError)) return false; }
        try { x25519_shared(new Uint8Array(32), new Uint8Array(31)); return false; }
        catch (e) { if (!(e instanceof RangeError)) return false; }
        try { x25519_shared([], new Uint8Array(32)); return false; }
        catch (e) { return e instanceof TypeError; }
      }
    },
    {
      name: 'X25519 RFC 7748 test vector',
      fn: () => {
        // RFC 7748 Section 6.1 test vector
        const scalar = new Uint8Array([
          0xa5, 0x46, 0xe3, 0x6b, 0xf0, 0x52, 0x7c, 0x9d,
          0x3b, 0x16, 0x15, 0x4b, 0x82, 0x46, 0x5e, 0xdd,
          0x62, 0x14, 0x4c, 0x0a, 0xc1, 0xfc, 0x5a, 0x18,
          0x50, 0x6a, 0x22, 0x44, 0xba, 0x44, 0x9a, 0xc4
        ]);
        const u = new Uint8Array([
          0xe6, 0xdb, 0x68, 0x67, 0x58, 0x30, 0x30, 0xdb,
          0x35, 0x94, 0xc1, 0xa4, 0x24, 0xb1, 0x5f, 0x7c,
          0x72, 0x66, 0x24, 0xec, 0x26, 0xb3, 0x35, 0x3b,
          0x10, 0xa9, 0x03, 0xa6, 0xd0, 0xab, 0x1c, 0x4c
        ]);
        const expected = 'c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552';

        const result = x25519_shared(scalar, u);
        const hex = Array.from(result).map(b => b.toString(16).padStart(2, '0')).join('');
        return hex === expected;
      }
    },
  ];

  let pass = 0, fail = 0;
  for (const t of tests) {
    try {
      if (t.fn()) {
        pass++;
      } else {
        fail++;
        console.error(`FAIL: ${t.name}`);
      }
    } catch (e) {
      fail++;
      console.error(`FAIL: ${t.name} - ${e.message}`);
    }
  }

  return { pass, fail };
}

return {x25519_keygen,x25519_shared};})();
pb_core["crypto/chacha20-poly1305.mjs"]=(()=>{
// Scratch RFC 8439 ChaCha20, Poly1305, and AEAD_CHACHA20_POLY1305.
// No platform cipher/MAC provider. BigInt arithmetic has no constant-time claim.
const rotl=(x,n)=>((x<<n)|(x>>>(32-n)))>>>0;
function bytes(name,x,n){if(!(x instanceof Uint8Array)||n!==undefined&&x.length!==n)throw new TypeError(`${name}: expected ${n??''} bytes`);}
function quarter_round(s,a,b,c,d){
 s[a]=(s[a]+s[b])>>>0;s[d]=rotl(s[d]^s[a],16);
 s[c]=(s[c]+s[d])>>>0;s[b]=rotl(s[b]^s[c],12);
 s[a]=(s[a]+s[b])>>>0;s[d]=rotl(s[d]^s[a],8);
 s[c]=(s[c]+s[d])>>>0;s[b]=rotl(s[b]^s[c],7);
}
function chacha20_block(key,nonce,counter=0){
 bytes('key',key,32);bytes('nonce',nonce,12);
 if(!Number.isInteger(counter)||counter<0||counter>0xffffffff)throw new RangeError('ChaCha20 counter exhausted');
 const initial=new Uint32Array(16);initial.set([0x61707865,0x3320646e,0x79622d32,0x6b206574]);
 const k=new DataView(key.buffer,key.byteOffset,key.byteLength),n=new DataView(nonce.buffer,nonce.byteOffset,nonce.byteLength);
 for(let i=0;i<8;i++)initial[4+i]=k.getUint32(i*4,true);
 initial[12]=counter;for(let i=0;i<3;i++)initial[13+i]=n.getUint32(i*4,true);
 const s=initial.slice();for(let i=0;i<10;i++){
  quarter_round(s,0,4,8,12);quarter_round(s,1,5,9,13);quarter_round(s,2,6,10,14);quarter_round(s,3,7,11,15);
  quarter_round(s,0,5,10,15);quarter_round(s,1,6,11,12);quarter_round(s,2,7,8,13);quarter_round(s,3,4,9,14);
 }
 const out=new Uint8Array(64),view=new DataView(out.buffer);
 for(let i=0;i<16;i++)view.setUint32(i*4,(s[i]+initial[i])>>>0,true);return out;
}
function chacha20(key,nonce,input,counter=1){
 bytes('input',input);if(!Number.isInteger(counter)||counter<0||counter+Math.ceil(input.length/64)>0x100000000)throw new RangeError('ChaCha20 counter exhausted');
 const out=new Uint8Array(input.length);
 for(let at=0;at<input.length;at+=64){const block=chacha20_block(key,nonce,counter++);for(let j=0;j<Math.min(64,input.length-at);j++)out[at+j]=input[at+j]^block[j];}return out;
}
function little(x){let n=0n;for(let i=x.length-1;i>=0;i--)n=n*256n+BigInt(x[i]);return n;}
function poly1305(message,key){
 bytes('message',message);bytes('Poly1305 key',key,32);
 const r=little(key.slice(0,16))&0x0ffffffc0ffffffc0ffffffc0fffffffn,s=little(key.slice(16)),p=(1n<<130n)-5n;
 let a=0n;for(let i=0;i<message.length;i+=16){const b=message.slice(i,i+16);a=((a+little(b)+(1n<<BigInt(8*b.length)))*r)%p;}
 let tag=(a+s)&((1n<<128n)-1n);const out=new Uint8Array(16);for(let i=0;i<16;i++){out[i]=Number(tag&255n);tag>>=8n;}return out;
}
function mac_input(aad,ciphertext){
 const a=Math.ceil(aad.length/16)*16,c=Math.ceil(ciphertext.length/16)*16,out=new Uint8Array(a+c+16);
 out.set(aad);out.set(ciphertext,a);const v=new DataView(out.buffer);v.setBigUint64(a+c,BigInt(aad.length),true);v.setBigUint64(a+c+8,BigInt(ciphertext.length),true);return out;
}
function chacha20poly1305_seal(key,nonce,plaintext,aad=new Uint8Array()){
 bytes('AAD',aad);const ciphertext=chacha20(key,nonce,plaintext,1);
 return {ciphertext,tag:poly1305(mac_input(aad,ciphertext),chacha20_block(key,nonce,0).slice(0,32))};
}
function chacha20poly1305_open(key,nonce,ciphertext,tag,aad=new Uint8Array()){
 bytes('AAD',aad);bytes('tag',tag,16);bytes('ciphertext',ciphertext);
 const expected=poly1305(mac_input(aad,ciphertext),chacha20_block(key,nonce,0).slice(0,32));let difference=0;
 for(let i=0;i<16;i++)difference|=tag[i]^expected[i];
 if(difference)throw new Error('AEAD authentication failed');return chacha20(key,nonce,ciphertext,1);
}

return {chacha20poly1305_seal,chacha20poly1305_open,poly1305,chacha20_block};})();
pb_core["crypto/aes256-gcm.mjs"]=(()=>{
// Scratch AES-256 (FIPS 197) and 96-bit-IV/128-bit-tag GCM (SP 800-38D).
// Byte-table/BigInt executable specification; no constant-time guarantee.
function bytes(name,x,n){if(!(x instanceof Uint8Array)||n!==undefined&&x.length!==n)throw new TypeError(`${name}: expected ${n??''} bytes`);}
function mul(a,b){let r=0;for(let i=0;i<8;i++){if(b&1)r^=a;a=((a<<1)^((a&128)?0x11b:0))&255;b>>>=1;}return r;}
function power(a,n){let r=1;while(n){if(n&1)r=mul(r,a);a=mul(a,a);n>>>=1;}return r;}
const sbox=Uint8Array.from({length:256},(_,i)=>{const x=i?power(i,254):0;let y=x^0x63;for(let j=1;j<=4;j++)y^=((x<<j)|(x>>>(8-j)))&255;return y;});
function schedule(key){
 bytes('AES-256 key',key,32);const out=new Uint8Array(240);out.set(key);let rcon=1;
 for(let at=32;at<240;at+=4){let t=out.slice(at-4,at);
  if(at%32===0){t=Uint8Array.of(sbox[t[1]]^rcon,sbox[t[2]],sbox[t[3]],sbox[t[0]]);rcon=mul(rcon,2);}
  else if(at%32===16)t=t.map(x=>sbox[x]);for(let j=0;j<4;j++)out[at+j]=out[at-32+j]^t[j];
 }return out;
}
function block(input,expanded){
 bytes('AES block',input,16);let s=input.slice();for(let j=0;j<16;j++)s[j]^=expanded[j];
 for(let round=1;round<=14;round++){
  const old=s.map(x=>sbox[x]);s=new Uint8Array(16);
  for(let row=0;row<4;row++)for(let col=0;col<4;col++)s[row+col*4]=old[row+((col+row)%4)*4];
  if(round<14)for(let col=0;col<4;col++){const i=col*4,a=s.slice(i,i+4);s[i]=mul(a[0],2)^mul(a[1],3)^a[2]^a[3];s[i+1]=a[0]^mul(a[1],2)^mul(a[2],3)^a[3];s[i+2]=a[0]^a[1]^mul(a[2],2)^mul(a[3],3);s[i+3]=mul(a[0],3)^a[1]^a[2]^mul(a[3],2);}
  for(let j=0;j<16;j++)s[j]^=expanded[round*16+j];
 }return s;
}
function aes256_encrypt_block(key,input){return block(input,schedule(key));}
function big(x){let n=0n;for(const b of x)n=n*256n+BigInt(b);return n;}
function big_bytes(n){const out=new Uint8Array(16);for(let i=15;i>=0;i--){out[i]=Number(n&255n);n>>=8n;}return out;}
function gmul(x,y){let z=0n,v=y;for(let i=127n;i>=0n;i--){if((x>>i)&1n)z^=v;v=(v>>1n)^((v&1n)?0xe1000000000000000000000000000000n:0n);}return z;}
function ghash(h,aad,ciphertext){
 let y=0n;for(const data of [aad,ciphertext])for(let at=0;at<data.length;at+=16){const b=new Uint8Array(16);b.set(data.slice(at,at+16));y=gmul(y^big(b),h);}
 const lengths=new Uint8Array(16),v=new DataView(lengths.buffer);v.setBigUint64(0,BigInt(aad.length)*8n,false);v.setBigUint64(8,BigInt(ciphertext.length)*8n,false);return big_bytes(gmul(y^big(lengths),h));
}
function crypt(expanded,nonce,input){
 bytes('GCM nonce',nonce,12);bytes('input',input);if(Math.ceil(input.length/16)>0xfffffffe)throw new RangeError('GCM counter exhausted');
 const counter=new Uint8Array(16);counter.set(nonce);const v=new DataView(counter.buffer);const out=new Uint8Array(input.length);
 for(let at=0,i=2;at<input.length;at+=16,i++){v.setUint32(12,i,false);const k=block(counter,expanded);for(let j=0;j<Math.min(16,input.length-at);j++)out[at+j]=input[at+j]^k[j];}return out;
}
function auth(expanded,nonce,aad,ciphertext){
 bytes('GCM nonce',nonce,12);bytes('AAD',aad);const j0=new Uint8Array(16);j0.set(nonce);j0[15]=1;
 const mask=block(j0,expanded),tag=ghash(big(block(new Uint8Array(16),expanded)),aad,ciphertext);return tag.map((x,i)=>x^mask[i]);
}
function aes256gcm_seal(key,nonce,plaintext,aad=new Uint8Array()){
 const expanded=schedule(key),ciphertext=crypt(expanded,nonce,plaintext);return {ciphertext,tag:auth(expanded,nonce,aad,ciphertext)};
}
function aes256gcm_open(key,nonce,ciphertext,tag,aad=new Uint8Array()){
 bytes('GCM tag',tag,16);bytes('ciphertext',ciphertext);const expanded=schedule(key),expected=auth(expanded,nonce,aad,ciphertext);let diff=0;
 for(let i=0;i<16;i++)diff|=tag[i]^expected[i];if(diff)throw new Error('AEAD authentication failed');return crypt(expanded,nonce,ciphertext);
}

return {aes256gcm_seal,aes256gcm_open};})();
pb_core["src/bytes/utf8.mjs"]=(()=>{
// Strict UTF-8. TextEncoder is already lossless-in (JS strings are UTF-16
// and TextEncoder.encode never fails), so the encode side needs no
// validation. The decode side is where hostile input lives: TextDecoder in
// non-fatal mode silently replaces invalid sequences with U+FFFD, which
// would let malformed bytes parse as if they were valid text. `fatal: true`
// makes it throw instead.

const encoder = new TextEncoder();

function utf8_encode(str) {
  if (typeof str !== 'string') throw new TypeError('utf8Encode: expected a string');
  return encoder.encode(str);
}

function utf8_decode(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('utf8Decode: expected Uint8Array');
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  try {
    return decoder.decode(bytes);
  } catch {
    throw new RangeError('utf8Decode: invalid UTF-8 byte sequence');
  }
}

// Lone surrogates (U+D800-U+DFFF) cannot occur in valid UTF-8 — TextDecoder
// with fatal:true already rejects the byte sequences that would produce
// them. This checks a JS string directly, for values that arrived as
// strings (e.g. from JSON.parse, which is UTF-16-native and permits lone
// surrogates JSON's own grammar does not exclude).
function has_lone_surrogate(str) {
  if (typeof str !== 'string') throw new TypeError('hasLoneSurrogate: expected a string');
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(i + 1);
      if (Number.isNaN(next) || next < 0xdc00 || next > 0xdfff) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

return {has_lone_surrogate};})();
pb_core["src/canonical/canonical-json.mjs"]=(()=>{
// Canonical JSON: a strict parser into one admitted semantic-value domain,
// plus a canonical byte serializer for that domain, following RFC 8785
// (JSON Canonicalization Scheme) for the parts of the standard implemented
// here.
//
// Admitted semantic value domain (the ONLY values this module accepts):
//   null | boolean | finite number | string (valid Unicode, no lone
//   surrogate) | Array<Value> | Map<string, Value>
//
// Objects are represented as Map, not plain JS objects, specifically
// because a plain object cannot represent "these two keys collided" — by
// the time JSON.parse has built a plain object, the collision is already
// gone. Using a Map lets the parser build up entries one at a time and
// throw the instant a second occurrence of the same key arrives, which is
// the only place a duplicate key can be honestly detected.
//
// SCOPE: number canonicalization is exact for safe integers (minimal
// decimal digits, no leading zeros, negative zero normalized to "0" per
// RFC 8785 §3.2.2.3). Non-integer finite numbers are serialized via the
// platform's native Number-to-String conversion, which on a
// spec-compliant engine already implements the ECMA-262 ToString
// algorithm RFC 8785 itself mandates — this is not a hand-rolled
// alternative, it is the same algorithm the RFC points to. What is NOT
// implemented here: RFC 8785's exact escaping table beyond the mandatory
// control characters and the two structural quote/backslash cases (this
// covers every string JSON can express; it does not yet special-case
// every RFC 8785 "MAY escape" cosmetic choice a producer is permitted but
// not required to make).

const { has_lone_surrogate } = pb_core["src/bytes/utf8.mjs"];

// ---------------------------------------------------------------- parsing

class parse_error extends RangeError {
  constructor(message, pos) {
    super(`canonical-json parse error at offset ${pos}: ${message}`);
    this.name = 'ParseError';
    this.offset = pos;
  }
}

// Explicit recursion-depth bound. Without this, nesting depth is limited
// only by the host engine's call stack, which fails as an uncaught,
// unclassified error rather than a deterministic MALFORMED/LIMIT_EXCEEDED
// verdict — the exact "resource exhaustion excludes VERIFIED, but must be
// a classified verdict, not a crash" property the spec requires. 512 is
// deep enough for any realistic document and shallow enough to never
// approach V8's actual stack limit, so this bound is what fires, not the
// engine's.
const default_max_depth = 512;

function strict_parse_json(text, { max_depth = default_max_depth } = {}) {
  if (typeof text !== 'string') throw new TypeError('strictParseJSON: expected a string');
  const p = new parser(text, max_depth);
  p.skip_whitespace();
  const value = p.parse_value();
  p.skip_whitespace();
  if (p.pos !== text.length) throw new parse_error('trailing data after JSON value', p.pos);
  return value;
}

class parser {
  constructor(text, max_depth = default_max_depth) {
    this.text = text;
    this.pos = 0;
    this.max_depth = max_depth;
    this.depth = 0;
  }

  peek() { return this.text[this.pos]; }

  expect(ch) {
    if (this.text[this.pos] !== ch) {
      throw new parse_error(`expected '${ch}', got ${JSON.stringify(this.text[this.pos] ?? '<eof>')}`, this.pos);
    }
    this.pos++;
  }

  skip_whitespace() {
    while (this.pos < this.text.length && ' \t\n\r'.includes(this.text[this.pos])) this.pos++;
  }

  parse_value() {
    if (this.pos >= this.text.length) throw new parse_error('unexpected end of input', this.pos);
    const ch = this.text[this.pos];
    if (ch === '{' || ch === '[') {
      this.depth++;
      if (this.depth > this.max_depth) {
        throw new parse_error(`maximum nesting depth exceeded (limit ${this.max_depth})`, this.pos);
      }
      try {
        return ch === '{' ? this.parse_object() : this.parse_array();
      } finally {
        this.depth--;
      }
    }
    if (ch === '"') return this.parse_string();
    if (ch === 't' || ch === 'f') return this.parse_boolean();
    if (ch === 'n') return this.parse_null();
    if (ch === '-' || (ch >= '0' && ch <= '9')) return this.parse_number();
    throw new parse_error(`unexpected character ${JSON.stringify(ch)}`, this.pos);
  }

  parse_object() {
    this.expect('{');
    const map = new Map();
    this.skip_whitespace();
    if (this.peek() === '}') { this.pos++; return map; }
    for (;;) {
      this.skip_whitespace();
      if (this.peek() !== '"') throw new parse_error('expected string key', this.pos);
      const key = this.parse_string();
      this.skip_whitespace();
      this.expect(':');
      this.skip_whitespace();
      const value = this.parse_value();
      if (map.has(key)) throw new parse_error(`duplicate object key ${JSON.stringify(key)}`, this.pos);
      map.set(key, value);
      this.skip_whitespace();
      const c = this.peek();
      if (c === ',') { this.pos++; continue; }
      if (c === '}') { this.pos++; break; }
      throw new parse_error(`expected ',' or '}' in object`, this.pos);
    }
    return map;
  }

  parse_array() {
    this.expect('[');
    const arr = [];
    this.skip_whitespace();
    if (this.peek() === ']') { this.pos++; return arr; }
    for (;;) {
      this.skip_whitespace();
      arr.push(this.parse_value());
      this.skip_whitespace();
      const c = this.peek();
      if (c === ',') { this.pos++; continue; }
      if (c === ']') { this.pos++; break; }
      throw new parse_error(`expected ',' or ']' in array`, this.pos);
    }
    return arr;
  }

  parse_string() {
    this.expect('"');
    let out = '';
    for (;;) {
      if (this.pos >= this.text.length) throw new parse_error('unterminated string', this.pos);
      const ch = this.text[this.pos];
      const code = this.text.charCodeAt(this.pos);
      if (code < 0x20) throw new parse_error('unescaped control character in string', this.pos);
      if (ch === '"') { this.pos++; break; }
      if (ch === '\\') {
        this.pos++;
        const esc = this.text[this.pos];
        if (esc === undefined) throw new parse_error('unterminated escape', this.pos);
        switch (esc) {
          case '"': out += '"'; this.pos++; break;
          case '\\': out += '\\'; this.pos++; break;
          case '/': out += '/'; this.pos++; break;
          case 'b': out += '\b'; this.pos++; break;
          case 'f': out += '\f'; this.pos++; break;
          case 'n': out += '\n'; this.pos++; break;
          case 'r': out += '\r'; this.pos++; break;
          case 't': out += '\t'; this.pos++; break;
          case 'u': {
            this.pos++;
            const hex = this.text.slice(this.pos, this.pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new parse_error('invalid \\u escape', this.pos);
            out += String.fromCharCode(parseInt(hex, 16));
            this.pos += 4;
            break;
          }
          default: throw new parse_error(`invalid escape '\\${esc}'`, this.pos);
        }
      } else {
        out += ch;
        this.pos++;
      }
    }
    if (has_lone_surrogate(out)) throw new parse_error('string contains an unpaired surrogate', this.pos);
    return out;
  }

  parse_boolean() {
    if (this.text.startsWith('true', this.pos)) { this.pos += 4; return true; }
    if (this.text.startsWith('false', this.pos)) { this.pos += 5; return false; }
    throw new parse_error('invalid literal', this.pos);
  }

  parse_null() {
    if (this.text.startsWith('null', this.pos)) { this.pos += 4; return null; }
    throw new parse_error('invalid literal', this.pos);
  }

  parse_number() {
    const start = this.pos;
    if (this.peek() === '-') this.pos++;
    if (this.peek() === '0') {
      this.pos++;
    } else if (this.peek() >= '1' && this.peek() <= '9') {
      while (this.peek() >= '0' && this.peek() <= '9') this.pos++;
    } else {
      throw new parse_error('invalid number: expected digit', this.pos);
    }
    if (this.peek() === '.') {
      this.pos++;
      if (!(this.peek() >= '0' && this.peek() <= '9')) throw new parse_error('invalid number: digit required after decimal point', this.pos);
      while (this.peek() >= '0' && this.peek() <= '9') this.pos++;
    }
    if (this.peek() === 'e' || this.peek() === 'E') {
      this.pos++;
      if (this.peek() === '+' || this.peek() === '-') this.pos++;
      if (!(this.peek() >= '0' && this.peek() <= '9')) throw new parse_error('invalid number: digit required in exponent', this.pos);
      while (this.peek() >= '0' && this.peek() <= '9') this.pos++;
    }
    const literal = this.text.slice(start, this.pos);
    const num = Number(literal);
    if (!Number.isFinite(num)) throw new parse_error('number literal is not finite (forbidden)', start);
    return num;
  }
}

// ------------------------------------------------------------ canonicalize

function canonicalize_value(value) {
  return utf8_encode_string(canonicalize_to_string(value));
}

function canonicalize_to_string(value) {
  if (value === null) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (typeof value === 'number') return canonical_number(value);
  if (typeof value === 'string') return canonical_string(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize_to_string).join(',') + ']';
  if (value instanceof Map) {
    const keys = [...value.keys()].sort(compare_utf16);
    const seen = new Set();
    for (const k of keys) {
      if (seen.has(k)) throw new TypeError('canonicalizeValue: duplicate key in Map (invariant violation)');
      seen.add(k);
    }
    return '{' + keys.map((k) => canonical_string(k) + ':' + canonicalize_to_string(value.get(k))).join(',') + '}';
  }
  throw new TypeError(`canonicalizeValue: value is not in the admitted domain (got ${type_to_label(value)})`);
}

function type_to_label(v) {
  if (v === undefined) return 'undefined';
  if (typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Map)) return 'plain object (use Map for objects)';
  return typeof v;
}

// RFC 8785 §3.2.3: object keys are ordered by comparing UTF-16 code units.
function compare_utf16(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function canonical_number(n) {
  if (!Number.isFinite(n)) throw new RangeError('canonicalizeValue: non-finite number is forbidden');
  if (Object.is(n, -0)) return '0'; // RFC 8785 §3.2.2.3: -0 canonicalizes as 0.
  if (Number.isInteger(n) && Number.isSafeInteger(n)) return n.toString(10);
  return String(n); // ECMA-262 Number::toString — the algorithm RFC 8785 itself specifies.
}

function canonical_string(str) {
  if (typeof str !== 'string') throw new TypeError('canonicalString: expected a string');
  if (has_lone_surrogate(str)) throw new RangeError('canonicalString: unpaired surrogate is forbidden');
  let out = '"';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const ch = str[i];
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (code === 0x08) out += '\\b';
    else if (code === 0x0c) out += '\\f';
    else if (code === 0x0a) out += '\\n';
    else if (code === 0x0d) out += '\\r';
    else if (code === 0x09) out += '\\t';
    else if (code < 0x20) out += '\\u' + code.toString(16).padStart(4, '0');
    else out += ch;
  }
  return out + '"';
}

function utf8_encode_string(str) {
  return new TextEncoder().encode(str);
}

// Convenience: parse text straight to canonical bytes in one call.
function canonicalize_text(text) {
  return canonicalize_value(strict_parse_json(text));
}

// Application objects are admitted explicitly; never round-trip through
// JSON.stringify, which would silently discard unsupported values.
function canonicalize_object(object) {
  const active=new Set();
  function admit(v,depth){
    if(depth>default_max_depth)throw new RangeError('Canonical JSON depth limit');
    if(v===null||typeof v==='string'||typeof v==='number'||typeof v==='boolean')return v;
    if(typeof v!=='object'||v===null)throw new TypeError('Canonical JSON unsupported value');
    if(active.has(v))throw new TypeError('Canonical JSON cycle');active.add(v);
    try{
      if(Array.isArray(v)){for(let i=0;i<v.length;i++)if(!(i in v))throw new TypeError('Canonical JSON sparse array');return v.map(x=>admit(x,depth+1));}
      if(v instanceof Map)return new Map(Array.from(v,([k,x])=>[k,admit(x,depth+1)]));
      if(Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)throw new TypeError('Canonical JSON non-JSON object');
      return new Map(Object.keys(v).map(k=>[k,admit(v[k],depth+1)]));
    }finally{active.delete(v);}
  }
  return canonicalize_value(admit(object,0));
}

function parse_json(text, options){
  function ordinary(v){if(v instanceof Map)return Object.fromEntries(Array.from(v,([k,x])=>[k,ordinary(x)]));if(Array.isArray(v))return v.map(ordinary);return v;}
  return ordinary(strict_parse_json(text, options));
}

return {canonicalize_object,canonicalize_text,parse_json};})();
pb_core["src/encoding/base64url.mjs"]=(()=>{
// Base64url (RFC 4648 §5), unpadded — the form used in JWS/JWK-style
// identifiers throughout this project. Rejects standard-alphabet
// characters ('+', '/') and any '=' padding, since accepting both
// alphabets for the same value would again make the encoding non-unique.

const b64url_re = /^[A-Za-z0-9_-]*$/;

function bytes_to_base64url(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytesToBase64url: expected Uint8Array');
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',out=[];let value=0,bits=0;
  for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=6){bits-=6;out.push(alphabet[(value>>>bits)&63]);}}
  if(bits)out.push(alphabet[(value<<(6-bits))&63]);return out.join('');
}

function base64url_to_bytes(str) {
  if (typeof str !== 'string') throw new TypeError('base64urlToBytes: expected a string');
  if (!b64url_re.test(str)) throw new RangeError('base64urlToBytes: invalid base64url alphabet or padding present');
  if(str.length%4===1)throw new RangeError('base64urlToBytes: invalid length');
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',decoded=[];let value=0,bits=0;
  for(const char of str){value=(value<<6)|alphabet.indexOf(char);bits+=6;if(bits>=8){bits-=8;decoded.push((value>>>bits)&255);}}
  if(bits&&(value&((1<<bits)-1)))throw new RangeError('base64urlToBytes: nonzero padding bits');
  if (bytes_to_base64url(new Uint8Array(decoded)) !== str) {
    throw new RangeError('base64urlToBytes: non-canonical encoding');
  }
  return new Uint8Array(decoded);
}

return {bytes_to_base64url,base64url_to_bytes};})();
pb_core["crypto/aibom.mjs"]=(()=>{
// PB-AI-BOM-1 generator, conforming to the schema already in use on Drive
// (formal_agent_aibom.json, Drive id 1QuygdAWuQ7QMGcZRbJAqpdrVVvaryNJK):
//
//   { schema, artifact, risk_tier, generated_at, ancestry, model_cards,
//     custody_chain, attestation_record, kappa, compliance_vector, theta,
//     gate_norm,
//     bom_seal: { digest_alg: "SHA3-384", digest_b64u,
//                 sig_alg: "Ed25519", pub_b64u, signature_b64u } }
//
// SHA3-384 comes from the from-scratch keccak.mjs in this directory, which is
// why this is JS and not PowerShell: .NET reports SHA3_384.IsSupported = false
// on Windows 10 (no CNG SHA3 provider), while keccak.mjs provides it directly.
//
// Ed25519 signing and verification use the shared scratch implementation.

const {sign : ed_sign,verify : ed_verify,key_pair_from_seed} = pb_core["crypto/ed25519.mjs"];
const {canonicalize_object} = pb_core["src/canonical/canonical-json.mjs"];
const {bytes_to_base64url : b64u,base64url_to_bytes} = pb_core["src/encoding/base64url.mjs"];
const { sha3_384 } = pb_core["crypto/keccak.mjs"];
const { hmac_sha256 } = pb_core["crypto/hmac.mjs"];
const { x25519_keygen, x25519_shared } = pb_core["crypto/x25519.mjs"];

function canonical(value) {return new TextDecoder().decode(canonicalize_object(value));}
function seed_from_private(key) {
 let bytes;if(key instanceof Uint8Array)bytes=key;
 else if(typeof key==='string'){const text=key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');bytes=Uint8Array.from(atob(text),c=>c.charCodeAt(0));}
 else if(key?.export)bytes=new Uint8Array(key.export({format:'der',type:'pkcs8'}));
 else throw new Error('Raw Ed25519 seed or PKCS8 private key required');
 if(bytes.length===32)return bytes;
 const prefix=Uint8Array.from([0x30,0x2e,2,1,0,0x30,5,6,3,0x2b,0x65,0x70,4,0x22,4,0x20]);
 if(bytes.length!==48||!prefix.every((v,i)=>bytes[i]===v))throw new Error('Ed25519 PKCS8 format');return bytes.slice(16);
}

// ---------------------------------------------------------------------------
// gate_norm = ||theta - c||_+ : Euclidean norm of the positive part of the
// deficit, computed EXACTLY.  Every finite double is a dyadic rational, so the
// deficits, their squares and their sum are held as BigInt multiples of
// 2^-1074 and 2^-2148; the square root is an integer square root with a sticky
// bit, rounded once to the nearest double (ties to even).  Builder and verifier
// run the same integer arithmetic, so the declared value must match BIT FOR BIT;
// no floating tolerance is involved.  (Changed 2026-10-20: the previous module
// computed ||theta|| and ignored compliance_vector, which disagreed with the
// copy embedded in proofbundle.html and with the specification.)
// ---------------------------------------------------------------------------
const f64 = new DataView(new ArrayBuffer(8));
function dyadic(x) {                       // x = n * 2^-1074 exactly; returns BigInt n
  if (!Number.isFinite(x)) throw new Error('gate_norm input must be finite');
  f64.setFloat64(0, Math.abs(x));
  const hi = f64.getUint32(0), lo = f64.getUint32(4);
  const exp = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let n;
  if (exp === 0) n = mant;                  // subnormal: mant * 2^-1074
  else n = (mant | (1n << 52n)) << BigInt(exp - 1);   // (mant+2^52) * 2^(exp-1075) = .. * 2^-1074
  return x < 0 ? -n : n;
}
function bit_length(n) { return n === 0n ? 0 : n.toString(2).length; }
function isqrt(n) {
  if (n < 2n) return n;
  let x = 1n << BigInt((bit_length(n) + 1) >> 1);
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; }
}
function pow2(k) {                          // exact 2^k as a double, -1074 <= k <= 1023
  if (k >= -1022) { f64.setUint32(0, ((k + 1023) << 20) >>> 0); f64.setUint32(4, 0); return f64.getFloat64(0); }
  return Number.MIN_VALUE * 2 ** (k + 1074);
}
function gate_norm(theta, compliance_vector) {
  if (!Array.isArray(theta) || !Array.isArray(compliance_vector) || theta.length !== compliance_vector.length)
    throw new Error('theta and compliance_vector must be arrays of equal length');
  let s = 0n;                               // sum of squared deficits, units of 2^-2148
  for (let i = 0; i < theta.length; i++) {
    const d = dyadic(theta[i]) - dyadic(compliance_vector[i]);
    if (d > 0n) s += d * d;
  }
  if (s === 0n) return 0;
  const t = Math.max(0, 60 - (bit_length(s) >> 1)) + 2;   // >= 60 significant bits of the root
  const n = s << BigInt(2 * t);
  const q = isqrt(n);                       // floor(sqrt(S) * 2^t)
  const sticky = q * q !== n;
  const l = bit_length(q);
  // round once, on the grid the result lives on: 53 significant bits for a normal result,
  // units of 2^-1074 for a subnormal one (review 2026-10-20 found double rounding here)
  const shift = (l - 1 - t - 1074 < -1022) ? t : l - 53;
  let m = q >> BigInt(shift);
  const rem = q & ((1n << BigInt(shift)) - 1n), half = 1n << BigInt(shift - 1);
  if (rem > half || (rem === half && (sticky || (m & 1n) === 1n))) m += 1n;
  // value = m * 2^(shift - t - 1074); split the scaling so every factor is exact
  let e = shift - t - 1074, v = Number(m);
  if (e === -1074) return v * Number.MIN_VALUE;   // subnormal grid: m < 2^53, product exact
  while (e < -1022) { v *= pow2(-1022); e += 1022; }
  while (e > 1023) { v *= pow2(1023); e -= 1023; }
  return v * pow2(e);
}

// ---------------------------------------------------------------------------
// PB-AI-BOM-1 (unchanged schema; gate_norm now ||theta - c||_+ exactly)
// ---------------------------------------------------------------------------
function build_aibom({
  artifact,
  risk_tier = 'high',
  generated_at,
  ancestry = [],
  model_cards = [],
  custody_chain = 'chi(v) — see lineage ledger',
  attestation_record = 'alpha(v)',
  kappa = 1,
  compliance_vector = new Array(10).fill(0),
  theta = new Array(10).fill(1),
  private_key_pem,
  public_key_raw,
  signer,          // optional: (digest_bytes) => Uint8Array signature
}) {
  if (!artifact) throw new Error('artifact URN is required');
  if (!generated_at) throw new Error('generatedAt must be supplied, not invented');
  if (theta.length !== compliance_vector.length) {
    throw new Error('theta and compliance_vector must have equal length');
  }

  const body = {
    schema: 'PB-AI-BOM-1',
    artifact,
    risk_tier: risk_tier,
    generated_at: generated_at,
    ancestry,
    model_cards: model_cards,
    custody_chain: custody_chain,
    attestation_record: attestation_record,
    kappa,
    compliance_vector: compliance_vector,
    theta,
    gate_norm: gate_norm(theta, compliance_vector),
  };

  // Digest with the from-scratch SHA3-384, not a platform primitive.
  const digest = sha3_384(canonical(body));

  const record = {
    ...body,
    bom_seal: {
      digest_alg: 'SHA3-384',
      digest_b64u: b64u(digest),
      sig_alg: 'Ed25519',
      pub_b64u: public_key_raw ? b64u(public_key_raw) : null,
      signature_b64u: signer
        ? b64u(signer(digest))
        : (private_key_pem ? b64u(ed_sign(digest,seed_from_private(private_key_pem))) : null),
    },
  };
  return record;
}

// ---------------------------------------------------------------------------
// PB-AI-BOM-2: the record cannot be a bearer instrument.
//   evidence   nonempty list of {id, sha256} items the gate consumed; with no
//              evidence (E = 0) the builder refuses to seal.
//   audience   {verifier, purpose}: the one party and use the record is for.
//   not_after  ISO time after which the record is void; a new measurement is
//              needed, not a re-presentation of the old one.
//   seal       'DV-X25519-HMAC-SHA256' (designated verifier, default): a MAC
//              under a key only the signer and the named verifier can derive.
//              The verifier could have produced the same tag, so the record
//              proves nothing to anyone else (Jakobsson-Sako-Impagliazzo 1996).
//              'Ed25519' remains available for transferable use and is marked
//              transferable in the seal.
// ---------------------------------------------------------------------------
const dv_label = new TextEncoder().encode('PB-AI-BOM-2 designated verifier v1');
function dv_key(own_private, other_public) {
  const z = x25519_shared(own_private, other_public);
  let acc = 0; for (const b of z) acc |= b;
  if (acc === 0) throw new Error('X25519 shared secret is all zero (low-order public key)');
  return hmac_sha256(z, dv_label);
}
// RFC 3339 timestamp with an explicit offset; anything else is refused (review 2026-10-20)
const rfc3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/;
/** a record timestamp: RFC 3339 with an offset, every field in range, nothing else */
function record_time(x) {
  if (typeof x !== 'string') return NaN;
  const m = rfc3339.exec(x); if (!m) return NaN;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  const dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > dim[mo - 1] || h > 23 || mi > 59 || se > 59) return NaN;
  if (m[9] !== undefined && (Number(m[9]) > 23 || Number(m[10]) > 59)) return NaN;
  return Date.parse(x);
}
/** the verification time: a record timestamp, or epoch milliseconds */
function now_time(x) {
  if (typeof x === 'number') return Number.isFinite(x) ? x : NaN;
  return record_time(x);
}
const hex64 = /^[0-9a-f]{64}$/;
function check_evidence(evidence) {
  const problems = [];
  if (!Array.isArray(evidence) || evidence.length === 0) problems.push('no evidence: the gate consumed nothing (E = 0)');
  else evidence.forEach((e, i) => {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id.trim()) problems.push(`evidence[${i}] needs a nonempty id`);
    if (!e || typeof e.sha256 !== 'string' || !hex64.test(e.sha256)) problems.push(`evidence[${i}] needs a lowercase hex sha256`);
  });
  if (Array.isArray(evidence) && new Set(evidence.map(e => e && e.id)).size !== evidence.length) problems.push('evidence ids must be unique');
  return problems;
}

function build_aibom2({
  artifact, risk_tier = 'high', generated_at, not_after, ancestry = [], model_cards = [],
  custody_chain = 'chi(v) — see lineage ledger', attestation_record = 'alpha(v)', kappa,
  compliance_vector, theta, evidence, audience,
  seal = 'DV-X25519-HMAC-SHA256',
  signer_x25519_private, verifier_x25519_public,      // for the designated-verifier seal
  public_key_raw, private_key_pem, signer,            // for the transferable Ed25519 seal
}) {
  if (!artifact) throw new Error('artifact URN is required');
  if (!generated_at) throw new Error('generatedAt must be supplied, not invented');
  if (!(record_time(not_after) > record_time(generated_at))) throw new Error('generatedAt and notAfter must be RFC 3339 times with an offset, notAfter later');
  if (!audience || typeof audience.verifier !== 'string' || !audience.verifier || typeof audience.purpose !== 'string' || !audience.purpose)
    throw new Error('audience {verifier, purpose} is required');
  const ev = check_evidence(evidence);
  if (ev.length) throw new Error('refusing to seal: ' + ev.join('; '));
  if (typeof kappa !== 'number' || !Number.isFinite(kappa)) throw new Error('kappa must be supplied');
  const body = {
    schema: 'PB-AI-BOM-2', artifact, risk_tier: risk_tier, generated_at: generated_at, not_after: not_after,
    audience: { verifier: audience.verifier, purpose: audience.purpose },
    evidence: evidence.map(e => ({ id: e.id, sha256: e.sha256 })),
    ancestry, model_cards: model_cards, custody_chain: custody_chain, attestation_record: attestation_record,
    kappa, compliance_vector: compliance_vector, theta, gate_norm: gate_norm(theta, compliance_vector),
  };
  const digest = sha3_384(canonical(body));
  let bom_seal;
  if (seal === 'DV-X25519-HMAC-SHA256') {
    if (!signer_x25519_private || !verifier_x25519_public) throw new Error('designated-verifier seal needs signer X25519 private key and verifier X25519 public key');
    const signer_pub = x25519_keygen(signer_x25519_private).public_key;
    bom_seal = { digest_alg: 'SHA3-384', digest_b64u: b64u(digest), sig_alg: 'DV-X25519-HMAC-SHA256', transferable: false,
      signer_x25519_b64u: b64u(signer_pub), verifier_x25519_b64u: b64u(verifier_x25519_public),
      tag_b64u: b64u(hmac_sha256(dv_key(signer_x25519_private, verifier_x25519_public), digest)) };
  } else if (seal === 'Ed25519') {
    bom_seal = { digest_alg: 'SHA3-384', digest_b64u: b64u(digest), sig_alg: 'Ed25519', transferable: true,
      pub_b64u: public_key_raw ? b64u(public_key_raw) : null,
      signature_b64u: signer ? b64u(signer(digest)) : (private_key_pem ? b64u(ed_sign(digest, seed_from_private(private_key_pem))) : null) };
  } else throw new Error('unsupported seal ' + seal);
  return { ...body, bom_seal };
}

function ct_equal(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0;
}

/** Recompute the digest and check the seal. Returns what FAILED, not a
 *  boolean — an empty array means nothing was refuted, which is not the same
 *  as the record being genuine.
 *  PB-AI-BOM-1 keeps its original behaviour: the Ed25519 key in the record is trusted
 *  unless opts.signer_ed25519_public is supplied, so a v1 record proves integrity, not origin.
 *  For PB-AI-BOM-2, opts = {verifier, now, verifier_x25519_private, signer_x25519_public, evidence}: the record is
 *  checked as presented TO `verifier` AT time `now`; it fails for anyone else,
 *  after not_after, and without evidence. */
function verify_aibom(record, opts = {}) {
  const problems = [];
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['AI-BOM must be an object'];
  const { bom_seal, ...body } = record;
  if (!bom_seal || typeof bom_seal !== 'object' || Array.isArray(bom_seal)) return ['no valid bom_seal present'];
  const v2 = body.schema === 'PB-AI-BOM-2';
  if (body.schema !== 'PB-AI-BOM-1' && !v2) problems.push('unsupported AI-BOM schema');
  for (const field of ['artifact','risk_tier','generated_at','custody_chain','attestation_record']) {
    if (typeof body[field] !== 'string' || !body[field].trim()) problems.push(field+' must be a nonempty string');
  }
  if (typeof body.generated_at === 'string' && !Number.isFinite(Date.parse(body.generated_at))) problems.push('generated_at is not a parseable timestamp');
  if (!Array.isArray(body.ancestry) || !Array.isArray(body.model_cards)) problems.push('ancestry and model_cards must be arrays');
  const numeric_vector = value => Array.isArray(value) && value.every(x => typeof x === 'number' && Number.isFinite(x));
  const vectors_valid = numeric_vector(body.theta) && numeric_vector(body.compliance_vector);
  if (!vectors_valid) problems.push('theta and compliance_vector must contain finite numbers');
  else if (body.theta.length !== body.compliance_vector.length) problems.push('theta and compliance_vector dimensions differ');
  if (typeof body.kappa !== 'number' || !Number.isFinite(body.kappa)) problems.push('kappa must be finite');
  if (typeof body.gate_norm !== 'number' || !Number.isFinite(body.gate_norm)) problems.push('gate_norm must be finite');

  if (v2) {
    problems.push(...check_evidence(body.evidence));
    const aud = body.audience;
    if (!aud || typeof aud.verifier !== 'string' || typeof aud.purpose !== 'string') problems.push('audience {verifier, purpose} missing');
    else if (typeof opts.verifier !== 'string' || !opts.verifier) problems.push('verifier identity not supplied: a PB-AI-BOM-2 record is only checkable by its named verifier');
    else if (opts.verifier !== aud.verifier) problems.push(`record is bound to verifier ${aud.verifier}, presented to ${opts.verifier}`);
    const na = record_time(body.not_after), ga = record_time(body.generated_at), now = now_time(opts.now);
    if (!Number.isFinite(na) || !Number.isFinite(ga)) problems.push('generated_at and not_after must be RFC 3339 times with an offset');
    else if (!Number.isFinite(now)) problems.push('verification time not supplied (opts.now: RFC 3339 string or epoch ms)');
    else if (now > na) problems.push(`expired at ${body.not_after}; a new measurement is required`);
    else if (now < ga) problems.push(`generated_at ${body.generated_at} is after the verification time`);
    // the verifier must hold its own copy of what the gate consumed; the record cannot vouch for it
    if (!opts.evidence || typeof opts.evidence !== 'object' || Array.isArray(opts.evidence)) problems.push('verifier evidence map not supplied (opts.evidence: {id: sha256})');
    else if (Array.isArray(body.evidence)) {
      for (const e of body.evidence) {
        if (!e || !Object.hasOwn(opts.evidence, e.id) || opts.evidence[e.id] !== e.sha256) problems.push(`evidence ${e && e.id} does not match the verifier's copy`);
      }
      const listed = new Set(body.evidence.map(e => e && e.id));
      for (const id of Object.keys(opts.evidence)) if (!listed.has(id)) problems.push(`evidence ${id} expected by the verifier is missing from the record`);
    }
  }

  if (bom_seal.digest_alg !== 'SHA3-384') {
    problems.push(`digest_alg is ${bom_seal.digest_alg}, expected SHA3-384`);
  }
  let body_bytes;
  try { body_bytes = canonical(body); } catch { return [...problems, 'AI-BOM body is outside the canonical JSON domain']; }
  const digest = sha3_384(body_bytes);
  const recomputed = b64u(digest);
  if (recomputed !== bom_seal.digest_b64u) {
    problems.push(`digest does not recompute: ${recomputed} != ${bom_seal.digest_b64u}`);
  }
  if (vectors_valid && body.theta.length === body.compliance_vector.length && typeof body.gate_norm === 'number' && Number.isFinite(body.gate_norm)) {
    const gn = gate_norm(body.theta, body.compliance_vector);
    if (!Object.is(gn, body.gate_norm)) {
      problems.push(`gate_norm ${body.gate_norm} != ||theta-c||_+ ${gn} (exact, bit for bit)`);
    }
  }
  try {
    if (bom_seal.sig_alg === 'Ed25519') {
      if (v2 && bom_seal.transferable !== true) problems.push('Ed25519 seal on PB-AI-BOM-2 must declare transferable: true');
      if (v2 && !opts.signer_ed25519_public) problems.push('expected signer key not supplied (opts.signerEd25519Public)');
      else if (opts.signer_ed25519_public && b64u(opts.signer_ed25519_public) !== bom_seal.pub_b64u) problems.push('signed by a different key than expected');
      if(!bom_seal.pub_b64u||!bom_seal.signature_b64u)problems.push('missing public key or signature');
      else if(!ed_verify(base64url_to_bytes(bom_seal.signature_b64u),digest,base64url_to_bytes(bom_seal.pub_b64u)))problems.push('signature verification failed');
    } else if (bom_seal.sig_alg === 'DV-X25519-HMAC-SHA256' && v2) {
      if (!opts.verifier_x25519_private) problems.push('designated-verifier seal: verifier private key required');
      else if (!opts.signer_x25519_public) problems.push('designated-verifier seal: expected signer key not supplied (opts.signerX25519Public)');
      else if (b64u(opts.signer_x25519_public) !== bom_seal.signer_x25519_b64u) problems.push('designated-verifier seal is from a different signer key');
      else {
        const mine = b64u(x25519_keygen(opts.verifier_x25519_private).public_key);
        if (mine !== bom_seal.verifier_x25519_b64u) problems.push('designated-verifier seal is addressed to a different key');
        let key = null;
        try { key = dv_key(opts.verifier_x25519_private, base64url_to_bytes(bom_seal.signer_x25519_b64u)); }
        catch { problems.push('designated-verifier seal uses a low-order X25519 key'); }
        const tag = key ? hmac_sha256(key, digest) : new Uint8Array(32);
        if (key && !ct_equal(tag, base64url_to_bytes(bom_seal.tag_b64u))) problems.push('designated-verifier tag does not verify');
      }
    } else problems.push('unsupported signature algorithm');
  }catch{problems.push('malformed key, signature or tag');}
  return problems;
}

/** What any third party can learn from a designated-verifier record: nothing
 *  about authenticity.  The named verifier can forge an identical tag, shown here. */
function forge_as_verifier(record, verifier_x25519_private) {
  const { bom_seal, ...body } = record;
  const digest = sha3_384(canonical(body));
  const tag = hmac_sha256(dv_key(verifier_x25519_private, base64url_to_bytes(bom_seal.signer_x25519_b64u)), digest);
  return { ...record, bom_seal: { ...bom_seal, digest_b64u: b64u(digest), tag_b64u: b64u(tag) } };
}

return {build_aibom,build_aibom2,verify_aibom,canonical,gate_norm,forge_as_verifier};})();
pb_core["crypto/compliance-cert.mjs"]=(()=>{
/* Verifier for a strict, source-bound PB-COMPLIANCE-CERT-1 profile.
 * A valid signature and calculation authenticate an issuer's evaluation;
 * they do not establish issuer authority, measurement truth, or legal compliance.
 * There is intentionally no production certificate issuer in this module.
 */
const {sha256} = pb_core["crypto/sha256.mjs"];
const {sha3_384} = pb_core["crypto/keccak.mjs"];
const {verify : ed_verify} = pb_core["crypto/ed25519.mjs"];
const {canonicalize_object,parse_json} = pb_core["src/canonical/canonical-json.mjs"];
const {base64url_to_bytes,bytes_to_base64url} = pb_core["src/encoding/base64url.mjs"];

const hex64=/^[0-9a-f]{64}$/;
const id_pattern=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const max_source_bytes=8*1024*1024;
const enc=new TextEncoder();
const dec=new TextDecoder('utf-8',{fatal:true});
const canonical=value=>dec.decode(canonicalize_object(value));
const hex=value=>Array.from(value,byte=>byte.toString(16).padStart(2,'0')).join('');

function object(value,label){if(!value||typeof value!=='object'||Array.isArray(value))throw Error(label+' must be an object');return value;}
function keys(value,required,label){object(value,label);const actual=Object.keys(value).sort(),wanted=[...required].sort();if(actual.length!==wanted.length||actual.some((x,i)=>x!==wanted[i]))throw Error(label+' has missing or unsupported fields');}
function id(value,label){if(typeof value!=='string'||!id_pattern.test(value))throw Error(label+' is invalid');return value;}
function score(value,label){if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)throw Error(label+' must be a finite number in [0,1]');return value;}
function raw(value,label){if(!(value instanceof Uint8Array)||value.length===0||value.length>max_source_bytes)throw Error(label+' exact bytes are missing or exceed the limit');return value;}
function exact_json(bytes,label){const text=dec.decode(raw(bytes,label)),item=parse_json(text);if(text!==canonical(item))throw Error(label+' bytes are not canonical JSON');return item;}
function source_hash(value,label){if(typeof value!=='string'||!hex64.test(value))throw Error(label+' is not a SHA-256 hex digest');return value;}
function decode_base64url(value,length,label){if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))throw Error(label+' is not base64url');const bytes=base64url_to_bytes(value);if(bytes.length!==length||bytes_to_base64url(bytes)!==value)throw Error(label+' has invalid length or noncanonical encoding');return bytes;}

function evaluate(criteria,suite){
 keys(criteria,['schema','profile','requirements','minimum_compliance_score'],'Criteria source');
 if(criteria.schema!=='PB-COMPLIANCE-CRITERIA-1')throw Error('Unsupported criteria schema');
 id(criteria.profile,'Criteria profile');score(criteria.minimum_compliance_score,'Criteria minimum compliance score');
 if(!Array.isArray(criteria.requirements)||criteria.requirements.length<1||criteria.requirements.length>128)throw Error('Criteria requirements must contain 1..128 entries');
 const seen=new Set();for(const requirement of criteria.requirements){keys(requirement,['id','threshold'],'Criteria requirement');id(requirement.id,'Requirement id');score(requirement.threshold,'Requirement threshold');if(seen.has(requirement.id))throw Error('Duplicate criteria requirement');seen.add(requirement.id);}
 keys(suite,['schema','subject_sha256','criteria_sha256','measurements','delta_l','drift'],'Suite source');
 if(suite.schema!=='PB-COMPLIANCE-SUITE-RESULT-1')throw Error('Unsupported suite schema');
 source_hash(suite.subject_sha256,'Suite subject SHA-256');source_hash(suite.criteria_sha256,'Suite criteria SHA-256');
 score(suite.delta_l,'Suite delta_l');score(suite.drift,'Suite drift');
 if(!Array.isArray(suite.measurements)||suite.measurements.length!==criteria.requirements.length)throw Error('Suite measurement count differs from criteria');
 const measured=new Map();for(const measurement of suite.measurements){keys(measurement,['id','score'],'Suite measurement');id(measurement.id,'Measurement id');score(measurement.score,'Measurement score');if(measured.has(measurement.id)||!seen.has(measurement.id))throw Error('Suite has duplicate or unknown measurement id');measured.set(measurement.id,measurement.score);}
 const compliance_vector=criteria.requirements.map(r=>measured.get(r.id));
 if(compliance_vector.some(x=>x===undefined))throw Error('Suite is missing a criteria measurement');
 const threshold_vector=criteria.requirements.map(r=>r.threshold);
 const gate_norm=Math.sqrt(threshold_vector.reduce((sum,threshold,i)=>sum+Math.max(0,threshold-compliance_vector[i])**2,0));
 const gate_pass=gate_norm===0;
 const compliance_score=suite.delta_l-gate_norm-suite.drift;
 return {compliance_vector,threshold_vector,gate_norm,gate_pass,compliance_score,result:gate_pass&&compliance_score>criteria.minimum_compliance_score?'THRESHOLD_MET':'THRESHOLD_NOT_MET'};
}

/** Caller must supply exact source bytes and an issuer key pin from outside the certificate.
 * The result never calls a local declaration independent certification. */
function verify_compliance_certificate(record,{issuer_pin,subject_bytes,criteria_bytes,suite_bytes}={}){
 const report={schema:'ProofBundleComplianceCertificateVerification/v1',cryptographic_and_arithmetic_binding_verified:false,independent_certification_established:false,failures:[],scope:'Issuer-key binding, exact subject/criteria/suite bytes, SHA3-384/Ed25519 seal, and stated threshold arithmetic only. Issuer authority, measurement truth, trusted issuance time, applicable law, and independent certification require separate external evidence.'};
 try{
  keys(record,['schema','binding_profile','issuer','subject','criteria','suite','profile','issued_at','evaluation','certification_seal'],'Certificate');
  if(record.schema!=='PB-COMPLIANCE-CERT-1'||record.binding_profile!=='PB-COMPLIANCE-SOURCE-BOUND-1')throw Error('Unsupported certificate schema or binding profile; legacy self-declaration cannot be upgraded');
  keys(record.issuer,['id','public_key_raw_b64u'],'Certificate issuer');
  keys(issuer_pin,['issuer_id','public_key_raw_b64u'],'Independent issuer pin input');
  id(record.issuer.id,'Certificate issuer id');
  if(record.issuer.id!==issuer_pin.issuer_id||record.issuer.public_key_raw_b64u!==issuer_pin.public_key_raw_b64u)throw Error('Certificate issuer differs from independently supplied key pin');
  const pub=decode_base64url(issuer_pin.public_key_raw_b64u,32,'Issuer public key');
  keys(record.subject,['sha256'],'Certificate subject');keys(record.criteria,['sha256'],'Certificate criteria');keys(record.suite,['sha256'],'Certificate suite');
  const subject_digest=source_hash(record.subject.sha256,'Certificate subject SHA-256'),criteria_digest=source_hash(record.criteria.sha256,'Certificate criteria SHA-256'),suite_digest=source_hash(record.suite.sha256,'Certificate suite SHA-256');
  if(hex(sha256(raw(subject_bytes,'Subject source')))!==subject_digest)throw Error('Exact subject source SHA-256 differs from certificate');
  const criteria=exact_json(criteria_bytes,'Criteria source'),suite=exact_json(suite_bytes,'Suite source');
  if(hex(sha256(criteria_bytes))!==criteria_digest)throw Error('Exact criteria source SHA-256 differs from certificate');
  if(hex(sha256(suite_bytes))!==suite_digest)throw Error('Exact suite source SHA-256 differs from certificate');
  if(suite.subject_sha256!==subject_digest||suite.criteria_sha256!==criteria_digest)throw Error('Suite source is not bound to the supplied subject and criteria');
  if(record.profile!==criteria.profile)throw Error('Certificate profile differs from exact criteria source');
  if(typeof record.issued_at!=='string'||!Number.isFinite(Date.parse(record.issued_at))||new Date(record.issued_at).toISOString()!==record.issued_at)throw Error('Certificate issued_at is not canonical ISO time');
  const calculated=evaluate(criteria,suite);
  keys(record.evaluation,Object.keys(calculated),'Certificate evaluation');
  if(canonical(record.evaluation)!==canonical(calculated))throw Error('Certificate evaluation differs from recomputed criteria and suite arithmetic');
  keys(record.certification_seal,['digest_alg','digest_b64u','sig_alg','signature_b64u'],'Certificate seal');
  if(record.certification_seal.digest_alg!=='SHA3-384'||record.certification_seal.sig_alg!=='Ed25519')throw Error('Unsupported certificate seal algorithms');
  const {certification_seal,...signed}=record,digest=sha3_384(enc.encode(canonical(signed)));
  if(bytes_to_base64url(digest)!==record.certification_seal.digest_b64u)throw Error('Certificate SHA3-384 digest differs from exact signed body');
  const signature=decode_base64url(record.certification_seal.signature_b64u,64,'Certificate signature');
  if(!ed_verify(signature,digest,pub))throw Error('Certificate signature does not verify under the supplied issuer key pin');
  report.cryptographic_and_arithmetic_binding_verified=true;report.source_bindings={subject_sha256:subject_digest,criteria_sha256:criteria_digest,suite_sha256:suite_digest};report.recomputed_evaluation=calculated;
 }catch(error){report.failures.push(error.message);}
 return report;
}

return {verify_compliance_certificate};})();
window.pb_core=pb_core;


function b64u_encode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}
function b64u_decode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
async function sha256(data) {
  if (!(data instanceof Uint8Array)) data = new TextEncoder().encode(data);
  return pbsha256.sha256(data);
}
function native_random(length) {
 const out=new Uint8Array(length);if(!globalThis.crypto?.getRandomValues)throw new Error('OS entropy is unavailable');
 for(let at=0;at<length;at+=65536)crypto.getRandomValues(out.subarray(at,Math.min(at+65536,length)));return out;
}
function parse_native_json(text){return pb_core['src/canonical/canonical-json.mjs'].parse_json(text);}
function canonical_json(object) {
 return new TextDecoder().decode(pb_core['src/canonical/canonical-json.mjs'].canonicalize_object(object));
}
async function ed25519_generate() {
 const seed = native_random(32), kp = pb_core['crypto/ed25519.mjs'].key_pair_from_seed(seed);
 return {seed, pub_raw:kp.public_key, private_key:seed, public_key:kp.public_key};
}
async function ed25519_verify(message, signature, public_key) {
 return pb_core['crypto/ed25519.mjs'].verify(signature, message, public_key);
}
const _ed_fallback = { active: false, checked: false, reason: '' };
function is_ed25519_degraded() { return _ed_fallback.active; }
function ed25519_degradation_reason() { return _ed_fallback.reason; }
function make_id() {
  return b64u_encode(crypto.getRandomValues(new Uint8Array(32)));
}
const pb_spec_ver = '1.0.0';
function utf8(s) { return new TextEncoder().encode(s); }
function hex_of(u8) { return Array.from(u8).map(b => b.toString(16).padStart(2, '0')).join(''); }
const pb_digests = [
  { id:'SHA-256',  bits:256, family:'SHA-2', engine:'proofbundle', status:'stable' },
  { id:'SHA-384',  bits:384, family:'SHA-2', engine:'proofbundle', status:'stable' },
  { id:'SHA-512',  bits:512, family:'SHA-2', engine:'proofbundle', status:'stable' },
  { id:'SHA3-256', bits:256, family:'SHA-3', engine:'proofbundle', status:'stable' },
  { id:'SHA3-384', bits:384, family:'SHA-3', engine:'proofbundle', status:'stable' },
  { id:'SHA3-512', bits:512, family:'SHA-3', engine:'proofbundle', status:'stable' },
  { id:'BLAKE2b',  bits:512, family:'BLAKE', engine:'proofbundle',     status:'stable' },
  { id:'BLAKE2s',  bits:256, family:'BLAKE', engine:'proofbundle',     status:'stable' },
  { id:'BLAKE3',   bits:256, family:'BLAKE', engine:'proofbundle',     status:'stable' },
  { id:'SHA-224',     bits:224, family:'SHA-2', engine:'proofbundle', status:'stable' },
  { id:'SHA-512/224', bits:224, family:'SHA-2', engine:'proofbundle', status:'stable' },
  { id:'SHA-512/256', bits:256, family:'SHA-2', engine:'proofbundle', status:'stable' },
  { id:'SHA3-224',    bits:224, family:'SHA-3', engine:'proofbundle', status:'stable' },
  { id:'SHAKE128',    bits:256, family:'SHA-3', engine:'proofbundle', status:'stable', note:'XOF, 256-bit output (FIPS 202)' },
  { id:'SHAKE256',    bits:512, family:'SHA-3', engine:'proofbundle', status:'stable', note:'XOF, 512-bit output (FIPS 202)' },
];
function digest_info(id) { return pb_digests.find(d => d.id === id); }
async function digest_bytes(alg_id,data) {
 const bytes=data instanceof Uint8Array?data:utf8(String(data));
 const table={
  'SHA-256':pb_core['crypto/sha256.mjs'].sha256,
  'SHA-384':pb_core['crypto/sha512.mjs'].sha384,'SHA-512':pb_core['crypto/sha512.mjs'].sha512,
  'SHA3-256':pb_core['crypto/keccak.mjs'].sha3_256,'SHA3-384':pb_core['crypto/keccak.mjs'].sha3_384,'SHA3-512':pb_core['crypto/keccak.mjs'].sha3_512,
  'BLAKE2b':pb_core['crypto/blake2.mjs'].blake2b,'BLAKE2s':pb_core['crypto/blake2.mjs'].blake2s,'BLAKE3':pb_core['crypto/blake3.mjs'].blake3,
  'SHA-224':pb_core['crypto/sha256.mjs'].sha224,'SHA-512/224':pb_core['crypto/sha512.mjs'].sha512_224,'SHA-512/256':pb_core['crypto/sha512.mjs'].sha512_256,
  'SHA3-224':pb_core['crypto/keccak.mjs'].sha3_224,'SHAKE128':(b)=>pb_core['crypto/keccak.mjs'].shake128(b,32),'SHAKE256':(b)=>pb_core['crypto/keccak.mjs'].shake256(b,64)};
 if(!table[alg_id])throw new Error('Unknown digest algorithm: '+alg_id);return table[alg_id](bytes);
}
async function leaf_hash_bytes(chunk_bytes, digest_alg) {
  const d = new Uint8Array(1 + chunk_bytes.length);
  d[0] = 0x00; d.set(chunk_bytes, 1);
  return digest_bytes(digest_alg, d);
}
async function _node_hash(a, b, digest_alg) {
  const d = new Uint8Array(1 + a.length + b.length);
  d[0] = 0x01; d.set(a, 1); d.set(b, 1 + a.length);
  return digest_bytes(digest_alg, d);
}
function _levels_from(leaf_hashes) { return [leaf_hashes.slice()]; }
async function merkle_levels(leaf_hashes, digest_alg) {
  const levels = _levels_from(leaf_hashes);
  while (levels[levels.length - 1].length > 1) {
    const cur = levels[levels.length - 1], next = [];
    for (let i = 0; i < cur.length; i += 2) {
      if (i + 1 < cur.length) next.push(await _node_hash(cur[i], cur[i+1], digest_alg));
      else next.push(cur[i]);            /* odd node promotes */
    }
    levels.push(next);
  }
  return levels;
}
async function root_from_leaf_hashes(leaf_hashes, digest_alg) {
  if (leaf_hashes.length === 0) return new Uint8Array((digest_info(digest_alg)||{bits:256}).bits / 8);
  const levels = await merkle_levels(leaf_hashes, digest_alg);
  return levels[levels.length - 1][0];
}
async function merkle_root_bytes_alg(chunks, digest_alg) {
  const lh = [];
  for (const c of chunks) lh.push(await leaf_hash_bytes(c, digest_alg));
  return root_from_leaf_hashes(lh, digest_alg);
}
async function proof_from_leaf_hashes(leaf_hashes, index, digest_alg) {
  const levels = await merkle_levels(leaf_hashes, digest_alg);
  const path = [];
  let i = index;
  for (let lv = 0; lv < levels.length - 1; lv++) {
    const sib = i ^ 1;
    if (sib < levels[lv].length)
      path.push({ s: (i % 2 === 1) ? 'L' : 'R', h: b64u_encode(levels[lv][sib]) });
    i = Math.floor(i / 2);
  }
  return { v: 1, alg: digest_alg, index, total: leaf_hashes.length,
           leaf_hash_b64u: b64u_encode(leaf_hashes[index]),
           path, root_b64u: b64u_encode(levels[levels.length - 1][0]) };
}
async function verify_leaf_proof(proof, chunk_bytes /* optional raw chunk */) {
  const alg = proof.alg || 'SHA-256';
  let h;
  if (chunk_bytes) {
    h = await leaf_hash_bytes(chunk_bytes, alg);
    if (b64u_encode(h) !== proof.leaf_hash_b64u)
      return { ok: false, why: 'chunk bytes do not hash to proof.leaf_hash_b64u' };
  } else h = b64u_decode(proof.leaf_hash_b64u);
  for (const p of proof.path) {
    const sib = b64u_decode(p.h);
    h = p.s === 'L' ? await _node_hash(sib, h, alg) : await _node_hash(h, sib, alg);
  }
  const got = b64u_encode(h);
  return { ok: got === proof.root_b64u, got, want: proof.root_b64u,
           why: got === proof.root_b64u ? 'audit path reproduces root' : 'recomputed root mismatch' };
}
async function merkle_root_alg(leaves, digest_alg) {
  const alg = digest_alg || 'SHA-256';
  const bits = (digest_info(alg) || { bits:256 }).bits;
  if (leaves.length === 0) return new Uint8Array(bits / 8);
  const hashes = await Promise.all(leaves.map(async l => {
    const enc = utf8(typeof l === 'string' ? l : JSON.stringify(l));
    const data = new Uint8Array(1 + enc.length); data[0] = 0x00; data.set(enc, 1);
    return digest_bytes(alg, data);
  }));
  let level = hashes;
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        const combined = new Uint8Array(1 + level[i].length + level[i+1].length);
        combined[0] = 0x01; combined.set(level[i], 1); combined.set(level[i+1], 1 + level[i].length);
        next.push(await digest_bytes(alg, combined));
      } else next.push(level[i]);
    }
    level = next;
  }
  return level[0];
}
const pb_sigs = [
  { id:'Ed25519',      type:'classical',    sec_bits:128, engine:'proofbundle', standard:'RFC 8032' },
  { id:'ECDSA-P256',   type:'classical',    sec_bits:128, engine:'proofbundle', curve:'P-256', hash:'SHA-256', standard:'FIPS 186-5' },
  { id:'ECDSA-P384',   type:'classical',    sec_bits:192, engine:'proofbundle', curve:'P-384', hash:'SHA-384', standard:'FIPS 186-5' },
  { id:'ECDSA-P521',   type:'classical',    sec_bits:256, engine:'proofbundle', curve:'P-521', hash:'SHA-512', standard:'FIPS 186-5' },
  { id:'RSA-PSS-2048', type:'classical',    sec_bits:112, engine:'proofbundle', modulus:2048, pss_hash:'SHA-256', standard:'RFC 8017 (PSS, SHA-256, MGF1-SHA-256, salt 32)' },
  { id:'RSA-PSS-3072', type:'classical',    sec_bits:128, engine:'proofbundle', modulus:3072, pss_hash:'SHA-384', standard:'RFC 8017 (PSS, SHA-384, MGF1-SHA-384, salt 48)' },
  { id:'RSA-PSS-4096', type:'classical',    sec_bits:140, engine:'proofbundle', modulus:4096, pss_hash:'SHA-512', standard:'RFC 8017 (PSS, SHA-512, MGF1-SHA-512, salt 64)' },
  { id:'Dilithium2',   type:'post-quantum', sec_bits:128, engine:'proofbundle', mldsa:'ML-DSA-44',       standard:'FIPS 204 (ML-DSA-44)' },
  { id:'ML-DSA-65',    type:'post-quantum', sec_bits:192, engine:'proofbundle', mldsa:'ML-DSA-65',       standard:'FIPS 204 (ML-DSA-65)' },
  { id:'ML-DSA-87',    type:'post-quantum', sec_bits:256, engine:'proofbundle', mldsa:'ML-DSA-87',       standard:'FIPS 204 (ML-DSA-87)' },
  // { id:'Falcon512',  engine:'noble',  ... } — REMOVED 2026-10-18. Falcon-512 was
  // dispatched to the bundled @noble/pq-crypto polyfill, which violates the
  // design rule "from scratch, no WebCrypto, no node, no external libs".
  // A from-scratch implementation is in progress; until it lands, Falcon-512
  // is not offered. See reports/native-repair-20261013/.
  // { id:'SPHINCS+-256', engine:'noble', ... } — REMOVED 2026-10-18 for the same
  // reason. SLH-DSA-SHA2-128f was dispatched to @noble/pq-crypto.
];
function sig_info(id) { return pb_sigs.find(s => s.id === id); }
async function sig_keygen(alg_id) {
 const info=sig_info(alg_id);if(!info)throw new Error('Unknown signature algorithm: '+alg_id);
 if(alg_id==='Ed25519'){const kp=await ed25519_generate();return {alg:alg_id,priv:b64u_encode(kp.seed),pub:b64u_encode(kp.pub_raw)};}
 if(info.curve){const length={'P-256':32,'P-384':48,'P-521':66}[info.curve];let kp,secret;
  do{secret=native_random(length);if(info.curve==='P-521')secret[0]&=1;try{kp=pb_core['crypto/ecdsa.mjs'].ecdsa_keygen(secret,info.curve);}catch{kp=null;}}while(!kp);
  return {alg:alg_id,priv:b64u_encode(pb_core['crypto/der.mjs'].wrap_ec_private(secret,info.curve)),pub:b64u_encode(kp.public_key)};}
 if(info.modulus){const kp=pb_core['crypto/rsa-pss.mjs'].rsa_keygen(info.modulus,native_random);return {alg:alg_id,priv:b64u_encode(kp.private_key),pub:b64u_encode(kp.public_key)};}
 if(info.mldsa){const kp=pb_core['crypto/mldsa.mjs'].mldsa_keygen(native_random(32),info.mldsa);return {alg:alg_id,priv:b64u_encode(kp.private_key),pub:b64u_encode(kp.public_key)};}
 throw new Error('Unimplemented signature: '+alg_id);
}
async function sig_sign(alg_id,message,priv_b64u) {
 const info=sig_info(alg_id),secret=b64u_decode(priv_b64u);if(!info)throw new Error('Unknown signature algorithm');
 if(alg_id==='Ed25519')return pb_core['crypto/ed25519.mjs'].sign(message,secret);
 if(info.curve)return pb_core['crypto/ecdsa.mjs'].ecdsa_sign(pb_core['crypto/der.mjs'].unwrap_ec_private(secret,info.curve),message,info.curve).raw;
 if(info.modulus)return pb_core['crypto/rsa-pss.mjs'].rsa_pss_sign_hashed(secret,message,native_random,info.pss_hash);
 if(info.mldsa)return pb_core['crypto/mldsa.mjs'].mldsa_sign(secret,message,native_random(32),info.mldsa);throw new Error('Unimplemented signature');
}
async function sig_verify(alg_id,message,signature,pub_b64u) {
 try{const info=sig_info(alg_id),pub=b64u_decode(pub_b64u);if(!info)return false;
  if(alg_id==='Ed25519')return pb_core['crypto/ed25519.mjs'].verify(signature,message,pub);
  if(info.curve)return pb_core['crypto/ecdsa.mjs'].ecdsa_verify(pub,message,signature,info.curve);
  if(info.modulus)return pb_core['crypto/rsa-pss.mjs'].rsa_pss_verify_hashed(pub,message,signature,info.pss_hash);
  if(info.mldsa)return pb_core['crypto/mldsa.mjs'].mldsa_verify(pub,message,signature,info.mldsa);
 }catch{return false;}return false;
}
async function seal_core(bundle, digest_alg, sig_alg, key) {
  bundle.hdr = bundle.hdr || {};
  bundle.hdr.bundle_id = bundle.hdr.bundle_id || make_id();
  bundle.hdr.spec_id = 'PROOFBUNDLE';
  bundle.hdr.spec_ver = pb_spec_ver;
  bundle.meta = bundle.meta || {};
  bundle.meta.created_at = bundle.meta.created_at || new Date().toISOString();
  bundle.meta.canonical_encoding = 'PB-CANON-JSON-1';
  bundle.meta.digest_alg = digest_alg;
  bundle.meta.sig_alg = sig_alg;

  const leaves = [canonical_json(bundle.hdr), canonical_json(bundle.meta), canonical_json(bundle.payload || {})];
  const root = await merkle_root_alg(leaves, digest_alg);
  bundle.merkleRoot = b64u_encode(root);

  const { seal: _s, sig: _l, ...for_sig } = bundle;
  const digest = await digest_bytes(digest_alg, canonical_json(for_sig));
  const signature = await sig_sign(sig_alg, digest, key.priv);
  bundle.seal = {
    digest_alg: digest_alg,
    digest_b64u: b64u_encode(digest),
    sig_alg: sig_alg,
    pub_b64u: key.pub,
    signature_b64u: b64u_encode(signature),
  };
  /* Degradation signal: if Ed25519 fallback is active, record it in seal metadata
     so downstream verifiers know the signing engine was pure-JS, not WebCrypto */
  if (sig_alg === 'Ed25519' && is_ed25519_degraded()) {
    bundle.seal._engine = 'pure-js-fallback';
    bundle.seal._engine_note = ed25519_degradation_reason();
  }
  return bundle;
}
const pb_verdicts = Object.freeze([
  'VERIFIED', 'VERIFIED_WITH_WARNINGS', 'MALFORMED', 'NONCANONICAL', 'UNSUPPORTED_VERSION', 'UNKNOWN_VERSION',
  'UNSUPPORTED_ALGORITHM', 'UNKNOWN_ALGORITHM', 'DEPRECATED_ALGORITHM', 'FORBIDDEN_ALGORITHM', 'DIGEST_MISMATCH',
  'INVALID_SIGNATURE', 'MISSING_SIGNATURE', 'INSUFFICIENT_SIGNATURES', 'UNEXPECTED_SIGNER', 'UNKNOWN_SIGNER',
  'REVOKED_KEY', 'EXPIRED_KEY', 'KEY_NOT_YET_VALID', 'CERTIFICATE_INVALID', 'CERTIFICATE_PATH_INVALID',
  'CERTIFICATE_UNTRUSTED', 'CERTIFICATE_REVOCATION_INDETERMINATE', 'TIMESTAMP_INVALID', 'TIMESTAMP_UNTRUSTED',
  'TIMESTAMP_INDETERMINATE', 'BUNDLE_EXPIRED', 'BUNDLE_NOT_YET_VALID', 'LINEAGE_INVALID', 'LINEAGE_CYCLE',
  'LINEAGE_MISSING', 'ANCESTOR_UNAVAILABLE', 'PAYLOAD_MISSING', 'SIDE_INFORMATION_MISSING', 'POLICY_DENIED',
  'POLICY_INDETERMINATE', 'RESOURCE_EXHAUSTED', 'LIMIT_EXCEEDED', 'PROVIDER_UNAVAILABLE',
  'EXTERNAL_SERVICE_UNAVAILABLE', 'EVIDENCE_INCOMPLETE', 'NEGATIVE', 'NULL', 'INDETERMINATE', 'NOT_DEFINED',
  'INTERNAL_ERROR',
]);
const pb_max_nesting = 500;
const pb_seal_fields = Object.freeze({
  native: ['digest_alg', 'digest_b64u', 'sig_alg', 'signature_b64u', 'pub_b64u', 'witness', '_engine', '_engine_note'],
  key_beside: ['digest_alg', 'digest_b64u', 'sig_alg', 'signature_b64u', 'witness', '_engine', '_engine_note'],
  disclosure: ['digest_alg', 'digest_b64u', 'sig_alg', 'signature_b64u', 'pub_b64u'],
  witness: ['sig_alg', 'pub_b64u', 'signature_b64u'],
  legacy_sig: ['alg', 'pub', 'sig'],
});
function pb_b64u_canonical(x) { if (typeof x !== 'string' || !/^[A-Za-z0-9_-]*$/.test(x) || x.length % 4 === 1) return false; try { return b64u_encode(b64u_decode(x)) === x; } catch { return false; } }
const pb_disclosure_profile = 'PB-DISCLOSURE-1';
const pb_disclosure_path_re = /^(hdr|meta\.[^.]+|payload\.[^.]+)$/;
const pb_disclosure_acted_on = Object.freeze(['approvals', 'aux', 'boundary', 'canonical_encoding', 'claim_type', 'digest_alg', 'encryption',
  'expiration', 'expires_at', 'falsification_condition', 'hitl', 'issuer_certificate', 'not_before', 'payload_sha256', 'policy_requires', 'refs',
  'requires_side_attestations', 'side_attestations', 'sig_alg', 'time_anchor', 'witness_binding']);
async function pb_disclosure_leaf_hash(path, salt_b64u, value, digest_alg) {
  const enc = utf8(canonical_json([pb_disclosure_profile, path, salt_b64u, value]));
  const data = new Uint8Array(1 + enc.length); data[0] = 0x00; data.set(enc, 1);
  return digest_bytes(digest_alg, data);
}
function pb_disclosure_value(bundle, path) {
  if (path === 'hdr') return { present: true, value: bundle.hdr };
  const [sec, key] = [path.slice(0, path.indexOf('.')), path.slice(path.indexOf('.') + 1)];
  const obj = bundle[sec];
  return obj && typeof obj === 'object' && !Array.isArray(obj) && Object.prototype.hasOwnProperty.call(obj, key) ? { present: true, value: obj[key] } : { present: false };
}
async function pb_disclosure_statement_digest(leaf_hashes, digest_alg) {
  const root_b64u = b64u_encode(await root_from_leaf_hashes(leaf_hashes, digest_alg));
  return { root_b64u, digest: await digest_bytes(digest_alg, canonical_json({ digest_alg, leaf_count: leaf_hashes.length, profile: pb_disclosure_profile, root_b64u })) };
}
const pb_registry = {
  versions_known: ['1.0.0', '1.1.0', '2.0.0', '2.1.0'],
  /* which spec versions each envelope form may carry */
  envelope_versions: { native: ['1.0.0', '2.0.0', '2.1.0'], key_beside: ['1.0.0'], legacy: ['1.1.0'], disclosure: ['1.0.0'] },
  profiles: ['PB-INTEGRITY-1', 'PB-BOUNDARY-1', 'PB-LINEAGE-1', 'PB-REGULATED-1', 'PB-AI-MODEL-1',
    'PB-INTEGRITY-TEMPORAL-1', 'PB-ARTIFACT-1', 'PB-ARCHIVE-1', 'PB-VERIFY-REPORT-1', 'PB-PREDICTION-1', 'PB-DISCLOSURE-1'],
  pre_release_versions: ['2.0.0', '2.1.0'],
  encodings: ['PB-CANON-JSON-1'],
  /* key encapsulation for encrypted payloads (meta.encryption.kem); gated, not used by verification itself */
  key_encapsulation: ['ML-KEM-512', 'ML-KEM-768', 'ML-KEM-1024', 'X25519'],
  /* RSA-PSS parameterization in 1.0.0: EMSA-PSS with this hash, MGF1 with the same hash, salt length = hash length.
     Pre-release (2.x) native bundles used SHA-256 for every modulus and are verified that way. */
  rsa_pss_hash: { 'RSA-PSS-2048': 'SHA-256', 'RSA-PSS-3072': 'SHA-384', 'RSA-PSS-4096': 'SHA-512' },
  digest_aliases: { 'BLAKE2b-512': 'BLAKE2b', 'BLAKE2s-256': 'BLAKE2s' },
  sig_aliases: { 'ML-DSA-44': 'Dilithium2', 'ECDSA-P-256': 'ECDSA-P256', 'ECDSA-P-384': 'ECDSA-P384', 'ECDSA-P-521': 'ECDSA-P521' },
  forbidden: ['MD5', 'SHA-1', 'SHA1', 'MD4', 'RSA-PKCS1-v1_5-SHA-1', 'DSA-1024'],
  /* in the registry, not executable in this client (embedded but not dispatched, or removed pending a from-scratch build) */
  recognized_unimplemented: ['SM3', 'RIPEMD-160', 'Streebog-256', 'Falcon512', 'Falcon-512', 'SPHINCS+-256',
    'SLH-DSA-SHA2-128f', 'SLH-DSA-SHA2-128s'],
  atoms: ['all', 'any', 'equals', 'present', 'in', 'range', 'before', 'after', 'within', 'within_days', 'expired',
    'not_expired', 'within_last', 'age_lt'],
  /* NIST IR 8547 (final, October 2026): quantum-vulnerable signatures deprecated after 2030, disallowed after 2035;
     verifying existing signatures is "legacy use". Dates are the first instant each state applies. */
  algorithm_states: {
    'Ed25519':      { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
    'ECDSA-P256':   { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
    'ECDSA-P384':   { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
    'ECDSA-P521':   { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
    'RSA-PSS-2048': { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
    'RSA-PSS-3072': { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
    'RSA-PSS-4096': { deprecated_from: '2031-01-01T00:00:00Z', disallowed_from: '2036-01-01T00:00:00Z' },
  },
  /* profiles whose policy refuses deprecated algorithms outright */
  strict_profiles: ['PB-REGULATED-1'],
  /* profiles that require a trusted time anchor */
  anchored_profiles: ['PB-INTEGRITY-TEMPORAL-1'],
};
function pb_revisable_by(code, predicate, extra) {
  const pr = predicate || '', x = extra || {}, alg = x.algorithm_id ? `"${x.algorithm_id}"` : 'the algorithm';
  switch (code) {
    case 'MALFORMED': return pr.endsWith('.fields') ? 'the same bundle with only the fields its seal schema defines (an unsigned field is not admitted)'
      : pr.startsWith('disclosure') ? 'a presentation whose disclosure list commits every field it carries exactly once, hdr disclosed, each disclosed field with its own 32-byte salt and each withheld field with its leaf hash'
      : pr.startsWith('atom') ? 'a boundary whose atom has the arity and operand types its operator defines'
      : pr === 'json' ? 'the same bundle as strict JSON' : `a bundle in which ${pr || 'the named field'} is present and well formed, sealed as such`;
    case 'NONCANONICAL': return pr.startsWith('b64u') ? `the same ${pr.slice(5) || 'value'} in canonical base64url (RFC 4648 §5, unpadded, unused trailing bits zero)`
      : pr === 'disclosure.order' ? 'the same disclosure leaves listed in ascending path order'
      : 'the same content supplied in its canonical serialization (PB-CANON-JSON-1, NFC strings)';
    case 'UNSUPPORTED_VERSION': return 'a version this envelope form admits: native 1.0.0, key-beside 1.0.0, legacy 1.1.0';
    case 'UNKNOWN_VERSION': return 'a registered spec version';
    case 'UNSUPPORTED_ALGORITHM': return `a verifier that executes ${alg}`;
    case 'UNKNOWN_ALGORITHM': return `a registry entry for ${alg}`;
    case 'DEPRECATED_ALGORITHM': return 'a trusted time anchor showing the bundle predates the cutoff, or a policy that admits deprecated algorithms';
    case 'FORBIDDEN_ALGORITHM': return "a trusted time anchor showing the bundle predates the algorithm's break";
    case 'DIGEST_MISMATCH': return pr === 'merkle_root' ? 'hdr, meta and payload exactly as they were when the Merkle root was computed'
      : pr === 'disclosure.root' ? 'the disclosed values, salts and withheld leaf hashes exactly as they were sealed' : 'the original content whose digest equals seal.digest_b64u';
    case 'INVALID_SIGNATURE': return 'a signature over this digest that verifies under the stated key';
    case 'MISSING_SIGNATURE': return 'a seal that carries its signature';
    case 'INSUFFICIENT_SIGNATURES': return pr === 'witness.present' ? 'the witness signature whose key meta.witness_binding names' : 'valid signatures up to the required count';
    case 'UNEXPECTED_SIGNER': return pr === 'witness.key' ? 'a witness signature by the key meta.witness_binding names' : 'a signature by the expected key, or an expectation naming this key';
    case 'UNKNOWN_SIGNER': return 'this key in the trust set';
    case 'REVOKED_KEY': return 'a trusted time anchor showing the signature predates the revocation';
    case 'EXPIRED_KEY': case 'KEY_NOT_YET_VALID': return "a trusted time anchor inside the key's validity period";
    case 'CERTIFICATE_INVALID': case 'CERTIFICATE_PATH_INVALID': case 'CERTIFICATE_UNTRUSTED': case 'CERTIFICATE_REVOCATION_INDETERMINATE':
      return 'a certificate check result showing a valid, trusted issuer path with determinate revocation status';
    case 'TIMESTAMP_INVALID': case 'TIMESTAMP_UNTRUSTED': return 'a timestamp check result that is valid and from a trusted authority';
    case 'TIMESTAMP_INDETERMINATE': return pr === 'timestamp.pending' ? 'the completed attestation (for an OpenTimestamps proof, its Bitcoin attestation)' : 'a determinate timestamp check result';
    case 'BUNDLE_EXPIRED': return 'a verification time inside the validity window, or a trusted anchor showing use before expiration';
    case 'BUNDLE_NOT_YET_VALID': return 'a verification time at or after not_before';
    case 'LINEAGE_INVALID': return pr === 'parent.digest' ? "the parent whose digest equals the child's commitment" : pr === 'parent.unbound' ? "a digest commitment in the child, or the parent's key" : 'an intact copy of the parent';
    case 'LINEAGE_CYCLE': return 'nothing further: the references themselves form the cycle';
    case 'LINEAGE_MISSING': return 'the referenced parent, supplied';
    case 'ANCESTOR_UNAVAILABLE': return 'a reachable lineage store';
    case 'PAYLOAD_MISSING': return 'the bundle with its payload';
    case 'SIDE_INFORMATION_MISSING': return pr === 'key.supplied' ? "the producer's public key" : pr === 'atom.present' ? 'the context value the boundary names' : pr.startsWith('aux') ? 'the auxiliary item whose digest matches its reference' : 'the side information named in the cause';
    case 'POLICY_DENIED': return pr === 'boundary' ? 'a context in which the boundary predicate holds' : pr.startsWith('approval') || pr.startsWith('regulated') ? 'a current human approval record' : 'the context the policy requires';
    case 'POLICY_INDETERMINATE': return 'the context fields the policy reads';
    case 'RESOURCE_EXHAUSTED': return pr === 'max_depth' ? "a max_depth at or above the lineage's longest path" : pr === 'max_containers' ? "a max_containers at or above the lineage's distinct ancestors" : "a max_bytes at or above the ancestors' bytes";
    case 'LIMIT_EXCEEDED': return "a limit at or above the bundle's size or nesting";
    case 'PROVIDER_UNAVAILABLE': return 'the cryptographic provider available';
    case 'EXTERNAL_SERVICE_UNAVAILABLE': return 'the external service reachable';
    case 'EVIDENCE_INCOMPLETE': return pr === 'prediction.falsification' ? 'a prediction sealed with its falsification condition' : pr === 'disclosure.acted_on' ? 'the same presentation with the named fields disclosed' : 'the evidence the cause names';
    case 'NEGATIVE': return 'evidence that the recorded observation is wrong';
    case 'NULL': return 'the observation';
    case 'INDETERMINATE': return pr === 'witness.disagreement' ? 'the two signature layers agreeing' : 'a supplied verification time';
    case 'NOT_DEFINED': return 'a spec version that defines it';
    case 'INTERNAL_ERROR': return 'a run of the verifier without the internal fault';
    default: return null;
  }
}
class pb_verdict_stop {
  constructor(code, stage, cause) { this.code = code; this.stage = stage; this.cause = cause; }
}
async function pb_signature_ok(sig_alg, pub_b64u, digest, sig_b64u, spec_ver) {
  const sig = b64u_decode(sig_b64u);
  if (pb_registry.rsa_pss_hash[sig_alg] && pb_registry.pre_release_versions.includes(spec_ver)) {
    try { return pb_core['crypto/rsa-pss.mjs'].rsa_pss_verify(b64u_decode(pub_b64u), digest, sig); } catch { return false; }
  }
  return sig_verify(sig_alg, digest, sig, pub_b64u);
}
const pb_verdict_family = (() => {
  const f = {};
  const put = (fam, codes) => codes.forEach((c) => { f[c] = fam; });
  put('verified', ['VERIFIED', 'VERIFIED_WITH_WARNINGS']);
  put('integrity', ['DIGEST_MISMATCH', 'INVALID_SIGNATURE', 'MISSING_SIGNATURE', 'INSUFFICIENT_SIGNATURES', 'UNEXPECTED_SIGNER', 'LINEAGE_INVALID', 'LINEAGE_CYCLE']);
  put('structure', ['MALFORMED', 'NONCANONICAL', 'PAYLOAD_MISSING', 'INTERNAL_ERROR']);
  put('trust', ['UNKNOWN_SIGNER', 'REVOKED_KEY', 'EXPIRED_KEY', 'KEY_NOT_YET_VALID', 'CERTIFICATE_INVALID', 'CERTIFICATE_PATH_INVALID', 'CERTIFICATE_UNTRUSTED', 'TIMESTAMP_INVALID', 'TIMESTAMP_UNTRUSTED', 'FORBIDDEN_ALGORITHM', 'DEPRECATED_ALGORITHM']);
  put('support', ['UNSUPPORTED_VERSION', 'UNKNOWN_VERSION', 'UNSUPPORTED_ALGORITHM', 'UNKNOWN_ALGORITHM', 'NOT_DEFINED', 'RESOURCE_EXHAUSTED', 'LIMIT_EXCEEDED', 'PROVIDER_UNAVAILABLE']);
  put('policy', ['POLICY_DENIED', 'BUNDLE_EXPIRED', 'BUNDLE_NOT_YET_VALID', 'NEGATIVE']);
  put('undetermined', ['SIDE_INFORMATION_MISSING', 'LINEAGE_MISSING', 'ANCESTOR_UNAVAILABLE', 'POLICY_INDETERMINATE', 'EXTERNAL_SERVICE_UNAVAILABLE', 'EVIDENCE_INCOMPLETE', 'CERTIFICATE_REVOCATION_INDETERMINATE', 'TIMESTAMP_INDETERMINATE', 'NULL', 'INDETERMINATE']);
  return Object.freeze(f);
})();
function pb_is_verified(code) { return code === 'VERIFIED' || code === 'VERIFIED_WITH_WARNINGS'; }
function pb_ed25519_raw_key(pub_b64u) {
  /* SubjectPublicKeyInfo for Ed25519 is a fixed 12-byte prefix over the 32-byte key */
  const b = b64u_decode(pub_b64u);
  const prefix = [0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00];
  if (b.length === 44 && prefix.every((x, i) => b[i] === x)) return b64u_encode(b.slice(12));
  return pub_b64u;
}
function pb_boundary_eval(boundary, context, now_ms, env) {
  const e = env || {};
  const ctx = context || {};
  const is_obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const is_str = (x) => typeof x === 'string';
  const ts = (x) => (is_str(x) ? Date.parse(x) : NaN);
  const stop = (code, stage, predicate, message) => { throw new pb_verdict_stop(code, stage, { code, stage, predicate, message, revisable_by: pb_revisable_by(code, predicate) }); };
  const need_time = e.need_time || (() => {});
  const get = (path) => { let cur = ctx; for (const k of String(path).split('.')) { if (!cur || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, k)) return [undefined, false]; cur = cur[k]; } return [cur, true]; };
  const ctx_now = () => (is_str(ctx._now) ? ts(ctx._now) : now_ms);
  const eval_atom = (a, path_label) => {
    if (!is_obj(a)) stop('MALFORMED', 'boundary', 'atom.shape', `${path_label} is not an object`);
    /* 2.x form {path, op, ...} */
    if (is_str(a.op) && 'path' in a) {
      if (!pb_registry.atoms.includes(a.op)) stop('NOT_DEFINED', 'boundary', 'atom.op', `atom "${a.op}" is not defined`);
      /* the operands each 2.x atom takes; anything else, or an operand of the wrong type, is MALFORMED as in the 1.0.0 form */
      const shape = { equals: ['value'], present: [], in: ['set'], range: ['lo', 'hi'], after: ['value'], before: ['value'], within_days: ['days'] }[a.op];
      if (!shape) stop('NOT_DEFINED', 'boundary', 'atom.op', `atom "${a.op}" has no 2.x form`);
      if (!is_str(a.path) || !a.path) stop('MALFORMED', 'boundary', 'atom.operand', `${path_label}: path must be a non-empty string`);
      if (Object.keys(a).sort().join() !== ['op', 'path', ...shape].sort().join()) stop('MALFORMED', 'boundary', 'atom.arity', `${a.op} (2.x form) takes path${shape.map((k) => ', ' + k).join('')}`);
      const ts_or_now = (x) => x === 'now' || (is_str(x) && !Number.isNaN(Date.parse(x)));
      if (a.op === 'in' && !Array.isArray(a.set)) stop('MALFORMED', 'boundary', 'atom.operand', 'in: set is not an array');
      if (a.op === 'range' && !(typeof a.lo === 'number' && typeof a.hi === 'number' && Number.isFinite(a.lo) && Number.isFinite(a.hi) && a.lo <= a.hi)) stop('MALFORMED', 'boundary', 'atom.operand', 'range: lo and hi must be finite numbers, lo ≤ hi');
      if ((a.op === 'after' || a.op === 'before') && !ts_or_now(a.value)) stop('MALFORMED', 'boundary', 'atom.operand', `${a.op}: value must be a timestamp or "now"`);
      if (a.op === 'within_days' && !(typeof a.days === 'number' && Number.isFinite(a.days))) stop('MALFORMED', 'boundary', 'atom.operand', 'within_days: days must be a number');
      const [v, ok] = get(a.path);
      switch (a.op) {
        case 'equals': return ok && canonical_json(v) === canonical_json(a.value);
        case 'present': if (!ok || v === null || v === '') stop('SIDE_INFORMATION_MISSING', 'boundary', 'atom.present', `context value "${a.path}" is required and absent`); return true;
        case 'in': return ok && a.set.some((x) => canonical_json(x) === canonical_json(v));
        case 'range': return ok && typeof v === 'number' && v >= a.lo && v <= a.hi;
        case 'after': case 'before': { need_time('boundary', 'a time predicate'); const t = ts(v), r = a.value === 'now' ? ctx_now() : ts(a.value); return ok && !Number.isNaN(t) && !Number.isNaN(r) && (a.op === 'after' ? t > r : t < r); }
        case 'within_days': { need_time('boundary', 'a time predicate'); const t = ts(v); return ok && !Number.isNaN(t) && Math.abs(ctx_now() - t) <= a.days * 864e5; }
      }
    }
    /* 1.0.0 form {op: operand} */
    const keys = Object.keys(a);
    if (keys.length !== 1) stop('MALFORMED', 'boundary', 'atom.shape', `${path_label} must have exactly one operator`);
    const op = keys[0], arg = a[op];
    if (!pb_registry.atoms.includes(op)) stop('NOT_DEFINED', 'boundary', 'atom.op', `atom "${op}" is not defined`);
    if (op === 'all' || op === 'any') {
      if (!Array.isArray(arg)) stop('MALFORMED', 'boundary', 'atom.operand', `${op} operand is not an array`);
      /* three-valued: a structural fault anywhere is decided first; then a decided child settles the
         connective (false for all, true for any); only if nothing settles it does a missing value
         leave it undecided (SIDE_INFORMATION_MISSING) */
      const rs = arg.map((x, i) => { try { return { v: eval_atom(x, `${path_label}.${op}[${i}]`) }; } catch (z) { if (z instanceof pb_verdict_stop && z.code === 'SIDE_INFORMATION_MISSING') return { missing: z }; throw z; } });
      if (op === 'all' && rs.some((r) => r.v === false)) return false;
      if (op === 'any' && rs.some((r) => r.v === true)) return true;
      const m = rs.find((r) => r.missing); if (m) throw m.missing;
      return op === 'all';
    }
    if (op === 'present') { const [v, ok] = get(arg); if (!ok || v === null || v === '') stop('SIDE_INFORMATION_MISSING', 'boundary', 'atom.present', `context value "${arg}" is required and absent`); return true; }
    if (op === 'expired' || op === 'not_expired') { need_time('boundary', 'a time predicate'); const [v, ok] = get(arg); if (!ok) return false; const t = ts(v); if (Number.isNaN(t)) stop('MALFORMED', 'boundary', 'atom.operand', `${op}: not a timestamp`); return op === 'expired' ? t <= ctx_now() : t > ctx_now(); }
    if (!Array.isArray(arg) || !arg.length || !is_str(arg[0])) stop('MALFORMED', 'boundary', 'atom.operand', `${op}: operand is not [path, …]`);
    const arity = { equals: 2, in: 2, range: 3, before: 2, after: 2, within: 3, within_days: 2, within_last: 2, age_lt: 2 }[op];
    if (arg.length !== arity) stop('MALFORMED', 'boundary', 'atom.arity', `${op} takes ${arity} operands, got ${arg.length}`);
    const is_ts = (x) => is_str(x) && !Number.isNaN(Date.parse(x));
    if (op === 'in' && !Array.isArray(arg[1])) stop('MALFORMED', 'boundary', 'atom.operand', 'in: second operand is not an array');
    if (op === 'range' && !(typeof arg[1] === 'number' && typeof arg[2] === 'number' && Number.isFinite(arg[1]) && Number.isFinite(arg[2]) && arg[1] <= arg[2])) stop('MALFORMED', 'boundary', 'atom.operand', 'range: bounds must be finite numbers, lo ≤ hi');
    if ((op === 'before' || op === 'after') && !is_ts(arg[1])) stop('MALFORMED', 'boundary', 'atom.operand', `${op}: ${JSON.stringify(arg[1])} is not a timestamp`);
    if (op === 'within' && !(is_ts(arg[1]) && is_ts(arg[2]))) stop('MALFORMED', 'boundary', 'atom.operand', 'within: bounds must be timestamps');
    if (op === 'within_days' && !(typeof arg[1] === 'number' && Number.isFinite(arg[1]))) stop('MALFORMED', 'boundary', 'atom.operand', 'within_days: days must be a number');
    const [v, ok] = get(arg[0]);
    if (op === 'equals') return ok && canonical_json(v) === canonical_json(arg[1]);
    if (op === 'in') return ok && Array.isArray(arg[1]) && arg[1].some((x) => canonical_json(x) === canonical_json(v));
    if (op === 'range') return ok && typeof v === 'number' && arg[1] <= v && v <= arg[2];
    need_time('boundary', 'a time predicate');
    if (op === 'before' || op === 'after') { const t = ts(arg[1]); return ok && (op === 'before' ? ts(v) < t : ts(v) > t); }
    if (op === 'within') return ok && ts(arg[1]) <= ts(v) && ts(v) <= ts(arg[2]);
    if (op === 'within_days') return ok && Math.abs(ctx_now() - ts(v)) <= arg[1] * 864e5;
    const m = is_str(arg[1]) ? /^(\d+)([smhdw])$/.exec(arg[1]) : null;
    if (!m) stop('MALFORMED', 'boundary', 'atom.operand', `${op}: not a duration`);
    const span = Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[m[2]];
    if (!ok) return false; const age = ctx_now() - ts(v);
    return op === 'within_last' ? age <= span : age < span;
  };
  const top = Array.isArray(boundary) ? { all: boundary } : boundary;
  if (Array.isArray(e.details) && is_obj(top) && Object.keys(top).length === 1 && (Array.isArray(top.all) || Array.isArray(top.any))) {
    const mode = Array.isArray(top.all) ? 'all' : 'any';
    for (const [i, a] of top[mode].entries()) {
      try { e.details.push({ atom: a, result: eval_atom(a, `boundary.${mode}[${i}]`) ? 'pass' : 'fail', message: '' }); }
      catch (x) { if (!(x instanceof pb_verdict_stop)) throw x; e.details.push({ atom: a, result: { SIDE_INFORMATION_MISSING: 'missing', NOT_DEFINED: 'not_defined', MALFORMED: 'malformed' }[x.code] || 'indeterminate', message: x.cause.message }); }
    }
  }
  return eval_atom(top, 'boundary');
}
async function verify_bundle(bundle, opts) {
  const o = opts || {};
  const trace = [], warnings = [], causes = [];
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const ms = () => Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) + 'ms';
  const step = (stage, title, body) => trace.push({ stage, title, body, outcome: null, ms: ms() });
  const warn = (stage, predicate, message) => { warnings.push({ stage, predicate, message }); trace.push({ stage, title: 'Warning', body: message, outcome: null, ms: ms() }); };
  const stop = (code, stage, predicate, message, extra) => { throw new pb_verdict_stop(code, stage, Object.assign({ code, stage, predicate, message, revisable_by: pb_revisable_by(code, predicate, extra) }, extra || {})); };
  const is_obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const is_str = (x) => typeof x === 'string';
  const supplied_now = Number.isFinite(o.now);
  const now_ms = supplied_now ? o.now : Date.now();
  const need_time = (stage, what) => { if (!supplied_now && o.require_supplied_time) stop('INDETERMINATE', stage, 'time.required', `${what} depends on the verification time and none was supplied`); };
  const ts = (x) => (is_str(x) ? Date.parse(x) : NaN);
  const finish = (code, stage, cause) => {
    if (cause) { if (code !== 'VERIFIED' && !('revisable_by' in cause)) cause.revisable_by = pb_revisable_by(code, cause.predicate); causes.push(cause); }
    const final = (code === 'VERIFIED' && warnings.length) ? 'VERIFIED_WITH_WARNINGS' : code;
    trace.push({ stage, title: 'Verdict', body: final + (cause && cause.message ? ' — ' + cause.message : ''), outcome: final, ms: ms() });
    return { code: final, outcome: final, stage, causes, warnings, trace, envelope, signer };
  };
  let envelope = null, signer = null;

  try {
    /* ── 1 parse ─────────────────────────────────────────────────────────── */
    let raw = null;
    if (is_str(bundle)) {
      raw = bundle;
      const lim = (o.limits || {}).max_bundle_bytes;
      if (Number.isFinite(lim) && utf8(raw).length > lim) stop('LIMIT_EXCEEDED', 'parse', 'limits.max_bundle_bytes', `${utf8(raw).length} bytes > ${lim}`);
      try { bundle = parse_native_json(raw); } catch (e) {
        if (/nesting depth/i.test(String(e && e.message))) stop('LIMIT_EXCEEDED', 'parse', 'limits.max_nesting', String(e.message));
        stop('MALFORMED', 'parse', 'json', 'not strict JSON: ' + (e && e.message || e)); }
    }
    if (!is_obj(bundle)) stop('MALFORMED', 'parse', 'shape.object', 'bundle is not a JSON object');
    {
      const lim = o.limits || {};
      {
        /* nesting is bounded for object input as for text: the default is the parser's limit, so no input reaches
           the canonicalizer's depth guard or the call stack (both would surface as INTERNAL_ERROR) */
        const max_n = Number.isFinite(lim.max_nesting) ? Math.min(lim.max_nesting, pb_max_nesting) : pb_max_nesting;
        let d = 0; const todo = [[bundle, 1]];
        while (todo.length) { const [x, k] = todo.pop(); if (k > d) d = k; if (d > max_n) break;
          for (const v of Object.values(x)) if (v && typeof v === 'object') todo.push([v, k + 1]); }
        if (d > max_n) stop('LIMIT_EXCEEDED', 'parse', 'limits.max_nesting', `nesting depth over ${max_n}`);
      }
      if (!raw && Number.isFinite(lim.max_bundle_bytes)) {
        const n = utf8(canonical_json(bundle)).length; if (n > lim.max_bundle_bytes) stop('LIMIT_EXCEEDED', 'parse', 'limits.max_bundle_bytes', `${n} canonical bytes > ${lim.max_bundle_bytes}`);
      }
    }
    if (!is_obj(bundle.hdr)) stop('MALFORMED', 'parse', 'shape.hdr', 'missing hdr');
    for (const k of ['bundle_id', 'profile', 'spec_ver']) if (!is_str(bundle.hdr[k]) || !bundle.hdr[k]) stop('MALFORMED', 'parse', 'shape.hdr.' + k, `missing hdr.${k}`);
    if (!is_obj(bundle.meta)) stop('MALFORMED', 'parse', 'shape.meta', 'missing meta');
    if (('spec_id' in bundle.hdr && bundle.hdr.spec_id !== 'PROOFBUNDLE') || (!('spec_id' in bundle.hdr) && !(bundle.sig && !bundle.seal))) stop('MALFORMED', 'parse', 'shape.hdr.spec_id', `hdr.spec_id must be PROOFBUNDLE (got ${JSON.stringify(bundle.hdr.spec_id)})`);
    envelope = (bundle.sig && !bundle.seal) ? 'legacy' : ('disclosure' in bundle) ? 'disclosure' : (is_obj(bundle.seal) && !('pub_b64u' in bundle.seal) && !('merkleRoot' in bundle)) ? 'key_beside' : 'native';
    if (!bundle.seal && !bundle.sig) stop('MISSING_SIGNATURE', 'parse', 'shape.seal', 'the bundle carries no seal — it was never signed');
    if (envelope !== 'legacy') {
      const s = bundle.seal;
      if (!is_obj(s)) stop('MALFORMED', 'parse', 'shape.seal', 'seal is not an object');
      if (!is_str(s.signature_b64u) || !s.signature_b64u) stop('MISSING_SIGNATURE', 'parse', 'shape.seal.signature_b64u', 'seal carries no signature');
      for (const k of ['digest_alg', 'digest_b64u', 'sig_alg']) if (!is_str(s[k]) || !s[k]) stop('MALFORMED', 'parse', 'shape.seal.' + k, `seal.${k} missing`);
      if (!/^[A-Za-z0-9_-]*$/.test(s.digest_b64u) || !/^[A-Za-z0-9_-]*$/.test(s.signature_b64u)) stop('MALFORMED', 'parse', 'shape.seal.b64u', 'seal value is not base64url');
      if ((envelope === 'native' || envelope === 'disclosure') && (!is_str(s.pub_b64u) || !/^[A-Za-z0-9_-]+$/.test(s.pub_b64u))) stop('MALFORMED', 'parse', 'shape.seal.pub_b64u', `a ${envelope} seal must carry its key as base64url`);
      if (is_str(bundle.meta.digest_alg) && bundle.meta.digest_alg !== s.digest_alg) stop('MALFORMED', 'parse', 'shape.alg_agreement', 'meta and seal name different digest algorithms');
      if (is_str(bundle.meta.sig_alg) && bundle.meta.sig_alg !== s.sig_alg) stop('MALFORMED', 'parse', 'shape.alg_agreement', 'meta and seal name different signature algorithms');
      const extra = Object.keys(s).filter((k) => !pb_seal_fields[envelope].includes(k));
      if (extra.length) stop('MALFORMED', 'parse', 'shape.seal.fields', `seal carries field(s) outside its schema, which no signature covers: ${extra.join(', ')}`);
      if (s.witness !== undefined && is_obj(s.witness)) { const wx = Object.keys(s.witness).filter((k) => !pb_seal_fields.witness.includes(k));
        if (wx.length) stop('MALFORMED', 'parse', 'shape.witness.fields', `seal.witness carries field(s) outside its schema: ${wx.join(', ')}`); }
      for (const k of ['_engine', '_engine_note']) if (k in s && !is_str(s[k])) stop('MALFORMED', 'parse', 'shape.seal.' + k, `seal.${k} must be a string`);
    } else {
      if (!is_obj(bundle.sig)) stop('MALFORMED', 'parse', 'shape.sig', 'legacy sig is not an object');
      const extra = Object.keys(bundle.sig).filter((k) => !pb_seal_fields.legacy_sig.includes(k));
      if (extra.length) stop('MALFORMED', 'parse', 'shape.sig.fields', `legacy sig carries field(s) outside its schema: ${extra.join(', ')}`);
    }
    if (envelope === 'key_beside') {
      if (!('payload' in bundle) || bundle.payload === '' || bundle.payload === null) stop('PAYLOAD_MISSING', 'parse', 'shape.payload', 'a key-beside envelope must carry its payload');
      if (!Array.isArray(bundle.refs)) stop('MALFORMED', 'parse', 'shape.refs', 'refs is not an array');
    }
    if (envelope === 'native' && (bundle.payload === null || bundle.payload === '') ) stop('PAYLOAD_MISSING', 'parse', 'shape.payload', 'payload is declared but empty');
    let disc = null;
    if ((envelope === 'disclosure') !== (bundle.hdr.profile === pb_disclosure_profile)) stop('MALFORMED', 'parse', 'disclosure.profile', envelope === 'disclosure' ? `a disclosure envelope must declare profile ${pb_disclosure_profile}` : `profile ${pb_disclosure_profile} is carried only by a disclosure envelope`);
    if (envelope === 'disclosure') {
      const dz = bundle.disclosure;
      if (!is_obj(dz) || Object.keys(dz).sort().join() !== 'digest_alg,leaves' || !is_str(dz.digest_alg) || !Array.isArray(dz.leaves) || !dz.leaves.length) stop('MALFORMED', 'parse', 'disclosure.shape', 'disclosure must be { digest_alg, leaves: [...] } with at least one leaf');
      if (dz.digest_alg !== bundle.seal.digest_alg) stop('MALFORMED', 'parse', 'shape.alg_agreement', 'disclosure and seal name different digest algorithms');
      const top = Object.keys(bundle).filter((k) => !['hdr', 'meta', 'payload', 'disclosure', 'seal'].includes(k));
      if (top.length) stop('MALFORMED', 'parse', 'disclosure.uncommitted', `field(s) outside the disclosure commitment: ${top.join(', ')}`);
      if ('payload' in bundle && !is_obj(bundle.payload)) stop('MALFORMED', 'parse', 'disclosure.shape', 'a disclosure payload is an object of committed fields');
      const seen = new Set(), salts = new Set(), withheld = [];
      for (const [i, l] of dz.leaves.entries()) {
        const keys = is_obj(l) ? Object.keys(l).sort().join() : '';
        if (keys !== 'path,salt_b64u' && keys !== 'leaf_b64u,path') stop('MALFORMED', 'parse', 'disclosure.leaf', `disclosure.leaves[${i}] must be { path, salt_b64u } (disclosed) or { path, leaf_b64u } (withheld)`);
        if (!is_str(l.path) || !pb_disclosure_path_re.test(l.path)) stop('MALFORMED', 'parse', 'disclosure.path', `disclosure.leaves[${i}].path is not hdr, meta.<field> or payload.<field>`);
        if (seen.has(l.path)) stop('MALFORMED', 'parse', 'disclosure.duplicate', `path ${l.path} is committed twice`);
        seen.add(l.path);
        const v = pb_disclosure_value(bundle, l.path);
        if ('salt_b64u' in l) {
          if (!v.present) stop('MALFORMED', 'parse', 'disclosure.missing_value', `${l.path} is listed as disclosed and is absent`);
          if (!is_str(l.salt_b64u) || !/^[A-Za-z0-9_-]{43}$/.test(l.salt_b64u)) stop('MALFORMED', 'parse', 'disclosure.salt', `${l.path}: the salt must be 32 bytes in base64url`);
          if (salts.has(l.salt_b64u)) stop('MALFORMED', 'parse', 'disclosure.salt_reuse', `${l.path}: a salt is used for more than one leaf`);
          salts.add(l.salt_b64u);
        } else {
          if (l.path === 'hdr') stop('MALFORMED', 'parse', 'disclosure.hdr_withheld', 'hdr is always disclosed: version, profile and identity are what the verifier gates on');
          if (v.present) stop('MALFORMED', 'parse', 'disclosure.withheld_present', `${l.path} is listed as withheld and is present`);
          if (!is_str(l.leaf_b64u) || !/^[A-Za-z0-9_-]+$/.test(l.leaf_b64u)) stop('MALFORMED', 'parse', 'disclosure.leaf', `${l.path}: leaf_b64u must be base64url`);
          withheld.push(l.path);
        }
      }
      if (!seen.has('hdr')) stop('MALFORMED', 'parse', 'disclosure.hdr_withheld', 'hdr is not committed');
      for (const sec of ['meta', 'payload']) for (const k of Object.keys(is_obj(bundle[sec]) ? bundle[sec] : {})) if (!seen.has(sec + '.' + k)) stop('MALFORMED', 'parse', 'disclosure.uncommitted', `${sec}.${k} is carried and not committed`);
      for (let i = 1; i < dz.leaves.length; i++) if (!(dz.leaves[i - 1].path < dz.leaves[i].path)) stop('NONCANONICAL', 'parse', 'disclosure.order', 'disclosure leaves are not in ascending path order: one presentation would have several byte forms');
      const acted = withheld.filter((p) => p.startsWith('meta.') && pb_disclosure_acted_on.includes(p.slice(5)));
      if (acted.length) stop('EVIDENCE_INCOMPLETE', 'parse', 'disclosure.acted_on', `the presentation withholds ${acted.join(', ')}, which verification acts on: withholding it would remove that check`);
      disc = { leaves: dz.leaves, withheld };
    }
    if (is_str(bundle.meta.payload_sha256) && !('payload' in bundle)) stop('PAYLOAD_MISSING', 'parse', 'shape.payload', 'meta commits to a payload digest but the payload is absent');
    step('parse', 'Structure', `${envelope} envelope · hdr · meta · seal ✓`);

    /* ── 2 canonical ─────────────────────────────────────────────────────── */
    if (raw !== null && canonical_json(bundle) !== raw) stop('NONCANONICAL', 'canonical', 'bytes', 'input bytes differ from the canonical serialization');
    {
      let bad = null;
      const walk = (x, p) => { if (bad) return; if (typeof x === 'string') { if (x.normalize('NFC') !== x) bad = p; } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (k.normalize('NFC') !== k) { bad = p + '.' + k; return; } walk(v, p + '.' + k); } };
      walk(bundle, '$'); if (bad) stop('NONCANONICAL', 'canonical', 'nfc', `string at ${bad} is not Unicode NFC`);
    }
    {
      const outside = envelope === 'legacy' ? [['sig.sig', bundle.sig.sig], ['sig.pub', bundle.sig.pub], ['merkleRoot', bundle.merkleRoot]]
        : [['seal.signature_b64u', bundle.seal.signature_b64u], ['seal.digest_b64u', bundle.seal.digest_b64u], ['seal.pub_b64u', bundle.seal.pub_b64u],
           ['merkleRoot', bundle.merkleRoot], ...(is_obj(bundle.seal.witness) ? [['seal.witness.pub_b64u', bundle.seal.witness.pub_b64u], ['seal.witness.signature_b64u', bundle.seal.witness.signature_b64u]] : [])];
      if (envelope === 'disclosure') for (const l of disc.leaves) outside.push(['disclosure.' + l.path + ('salt_b64u' in l ? '.salt' : '.leaf'), 'salt_b64u' in l ? l.salt_b64u : l.leaf_b64u]);
      for (const [name, v] of outside) if (is_str(v) && !pb_b64u_canonical(v)) stop('NONCANONICAL', 'canonical', 'b64u.' + name, `${name} is not canonical base64url (unused trailing bits set, padding or bad length): the same bytes have one admitted spelling`);
    }
    step('canonical', 'Canonical form', raw !== null ? 'bytes equal canonical serialization · NFC ✓' : 'NFC ✓ (object input)');

    /* ── 3 gating ────────────────────────────────────────────────────────── */
    const ver = bundle.hdr.spec_ver;
    if (!pb_registry.versions_known.includes(ver)) stop('UNKNOWN_VERSION', 'gating', 'version.known', `spec_ver "${ver}" is not a ProofBundle version`);
    if (!pb_registry.envelope_versions[envelope].includes(ver)) stop('UNSUPPORTED_VERSION', 'gating', 'version.envelope', `spec_ver ${ver} is known but not carried by a ${envelope} envelope`);
    if (pb_registry.pre_release_versions.includes(ver)) warn('gating', 'version.pre_release', `spec_ver ${ver} is a pre-release label written by builds before 1.0.0; read for continuity`);
    if (!pb_registry.profiles.includes(bundle.hdr.profile)) stop('NOT_DEFINED', 'gating', 'profile', `profile "${bundle.hdr.profile}" is not defined`);
    if (is_str(bundle.meta.canonical_encoding) && !pb_registry.encodings.includes(bundle.meta.canonical_encoding)) stop('NOT_DEFINED', 'gating', 'encoding', `canonical_encoding "${bundle.meta.canonical_encoding}" is not defined`);
    const norm_d = (a) => pb_registry.digest_aliases[a] || a, norm_s = (a) => pb_registry.sig_aliases[a] || a;
    const digest_alg = envelope === 'legacy' ? 'SHA-256' : norm_d(bundle.seal.digest_alg);
    const sig_alg = envelope === 'legacy' ? 'Ed25519' : norm_s(bundle.seal.sig_alg);
    const gate_alg = (alg, kind, info) => {
      if (pb_registry.forbidden.includes(alg)) stop('FORBIDDEN_ALGORITHM', 'gating', kind, `${alg} is recognized and refused`, { algorithm_id: alg });
      if (!info(alg)) {
        if (pb_registry.recognized_unimplemented.includes(alg)) stop('UNSUPPORTED_ALGORITHM', 'gating', kind, `${alg} is in the registry but not executable in this client`, { algorithm_id: alg });
        stop('UNKNOWN_ALGORITHM', 'gating', kind, `"${alg}" is not a registered algorithm`, { algorithm_id: alg });
      }
      if ((o.unavailable_providers || []).includes(alg)) stop('PROVIDER_UNAVAILABLE', 'gating', kind, `the provider for ${alg} is unavailable`, { algorithm_id: alg });
    };
    gate_alg(digest_alg, 'algorithm.digest', digest_info);
    gate_alg(sig_alg, 'algorithm.signature', sig_info);
    if (is_obj(bundle.meta.encryption) && bundle.meta.encryption.kem !== undefined) gate_alg(String(bundle.meta.encryption.kem), 'algorithm.kem', (a) => pb_registry.key_encapsulation.includes(a));
    /* migration: broken / disallowed / deprecated, decided at the verification time against a trusted anchor */
    const anchor_ms = (o.timestamp_check && o.timestamp_check.status === 'valid') ? ts(o.timestamp_check.time) : NaN;
    const broken = Object.assign({}, o.broken_algorithms || {});
    for (const alg of [digest_alg, sig_alg]) {
      const states = Object.assign({}, pb_registry.algorithm_states[alg] || {}, broken[alg] ? { broken_from: broken[alg] } : {});
      const at = (k) => is_str(states[k]) ? ts(states[k]) : NaN;
      for (const [k, code] of [['broken_from', 'FORBIDDEN_ALGORITHM'], ['disallowed_from', 'DEPRECATED_ALGORITHM']]) {
        const t = at(k); if (Number.isNaN(t)) continue;
        need_time('gating', `the ${alg} migration state`);
        if (now_ms >= t) {
          if (!Number.isNaN(anchor_ms) && anchor_ms < t) warn('gating', 'algorithm.legacy_use', `${alg} is ${k === 'broken_from' ? 'broken' : 'disallowed'} since ${states[k]}; accepted as legacy use because a trusted time anchor (${o.timestamp_check.time}) precedes it`);
          else stop(code, 'gating', 'algorithm.' + k.replace('_from', ''), `${alg} is ${k === 'broken_from' ? 'broken' : 'disallowed'} since ${states[k]} and no trusted time anchor shows the receipt predates that`, { algorithm_id: alg });
        }
      }
      const tdep = at('deprecated_from');
      if (!Number.isNaN(tdep) && now_ms >= tdep && !(now_ms >= at('disallowed_from'))) {
        if (pb_registry.strict_profiles.includes(bundle.hdr.profile) || o.reject_deprecated) stop('DEPRECATED_ALGORITHM', 'gating', 'algorithm.deprecated', `${alg} is deprecated since ${states.deprecated_from} and profile ${bundle.hdr.profile} refuses deprecated algorithms`, { algorithm_id: alg });
        warn('gating', 'algorithm.deprecated', `${alg} is deprecated since ${states.deprecated_from}`);
      }
    }
    step('gating', 'Version · profile · algorithms', `spec ${ver} · ${bundle.hdr.profile} · ${digest_alg} · ${sig_alg} ✓`);

    /* ── 4 cryptographic integrity ───────────────────────────────────────── */
    let digest = null, signer_pub = null;
    /* who signed: the result names what anchors the key. A key the bundle carries for itself shows only that the bundle is
       intact under that key; without an expected signer, a trust set or a supplied key, anyone can reseal and get the same. */
    const anchor_signer = (pub, key_source) => {
      const trust = o.trust || null;
      if (o.expected_signer && pb_ed25519_raw_key(o.expected_signer) !== pub) stop('UNEXPECTED_SIGNER', 'crypto', 'signer.expected', 'the sealing key is not the expected signer', { key_id: String(pub).slice(0, 16) });
      let basis = o.expected_signer ? 'expected_signer' : key_source === 'supplied' ? 'supplied_key' : null;
      if (trust && Array.isArray(trust.keys)) {
        const entry = trust.keys.find((k) => pb_ed25519_raw_key(k.pub_b64u) === pub);
        if (!entry) { if (trust.require_known !== false) stop('UNKNOWN_SIGNER', 'crypto', 'signer.known', 'the sealing key is not in the supplied trust set', { key_id: String(pub).slice(0, 16) }); }
        else {
          if (entry.status === 'revoked') stop('REVOKED_KEY', 'crypto', 'key.revoked', `key ${entry.key_id || ''} is revoked`, { key_id: entry.key_id || null });
          if (is_str(entry.not_after)) { need_time('crypto', 'the key validity window'); if (now_ms > ts(entry.not_after)) stop('EXPIRED_KEY', 'crypto', 'key.not_after', `key validity ended ${entry.not_after}`, { key_id: entry.key_id || null }); }
          if (is_str(entry.not_before)) { need_time('crypto', 'the key validity window'); if (now_ms < ts(entry.not_before)) stop('KEY_NOT_YET_VALID', 'crypto', 'key.not_before', `key validity starts ${entry.not_before}`, { key_id: entry.key_id || null }); }
          basis = basis || 'trust_set';
        }
      }
      signer = { key_id: String(pub).slice(0, 16), basis: basis || 'carried_by_bundle' };
    };
    if (envelope === 'legacy') {
      signer_pub = o.pub_override || bundle.sig.pub;
      anchor_signer(pb_ed25519_raw_key(signer_pub), o.pub_override ? 'supplied' : 'bundle');
      const { sig: _x, ...for_sig } = bundle;
      const ok = await ed25519_verify(utf8(bundle.merkleRoot + '|' + canonical_json(for_sig)), b64u_decode(bundle.sig.sig), b64u_decode(signer_pub));
      if (!ok) stop('INVALID_SIGNATURE', 'crypto', 'signature', 'legacy v1.1.0 Ed25519 signature does not verify', { algorithm_id: 'Ed25519' });
      warn('crypto', 'envelope.legacy', 'legacy v1.1.0 envelope (signature over merkleRoot|canonical, no digest field)');
    } else {
      const { seal: _s, sig: _l, ...for_sig } = bundle;
      if (envelope === 'disclosure') {
        const bytes = (digest_info(digest_alg) || { bits: 256 }).bits / 8, hashes = [];
        for (const l of disc.leaves) {
          if ('salt_b64u' in l) hashes.push(await pb_disclosure_leaf_hash(l.path, l.salt_b64u, pb_disclosure_value(bundle, l.path).value, digest_alg));
          else { const h = b64u_decode(l.leaf_b64u); if (h.length !== bytes) stop('MALFORMED', 'crypto', 'disclosure.leaf', `${l.path}: a withheld leaf is ${h.length} bytes, ${digest_alg} gives ${bytes}`); hashes.push(h); }
        }
        const st = await pb_disclosure_statement_digest(hashes, digest_alg);
        digest = st.digest;
        if (b64u_encode(digest) !== bundle.seal.digest_b64u) stop('DIGEST_MISMATCH', 'crypto', 'disclosure.root', `the ${disc.leaves.length} committed leaves give root ${st.root_b64u.slice(0, 16)}…, whose statement digest is not seal.digest_b64u — a disclosed value, salt or withheld leaf differs from what was sealed`, { algorithm_id: digest_alg });
      } else {
        digest = await digest_bytes(digest_alg, canonical_json(for_sig));
        if (b64u_encode(digest) !== bundle.seal.digest_b64u) stop('DIGEST_MISMATCH', 'crypto', 'digest', `${digest_alg} digest of the canonical bundle-without-seal does not match seal.digest_b64u — content changed after sealing`, { algorithm_id: digest_alg });
      }
      if (envelope === 'native') {
        const leaves = [canonical_json(bundle.hdr), canonical_json(bundle.meta), canonical_json(bundle.payload || {})];
        const root = b64u_encode(await merkle_root_alg(leaves, digest_alg));
        if (root !== bundle.merkleRoot) stop('DIGEST_MISMATCH', 'crypto', 'merkle_root', `computed Merkle root ${root.slice(0, 16)}… ≠ committed ${String(bundle.merkleRoot).slice(0, 16)}…`, { algorithm_id: digest_alg });
        signer_pub = o.pub_override || bundle.seal.pub_b64u;
      } else if (envelope === 'disclosure') {
        signer_pub = o.pub_override || bundle.seal.pub_b64u;
      } else {
        signer_pub = o.pub_override;
        if (!is_str(signer_pub) || !signer_pub) stop('SIDE_INFORMATION_MISSING', 'crypto', 'key.supplied', 'a key-beside envelope carries no key; the producer key must be supplied with it');
      }
      if (sig_alg === 'Ed25519') signer_pub = pb_ed25519_raw_key(signer_pub);
      anchor_signer(signer_pub, o.pub_override ? 'supplied' : 'bundle');
      let sig_ok = false;
      try {
        sig_ok = await pb_signature_ok(sig_alg, signer_pub, digest, bundle.seal.signature_b64u, ver);
      } catch (e) {
        if (/unimplemented|not available|unavailable/i.test(String(e && e.message))) stop('PROVIDER_UNAVAILABLE', 'crypto', 'provider', String(e.message), { algorithm_id: sig_alg });
        sig_ok = false;
      }
      /* witness: bound in the signed content, or legacy unbound */
      const wb = bundle.meta.witness_binding, w = bundle.seal.witness;
      if (wb !== undefined) {
        if (!is_obj(wb) || !is_str(wb.pub_b64u) || !is_str(wb.sig_alg)) stop('MALFORMED', 'crypto', 'witness.binding', 'meta.witness_binding must carry sig_alg and pub_b64u');
        if (!w) stop('INSUFFICIENT_SIGNATURES', 'crypto', 'witness.present', 'the signed content binds a witness and the seal carries none — witness removed after sealing');
        if (w.sig_alg !== wb.sig_alg || w.pub_b64u !== wb.pub_b64u) stop('UNEXPECTED_SIGNER', 'crypto', 'witness.key', 'the witness key differs from the one bound in the signed content — witness replaced after sealing');
      }
      /* the witness layer (dual-signature specification): both layers sign the same digest */
      let w_ok = null, w_alg = null;
      if (w) {
        if (!is_obj(w) || !is_str(w.sig_alg) || !is_str(w.pub_b64u) || !is_str(w.signature_b64u)) stop('MALFORMED', 'crypto', 'witness.shape', 'seal.witness must carry sig_alg, pub_b64u and signature_b64u');
        w_alg = norm_s(w.sig_alg); gate_alg(w_alg, 'algorithm.witness', sig_info);
        try { w_ok = await sig_verify(w_alg, digest, b64u_decode(w.signature_b64u), w_alg === 'Ed25519' ? pb_ed25519_raw_key(w.pub_b64u) : w.pub_b64u); } catch { w_ok = false; }
      }
      /* exactly one layer valid: the specification calls for investigation, not a verdict either way */
      if (w && sig_ok !== w_ok) stop('INDETERMINATE', 'crypto', 'witness.disagreement', `${sig_ok ? `primary ${sig_alg} valid, ${w_alg} witness INVALID` : `primary ${sig_alg} INVALID, ${w_alg} witness valid`} — the two layers disagree: partial key compromise, implementation mismatch or a targeted algorithm attack; requires investigation`, { algorithm_id: sig_ok ? w_alg : sig_alg });
      if (!sig_ok) {
        let note = '';
        try {
          if (sig_alg === 'Ed25519') {
            const { seal: _s2, sig: _l2, ...body } = bundle;
            if (await sig_verify('Ed25519', utf8(canonical_json(body)), b64u_decode(bundle.seal.signature_b64u), signer_pub)) note = ' (it verifies over the canonical message bytes instead of the digest — the June 2026 generator form, which the specification does not admit)';
          }
        } catch { /* diagnostic only */ }
        stop('INVALID_SIGNATURE', 'crypto', 'signature', `${sig_alg} signature over the ${digest_alg} digest does not verify${w ? ', and neither does the witness' : ''}${note}`, { algorithm_id: sig_alg, key_id: String(signer_pub).slice(0, 16) });
      }
      if (w) {
        if (wb === undefined) warn('crypto', 'witness.unbound', 'legacy dual-signature envelope: the witness key is not committed in the signed content, so its removal or replacement cannot be detected');
        step('crypto', 'Dual signature', `${sig_alg} primary ✓ + ${w_alg} witness ✓ over one ${digest_alg} digest`);
      }
      const req = Number.isFinite(o.required_signatures) ? o.required_signatures : 1;
      const have = 1 + (w ? 1 : 0);
      if (have < req) stop('INSUFFICIENT_SIGNATURES', 'crypto', 'signatures.count', `${have} valid signature(s), ${req} required`);
      step('crypto', 'Digest and signature', `${digest_alg} digest ✓ · ${sig_alg} signature ✓${envelope === 'native' ? ' · Merkle root ✓' : envelope === 'disclosure' ? ` · ${disc.leaves.length} committed leaves ✓` : ''}`);
      if (envelope === 'disclosure' && disc.withheld.length) warn('crypto', 'disclosure.withheld', `${disc.withheld.length} of ${disc.leaves.length} committed fields are withheld (${disc.withheld.join(', ')}): the verdict covers the disclosed fields; a withheld field is known only to be committed`);
      if ('_engine' in bundle.seal || '_engine_note' in bundle.seal) warn('crypto', 'seal.unsigned_note', `seal._engine${'_engine_note' in bundle.seal ? ' and seal._engine_note are unsigned notes' : ' is an unsigned note'} from the sealer (${bundle.seal._engine || ''}); no signature covers them`);
    }
    /* certificate (declared issuer certificate) */
    if (bundle.meta.issuer_certificate !== undefined) {
      const c = o.certificate_check;
      if (!c) stop('EVIDENCE_INCOMPLETE', 'crypto', 'certificate.check', 'the bundle declares an issuer certificate and no certificate check result was supplied');
      const map = { invalid: 'CERTIFICATE_INVALID', path_invalid: 'CERTIFICATE_PATH_INVALID', untrusted: 'CERTIFICATE_UNTRUSTED', revocation_indeterminate: 'CERTIFICATE_REVOCATION_INDETERMINATE' };
      if (map[c.status]) stop(map[c.status], 'crypto', 'certificate.' + c.status, c.message || `issuer certificate: ${c.status}`);
      if (c.status !== 'valid') stop('MALFORMED', 'crypto', 'certificate.status', `unrecognized certificate check status "${c.status}"`);
      step('crypto', 'Issuer certificate', 'certificate, path and trust ✓ (supplied check)');
    }
    /* time anchor (declared, or required by the profile) */
    /* entered when the bundle declares an anchor, its profile requires one, or the caller does (require_timestamp): a caller's
       requirement on a bundle that declares none is EVIDENCE_INCOMPLETE, not silently satisfied */
    if (bundle.meta.time_anchor !== undefined || pb_registry.anchored_profiles.includes(bundle.hdr.profile) || !!o.require_timestamp) {
      const t = o.timestamp_check, required = pb_registry.anchored_profiles.includes(bundle.hdr.profile) || !!o.require_timestamp;
      if (bundle.meta.time_anchor === undefined && required) stop('EVIDENCE_INCOMPLETE', 'crypto', 'timestamp.declared', `profile ${bundle.hdr.profile} requires a time anchor and the bundle declares none`);
      if (!t) { if (required) stop('TIMESTAMP_INDETERMINATE', 'crypto', 'timestamp.check', 'a time anchor is required and no anchor check result was supplied'); else warn('crypto', 'timestamp.unchecked', 'time anchor declared but not checked'); }
      else if (t.status === 'invalid') stop('TIMESTAMP_INVALID', 'crypto', 'timestamp.invalid', t.message || 'the time anchor does not commit to this bundle');
      else if (t.status === 'untrusted') stop('TIMESTAMP_UNTRUSTED', 'crypto', 'timestamp.untrusted', t.message || 'the time anchor is not from a trusted source');
      else if (t.status === 'pending') { if (required) stop('TIMESTAMP_INDETERMINATE', 'crypto', 'timestamp.pending', 'the time anchor is still pending confirmation'); warn('crypto', 'timestamp.pending', 'time anchor pending confirmation'); }
      else if (t.status === 'valid') step('crypto', 'Time anchor', `anchored at ${t.time} ✓`);
      else stop('MALFORMED', 'crypto', 'timestamp.status', `unrecognized timestamp check status "${t.status}"`);
    }

    if (signer && signer.basis === 'carried_by_bundle' && !o._integrity_only) warn('crypto', 'signer.self_carried', `the sealing key (${signer.key_id}…) is the one the bundle carries, and no expected signer, trust set or key was supplied: the bundle is intact under that key, which does not identify who holds it — supply expected_signer or a trust set to bind it`);
    if (o._integrity_only) return finish('VERIFIED', 'crypto', null);

    /* ── 5 boundary (validity window, then predicates) ───────────────────── */
    const exp = bundle.meta.expiration ?? bundle.meta.expires_at;
    if (exp !== undefined) { need_time('boundary', 'the bundle expiry'); const t = ts(exp); if (Number.isNaN(t)) stop('MALFORMED', 'boundary', 'validity.expiration', `expiration "${exp}" is not a timestamp`); if (t <= now_ms) stop('BUNDLE_EXPIRED', 'boundary', 'validity.expiration', `expired ${exp}`); }
    if (bundle.meta.not_before !== undefined) { need_time('boundary', 'the bundle start'); const t = ts(bundle.meta.not_before); if (Number.isNaN(t)) stop('MALFORMED', 'boundary', 'validity.not_before', `not_before "${bundle.meta.not_before}" is not a timestamp`); if (t > now_ms) stop('BUNDLE_NOT_YET_VALID', 'boundary', 'validity.not_before', `valid from ${bundle.meta.not_before}`); }
    const ctx = o.context || {};
    const bnd = bundle.meta.boundary;
    if (bnd !== undefined && bnd !== null) {
      const ok = pb_boundary_eval(bnd, ctx, now_ms, { need_time });
      if (!ok) stop('POLICY_DENIED', 'boundary', 'boundary', 'the boundary predicate is false for the supplied context — the artifact is outside its declared applicability');
      step('boundary', 'Boundary', 'predicate holds ✓');
    }

    /* ── 6 auxiliary data ────────────────────────────────────────────────── */
    if (bundle.meta.requires_side_attestations === true || (Array.isArray(bundle.meta.aux) && bundle.meta.aux.length)) {
      if (o.side_store_unreachable) stop('EXTERNAL_SERVICE_UNAVAILABLE', 'auxiliary', 'store', 'the side-information store is unreachable');
      if (bundle.meta.requires_side_attestations === true) {
        const sa = bundle.meta.side_attestations;
        if (!Array.isArray(sa) || !sa.length) stop('SIDE_INFORMATION_MISSING', 'auxiliary', 'side_attestations', 'required side attestations are absent');
        sa.forEach((a, i) => { if (!is_obj(a) || !['role', 'party', 'statement', 'signature_b64u'].every((k) => is_str(a[k]))) stop('EVIDENCE_INCOMPLETE', 'auxiliary', 'side_attestations.shape', `side_attestations[${i}] is incomplete`); });
      }
      for (const [i, x] of (Array.isArray(bundle.meta.aux) ? bundle.meta.aux : []).entries()) {
        const item = (o.aux_store || {})[x && x.id];
        if (item === undefined) stop('SIDE_INFORMATION_MISSING', 'auxiliary', 'aux.item', `aux[${i}] "${x && x.id}" was not supplied`);
        const d = b64u_encode(await digest_bytes(norm_d(x.digest_alg), typeof item === 'string' ? utf8(item) : item));
        if (d !== x.digest_b64u) stop('SIDE_INFORMATION_MISSING', 'auxiliary', 'aux.digest', `aux[${i}] does not match its declared digest`);
      }
      step('auxiliary', 'Auxiliary data', 'required side information present and matching ✓');
    }

    /* ── 7 lineage, with 8 budgets enforced at every step ────────────────── */
    const refs = Array.isArray(bundle.refs) ? bundle.refs : (Array.isArray(bundle.meta.refs) ? bundle.meta.refs : []);
    if (refs.length) {
      const budgets = Object.assign({ max_depth: Number.isFinite(o.max_depth) ? o.max_depth : 16, max_containers: 256, max_bytes: 64 << 20 }, o.budgets || {});
      const store = Object.assign({}, o.bundles || {});
      for (const p of (Array.isArray(o.parent_bundles) ? o.parent_bundles : [])) if (is_obj(p) && is_obj(p.hdr)) store[p.hdr.bundle_id] = p;
      /* Lineage is a DAG. Each distinct ancestor is resolved, digest-bound and integrity-checked once; every edge's digest
         commitment is checked; max_containers and max_bytes count distinct ancestors; max_depth bounds the longest path.
         A node met again on the current path is a cycle; met again off it, it is a shared ancestor already verified. */
      let seen = 0, bytes = 0;
      const height = new Map(), on_path = new Set();
      const bind_edge = async (ref, pid, p) => {
        if (is_obj(ref) && is_str(ref.parent_digest)) {
          const { seal: _ps, ...pw } = p;
          const pd = b64u_encode(await digest_bytes(norm_d(ref.digest_alg || ref.parent_digest_alg || 'SHA-256'), canonical_json(pw)));
          if (pd !== ref.parent_digest) stop('LINEAGE_INVALID', 'lineage', 'parent.digest', `parent ${pid} does not match the digest the child committed to`);
        }
      };
      const visit = async (b, bid, depth) => {
        on_path.add(bid); let h = 0;
        const rs = Array.isArray(b.refs) ? b.refs : (Array.isArray((b.meta || {}).refs) ? b.meta.refs : []);
        for (const [i, ref] of rs.entries()) {
          const pid = is_str(ref) ? ref : (ref && ref.parent_id);
          if (!is_str(pid)) stop('MALFORMED', 'lineage', 'ref.shape', `refs[${i}] has no parent_id`);
          if (on_path.has(pid)) stop('LINEAGE_CYCLE', 'lineage', 'cycle', `${pid} appears twice on one path from the root`);
          if (height.has(pid)) {
            if (depth + 1 + height.get(pid) > budgets.max_depth) stop('RESOURCE_EXHAUSTED', 'budget', 'max_depth', `lineage depth ${depth + 1 + height.get(pid)} > max_depth ${budgets.max_depth}`);
            await bind_edge(ref, pid, store[pid]);
            h = Math.max(h, 1 + height.get(pid));
            continue;
          }
          if (depth + 1 > budgets.max_depth) stop('RESOURCE_EXHAUSTED', 'budget', 'max_depth', `lineage depth ${depth + 1} > max_depth ${budgets.max_depth}`);
          if (o.lineage_store_unreachable) stop('ANCESTOR_UNAVAILABLE', 'lineage', 'store', 'the lineage store is unreachable');
          const p = store[pid];
          if (!p) stop('LINEAGE_MISSING', 'lineage', 'parent', `parent ${pid} is referenced and was not supplied`);
          seen += 1; bytes += utf8(canonical_json(p)).length;
          if (seen > budgets.max_containers) stop('RESOURCE_EXHAUSTED', 'budget', 'max_containers', `${seen} ancestors > max_containers ${budgets.max_containers}`);
          if (bytes > budgets.max_bytes) stop('RESOURCE_EXHAUSTED', 'budget', 'max_bytes', `${bytes} ancestor bytes > max_bytes ${budgets.max_bytes}`);
          await bind_edge(ref, pid, p);
          const parent_key = (o.parent_keys || {})[pid];
          const key_beside_parent = is_obj(p.seal) && !('pub_b64u' in p.seal) && !('merkleRoot' in p);
          if (key_beside_parent && !parent_key) {
            if (!(is_obj(ref) && is_str(ref.parent_digest))) stop('LINEAGE_INVALID', 'lineage', 'parent.unbound', `parent ${pid} carries no key and the child commits to no digest of it — nothing binds it`);
            warn('lineage', 'parent.signature_unchecked', `parent ${pid} is bound by the child's signed digest commitment; its own signature was not checked (no key supplied for it)`);
          } else {
            const pr = await verify_bundle(p, { _integrity_only: true, now: o.now, pub_override: parent_key, trust: o.trust });
            if (pr.code !== 'VERIFIED' && pr.code !== 'VERIFIED_WITH_WARNINGS') stop('LINEAGE_INVALID', 'lineage', 'parent.integrity', `parent ${pid} fails integrity: ${pr.code}`);
          }
          h = Math.max(h, 1 + await visit(p, pid, depth + 1));
        }
        on_path.delete(bid); height.set(bid, h); return h;
      };
      await visit(bundle, bundle.hdr.bundle_id, 0);
      step('lineage', 'Lineage', `${seen} ancestor(s) resolve, digest-bind and verify; no cycle; within budgets ✓`);
    }

    const get = (path) => { let cur = ctx; for (const k of String(path).split('.')) { if (!cur || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, k)) return [undefined, false]; cur = cur[k]; } return [cur, true]; };
    /* ── 9 policy ─────────────────────────────────────────────────────────── */
    const prof = bundle.hdr.profile;
    if (prof === 'PB-REGULATED-1') {
      const hitl = bundle.meta.hitl, sa = bundle.meta.side_attestations;
      if (!is_obj(hitl) && !(Array.isArray(sa) && sa.length)) stop('POLICY_DENIED', 'policy', 'regulated.approval', 'PB-REGULATED-1 requires a human approval (meta.hitl or side attestations)');
      const approvals = Array.isArray(bundle.meta.approvals) ? bundle.meta.approvals : [];
      for (const [i, a] of approvals.entries()) {
        if (is_str(a.expires_at)) { need_time('policy', 'an approval expiry'); if (ts(a.expires_at) <= now_ms) stop('POLICY_DENIED', 'policy', 'approval.expired', `approvals[${i}] expired ${a.expires_at}`); }
      }
    }
    if (Array.isArray(bundle.meta.policy_requires)) {
      for (const k of bundle.meta.policy_requires) {
        const [v, ok] = get(k);
        if (!ok) stop('POLICY_INDETERMINATE', 'policy', 'context.' + k, `policy needs context value "${k}" to decide and it was not supplied`);
        if (v === false) stop('POLICY_DENIED', 'policy', 'context.' + k, `policy requirement "${k}" is not met`);
      }
    }
    if (bundle.meta.claim_type === 'prediction' || prof === 'PB-PREDICTION-1') {
      if (!is_str(bundle.meta.falsification_condition) || !bundle.meta.falsification_condition) stop('EVIDENCE_INCOMPLETE', 'policy', 'prediction.falsification', 'a prediction must state its falsification condition');
      const obs = ctx.observation;
      if (obs === undefined) return finish('NULL', 'policy', { code: 'NULL', stage: 'policy', predicate: 'prediction.observation', message: 'no observation supplied yet — the prediction has no truth value at this time' });
      if (!is_obj(obs) || typeof obs.falsified !== 'boolean') stop('MALFORMED', 'policy', 'prediction.observation', 'context.observation must carry a boolean "falsified"');
      if (obs.falsified) stop('NEGATIVE', 'policy', 'prediction.falsified', 'the supplied observation falsifies the prediction');
      step('policy', 'Prediction', 'observation does not falsify the prediction ✓');
    }
    step('policy', 'Policy', `profile ${prof} ✓`);
    return finish('VERIFIED', 'policy', null);
  } catch (e) {
    if (e instanceof pb_verdict_stop) return finish(e.code, e.stage, e.cause);
    return finish('INTERNAL_ERROR', 'internal', { code: 'INTERNAL_ERROR', stage: 'internal', predicate: 'exception', message: String(e && e.stack || e).slice(0, 400) });
  }
}
async function pb_disclosure_seal(record, digest_alg, sig_alg, key) {
  const r = JSON.parse(JSON.stringify(record || {}));
  const hdr = Object.assign({}, r.hdr || {}, { spec_id: 'PROOFBUNDLE', spec_ver: '1.0.0', profile: pb_disclosure_profile });
  hdr.bundle_id = hdr.bundle_id || make_id();
  const meta = Object.assign({ created_at: new Date().toISOString() }, r.meta || {}, { canonical_encoding: 'PB-CANON-JSON-1', digest_alg, sig_alg });
  const payload = r.payload === undefined ? {} : r.payload;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('a disclosure payload is an object whose top-level fields are disclosed or withheld one by one');
  const bundle = { hdr, meta, payload };
  const paths = ['hdr', ...Object.keys(meta).map((k) => 'meta.' + k), ...Object.keys(payload).map((k) => 'payload.' + k)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const p of paths) if (!pb_disclosure_path_re.test(p)) throw new Error(`field name "${p}" cannot be a disclosure path (no dots in field names)`);
  const leaves = [], hashes = [];
  for (const p of paths) {
    const salt_b64u = b64u_encode(native_random(32));
    leaves.push({ path: p, salt_b64u });
    hashes.push(await pb_disclosure_leaf_hash(p, salt_b64u, pb_disclosure_value(bundle, p).value, digest_alg));
  }
  const st = await pb_disclosure_statement_digest(hashes, digest_alg);
  bundle.disclosure = { digest_alg, leaves };
  bundle.seal = { digest_alg, digest_b64u: b64u_encode(st.digest), sig_alg, pub_b64u: key.pub, signature_b64u: b64u_encode(await sig_sign(sig_alg, st.digest, key.priv)) };
  return bundle;
}
async function pb_disclosure_present(sealed, withhold) {
  const b = JSON.parse(JSON.stringify(sealed));
  const out = new Set(withhold || []);
  for (const p of out) {
    if (p === 'hdr') throw new Error('hdr is always disclosed');
    if (pb_disclosure_acted_on.includes(p.replace(/^meta\./, '')) && p.startsWith('meta.')) throw new Error(`${p} is acted on by verification and cannot be withheld`);
  }
  b.disclosure.leaves = await Promise.all(b.disclosure.leaves.map(async (l) => {
    if (!out.has(l.path) || !('salt_b64u' in l)) return l;
    const v = pb_disclosure_value(b, l.path);
    if (!v.present) throw new Error(`${l.path} is not in this bundle`);
    const h = await pb_disclosure_leaf_hash(l.path, l.salt_b64u, v.value, b.disclosure.digest_alg);
    const [sec, key] = [l.path.slice(0, l.path.indexOf('.')), l.path.slice(l.path.indexOf('.') + 1)];
    delete b[sec][key];
    return { path: l.path, leaf_b64u: b64u_encode(h) };
  }));
  return b;
}
async function pb_generate_conformance(progress) {
  const now = '2026-11-01T00:00:00Z', now_ms = Date.parse(now);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const lim = (typeof window !== 'undefined' && window.__pb_limit) || {};
  const digests = lim.digests || pb_digests.map((d) => d.id), sigs = lim.sigs || pb_sigs.map((s) => s.id);
  const keys = {}, others = {};
  for (const s of sigs) { if (progress) progress(`keygen ${s}`); keys[s] = await sig_keygen(s); others[s] = await sig_keygen(s); }
  const wit = await sig_keygen('Ed25519');
  const seal = async (d, s, extra_meta, extra) => {
    const b = Object.assign({ hdr: { profile: 'PB-INTEGRITY-1' }, meta: Object.assign({ producer_id: 'pb-conformance-1.0.0', created_at: '2026-11-01T00:00:00Z' }, extra_meta || {}), payload: { label: 'conformance', pair: `${d}|${s}` } }, clone(extra || {}));
    if (extra && extra.hdr) b.hdr = Object.assign({ profile: 'PB-INTEGRITY-1' }, extra.hdr);
    await seal_core(b, d, s, keys[s]); return b;
  };
  const cases = [];
  let n = 0;
  /* A verified result names what anchors the signer. Cases expected to verify are given the key they were sealed with as
     the expected signer unless the construction supplies its own anchor (trust set, supplied key) or tests its absence
     (anchor = false), so each verified case isolates the property it constructs. */
  const add = (d, s, expected, construction, bundle, opts, parents, anchor = true) => {
    n += 1;
    const o = Object.assign({ now: now }, opts || {});
    if (anchor && expected.startsWith('VERIFIED') && !o.expected_signer && !o.trust && !o.pub_override) o.expected_signer = keys[s].pub;
    cases.push({ id: `pb-1.0.0-${String(n).padStart(5, '0')}`, digest_alg: d, sig_alg: s, expected_verdict: expected, construction, bundle, opts: o, parents: parents || [] });
  };
  const flip = (b64) => { const x = b64u_decode(b64); x[x.length >> 1] ^= 0x01; return b64u_encode(x); };
  for (const d of digests) for (const s of sigs) {
    if (progress) progress(`${d} × ${s}`);
    const base = await seal(d, s);
    const classical = !!(pb_registry.algorithm_states[s]);
    add(d, s, 'VERIFIED', 'sealed by the client, unchanged', base);
    add(d, s, 'VERIFIED_WITH_WARNINGS', 'sealed by the client, verified with no expected signer, trust set or key (the key the bundle carries is all that was checked)', base, {}, [], false);
    { const r = clone(base); r.payload = { label: 'resealed by another key holder' }; delete r.seal; delete r.merkleRoot; await seal_core(r, d, s, others[s]);
      add(d, s, 'UNEXPECTED_SIGNER', 'content changed and resealed under another key; the expected signer is supplied', r, { expected_signer: keys[s].pub });
      add(d, s, 'UNKNOWN_SIGNER', 'content changed and resealed under another key; a trust set holding only the original key is supplied', r, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'original' }] } });
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'content changed and resealed under another key; nothing anchors the signer (intact under the key it carries, flagged as unanchored)', r, {}, [], false); }
    { const b = clone(base); b.seal.time_anchors = [{ kind: 'opentimestamps', proof_b64u: 'AAAA' }];
      add(d, s, 'MALFORMED', 'seal.time_anchors added after sealing (a field outside the seal schema, covered by no signature)', b); }
    { const b = clone(base); b.seal._engine = 'pure-js-fallback'; b.seal._engine_note = 'conformance';
      add(d, s, 'VERIFIED_WITH_WARNINGS', "seal carries the sealer's unsigned engine note (seal._engine, seal._engine_note)", b); }
    { /* base64url with nonzero unused trailing bits decodes to the same bytes: one bundle would have many byte forms */
      const odd = (x) => { if (typeof x !== 'string') return null; const l = b64u_decode(x).length; if (l % 3 === 0) return null;
        const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; const v = a.indexOf(x[x.length - 1]);
        return x.slice(0, -1) + a[v | 1]; };
      for (const f of ['signature_b64u', 'pub_b64u']) { const alt = odd(base.seal[f]); if (!alt) continue;
        const b = clone(base); b.seal[f] = alt; add(d, s, 'NONCANONICAL', `seal.${f} re-spelled with a nonzero unused trailing bit (same bytes, non-canonical base64url)`, b); } }
    { const b = clone(base); b.seal.witness = { sig_alg: 'Ed25519', pub_b64u: wit.pub, signature_b64u: b64u_encode(await sig_sign('Ed25519', b64u_decode(b.seal.digest_b64u), wit.priv)) };
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'valid witness added without a binding in the signed content (legacy dual-signature form)', b); }
    { const b = clone(base); delete b.hdr.profile; add(d, s, 'MALFORMED', 'hdr.profile deleted', b); }
    add(d, s, 'NONCANONICAL', 'the same bundle supplied as JSON text with whitespace', JSON.stringify(base, null, 1));
    { const b = clone(base); b.hdr.spec_ver = '1.1.0'; add(d, s, 'UNSUPPORTED_VERSION', 'native envelope claiming spec 1.1.0 (a legacy-only version)', b); }
    { const b = clone(base); b.hdr.spec_ver = '99.0.0'; add(d, s, 'UNKNOWN_VERSION', 'spec_ver 99.0.0', b); }
    { const b = clone(base); b.seal.digest_alg = b.meta.digest_alg = 'SM3'; add(d, s, 'UNSUPPORTED_ALGORITHM', 'digest_alg SM3 (registered, not implemented in this client)', b); }
    { const b = clone(base); b.seal.digest_alg = b.meta.digest_alg = 'SHA-999'; add(d, s, 'UNKNOWN_ALGORITHM', 'digest_alg SHA-999 (not registered)', b); }
    for (const ua of ['Falcon512', 'SLH-DSA-SHA2-128f']) { const b = clone(base); b.seal.sig_alg = b.meta.sig_alg = ua;
      add(d, s, 'UNSUPPORTED_ALGORITHM', `sig_alg ${ua} (registered; not executable in this client until its from-scratch implementation lands)`, b); }
    { const b = clone(base); b.seal.sig_alg = b.meta.sig_alg = 'Lamport-9'; add(d, s, 'UNKNOWN_ALGORITHM', 'sig_alg Lamport-9 (not registered)', b); }
    if (classical) {
      add(d, s, 'DEPRECATED_ALGORITHM', `verified in 2032 (after ${s} deprecation) with deprecated algorithms refused`, base, { now: '2032-06-01T00:00:00Z', reject_deprecated: true });
      add(d, s, 'VERIFIED_WITH_WARNINGS', `verified in 2032 (after ${s} deprecation), deprecated algorithms allowed for verification`, base, { now: '2032-06-01T00:00:00Z' });
      add(d, s, 'DEPRECATED_ALGORITHM', `verified in 2037 (after ${s} is disallowed) with no time anchor`, base, { now: '2037-06-01T00:00:00Z' });
    }
    { const b = clone(base); b.seal.digest_alg = b.meta.digest_alg = 'SHA-1'; add(d, s, 'FORBIDDEN_ALGORITHM', 'digest_alg SHA-1 (recognized and refused)', b); }
    add(d, s, 'FORBIDDEN_ALGORITHM', `${d} declared broken from 2026-10-01, no time anchor`, base, { broken_algorithms: { [d]: '2026-10-01T00:00:00Z' } });
    { const b = await seal(d, s, { time_anchor: { kind: 'opentimestamps' } });
      add(d, s, 'VERIFIED_WITH_WARNINGS', `${d} declared broken from 2026-10-01, trusted time anchor 2026-09-01 precedes the break (legacy use)`, b, { broken_algorithms: { [d]: '2026-10-01T00:00:00Z' }, timestamp_check: { status: 'valid', time: '2026-09-01T00:00:00Z' } });
      add(d, s, 'TIMESTAMP_INVALID', 'declared time anchor checks invalid', b, { timestamp_check: { status: 'invalid' } });
      add(d, s, 'TIMESTAMP_UNTRUSTED', 'declared time anchor from an untrusted source', b, { timestamp_check: { status: 'untrusted' } });
      add(d, s, 'TIMESTAMP_INDETERMINATE', 'time anchor required and still pending', b, { require_timestamp: true, timestamp_check: { status: 'pending' } }); }
    { const b = clone(base); b.payload = { label: 'changed after sealing' }; add(d, s, 'DIGEST_MISMATCH', 'payload changed after sealing', b); }
    { const b = clone(base); b.seal.signature_b64u = flip(b.seal.signature_b64u); add(d, s, 'INVALID_SIGNATURE', 'one signature byte flipped', b); }
    { const b = clone(base); delete b.seal.signature_b64u; add(d, s, 'MISSING_SIGNATURE', 'seal.signature_b64u deleted', b); }
    { const b = await seal(d, s, { witness_binding: { sig_alg: 'Ed25519', pub_b64u: wit.pub } });
      const w = { sig_alg: 'Ed25519', pub_b64u: wit.pub, signature_b64u: b64u_encode(await sig_sign('Ed25519', b64u_decode(b.seal.digest_b64u), wit.priv)) };
      const ok = clone(b); ok.seal.witness = w; add(d, s, 'VERIFIED', 'bound witness present and valid', ok);
      const wx = clone(ok); wx.seal.witness.note = 'unsigned'; add(d, s, 'MALFORMED', 'bound witness with a field outside the witness schema', wx);
      const rm = clone(b); add(d, s, 'INSUFFICIENT_SIGNATURES', 'bound witness removed after sealing', rm);
      const sw = clone(b); const ow = await sig_keygen('Ed25519'); sw.seal.witness = { sig_alg: 'Ed25519', pub_b64u: ow.pub, signature_b64u: b64u_encode(await sig_sign('Ed25519', b64u_decode(b.seal.digest_b64u), ow.priv)) };
      add(d, s, 'UNEXPECTED_SIGNER', 'bound witness replaced by another key after sealing', sw);
      const bad = clone(ok); bad.seal.witness.signature_b64u = flip(bad.seal.witness.signature_b64u); add(d, s, 'INDETERMINATE', 'bound witness signature flipped, primary valid (the layers disagree)', bad);
      const badp = clone(ok); badp.seal.signature_b64u = flip(badp.seal.signature_b64u); add(d, s, 'INDETERMINATE', 'primary signature flipped, bound witness valid (the layers disagree)', badp);
      const both = clone(bad); both.seal.signature_b64u = flip(both.seal.signature_b64u); add(d, s, 'INVALID_SIGNATURE', 'primary and bound witness signatures both flipped', both); }
    /* isolate each integrity check, so no check can mask another (found by the fault-planting run, 2026-11-01) */
    { const b = clone(base); b.seal.digest_b64u = flip(b.seal.digest_b64u);
      add(d, s, 'DIGEST_MISMATCH', 'seal.digest_b64u altered, content and signature untouched (isolates the digest comparison)', b); }
    { const b = clone(base); b.merkleRoot = flip(b.merkleRoot);
      const { seal: _s, sig: _l, ...for_sig } = b; const dg = await digest_bytes(d, canonical_json(for_sig));
      b.seal.digest_b64u = b64u_encode(dg); b.seal.signature_b64u = b64u_encode(await sig_sign(s, dg, keys[s].priv));
      add(d, s, 'DIGEST_MISMATCH', 'sealed and signed over a merkleRoot that is not the root of hdr/meta/payload (isolates the Merkle comparison)', b); }
    /* selective disclosure (PB-DISCLOSURE-1): one sealed record and presentations of it */
    { const rec = { hdr: { bundle_id: `disc-${d}-${s}` }, meta: { producer_id: 'pb-conformance-1.0.0', created_at: '2026-11-01T00:00:00Z', subject: 'record 7', expiration: '2027-06-01T00:00:00Z' },
        payload: { decision: 'yes', score: 0.93, note: 'free text' } };
      const full = await pb_disclosure_seal(rec, d, s, keys[s]);
      const part = await pb_disclosure_present(full, ['meta.subject', 'payload.decision']);
      const li = (b, p) => b.disclosure.leaves.findIndex((l) => l.path === p);
      add(d, s, 'VERIFIED', 'disclosure: every committed field disclosed', full);
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'disclosure: meta.subject and payload.decision withheld (the warning names them)', part);
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'disclosure: every field disclosed, nothing anchors the signer', full, {}, [], false);
      { const r2 = await pb_disclosure_seal(rec, d, s, others[s]); add(d, s, 'UNEXPECTED_SIGNER', 'disclosure: the same record sealed by another key, the original signer expected', r2, { expected_signer: keys[s].pub }); }
      { const b = clone(part); b.payload.note = 'changed'; add(d, s, 'DIGEST_MISMATCH', 'disclosure: a disclosed value changed', b); }
      { const b = clone(full); const i = li(b, 'payload.note'), j = li(b, 'payload.score'); const t = b.disclosure.leaves[i].salt_b64u;
        b.disclosure.leaves[i].salt_b64u = b.disclosure.leaves[j].salt_b64u; b.disclosure.leaves[j].salt_b64u = t; add(d, s, 'DIGEST_MISMATCH', 'disclosure: the salts of two disclosed fields swapped', b); }
      { const b = clone(part); const i = li(b, 'payload.decision'); b.disclosure.leaves[i].leaf_b64u = flip(b.disclosure.leaves[i].leaf_b64u); add(d, s, 'DIGEST_MISMATCH', 'disclosure: a withheld leaf hash altered', b); }
      { const b = clone(part); const i = li(b, 'payload.decision'); b.disclosure.leaves[i].leaf_b64u = b64u_encode(new Uint8Array(16)); add(d, s, 'MALFORMED', 'disclosure: a withheld leaf hash of the wrong length', b); }
      { const b = clone(full); b.seal.signature_b64u = flip(b.seal.signature_b64u); add(d, s, 'INVALID_SIGNATURE', 'disclosure: one signature byte flipped', b); }
      { const b = clone(full); b.payload.extra = 1; add(d, s, 'MALFORMED', 'disclosure: a payload field carried and not committed', b); }
      { const b = clone(full); b.merkleRoot = 'AAAA'; add(d, s, 'MALFORMED', 'disclosure: a top-level field outside the commitment', b); }
      { const b = clone(full); b.disclosure.leaves.push(clone(b.disclosure.leaves[1])); add(d, s, 'MALFORMED', 'disclosure: one path committed twice', b); }
      { const b = clone(full); b.disclosure.leaves.reverse(); add(d, s, 'NONCANONICAL', 'disclosure: leaves out of ascending path order', b); }
      { const b = clone(full); const i = li(b, 'hdr'); b.disclosure.leaves[i] = { path: 'hdr', leaf_b64u: b64u_encode(await pb_disclosure_leaf_hash('hdr', b.disclosure.leaves[i].salt_b64u, b.hdr, d)) };
        add(d, s, 'MALFORMED', 'disclosure: hdr withheld', b); }
      { const b = clone(full); b.disclosure.leaves[li(b, 'payload.score')].salt_b64u = b64u_encode(new Uint8Array(16).fill(7)); add(d, s, 'MALFORMED', 'disclosure: a 16-byte salt', b); }
      { const b = clone(full); b.disclosure.leaves[li(b, 'payload.score')].salt_b64u = b.disclosure.leaves[li(b, 'payload.note')].salt_b64u; add(d, s, 'MALFORMED', 'disclosure: one salt used for two leaves', b); }
      { const b = clone(full); delete b.payload.note; add(d, s, 'MALFORMED', 'disclosure: a field listed as disclosed is absent', b); }
      { const b = clone(part); b.payload.decision = 'yes'; add(d, s, 'MALFORMED', 'disclosure: a field listed as withheld is present', b); }
      { const b = clone(full); const i = li(b, 'meta.expiration');
        b.disclosure.leaves[i] = { path: 'meta.expiration', leaf_b64u: b64u_encode(await pb_disclosure_leaf_hash('meta.expiration', b.disclosure.leaves[i].salt_b64u, b.meta.expiration, d)) }; delete b.meta.expiration;
        add(d, s, 'EVIDENCE_INCOMPLETE', 'disclosure: meta.expiration withheld (verification acts on it)', b); }
      { const b = clone(base); b.hdr.profile = 'PB-DISCLOSURE-1'; add(d, s, 'MALFORMED', 'native envelope declaring the disclosure profile', b); }
      { const odd = (x) => { const l = b64u_decode(x).length; if (l % 3 === 0) return null; const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; return x.slice(0, -1) + a[a.indexOf(x[x.length - 1]) | 1]; };
        const b = clone(part); const i = li(b, 'payload.decision'); const alt = odd(b.disclosure.leaves[i].leaf_b64u);
        if (alt) { b.disclosure.leaves[i].leaf_b64u = alt; add(d, s, 'NONCANONICAL', 'disclosure: a withheld leaf hash re-spelled with a nonzero unused trailing bit', b); } } }
    add(d, s, 'UNEXPECTED_SIGNER', 'a different signer was expected', base, { expected_signer: others[s].pub });
    add(d, s, 'UNKNOWN_SIGNER', 'sealing key not in the supplied trust set', base, { trust: { keys: [{ pub_b64u: others[s].pub, key_id: 'other' }] } });
    add(d, s, 'REVOKED_KEY', 'sealing key revoked in the trust set', base, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k', status: 'revoked' }] } });
    add(d, s, 'EXPIRED_KEY', 'sealing key validity ended 2026-10-01', base, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k', not_after: '2026-10-01T00:00:00Z' }] } });
    add(d, s, 'KEY_NOT_YET_VALID', 'sealing key valid only from 2027-01-01', base, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k', not_before: '2027-01-01T00:00:00Z' }] } });
    { const b = await seal(d, s, { issuer_certificate: { issuer: 'conformance-ca', serial: '01' } });
      add(d, s, 'CERTIFICATE_INVALID', 'issuer certificate checks invalid', b, { certificate_check: { status: 'invalid' } });
      add(d, s, 'CERTIFICATE_PATH_INVALID', 'issuer certificate path invalid', b, { certificate_check: { status: 'path_invalid' } });
      add(d, s, 'CERTIFICATE_UNTRUSTED', 'issuer certificate chains to no trusted root', b, { certificate_check: { status: 'untrusted' } });
      add(d, s, 'CERTIFICATE_REVOCATION_INDETERMINATE', 'issuer certificate revocation status unavailable', b, { certificate_check: { status: 'revocation_indeterminate' } });
      add(d, s, 'EVIDENCE_INCOMPLETE', 'issuer certificate declared, no certificate check supplied', b); }
    { const b = await seal(d, s, { expiration: '2026-10-15T00:00:00Z' });
      add(d, s, 'BUNDLE_EXPIRED', 'meta.expiration 2026-10-15, verified 2026-11-01', b);
      add(d, s, 'INDETERMINATE', 'expiry must be evaluated, supplied time required and not given', b, { now: undefined, require_supplied_time: true }); }
    { const b = await seal(d, s, { not_before: '2027-01-01T00:00:00Z' }); add(d, s, 'BUNDLE_NOT_YET_VALID', 'meta.not_before 2027-01-01', b); }
    { const parent = await seal(d, s, {}, { hdr: { profile: 'PB-INTEGRITY-1', bundle_id: `parent-${d}-${s}` } });
      const { seal: _ps, ...pw } = parent; const pd = b64u_encode(await digest_bytes(d, canonical_json(pw)));
      const good = await seal(d, s, { refs: [{ parent_id: parent.hdr.bundle_id, parent_digest: pd, digest_alg: d }] }, { hdr: { profile: 'PB-LINEAGE-1' } });
      add(d, s, 'VERIFIED', 'child with one valid, digest-bound parent', good, {}, [parent]);
      const wrong = await seal(d, s, { refs: [{ parent_id: parent.hdr.bundle_id, parent_digest: flip(pd), digest_alg: d }] }, { hdr: { profile: 'PB-LINEAGE-1' } });
      add(d, s, 'LINEAGE_INVALID', 'child commits to a parent digest the supplied parent does not have', wrong, {}, [parent]);
      add(d, s, 'LINEAGE_MISSING', 'child references a parent that is not supplied', good, {}, []);
      add(d, s, 'ANCESTOR_UNAVAILABLE', 'lineage store unreachable', good, { lineage_store_unreachable: true }, [parent]);
      add(d, s, 'RESOURCE_EXHAUSTED', 'one parent, max_depth 0', good, { budgets: { max_depth: 0 } }, [parent]);
      const cid = `cycle-child-${d}-${s}`;
      const cp = await seal(d, s, { refs: [cid] }, { hdr: { profile: 'PB-LINEAGE-1', bundle_id: `cycle-parent-${d}-${s}` } });
      const cc = await seal(d, s, { refs: [cp.hdr.bundle_id] }, { hdr: { profile: 'PB-LINEAGE-1', bundle_id: cid } });
      add(d, s, 'LINEAGE_CYCLE', 'child → parent → child', cc, {}, [cp]); }
    /* lineage is a DAG: shared ancestors count once, every edge's digest is checked, depth is the longest path */
    { const dg = async (b) => { const { seal: _s, ...w } = b; return b64u_encode(await digest_bytes(d, canonical_json(w))); };
      const edge = async (b, bad) => ({ parent_id: b.hdr.bundle_id, parent_digest: bad ? flip(await dg(b)) : await dg(b), digest_alg: d });
      const l = { hdr: { profile: 'PB-LINEAGE-1' } };
      const r = await seal(d, s, {}, { hdr: { profile: 'PB-INTEGRITY-1', bundle_id: `dag-root-${d}-${s}` } });
      const a = await seal(d, s, { refs: [await edge(r)] }, { hdr: { profile: 'PB-LINEAGE-1', bundle_id: `dag-a-${d}-${s}` } });
      const node_b = await seal(d, s, { refs: [await edge(r)] }, { hdr: { profile: 'PB-LINEAGE-1', bundle_id: `dag-b-${d}-${s}` } });
      const bx = await seal(d, s, { refs: [await edge(r, true)] }, { hdr: { profile: 'PB-LINEAGE-1', bundle_id: `dag-bx-${d}-${s}` } });
      const c = await seal(d, s, { refs: [await edge(a), await edge(node_b)] }, l);
      add(d, s, 'VERIFIED', 'diamond: child → two parents → one shared root; max_containers 3 (three distinct ancestors, four paths)', c, { budgets: { max_containers: 3 } }, [a, node_b, r]);
      add(d, s, 'RESOURCE_EXHAUSTED', 'diamond with max_containers 2 (three distinct ancestors)', c, { budgets: { max_containers: 2 } }, [a, node_b, r]);
      const cx = await seal(d, s, { refs: [await edge(a), await edge(bx)] }, l);
      add(d, s, 'LINEAGE_INVALID', 'diamond whose second edge to the shared root commits to a wrong digest (root already verified through the first edge)', cx, {}, [a, bx, r]);
      const node_s = await seal(d, s, { refs: [await edge(r), await edge(a)] }, l);
      add(d, s, 'RESOURCE_EXHAUSTED', 'shortcut: child → root and child → parent → root, max_depth 1 (longest path 2; the root is first reached by the short edge)', node_s, { budgets: { max_depth: 1 } }, [a, r]);
      add(d, s, 'VERIFIED', 'shortcut with max_depth 2', node_s, { budgets: { max_depth: 2 } }, [a, r]);
      if (s === 'Ed25519') {
        /* a ladder 14 levels deep, two nodes per level, each referencing both nodes below: 28 ancestors, 2^14 paths */
        let below = [r], all = [r];
        for (let lv = 1; lv <= 14; lv++) { const row = [];
          for (const side of ['l', 'r']) row.push(await seal(d, s, { refs: await Promise.all(below.map((b) => edge(b))) }, { hdr: { profile: 'PB-LINEAGE-1', bundle_id: `ladder-${lv}${side}-${d}` } }));
          below = row; all = all.concat(row); }
        const top = await seal(d, s, { refs: await Promise.all(below.map((b) => edge(b))) }, l);
        add(d, s, 'VERIFIED', 'ladder DAG: 29 distinct ancestors over 2^15 paths, max_containers 29, max_depth 15', top, { budgets: { max_containers: 29, max_depth: 15 } }, all);
        add(d, s, 'RESOURCE_EXHAUSTED', 'ladder DAG with max_containers 28', top, { budgets: { max_containers: 28, max_depth: 15 } }, all);
      } }
    { const b = clone(base); b.meta.payload_sha256 = 'x'; delete b.payload; add(d, s, 'PAYLOAD_MISSING', 'meta commits to a payload digest, payload deleted', b); }
    { const b = await seal(d, s, { boundary: { all: [{ present: 'operator_id' }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'SIDE_INFORMATION_MISSING', 'boundary requires context operator_id, not supplied', b, { context: {} });
      add(d, s, 'VERIFIED', 'boundary requires context operator_id, supplied', b, { context: { operator_id: 'op-1' } }); }
    { const b = await seal(d, s, { boundary: { all: [{ equals: ['env', 'production'] }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'POLICY_DENIED', 'boundary env=production, context env=test', b, { context: { env: 'test' } }); }
    { const b = await seal(d, s, { policy_requires: ['approval_ok'] });
      add(d, s, 'POLICY_INDETERMINATE', 'policy needs context approval_ok, not supplied', b, { context: {} }); }
    add(d, s, 'LIMIT_EXCEEDED', 'max_bundle_bytes 100', base, { limits: { max_bundle_bytes: 100 } });
    add(d, s, 'PROVIDER_UNAVAILABLE', `provider for ${s} marked unavailable`, base, { unavailable_providers: [s] });
    { const b = await seal(d, s, { requires_side_attestations: true });
      add(d, s, 'EXTERNAL_SERVICE_UNAVAILABLE', 'side-information store unreachable', b, { side_store_unreachable: true }); }
    { const b = await seal(d, s, { claim_type: 'prediction', falsification_condition: 'observed value deviates from predicted value by more than 5%' }, { hdr: { profile: 'PB-PREDICTION-1' } });
      add(d, s, 'NULL', 'prediction with no observation supplied yet', b, { context: {} });
      add(d, s, 'NEGATIVE', 'prediction falsified by the supplied observation', b, { context: { observation: { falsified: true } } });
      add(d, s, 'VERIFIED', 'prediction not falsified by the supplied observation', b, { context: { observation: { falsified: false } } }); }
    { const b = clone(base); b.hdr.profile = 'PB-UNDEFINED-9'; add(d, s, 'NOT_DEFINED', 'profile PB-UNDEFINED-9', b); }
    /* boundary atom structure and three-valued connectives */
    { const b = await seal(d, s, { boundary: { all: [{ equals: ['env'] }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'MALFORMED', 'boundary atom equals with one operand (arity 2)', b, { context: { env: 'production' } }); }
    { const b = await seal(d, s, { boundary: { all: [{ teleport: ['env', 1] }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'NOT_DEFINED', 'boundary atom "teleport" is not defined', b, { context: { env: 'production' } }); }
    { const b = await seal(d, s, { boundary: { all: [{ present: 'operator_id' }, { equals: ['env', 'production'] }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'POLICY_DENIED', 'all(present operator_id, env=production): operator_id absent, env=test — the false conjunct decides', b, { context: { env: 'test' } }); }
    { const b = await seal(d, s, { boundary: { any: [{ present: 'operator_id' }, { equals: ['env', 'production'] }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'VERIFIED', 'any(present operator_id, env=production): operator_id absent, env=production — the true disjunct decides', b, { context: { env: 'production' } });
      add(d, s, 'SIDE_INFORMATION_MISSING', 'any(present operator_id, env=production): operator_id absent, env=test — undecided', b, { context: { env: 'test' } }); }
    /* the boundary atom table (SPEC.md "Boundary atoms"), clause by clause, once (on the first pair): each atom true,
       false, at both edges of every inclusive or strict bound, with an absent path, and with each shape refusal. The pair
       is the first one whose signature scheme has no migration dates, so a time-dependent atom is the only check that
       needs the verification time (an algorithm migration date would be reached first otherwise). */
    if (d === digests[0] && s === sigs.find((x) => !pb_registry.algorithm_states[x])) {
      const bcase = async (expected, what, boundary, context, opts) => {
        const b = await seal(d, s, { boundary }, { hdr: { profile: 'PB-BOUNDARY-1' } });
        add(d, s, expected, 'boundary atom table: ' + what, b, Object.assign({ context }, opts || {}));
      };
      const t = (iso) => iso, now = '2026-11-01T00:00:00Z';
      /* equals */
      await bcase('VERIFIED', 'equals, value equal', { equals: ['a', 'x'] }, { a: 'x' });
      await bcase('POLICY_DENIED', 'equals, value different', { equals: ['a', 'x'] }, { a: 'y' });
      await bcase('POLICY_DENIED', 'equals, path absent', { equals: ['a', 'x'] }, {});
      await bcase('VERIFIED', 'equals, objects equal as canonical JSON in another key order', { equals: ['o', { a: 2, b: 1 }] }, { o: { b: 1, a: 2 } });
      await bcase('POLICY_DENIED', 'equals, number 1 against string "1"', { equals: ['n', '1'] }, { n: 1 });
      await bcase('VERIFIED', 'equals, nested path', { equals: ['p.q', 3] }, { p: { q: 3 } });
      await bcase('MALFORMED', 'equals operand is not an array', { equals: 'a' }, { a: 'x' });
      await bcase('MALFORMED', 'equals operand empty', { equals: [] }, { a: 'x' });
      await bcase('MALFORMED', 'equals first operand is not a path string', { equals: [1, 'x'] }, { a: 'x' });
      await bcase('MALFORMED', 'equals with three operands', { equals: ['a', 'x', 'y'] }, { a: 'x' });
      /* present */
      await bcase('VERIFIED', 'present, value present', { present: 'a' }, { a: 'x' });
      await bcase('VERIFIED', 'present, value 0', { present: 'a' }, { a: 0 });
      await bcase('VERIFIED', 'present, value false', { present: 'a' }, { a: false });
      await bcase('SIDE_INFORMATION_MISSING', 'present, value null', { present: 'a' }, { a: null });
      await bcase('SIDE_INFORMATION_MISSING', 'present, value ""', { present: 'a' }, { a: '' });
      await bcase('SIDE_INFORMATION_MISSING', 'present, path absent', { present: 'a' }, {});
      /* in */
      await bcase('VERIFIED', 'in, value a member', { in: ['a', ['x', 'y']] }, { a: 'y' });
      await bcase('POLICY_DENIED', 'in, value not a member', { in: ['a', ['x', 'y']] }, { a: 'z' });
      await bcase('POLICY_DENIED', 'in, path absent', { in: ['a', ['x', 'y']] }, {});
      await bcase('MALFORMED', 'in, set is not an array', { in: ['a', 'x'] }, { a: 'x' });
      /* range: both ends included, numbers only */
      await bcase('VERIFIED', 'range, value at lo', { range: ['n', 1, 5] }, { n: 1 });
      await bcase('VERIFIED', 'range, value at hi', { range: ['n', 1, 5] }, { n: 5 });
      await bcase('POLICY_DENIED', 'range, value just below lo', { range: ['n', 1, 5] }, { n: 0.999 });
      await bcase('POLICY_DENIED', 'range, value just above hi', { range: ['n', 1, 5] }, { n: 5.001 });
      await bcase('POLICY_DENIED', 'range, value a numeric string', { range: ['n', 1, 5] }, { n: '3' });
      await bcase('POLICY_DENIED', 'range, path absent', { range: ['n', 1, 5] }, {});
      await bcase('MALFORMED', 'range, lo above hi', { range: ['n', 5, 1] }, { n: 3 });
      await bcase('MALFORMED', 'range, a bound is a string', { range: ['n', '1', 5] }, { n: 3 });
      await bcase('MALFORMED', 'range with two operands', { range: ['n', 1] }, { n: 3 });
      /* before / after: strict */
      await bcase('VERIFIED', 'before, one second earlier', { before: ['t', '2026-06-01T00:00:00Z'] }, { t: '2026-05-31T23:59:59Z' });
      await bcase('POLICY_DENIED', 'before, equal time', { before: ['t', '2026-06-01T00:00:00Z'] }, { t: '2026-06-01T00:00:00Z' });
      await bcase('POLICY_DENIED', 'after, equal time', { after: ['t', '2026-06-01T00:00:00Z'] }, { t: '2026-06-01T00:00:00Z' });
      await bcase('VERIFIED', 'after, one second later', { after: ['t', '2026-06-01T00:00:00Z'] }, { t: '2026-06-01T00:00:01Z' });
      await bcase('POLICY_DENIED', 'after, earlier', { after: ['t', '2026-06-01T00:00:00Z'] }, { t: '2026-05-01T00:00:00Z' });
      await bcase('POLICY_DENIED', 'before, context time does not parse', { before: ['t', '2026-06-01T00:00:00Z'] }, { t: 'soon' });
      await bcase('MALFORMED', 'before, bound is not a timestamp', { before: ['t', 'soon'] }, { t: '2026-05-31T23:59:59Z' });
      /* within: both ends included */
      await bcase('VERIFIED', 'within, at the start', { within: ['t', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'] }, { t: '2026-01-01T00:00:00Z' });
      await bcase('VERIFIED', 'within, at the end', { within: ['t', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'] }, { t: '2026-12-31T00:00:00Z' });
      await bcase('POLICY_DENIED', 'within, one second before the start', { within: ['t', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'] }, { t: '2025-12-31T23:59:59Z' });
      await bcase('POLICY_DENIED', 'within, one second after the end', { within: ['t', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'] }, { t: '2026-12-31T00:00:01Z' });
      await bcase('MALFORMED', 'within, a bound is not a timestamp', { within: ['t', '2026-01-01T00:00:00Z', 'later'] }, { t: '2026-06-01T00:00:00Z' });
      /* within_days: either side of now, ends included */
      await bcase('VERIFIED', 'within_days 30, exactly 30 days before now', { within_days: ['t', 30] }, { t: '2026-10-02T00:00:00Z' });
      await bcase('POLICY_DENIED', 'within_days 30, one second more than 30 days before now', { within_days: ['t', 30] }, { t: '2026-10-01T23:59:59Z' });
      await bcase('VERIFIED', 'within_days 30, exactly 30 days after now', { within_days: ['t', 30] }, { t: '2026-12-01T00:00:00Z' });
      await bcase('POLICY_DENIED', 'within_days 30, path absent', { within_days: ['t', 30] }, {});
      await bcase('MALFORMED', 'within_days, days is a string', { within_days: ['t', '30'] }, { t: now });
      /* expired / not_expired: at or before now / strictly after now */
      await bcase('VERIFIED', 'expired, time equal to now', { expired: 'x' }, { x: now });
      await bcase('POLICY_DENIED', 'expired, one second after now', { expired: 'x' }, { x: '2026-11-01T00:00:01Z' });
      await bcase('POLICY_DENIED', 'not_expired, time equal to now', { not_expired: 'x' }, { x: now });
      await bcase('VERIFIED', 'not_expired, one second after now', { not_expired: 'x' }, { x: '2026-11-01T00:00:01Z' });
      await bcase('POLICY_DENIED', 'expired, path absent', { expired: 'x' }, {});
      await bcase('POLICY_DENIED', 'not_expired, path absent', { not_expired: 'x' }, {});
      await bcase('MALFORMED', 'expired, value is not a timestamp', { expired: 'x' }, { x: 'never' });
      /* within_last (≤) / age_lt (<) */
      await bcase('VERIFIED', 'within_last 7d, exactly 7 days old', { within_last: ['t', '7d'] }, { t: '2026-10-25T00:00:00Z' });
      await bcase('POLICY_DENIED', 'within_last 7d, one second older', { within_last: ['t', '7d'] }, { t: '2026-10-24T23:59:59Z' });
      await bcase('POLICY_DENIED', 'age_lt 7d, exactly 7 days old', { age_lt: ['t', '7d'] }, { t: '2026-10-25T00:00:00Z' });
      await bcase('VERIFIED', 'age_lt 7d, one second younger', { age_lt: ['t', '7d'] }, { t: '2026-10-25T00:00:01Z' });
      await bcase('VERIFIED', 'within_last 2h with the context supplying _now', { within_last: ['t', '2h'] }, { t: '2026-06-01T10:00:00Z', _now: '2026-06-01T11:00:00Z' });
      await bcase('POLICY_DENIED', 'within_last 7d, path absent', { within_last: ['t', '7d'] }, {});
      await bcase('MALFORMED', 'within_last, duration "7 days"', { within_last: ['t', '7 days'] }, { t: now });
      await bcase('MALFORMED', 'age_lt, duration "7y" (no year unit)', { age_lt: ['t', '7y'] }, { t: now });
      /* connectives */
      await bcase('VERIFIED', 'all of nothing', { all: [] }, {});
      await bcase('POLICY_DENIED', 'any of nothing', { any: [] }, {});
      await bcase('VERIFIED', 'a top-level array is all', [{ equals: ['a', 'x'] }, { present: 'b' }], { a: 'x', b: 1 });
      await bcase('POLICY_DENIED', 'a top-level array is all: one false', [{ equals: ['a', 'x'] }, { present: 'b' }], { a: 'y', b: 1 });
      await bcase('SIDE_INFORMATION_MISSING', 'all(true, missing) is undecided', { all: [{ equals: ['a', 'x'] }, { present: 'b' }] }, { a: 'x' });
      await bcase('MALFORMED', 'all(false, malformed): the structural fault decides first', { all: [{ equals: ['a', 'x'] }, { range: ['n', 5, 1] }] }, { a: 'y', n: 3 });
      await bcase('VERIFIED', 'nested: any(all(false, true), all(true, true))', { any: [{ all: [{ equals: ['a', 'y'] }, { present: 'a' }] }, { all: [{ equals: ['a', 'x'] }, { present: 'a' }] }] }, { a: 'x' });
      await bcase('MALFORMED', 'all operand is not an array', { all: { equals: ['a', 'x'] } }, { a: 'x' });
      await bcase('MALFORMED', 'an atom with two operators', { equals: ['a', 'x'], present: 'a' }, { a: 'x' });
      await bcase('MALFORMED', 'an atom that is not an object', { all: [5] }, {});
      await bcase('NOT_DEFINED', 'atom "teleport" in a nested connective', { any: [{ all: [{ teleport: ['a', 1] }] }] }, {});
      await bcase('INDETERMINATE', 'a time atom when a supplied time is required and none is given', { before: ['t', '2026-06-01T00:00:00Z'] }, { t: '2026-05-01T00:00:00Z' }, { now: undefined, require_supplied_time: true });
      /* 2.x form */
      await bcase('VERIFIED', '2.x equals', { op: 'equals', path: 'a', value: 'x' }, { a: 'x' });
      await bcase('POLICY_DENIED', '2.x equals, different', { op: 'equals', path: 'a', value: 'x' }, { a: 'y' });
      await bcase('VERIFIED', '2.x present', { op: 'present', path: 'a' }, { a: 1 });
      await bcase('SIDE_INFORMATION_MISSING', '2.x present, absent', { op: 'present', path: 'a' }, {});
      await bcase('VERIFIED', '2.x in', { op: 'in', path: 'a', set: ['x', 'y'] }, { a: 'x' });
      await bcase('POLICY_DENIED', '2.x in, not a member', { op: 'in', path: 'a', set: ['x', 'y'] }, { a: 'z' });
      await bcase('VERIFIED', '2.x range at hi', { op: 'range', path: 'n', lo: 1, hi: 5 }, { n: 5 });
      await bcase('POLICY_DENIED', '2.x range, numeric string', { op: 'range', path: 'n', lo: 1, hi: 5 }, { n: '3' });
      await bcase('VERIFIED', '2.x after "now"', { op: 'after', path: 't', value: 'now' }, { t: '2026-11-01T00:00:01Z' });
      await bcase('POLICY_DENIED', '2.x before "now", equal time', { op: 'before', path: 't', value: 'now' }, { t: now });
      await bcase('VERIFIED', '2.x within_days 1, one day after now', { op: 'within_days', path: 't', days: 1 }, { t: '2026-11-02T00:00:00Z' });
      await bcase('NOT_DEFINED', '2.x "within" (no 2.x form)', { op: 'within', path: 't', value: now }, { t: now });
      await bcase('NOT_DEFINED', '2.x unknown operator', { op: 'teleport', path: 't' }, { t: now });
      await bcase('MALFORMED', '2.x range without hi', { op: 'range', path: 'n', lo: 1 }, { n: 1 });
      await bcase('MALFORMED', '2.x range, lo above hi', { op: 'range', path: 'n', lo: 5, hi: 1 }, { n: 3 });
      await bcase('MALFORMED', '2.x in, set not an array', { op: 'in', path: 'a', set: 'x' }, { a: 'x' });
      await bcase('MALFORMED', '2.x after, value not a timestamp or "now"', { op: 'after', path: 't', value: 'later' }, { t: now });
      await bcase('MALFORMED', '2.x within_days, days a string', { op: 'within_days', path: 't', days: '1' }, { t: now });
      await bcase('MALFORMED', '2.x equals with an extra key', { op: 'equals', path: 'a', value: 'x', note: 'unchecked' }, { a: 'x' });
      await bcase('MALFORMED', '2.x path empty', { op: 'present', path: '' }, { a: 1 });
    }
    /* every defined profile has a passing case, and each profile's own rule has a failing one */
    { const b = await seal(d, s, { boundary: { all: [{ equals: ['env', 'production'] }] } }, { hdr: { profile: 'PB-BOUNDARY-1' } });
      add(d, s, 'VERIFIED', 'PB-BOUNDARY-1, boundary holds', b, { context: { env: 'production' } }); }
    for (const prof of ['PB-AI-MODEL-1', 'PB-ARTIFACT-1', 'PB-ARCHIVE-1', 'PB-VERIFY-REPORT-1']) {
      const b = await seal(d, s, {}, { hdr: { profile: prof } }); add(d, s, 'VERIFIED', `${prof}, sealed by the client`, b); }
    { const hitl = { role: 'reviewer', party: 'pb-conformance', decision: 'approved', decided_at: '2026-10-31T12:00:00Z' };
      const ok = await seal(d, s, { hitl }, { hdr: { profile: 'PB-REGULATED-1' } });
      add(d, s, 'VERIFIED', 'PB-REGULATED-1 with a human approval (meta.hitl)', ok);
      const no = await seal(d, s, {}, { hdr: { profile: 'PB-REGULATED-1' } });
      add(d, s, 'POLICY_DENIED', 'PB-REGULATED-1 without any human approval', no);
      const exp = await seal(d, s, { hitl, approvals: [{ by: 'reviewer', expires_at: '2026-10-20T00:00:00Z' }] }, { hdr: { profile: 'PB-REGULATED-1' } });
      add(d, s, 'POLICY_DENIED', 'PB-REGULATED-1 approval expired 2026-10-20', exp);
      if (classical) add(d, s, 'DEPRECATED_ALGORITHM', `PB-REGULATED-1 verified in 2032: the profile refuses deprecated ${s}`, ok, { now: '2032-06-01T00:00:00Z' }); }
    { const anch = await seal(d, s, { time_anchor: { kind: 'opentimestamps' } }, { hdr: { profile: 'PB-INTEGRITY-TEMPORAL-1' } });
      add(d, s, 'VERIFIED', 'PB-INTEGRITY-TEMPORAL-1 with a valid trusted time anchor', anch, { timestamp_check: { status: 'valid', time: '2026-10-31T00:00:00Z' } });
      add(d, s, 'TIMESTAMP_INDETERMINATE', 'PB-INTEGRITY-TEMPORAL-1, anchor declared, no anchor check supplied', anch);
      const none = await seal(d, s, {}, { hdr: { profile: 'PB-INTEGRITY-TEMPORAL-1' } });
      add(d, s, 'EVIDENCE_INCOMPLETE', 'PB-INTEGRITY-TEMPORAL-1 declares no time anchor', none, { timestamp_check: { status: 'valid', time: '2026-10-31T00:00:00Z' } }); }
    /* key-beside envelope (1.0.0): no merkleRoot, no key in the seal; the key is supplied beside it */
    { const kb = { hdr: { bundle_id: `kb-${d}-${s}`, profile: 'PB-INTEGRITY-1', spec_id: 'PROOFBUNDLE', spec_ver: '1.0.0' },
        meta: { producer_id: 'pb-conformance-1.0.0', created_at: '2026-11-01T00:00:00Z', canonical_encoding: 'PB-CANON-JSON-1', digest_alg: d, sig_alg: s },
        payload: b64u_encode(utf8(`key-beside ${d} ${s}`)), refs: [] };
      const dg = await digest_bytes(d, canonical_json(kb));
      kb.seal = { digest_alg: d, digest_b64u: b64u_encode(dg), sig_alg: s, signature_b64u: b64u_encode(await sig_sign(s, dg, keys[s].priv)) };
      add(d, s, 'VERIFIED', 'key-beside envelope, producer key supplied', kb, { pub_override: keys[s].pub });
      add(d, s, 'SIDE_INFORMATION_MISSING', 'key-beside envelope, no key supplied', kb);
      add(d, s, 'INVALID_SIGNATURE', 'key-beside envelope, a different key supplied', kb, { pub_override: others[s].pub });
      const t = clone(kb); t.payload = b64u_encode(utf8('changed')); add(d, s, 'DIGEST_MISMATCH', 'key-beside envelope, payload changed after sealing', t, { pub_override: keys[s].pub }); }
    /* pre-release native bundle (spec_ver 2.1.0, written by builds before 1.0.0): read for continuity, with a warning */
    { const pr = clone(base); delete pr.seal; delete pr.merkleRoot; pr.hdr.spec_ver = '2.1.0';
      pr.merkleRoot = b64u_encode(await merkle_root_alg([canonical_json(pr.hdr), canonical_json(pr.meta), canonical_json(pr.payload || {})], d));
      const dg = await digest_bytes(d, canonical_json(pr));
      const sg = pb_registry.rsa_pss_hash[s] ? pb_core['crypto/rsa-pss.mjs'].rsa_pss_sign(b64u_decode(keys[s].priv), dg, native_random) : await sig_sign(s, dg, keys[s].priv);
      pr.seal = { digest_alg: d, digest_b64u: b64u_encode(dg), sig_alg: s, pub_b64u: keys[s].pub, signature_b64u: b64u_encode(sg) };
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'pre-release spec_ver 2.1.0 native bundle (RSA-PSS, if any, with SHA-256 as those builds wrote it)', pr); }
  }
  /* legacy 1.1.0 envelope (Ed25519 over merkleRoot|canonical, SHA-256 Merkle); independent of the pair matrix */
  if (sigs.includes('Ed25519')) {
    const lk = keys['Ed25519'];
    const leg = { hdr: { bundle_id: 'legacy-1.1.0', profile: 'PB-INTEGRITY-1', spec_id: 'PROOFBUNDLE', spec_ver: '1.1.0' }, meta: { created_at: '2026-11-01T00:00:00Z' }, payload: { note: 'legacy envelope' } };
    leg.merkleRoot = b64u_encode(await merkle_root_alg([canonical_json(leg.hdr), canonical_json(leg.meta), canonical_json(leg.payload)], 'SHA-256'));
    const lsig = await sig_sign('Ed25519', utf8(leg.merkleRoot + '|' + canonical_json(leg)), lk.priv);
    leg.sig = { alg: 'ED25519', pub: lk.pub, sig: b64u_encode(lsig) };
    add('SHA-256', 'Ed25519', 'VERIFIED_WITH_WARNINGS', 'legacy 1.1.0 envelope, unchanged', leg);
    const lt = clone(leg); lt.payload = { note: 'changed' }; add('SHA-256', 'Ed25519', 'INVALID_SIGNATURE', 'legacy 1.1.0 envelope, payload changed after signing', lt);
    const ln = clone(leg); ln.hdr.spec_ver = '2.1.0'; add('SHA-256', 'Ed25519', 'UNSUPPORTED_VERSION', 'legacy envelope claiming spec 2.1.0', ln);
    add('SHA-256', 'Ed25519', 'UNEXPECTED_SIGNER', 'legacy 1.1.0 envelope, another expected signer supplied', leg, { expected_signer: others['Ed25519'].pub });
    const lx = clone(leg); lx.sig.time_anchor = 'unsigned'; add('SHA-256', 'Ed25519', 'MALFORMED', 'legacy sig with a field outside its schema', lx);
  }
  /* nesting beyond the verifier's limit, as an object and as text: a refusal with a limit, never an internal error */
  if (sigs.length && digests.length) {
    const d = digests[0], s = sigs[0]; let deep = {}; for (let i = 0; i < 600; i++) deep = { n: deep };
    const b = await seal(d, s); b.payload = deep;
    add(d, s, 'LIMIT_EXCEEDED', 'payload nested 600 deep, supplied as an object', b);
    add(d, s, 'LIMIT_EXCEEDED', 'payload nested 600 deep, supplied as JSON text', JSON.stringify(b));
  }
  /* structure, limits at their exact edges, and every non-canonical base64url spelling the verifier must refuse
     (from the mechanical mutation run of 2026-11-02: none of these had a case) */
  if (sigs.length && digests.length) {
    const d = digests[0], s = sigs[0];
    const b0 = await seal(d, s);
    const txt = canonical_json(b0);
    add(d, s, 'MALFORMED', 'structure: text that is not JSON', txt.slice(0, 40));
    add(d, s, 'MALFORMED', 'structure: JSON text that is an array', '[1,2]');
    add(d, s, 'MALFORMED', 'structure: JSON text that is a string', '"bundle"');
    { const b = clone(b0); delete b.hdr; add(d, s, 'MALFORMED', 'structure: hdr absent', b); }
    { const b = clone(b0); b.hdr = 'PB'; add(d, s, 'MALFORMED', 'structure: hdr is a string', b); }
    { const b = clone(b0); delete b.hdr.bundle_id; add(d, s, 'MALFORMED', 'structure: hdr.bundle_id absent', b); }
    { const b = clone(b0); delete b.hdr.spec_ver; add(d, s, 'MALFORMED', 'structure: hdr.spec_ver absent', b); }
    { const b = clone(b0); delete b.meta; add(d, s, 'MALFORMED', 'structure: meta absent', b); }
    { const b = clone(b0); b.hdr.spec_id = 'OTHER'; add(d, s, 'MALFORMED', 'structure: hdr.spec_id is not PROOFBUNDLE', b); }
    { const b = clone(b0); delete b.hdr.spec_id; add(d, s, 'MALFORMED', 'structure: hdr.spec_id absent on a sealed (non-legacy) bundle', b); }
    { const b = clone(b0); delete b.seal; add(d, s, 'MISSING_SIGNATURE', 'structure: no seal and no sig', b); }
    { const b = clone(b0); b.seal = 'sealed'; add(d, s, 'MALFORMED', 'structure: seal is a string', b); }
    { const b = clone(b0); delete b.seal.digest_alg; add(d, s, 'MALFORMED', 'structure: seal.digest_alg absent', b); }
    { const b = clone(b0); delete b.seal.pub_b64u; add(d, s, 'MALFORMED', 'structure: a native seal without its key', b); }
    { const b = clone(b0); b.seal.digest_b64u += '='; add(d, s, 'MALFORMED', 'structure: seal.digest_b64u with padding (not the base64url alphabet)', b); }
    { const b = clone(b0); b.meta.digest_alg = digests.find((x) => x !== d) || 'SHA-512'; add(d, s, 'MALFORMED', 'structure: meta and seal name different digest algorithms', b); }
    { const b = clone(b0); b.seal._engine = 7; add(d, s, 'MALFORMED', 'structure: seal._engine is not a string', b); }
    { const b = clone(b0); b.seal.signature_b64u = ''; add(d, s, 'MISSING_SIGNATURE', 'structure: seal.signature_b64u empty', b); }
    { const b = clone(b0); b.seal.signature_b64u = 12345; add(d, s, 'MISSING_SIGNATURE', 'structure: seal.signature_b64u a number', b); }
    { const b = clone(b0); b.seal.digest_alg = ''; add(d, s, 'MALFORMED', 'structure: seal.digest_alg empty', b); }
    { const b = clone(b0); b.seal.pub_b64u = 12345; add(d, s, 'MALFORMED', 'structure: seal.pub_b64u a number', b); }
    { const b = clone(b0); b.seal.pub_b64u += '='; add(d, s, 'MALFORMED', 'structure: seal.pub_b64u with padding (not the base64url alphabet)', b); }
    { const b = clone(b0); b.seal.signature_b64u = '+' + b.seal.signature_b64u.slice(1); add(d, s, 'MALFORMED', 'structure: seal.signature_b64u with a "+" (not the base64url alphabet)', b); }
    { const b = clone(b0); b.payload = null; add(d, s, 'PAYLOAD_MISSING', 'structure: native payload null', b); }
    { const b = clone(b0); b.meta.sig_alg = sigs.find((x) => x !== s) || 'Ed448'; add(d, s, 'MALFORMED', 'structure: meta and seal name different signature algorithms', b); }
    /* Unicode NFC: a string or a key that is not NFC has another byte form that reads the same */
    { const b = clone(b0); b.payload.label = 'café'; add(d, s, 'NONCANONICAL', 'canonical: a payload string not in NFC (e + combining acute)', b); }
    { const b = clone(b0); b.payload['clé'] = 'x'; add(d, s, 'NONCANONICAL', 'canonical: a payload key not in NFC', b); }
    { const b = await seal(d, s, {}, { payload: { label: 'café' } }); add(d, s, 'VERIFIED', 'canonical: a payload string already in NFC (precomposed é)', b); }
    { const b = clone(b0); b.meta.canonical_encoding = 'XML-C14N'; add(d, s, 'NOT_DEFINED', 'gating: canonical_encoding XML-C14N is not defined', b); }
    { const b = await seal(d, s, { encryption: { kem: 'ML-KEM-768' } }); add(d, s, 'VERIFIED', 'gating: meta.encryption names ML-KEM-768 (registered key encapsulation)', b); }
    { const b = await seal(d, s, { encryption: { kem: 'RSA-OAEP-9' } }); add(d, s, 'UNKNOWN_ALGORITHM', 'gating: meta.encryption names an unregistered key encapsulation', b); }
    { const b = await seal(d, s, { payload_sha256: 'committed' }); add(d, s, 'VERIFIED', 'structure: meta.payload_sha256 with the payload present', b); }
    { const b = await seal(d, s, { witness_binding: { sig_alg: 'Ed25519' } }); add(d, s, 'MALFORMED', 'crypto: meta.witness_binding without a key', b); }
    /* the signer: a supplied key overrides the key the bundle carries; a trust set anchors on its own; validity windows at their edges */
    add(d, s, 'INVALID_SIGNATURE', 'signer: native bundle verified under a supplied key that did not seal it', b0, { pub_override: others[s].pub });
    add(d, s, 'VERIFIED', 'signer: native bundle verified under its own key, supplied', b0, { pub_override: keys[s].pub });
    add(d, s, 'VERIFIED', 'signer: the trust set holds the sealing key (no expected signer)', b0, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k' }] } });
    add(d, s, 'VERIFIED_WITH_WARNINGS', 'signer: the key is not in a trust set that does not require it (unanchored)', b0, { trust: { keys: [{ pub_b64u: others[s].pub, key_id: 'o' }], require_known: false } });
    add(d, s, 'VERIFIED', 'signer: key validity ends exactly at the verification time (still valid)', b0, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k', not_after: now }] } });
    add(d, s, 'VERIFIED', 'signer: key validity starts exactly at the verification time (already valid)', b0, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k', not_before: now }] } });
    add(d, s, 'EXPIRED_KEY', 'signer: key validity ended one second before the verification time', b0, { trust: { keys: [{ pub_b64u: keys[s].pub, key_id: 'k', not_after: '2026-10-31T23:59:59Z' }] } });
    { const kbb = { hdr: { bundle_id: 'kb-structure', profile: 'PB-INTEGRITY-1', spec_id: 'PROOFBUNDLE', spec_ver: '1.0.0' }, meta: { created_at: now, digest_alg: d, sig_alg: s }, refs: [] };
      const dg = await digest_bytes(d, canonical_json(kbb));
      kbb.seal = { digest_alg: d, digest_b64u: b64u_encode(dg), sig_alg: s, signature_b64u: b64u_encode(await sig_sign(s, dg, keys[s].priv)) };
      add(d, s, 'PAYLOAD_MISSING', 'structure: key-beside envelope without a payload', kbb, { pub_override: keys[s].pub });
      const kr = clone(kbb); kr.payload = 'eA'; kr.refs = 'none'; add(d, s, 'MALFORMED', 'structure: key-beside refs not an array', kr, { pub_override: keys[s].pub }); }
    /* every stage clause after the signature, at its edges (from the same mutation run) */
    const later = '2026-11-01T00:00:01Z', earlier = '2026-10-31T23:59:59Z';
    { const b = clone(b0); b.seal._engine = 'pure-js-fallback'; add(d, s, 'VERIFIED_WITH_WARNINGS', 'seal: the engine note without _engine_note', b); }
    { const b = clone(b0); b.seal._engine_note = 'conformance'; add(d, s, 'VERIFIED_WITH_WARNINGS', 'seal: _engine_note without _engine', b); }
    add(d, s, 'INSUFFICIENT_SIGNATURES', 'signatures: two required, the primary alone present', b0, { required_signatures: 2 });
    add(d, s, 'VERIFIED', 'signatures: one required, stated explicitly', b0, { required_signatures: 1 });
    { const wb = await seal(d, s, { witness_binding: { sig_alg: 'Ed25519', pub_b64u: wit.pub } });
      wb.seal.witness = { sig_alg: 'Ed25519', pub_b64u: wit.pub, signature_b64u: b64u_encode(await sig_sign('Ed25519', b64u_decode(wb.seal.digest_b64u), wit.priv)) };
      add(d, s, 'VERIFIED', 'signatures: two required, primary and bound witness both valid', wb, { required_signatures: 2 });
      add(d, s, 'INSUFFICIENT_SIGNATURES', 'signatures: three required, two present', wb, { required_signatures: 3 }); }
    { const b = await seal(d, s, { issuer_certificate: { issuer: 'conformance-ca', serial: '02' } });
      add(d, s, 'VERIFIED', 'certificate: declared and checked valid', b, { certificate_check: { status: 'valid' } });
      add(d, s, 'MALFORMED', 'certificate: a check status that is not defined', b, { certificate_check: { status: 'probably' } }); }
    { const b = await seal(d, s, { time_anchor: { kind: 'opentimestamps' } });
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'timestamp: declared, not required, no check supplied', b);
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'timestamp: declared, not required, check pending', b, { timestamp_check: { status: 'pending' } });
      add(d, s, 'VERIFIED', 'timestamp: declared and checked valid', b, { timestamp_check: { status: 'valid', time: '2026-10-01T00:00:00Z' } });
      add(d, s, 'MALFORMED', 'timestamp: a check status that is not defined', b, { timestamp_check: { status: 'probably' } });
      add(d, s, 'TIMESTAMP_INDETERMINATE', 'timestamp: required by the caller, declared, no check supplied', b, { require_timestamp: true }); }
    add(d, s, 'EVIDENCE_INCOMPLETE', 'timestamp: required by the caller, none declared', b0, { require_timestamp: true });
    { const b = await seal(d, s, {}, { hdr: { profile: 'PB-INTEGRITY-TEMPORAL-1' } }); add(d, s, 'EVIDENCE_INCOMPLETE', 'timestamp: PB-INTEGRITY-TEMPORAL-1 with no time anchor declared', b); }
    { const b = await seal(d, s, { time_anchor: { kind: 'opentimestamps' } }, { hdr: { profile: 'PB-INTEGRITY-TEMPORAL-1' } });
      add(d, s, 'TIMESTAMP_INDETERMINATE', 'timestamp: PB-INTEGRITY-TEMPORAL-1, anchor declared, no check supplied', b);
      add(d, s, 'VERIFIED', 'timestamp: PB-INTEGRITY-TEMPORAL-1, anchor checked valid', b, { timestamp_check: { status: 'valid', time: '2026-10-01T00:00:00Z' } }); }
    for (const [k, v, expected, what] of [['expiration', 'soon', 'MALFORMED', 'meta.expiration not a timestamp'], ['expiration', now, 'BUNDLE_EXPIRED', 'meta.expiration exactly the verification time'],
        ['expiration', later, 'VERIFIED', 'meta.expiration one second after the verification time'], ['expires_at', now, 'BUNDLE_EXPIRED', 'meta.expires_at exactly the verification time'],
        ['not_before', 'soon', 'MALFORMED', 'meta.not_before not a timestamp'], ['not_before', now, 'VERIFIED', 'meta.not_before exactly the verification time'],
        ['not_before', later, 'BUNDLE_NOT_YET_VALID', 'meta.not_before one second after the verification time']]) {
      const b = await seal(d, s, { [k]: v }); add(d, s, expected, 'validity: ' + what, b); }
    { const att = { role: 'reviewer', party: 'pb-conformance', statement: 'reviewed', signature_b64u: 'AAAA' };
      add(d, s, 'SIDE_INFORMATION_MISSING', 'auxiliary: side attestations required, none carried', await seal(d, s, { requires_side_attestations: true }));
      add(d, s, 'SIDE_INFORMATION_MISSING', 'auxiliary: side attestations required, an empty list', await seal(d, s, { requires_side_attestations: true, side_attestations: [] }));
      add(d, s, 'EVIDENCE_INCOMPLETE', 'auxiliary: a side attestation without its signature', await seal(d, s, { requires_side_attestations: true, side_attestations: [{ role: 'reviewer', party: 'p', statement: 's' }] }));
      add(d, s, 'VERIFIED', 'auxiliary: side attestations required and complete', await seal(d, s, { requires_side_attestations: true, side_attestations: [att] }));
      add(d, s, 'VERIFIED', 'auxiliary: side attestations carried, not required', await seal(d, s, { side_attestations: [{ role: 'r' }] })); }
    { const item = 'auxiliary item one', ad = b64u_encode(await digest_bytes(d, utf8(item)));
      const b = await seal(d, s, { aux: [{ id: 'a1', digest_alg: d, digest_b64u: ad }] });
      add(d, s, 'VERIFIED', 'auxiliary: aux item supplied and matching its digest', b, { aux_store: { a1: item } });
      add(d, s, 'SIDE_INFORMATION_MISSING', 'auxiliary: aux item not supplied', b, { aux_store: {} });
      add(d, s, 'SIDE_INFORMATION_MISSING', 'auxiliary: aux item supplied with other bytes', b, { aux_store: { a1: item + '.' } });
      add(d, s, 'EXTERNAL_SERVICE_UNAVAILABLE', 'auxiliary: aux store unreachable', b, { side_store_unreachable: true }); }
    /* lineage clauses */
    { const lp = { hdr: { profile: 'PB-LINEAGE-1' } };
      const par = await seal(d, s, {}, { hdr: { profile: 'PB-INTEGRITY-1', bundle_id: 'lin-parent' } });
      const kid = await seal(d, s, { refs: ['lin-parent'] }, lp);
      add(d, s, 'VERIFIED', 'lineage: a parent referenced by id alone, its integrity verified', kid, {}, [par]);
      add(d, s, 'VERIFIED', 'lineage: the parent supplied in the bundle store (opts.bundles)', kid, { bundles: { 'lin-parent': par } });
      const bad = clone(par); bad.payload = { label: 'changed' };
      add(d, s, 'LINEAGE_INVALID', 'lineage: a parent referenced by id whose own integrity fails', kid, {}, [bad]);
      add(d, s, 'MALFORMED', 'lineage: a reference with no parent_id', await seal(d, s, { refs: [{ parent_digest: 'x' }] }, lp), {}, [par]);
      add(d, s, 'RESOURCE_EXHAUSTED', 'lineage: one parent, opts.max_depth 0', kid, { max_depth: 0 }, [par]);
      add(d, s, 'RESOURCE_EXHAUSTED', 'lineage: ancestor bytes over max_bytes', kid, { budgets: { max_bytes: 10 } }, [par]);
      add(d, s, 'VERIFIED', 'lineage: ancestor bytes exactly max_bytes', kid, { budgets: { max_bytes: utf8(canonical_json(par)).length } }, [par]);
      const kbp = { hdr: { bundle_id: 'lin-kb-parent', profile: 'PB-INTEGRITY-1', spec_id: 'PROOFBUNDLE', spec_ver: '1.0.0' }, meta: { created_at: now, digest_alg: d, sig_alg: s }, payload: 'eA', refs: [] };
      const kdg = await digest_bytes(d, canonical_json(kbp));
      kbp.seal = { digest_alg: d, digest_b64u: b64u_encode(kdg), sig_alg: s, signature_b64u: b64u_encode(await sig_sign(s, kdg, keys[s].priv)) };
      const { seal: _ks, ...kbw } = kbp; const kpd = b64u_encode(await digest_bytes(d, canonical_json(kbw)));
      const kid_bound = await seal(d, s, { refs: [{ parent_id: 'lin-kb-parent', parent_digest: kpd, digest_alg: d }] }, lp);
      const kid_unbound = await seal(d, s, { refs: ['lin-kb-parent'] }, lp);
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'lineage: key-beside parent, no key, bound by the child\'s digest commitment', kid_bound, {}, [kbp]);
      add(d, s, 'VERIFIED', 'lineage: key-beside parent with its key supplied', kid_bound, { parent_keys: { 'lin-kb-parent': keys[s].pub } }, [kbp]);
      add(d, s, 'LINEAGE_INVALID', 'lineage: key-beside parent, no key, referenced by id alone (nothing binds it)', kid_unbound, {}, [kbp]);
      const dd = digests.find((x) => x !== 'SHA-256') || d, kpd2 = b64u_encode(await digest_bytes(dd, canonical_json(kbw)));
      const alias = await seal(d, s, { refs: [{ parent_id: 'lin-kb-parent', parent_digest: kpd2, parent_digest_alg: dd }] }, lp);
      add(d, s, 'VERIFIED', 'lineage: a reference object with parent_id and no digest (bound by id, parent verified)', await seal(d, s, { refs: [{ parent_id: 'lin-parent' }] }, lp), {}, [par]);
      add(d, s, 'VERIFIED', 'lineage: parent_digest_alg naming a digest other than the default SHA-256', alias, { parent_keys: { 'lin-kb-parent': keys[s].pub } }, [kbp]); }
    /* policy clauses */
    { const ap = (x) => seal(d, s, { hitl: { role: 'reviewer', party: 'p', decision: 'approved', decided_at: '2026-10-31T12:00:00Z' }, approvals: [{ by: 'p', expires_at: x }] }, { hdr: { profile: 'PB-REGULATED-1' } });
      add(d, s, 'POLICY_DENIED', 'policy: a regulated approval expiring exactly at the verification time', await ap(now));
      add(d, s, 'VERIFIED', 'policy: a regulated approval expiring one second after', await ap(later));
      add(d, s, 'VERIFIED', 'policy: PB-REGULATED-1 approved by side attestations without meta.hitl', await seal(d, s, { side_attestations: [{ role: 'r' }] }, { hdr: { profile: 'PB-REGULATED-1' } })); }
    { const b = await seal(d, s, { policy_requires: ['approval_ok'] });
      add(d, s, 'POLICY_DENIED', 'policy: a required context value false', b, { context: { approval_ok: false } });
      add(d, s, 'VERIFIED', 'policy: a required context value true', b, { context: { approval_ok: true } });
      add(d, s, 'VERIFIED', 'policy: a required context value present and not false (0)', b, { context: { approval_ok: 0 } }); }
    { const pb = await seal(d, s, { claim_type: 'prediction' }, { hdr: { profile: 'PB-PREDICTION-1' } });
      add(d, s, 'EVIDENCE_INCOMPLETE', 'prediction: no falsification condition', pb, { context: {} });
      const pc = await seal(d, s, { claim_type: 'prediction', falsification_condition: 'deviates by more than 5%' });
      add(d, s, 'NULL', 'prediction: claim_type on a PB-INTEGRITY-1 bundle, no observation yet', pc, { context: {} });
      add(d, s, 'MALFORMED', 'prediction: an observation whose "falsified" is not a boolean', pc, { context: { observation: { falsified: 'yes' } } }); }
    /* nesting at the limit (500) passes; one deeper is refused, as an object and as text */
    for (const [depth, expected] of [[500, 'VERIFIED'], [501, 'LIMIT_EXCEEDED']]) {
      let deep = {}; for (let i = 0; i < depth - 2; i++) deep = { n: deep };   /* the bundle is depth 1, its payload depth 2 */
      const b = await seal(d, s, {}, { payload: deep });
      add(d, s, expected, `nesting: payload reaching depth ${depth}, as an object`, b);
      add(d, s, expected, `nesting: payload reaching depth ${depth}, as canonical JSON text`, canonical_json(b));
    }
    add(d, s, 'VERIFIED', 'limits: max_nesting 2 on a bundle of depth 2', b0, { limits: { max_nesting: 2 } });
    add(d, s, 'LIMIT_EXCEEDED', 'limits: max_nesting 1 on a bundle of depth 2', b0, { limits: { max_nesting: 1 } });
    { const n = utf8(txt).length;
      add(d, s, 'VERIFIED', 'limits: max_bundle_bytes equal to the canonical size, object input', b0, { limits: { max_bundle_bytes: n } });
      add(d, s, 'LIMIT_EXCEEDED', 'limits: max_bundle_bytes one below the canonical size, object input', b0, { limits: { max_bundle_bytes: n - 1 } });
      add(d, s, 'VERIFIED', 'limits: max_bundle_bytes equal to the text size, text input', txt, { limits: { max_bundle_bytes: n } });
      add(d, s, 'LIMIT_EXCEEDED', 'limits: max_bundle_bytes one below the text size, text input', txt, { limits: { max_bundle_bytes: n - 1 } }); }
    /* base64url spellings: every value read outside the parse-stage alphabet check has one admitted spelling */
    const spellings = (x) => {
      const out = [];
      if (x.length % 4) out.push(['padded with "="', x + '='.repeat(4 - (x.length % 4))]);
      if (/[-_]/.test(x)) out.push(['in the standard alphabet ("+" "/")', x.replace(/-/g, '+').replace(/_/g, '/')]);
      out.push(['with a character outside base64url ("$")', '$' + x.slice(1)]);
      if ((x.length + 1) % 4 === 1) out.push(['one character longer (a length no base64url text has)', x + 'A']);
      return out;
    };
    for (const [how, v] of spellings(b0.merkleRoot)) { const b = clone(b0); b.merkleRoot = v; add(d, s, 'NONCANONICAL', `base64url: merkleRoot ${how}`, b); }
    const w = { sig_alg: 'Ed25519', pub_b64u: wit.pub, signature_b64u: b64u_encode(await sig_sign('Ed25519', b64u_decode(b0.seal.digest_b64u), wit.priv)) };
    { const b = clone(b0); b.seal.witness = { sig_alg: w.sig_alg, pub_b64u: w.pub_b64u }; add(d, s, 'MALFORMED', 'witness: without its signature', b); }
    { const b = clone(b0); b.seal.witness = 'witnessed'; add(d, s, 'MALFORMED', 'witness: a string, not an object', b); }
    { const b = clone(b0); b.seal.witness = Object.assign({}, w, { pub_b64u: b64u_encode(new Uint8Array([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00, ...b64u_decode(w.pub_b64u)])) });
      add(d, s, 'VERIFIED_WITH_WARNINGS', 'witness: unbound Ed25519 witness whose key is in SubjectPublicKeyInfo form (same key)', b); }
    for (const f of ['pub_b64u', 'signature_b64u']) for (const [how, v] of spellings(w[f])) {
      const b = clone(b0); b.seal.witness = Object.assign({}, w, { [f]: v }); add(d, s, 'NONCANONICAL', `base64url: seal.witness.${f} ${how}`, b); }
  }
  /* migration dates at their first instant (NIST IR 8547 states apply from the date given), on the first classical scheme */
  { const s = sigs.find((x) => pb_registry.algorithm_states[x]), d = digests[0];
    if (s) { const st = pb_registry.algorithm_states[s]; const b = await seal(d, s);
      add(d, s, 'DEPRECATED_ALGORITHM', `migration: verified at the first instant ${s} is disallowed (${st.disallowed_from})`, b, { now: st.disallowed_from });
      add(d, s, 'VERIFIED_WITH_WARNINGS', `migration: verified one second before ${s} is disallowed`, b, { now: new Date(Date.parse(st.disallowed_from) - 1000).toISOString().replace('.000Z', 'Z') });
      add(d, s, 'DEPRECATED_ALGORITHM', `migration: deprecated algorithms refused, verified at the first instant ${s} is deprecated (${st.deprecated_from})`, b, { now: st.deprecated_from, reject_deprecated: true });
      add(d, s, 'VERIFIED', `migration: deprecated algorithms refused, verified one second before ${s} is deprecated`, b, { now: new Date(Date.parse(st.deprecated_from) - 1000).toISOString().replace('.000Z', 'Z'), reject_deprecated: true });
      const ta = await seal(d, s, { time_anchor: { kind: 'opentimestamps' } });
      add(d, s, 'FORBIDDEN_ALGORITHM', `migration: ${d} broken from 2026-10-01, trusted time anchor at exactly that instant (not before it)`, ta, { broken_algorithms: { [d]: '2026-10-01T00:00:00Z' }, timestamp_check: { status: 'valid', time: '2026-10-01T00:00:00Z' } });
      add(d, s, 'VERIFIED_WITH_WARNINGS', `migration: ${d} broken from 2026-10-01, trusted time anchor one second before`, ta, { broken_algorithms: { [d]: '2026-10-01T00:00:00Z' }, timestamp_check: { status: 'valid', time: '2026-09-30T23:59:59Z' } });
      add(d, s, 'FORBIDDEN_ALGORITHM', `migration: ${d} broken from exactly the verification time`, b, { broken_algorithms: { [d]: now } }); } }
  if (sigs.includes('Ed25519')) {
    /* an Ed25519 key in SubjectPublicKeyInfo form is the same key */
    const d = digests[0]; const b = await seal(d, 'Ed25519'); const spki = b64u_encode(new Uint8Array([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00, ...b64u_decode(b.seal.pub_b64u)]));
    const w = clone(b); w.seal.pub_b64u = spki; add(d, 'Ed25519', 'VERIFIED', 'signer: Ed25519 seal key in SubjectPublicKeyInfo form (same key)', w);
    add(d, 'Ed25519', 'VERIFIED', 'signer: Ed25519 expected signer given in SubjectPublicKeyInfo form', b, { expected_signer: spki }); }
  if (sigs.includes('Ed25519')) {
    const lk = keys['Ed25519'];
    const leg = { hdr: { bundle_id: 'legacy-1.1.0-b64u', profile: 'PB-INTEGRITY-1', spec_id: 'PROOFBUNDLE', spec_ver: '1.1.0' }, meta: { created_at: '2026-11-01T00:00:00Z' }, payload: { note: 'legacy envelope' } };
    leg.merkleRoot = b64u_encode(await merkle_root_alg([canonical_json(leg.hdr), canonical_json(leg.meta), canonical_json(leg.payload)], 'SHA-256'));
    leg.sig = { alg: 'ED25519', pub: lk.pub, sig: b64u_encode(await sig_sign('Ed25519', utf8(leg.merkleRoot + '|' + canonical_json(leg)), lk.priv)) };
    const sp = (x) => [['padded with "="', x.length % 4 ? x + '='.repeat(4 - (x.length % 4)) : null], ['in the standard alphabet', /[-_]/.test(x) ? x.replace(/-/g, '+').replace(/_/g, '/') : null], ['with "$"', '$' + x.slice(1)]];
    for (const f of ['sig', 'pub']) for (const [how, v] of sp(leg.sig[f])) if (v) { const b = clone(leg); b.sig[f] = v; add('SHA-256', 'Ed25519', 'NONCANONICAL', `base64url: legacy sig.${f} ${how}`, b); }
    { const b = clone(leg); b.sig = 'signed'; add('SHA-256', 'Ed25519', 'MALFORMED', 'structure: legacy sig is a string', b); }
  }
  return { cases, keys: Object.fromEntries(sigs.map((s) => [s, keys[s].pub])), now: now,
    not_constructed: { INTERNAL_ERROR: 'reached only when the verifier itself throws; no input is built to cause that' },
    pairs: digests.length * sigs.length, digests, sigs };
}
function pb_boundary_check(boundary, context, now_ms) {
  const details = [];
  try {
    const ok = pb_boundary_eval(boundary, context, Number.isFinite(now_ms) ? now_ms : Date.now(), { details });
    return { code: ok ? 'VERIFIED' : 'POLICY_DENIED', details, message: ok ? 'the boundary predicate holds' : 'the boundary predicate is false for this context' };
  } catch (e) {
    if (e instanceof pb_verdict_stop) return { code: e.code, details, message: e.cause.message };
    throw e;
  }
}

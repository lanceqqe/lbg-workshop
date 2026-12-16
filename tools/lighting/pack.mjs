import {gzipSync} from 'node:zlib';

// Keep the original LGT1 dimensions and all four unsigned-byte channels.
// LGT2 stores horizontal differences in four planes per block. Subtract
// the common green delta from red and blue to expose more repeated bytes
// to gzip. A new block starts with a black, transparent predictor.
export function packLight(raw) {
  if (raw.readUInt32LE(0) !== 0x4c475431 || raw.length < 32 || raw.length % 4)
    throw Error('Expected an unpacked LGT1 lighting volume');
  const packed = Buffer.from(raw);
  packed.writeUInt32LE(0x4c475432, 0);
  const block = 65536;
  for (let start = 32; start < raw.length; start += 4 * block) {
    const count = Math.min(block, (raw.length - start) / 4);
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0, i = start; j < count; j++, i += 4) {
      const green = raw[i+1] - g;
      packed[start+j] = raw[i] - r - green;
      packed[start+j+count] = green;
      packed[start+j+2*count] = raw[i+2] - b - green;
      packed[start+j+3*count] = raw[i+3] - a;
      r = raw[i]; g = raw[i+1]; b = raw[i+2]; a = raw[i+3];
    }
  }
  return gzipSync(packed, {level:9});
}

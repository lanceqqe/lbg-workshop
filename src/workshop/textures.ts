import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';

type Finish = 'oak' | 'patina' | 'hide' | 'wool';
const size = 128;

export function makeSurfaceTexture(kind: Finish) {
  const pixels = new Uint8Array(size * size * 4);
  let seed = 121935;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const threads = Array.from({ length: size }, () => noise());

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grit = noise();
      let value;
      if (kind === 'oak') {
        const shift = Math.round(Math.sin(x * Math.PI / 64) * 2 + Math.sin(x * Math.PI / 32));
        const grain = threads[(y + shift + size) % size];
        const rings = Math.sin(y * .27 + Math.sin(x * .049) * 1.4) * .06;
        value = .71 + grain * .22 + grit * .07 + rings;
      } else if (kind === 'wool') {
        value = .89 + .05*grit + .055*((x + (y >> 1)) % 4 < 2 ? 1 : 0);
      } else if (kind === 'hide') {
        const crease = Math.sin(x*.3927 + 2*Math.sin(y*.19635) + grit);
        value = .76 + .22*grit - .14*Math.pow(crease, 12);
      } else {
        const cloud = Math.sin(x * .196) * Math.cos(y * .147) * .055 + Math.sin((x + y) * .098) * .055;
        value = .85 + cloud + grit * .15;
      }
      const index = (y * size + x) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = Math.round(Math.min(1, value) * 255);
      if (kind === 'patina') {
        const oxidation = Math.max(0, Math.min(1, (value - .83) * 5 + .13));
        pixels[index] = Math.round(223 - oxidation * 158);
        pixels[index + 1] = Math.round(171 - oxidation * 62);
        pixels[index + 2] = Math.round(102 - oxidation * 9);
      }
      pixels[index + 3] = 255;
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

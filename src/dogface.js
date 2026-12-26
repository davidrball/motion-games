// Finds a dog's face inside the dog's box: a tiny convolutional network, small
// enough to run in plain JavaScript (a few milliseconds). See models/DOG_MODELS.md.

export const FACE_SIZE = 48;     // input picture is 48x48 RGB
export const FACE_CROP = 1.05;   // square crop side, relative to the dog box's longer side
const GRID = 12;                 // the answer is a 12x12 "where's the face" map

// [inputs, outputs, stride, dilation] of each 3x3 layer
const LAYERS = [[3, 16, 2, 1], [16, 32, 2, 1], [32, 48, 1, 2], [48, 48, 1, 2], [48, 48, 1, 2]];

export class DogFace {
  /** @param {ArrayBuffer} buffer contents of models/dog_face.bin */
  constructor(buffer) {
    const all = new Float32Array(buffer);
    let at = 0;
    const take = (n) => all.subarray(at, (at += n));
    this.layers = LAYERS.map(([a, b, stride, dilation]) => ({ a, b, stride, dilation, w: take(9 * a * b), bias: take(b) }));
    this.outW = take(48 * 2); this.outB = take(2);
    if (at !== all.length) throw new Error('dog_face.bin does not match the network');
  }

  /**
   * @param {Uint8ClampedArray} rgba 48x48 picture (ImageData.data)
   * @returns {{x: number, y: number, size: number}} face centre and size, as fractions of the picture
   */
  find(rgba) {
    let size = FACE_SIZE;
    let x = new Float32Array(size * size * 3);
    for (let i = 0, o = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) x[o++] = rgba[i + c] / 255 - 0.45;
    for (const layer of this.layers) { x = conv(x, size, layer); size /= layer.stride; }

    // Softmax over the map, then the average position (and size) weighted by it.
    const n = GRID * GRID, score = new Float32Array(n), sizes = new Float32Array(n);
    let top = -Infinity;
    for (let i = 0; i < n; i++) {
      let s = this.outB[0], z = this.outB[1];
      for (let c = 0; c < 48; c++) { const v = x[i * 48 + c]; s += v * this.outW[c * 2]; z += v * this.outW[c * 2 + 1]; }
      score[i] = s; sizes[i] = z; top = Math.max(top, s);
    }
    let sum = 0, fx = 0, fy = 0, fz = 0;
    for (let i = 0; i < n; i++) {
      const p = Math.exp(score[i] - top);
      sum += p; fz += p * sizes[i];
      fx += (p * ((i % GRID) + 0.5)) / GRID; fy += (p * (Math.floor(i / GRID) + 0.5)) / GRID;
    }
    return { x: fx / sum, y: fy / sum, size: 1 / (1 + Math.exp(-fz / sum)) };
  }
}

/** 3x3 convolution + ReLU. `x` is size*size*a, height first. */
function conv(x, size, { a, b, stride, dilation, w, bias }) {
  const out = size / stride, y = new Float32Array(out * out * b), acc = new Float32Array(b);
  for (let r = 0; r < out; r++) {
    for (let c = 0; c < out; c++) {
      acc.set(bias);
      for (let ky = 0; ky < 3; ky++) {
        const sy = r * stride + (ky - 1) * dilation;
        if (sy < 0 || sy >= size) continue;
        for (let kx = 0; kx < 3; kx++) {
          const sx = c * stride + (kx - 1) * dilation;
          if (sx < 0 || sx >= size) continue;
          const from = (sy * size + sx) * a, k = (ky * 3 + kx) * a * b;
          for (let i = 0; i < a; i++) {
            const v = x[from + i];
            if (v === 0) continue;
            const kw = k + i * b;
            for (let o = 0; o < b; o++) acc[o] += v * w[kw + o];
          }
        }
      }
      const to = (r * out + c) * b;
      for (let o = 0; o < b; o++) y[to + o] = acc[o] > 0 ? acc[o] : 0;
    }
  }
  return y;
}

const EARTH_CIRCUMFERENCE_M_PER_PX_Z0 = 156543.03392;

/**
 * Computes avalanche terrain slope angle (degrees) from Terrarium RGB DEM RGBA pixels
 * and shades critical avalanche incline bands (27 deg to 45+ deg).
 * Pure function with zero DOM dependencies so it runs identically in Web Workers and Vitest.
 */
export function shadeTerrariumSlopePixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  z: number,
  y: number,
): Uint8ClampedArray {
  const pixelCount = width * height;
  const elevations = new Float32Array(pixelCount);

  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    elevations[i] = r * 256 + g + b / 256 - 32768;
  }

  // Latitude-corrected meters per pixel (scaled for tile pixel dimensions vs 256px Web Mercator base)
  const n = Math.pow(2, z);
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n)));
  const metersPerPixel =
    ((EARTH_CIRCUMFERENCE_M_PER_PX_Z0 * Math.cos(latRad)) / n) * (256 / width);
  const inv8Res = 1 / (8 * Math.max(0.05, metersPerPixel));
  const radToDeg = 180 / Math.PI;

  const out = new Uint8ClampedArray(pixelCount * 4);

  for (let py = 0; py < height; py++) {
    const ym1 = py > 0 ? py - 1 : 0;
    const yp1 = py < height - 1 ? py + 1 : height - 1;
    const rowTop = ym1 * width;
    const rowMid = py * width;
    const rowBot = yp1 * width;

    for (let px = 0; px < width; px++) {
      const xm1 = px > 0 ? px - 1 : 0;
      const xp1 = px < width - 1 ? px + 1 : width - 1;

      const tl = elevations[rowTop + xm1];
      const tm = elevations[rowTop + px];
      const tr = elevations[rowTop + xp1];
      const ml = elevations[rowMid + xm1];
      const mr = elevations[rowMid + xp1];
      const bl = elevations[rowBot + xm1];
      const bm = elevations[rowBot + px];
      const br = elevations[rowBot + xp1];

      const dzdx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * inv8Res;
      const dzdy = (bl + 2 * bm + br - (tl + 2 * tm + tr)) * inv8Res;
      const slopeDeg = Math.atan(Math.hypot(dzdx, dzdy)) * radToDeg;

      const outIdx = (rowMid + px) * 4;
      if (slopeDeg < 27) {
        out[outIdx] = 0;
        out[outIdx + 1] = 0;
        out[outIdx + 2] = 0;
        out[outIdx + 3] = 0;
      } else if (slopeDeg < 30) {
        // 27-30 deg: amber-yellow rgba(250, 204, 21, 0.50)
        out[outIdx] = 250;
        out[outIdx + 1] = 204;
        out[outIdx + 2] = 21;
        out[outIdx + 3] = 128;
      } else if (slopeDeg < 35) {
        // 30-35 deg: orange rgba(249, 115, 22, 0.58)
        out[outIdx] = 249;
        out[outIdx + 1] = 115;
        out[outIdx + 2] = 22;
        out[outIdx + 3] = 148;
      } else if (slopeDeg <= 45) {
        // 35-45 deg: red rgba(220, 38, 38, 0.65)
        out[outIdx] = 220;
        out[outIdx + 1] = 38;
        out[outIdx + 2] = 38;
        out[outIdx + 3] = 166;
      } else {
        // > 45 deg: violet rgba(147, 51, 234, 0.70)
        out[outIdx] = 147;
        out[outIdx + 1] = 51;
        out[outIdx + 2] = 234;
        out[outIdx + 3] = 179;
      }
    }
  }

  return out;
}

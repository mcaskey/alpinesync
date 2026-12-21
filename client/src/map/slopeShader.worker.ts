import { shadeTerrariumSlopePixels } from './slopeShaderCore';

interface SlopeWorkerRequest {
  id: number;
  demBytes: ArrayBuffer;
  z: number;
  y: number;
}

self.onmessage = async (event: MessageEvent<SlopeWorkerRequest>) => {
  const { id, demBytes, z, y } = event.data;
  try {
    const blob = new Blob([demBytes], { type: 'image/webp' });
    const bitmap = await createImageBitmap(blob);
    try {
      const width = bitmap.width;
      const height = bitmap.height;
      if (width === 0 || height === 0 || typeof OffscreenCanvas === 'undefined') {
        self.postMessage({ id, pngBytes: null });
        return;
      }
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        self.postMessage({ id, pngBytes: null });
        return;
      }
      ctx.drawImage(bitmap, 0, 0);
      const src = ctx.getImageData(0, 0, width, height);
      const shadedPixels = shadeTerrariumSlopePixels(src.data, width, height, z, y);
      const outData = new ImageData(
        new Uint8ClampedArray(shadedPixels),
        width,
        height,
      );
      ctx.putImageData(outData, 0, 0);
      const outBlob = await canvas.convertToBlob({ type: 'image/png' });
      const pngBytes = await outBlob.arrayBuffer();
      (self as unknown as { postMessage: (msg: unknown, transfer?: Transferable[]) => void }).postMessage(
        { id, pngBytes },
        [pngBytes],
      );
    } finally {
      bitmap.close();
    }
  } catch {
    self.postMessage({ id, pngBytes: null });
  }
};

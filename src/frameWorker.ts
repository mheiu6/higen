interface FrameMessage {
  type: 'frame';
  deviceId: string;
  buffer: ArrayBuffer;
}

interface DropMessage {
  type: 'drop';
  deviceId: string;
}

type WorkerInput = FrameMessage | DropMessage;

interface Surface {
  canvas: OffscreenCanvas;
  ctx: OffscreenCanvasRenderingContext2D;
}

const surfaces = new Map<string, Surface>();
const decoding = new Set<string>();
const pending = new Map<string, ArrayBuffer>();

async function decodeAndTransfer(deviceId: string, buffer: ArrayBuffer) {
  decoding.add(deviceId);
  try {
    const blob = new Blob([buffer], { type: 'image/jpeg' });
    const decoded = await createImageBitmap(blob);
    const w = decoded.width;
    const h = decoded.height;
    if (w >= 4 && h >= 4) {
      let surface = surfaces.get(deviceId);
      if (!surface) {
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          decoded.close();
          return;
        }
        surface = { canvas, ctx };
        surfaces.set(deviceId, surface);
      } else if (surface.canvas.width !== w || surface.canvas.height !== h) {
        surface.canvas.width = w;
        surface.canvas.height = h;
      }
      surface.ctx.drawImage(decoded, 0, 0, w, h);
      decoded.close();
      const bitmap = surface.canvas.transferToImageBitmap();
      (self as unknown as Worker).postMessage(
        { type: 'bitmap', deviceId, bitmap, width: w, height: h },
        [bitmap],
      );
    } else {
      decoded.close();
    }
  } catch {
    // Ignore malformed or aborted frames
  } finally {
    decoding.delete(deviceId);
    const next = pending.get(deviceId);
    if (next) {
      pending.delete(deviceId);
      void decodeAndTransfer(deviceId, next);
    }
  }
}

self.onmessage = (ev: MessageEvent<WorkerInput>) => {
  const msg = ev.data;
  if (msg.type === 'drop') {
    pending.delete(msg.deviceId);
    surfaces.delete(msg.deviceId);
    return;
  }
  if (msg.type === 'frame') {
    if (decoding.has(msg.deviceId)) {
      pending.set(msg.deviceId, msg.buffer);
      return;
    }
    void decodeAndTransfer(msg.deviceId, msg.buffer);
  }
};

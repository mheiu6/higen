interface FrameMessage {
  type: 'frame';
  deviceId: string;
  buffer: ArrayBuffer;
}

interface DropMessage {
  type: 'drop';
  deviceId: string;
}

interface ResizeMessage {
  type: 'resize';
  deviceId: string;
  width: number;
  height: number;
}

type WorkerInput = FrameMessage | DropMessage | ResizeMessage;

interface Surface {
  canvas: OffscreenCanvas;
  ctx: OffscreenCanvasRenderingContext2D;
}

const surfaces = new Map<string, Surface>();
const targets = new Map<string, { w: number; h: number }>();
const decoding = new Set<string>();
const pending = new Map<string, ArrayBuffer>();

async function decodeAndTransfer(deviceId: string, buffer: ArrayBuffer) {
  decoding.add(deviceId);
  try {
    const blob = new Blob([buffer], { type: 'image/jpeg' });
    const decoded = await createImageBitmap(blob);
    if (decoded.width >= 4 && decoded.height >= 4) {
      // Draw into the target surface size the UI asked for (viewport incl.
      // keyboard/rotate). Frames that arrive transiently at another size are
      // scaled here, so the main-thread canvas never sees a size mismatch.
      const target = targets.get(deviceId);
      const tw = target ? target.w : decoded.width;
      const th = target ? target.h : decoded.height;
      // Fast path: when decoded size already matches target, transfer the
      // ImageBitmap directly without an extra OffscreenCanvas 2D blit.
      if (decoded.width === tw && decoded.height === th) {
        (self as unknown as Worker).postMessage(
          { type: 'bitmap', deviceId, bitmap: decoded, width: tw, height: th },
          [decoded],
        );
        return;
      }
      let surface = surfaces.get(deviceId);
      if (!surface) {
        const canvas = new OffscreenCanvas(tw, th);
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          decoded.close();
          return;
        }
        surface = { canvas, ctx };
        surfaces.set(deviceId, surface);
      } else if (surface.canvas.width !== tw || surface.canvas.height !== th) {
        surface.canvas.width = tw;
        surface.canvas.height = th;
      }
      surface.ctx.drawImage(decoded, 0, 0, tw, th);
      decoded.close();
      const bitmap = surface.canvas.transferToImageBitmap();
      (self as unknown as Worker).postMessage(
        { type: 'bitmap', deviceId, bitmap, width: tw, height: th },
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
    targets.delete(msg.deviceId);
    return;
  }
  if (msg.type === 'resize') {
    const prev = targets.get(msg.deviceId);
    if (prev && prev.w === msg.width && prev.h === msg.height) return;
    targets.set(msg.deviceId, { w: msg.width, h: msg.height });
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

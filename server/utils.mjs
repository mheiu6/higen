/**
 * Evict the oldest disconnected device (zero active/open WebSocket clients)
 * from the devices map, cancelling its pending closeTimer.
 * @param {Map<string, any>} devices
 * @returns {boolean} true if a device was evicted
 */
export function evictIdleDevice(devices) {
  for (const [k, d] of devices) {
    for (const c of d.clients) {
      if (c.readyState > 1) d.clients.delete(c);
    }
    if (d.clients.size === 0) {
      if (d.closeTimer) {
        clearTimeout(d.closeTimer);
        d.closeTimer = null;
      }
      devices.delete(k);
      d.close().catch(() => {});
      return true;
    }
  }
  return false;
}

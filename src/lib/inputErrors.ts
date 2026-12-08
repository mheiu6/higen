// Classifier for a Playwright WebKit driver bug: during a drag (mouse button
// held while moving) the driver's dispatchDragEvent path throws
// "Protocol error (Page.dispatchDragEvent): ... can't access property
// 'dataTransfer'" on some pages (microsoft/playwright#43082 / #43417 family).
// The control server swallows exactly this error on streamed mouse input —
// dragging an HTML5-native drag source in a preview panel is best-effort —
// and reports every other failure as before.

export function isIgnorableDragError(err: unknown): boolean {
  const msg = String((err as Error | undefined)?.message ?? err ?? '');
  return /dispatchDragEvent/i.test(msg) && /dataTransfer/i.test(msg);
}

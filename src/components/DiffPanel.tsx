import type { RefObject } from 'react';
import type { DevicePreset } from '../devices';
import type { WSDICTS } from '../i18n';

export interface DiffPanelProps {
  t: (typeof WSDICTS)['en'];
  devices: DevicePreset[];
  diffCandidates: DevicePreset[];
  browsers: Record<string, string>;
  diffA: string;
  diffB: string;
  diffBusy: boolean;
  diffSizeMismatch: boolean;
  diffResult: {
    pct: number;
    count: number;
    w: number;
    h: number;
    urlA: string;
    urlB: string;
    via?: string;
  } | null;
  diffCanvasRef: RefObject<HTMLCanvasElement | null>;
  blDevice: string;
  blBusy: 'save' | 'compare' | null;
  blInfo: { ts: number } | null;
  onClose: () => void;
  onSetDiffA: (id: string) => void;
  onSetDiffB: (id: string) => void;
  onRunDiff: () => void;
  onSetBlDevice: (id: string) => void;
  onSaveBaseline: () => void;
  onCompareBaseline: () => void;
}

export function DiffPanel({
  t,
  devices,
  diffCandidates,
  browsers,
  diffA,
  diffB,
  diffBusy,
  diffSizeMismatch,
  diffResult,
  diffCanvasRef,
  blDevice,
  blBusy,
  blInfo,
  onClose,
  onSetDiffA,
  onSetDiffB,
  onRunDiff,
  onSetBlDevice,
  onSaveBaseline,
  onCompareBaseline,
}: DiffPanelProps) {
  return (
    <aside className="tool-panel diff-panel">
      <div className="tool-panel-head">
        <span className="tool-panel-title">{t.diffTool}</span>
        <div className="tool-panel-actions">
          <button type="button" className="tool-panel-close" onClick={onClose} title="Close">
            ×
          </button>
        </div>
      </div>
      <div className="tool-panel-body">
        {diffCandidates.length < 2 ? (
          <p className="devtools-hint">{t.diffNoDevices}</p>
        ) : (
          <>
            <div className="diff-pickers">
              <label>
                {t.diffBase}
                <select value={diffA} onChange={(e) => onSetDiffA(e.target.value)}>
                  {diffCandidates.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({browsers[d.id] || 'chromium'})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.diffCompare}
                <select value={diffB} onChange={(e) => onSetDiffB(e.target.value)}>
                  {diffCandidates.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({browsers[d.id] || 'chromium'})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              type="button"
              className="diff-run"
              onClick={onRunDiff}
              disabled={diffBusy || !diffA || !diffB || diffA === diffB}
            >
              {diffBusy ? t.diffRunning : t.diffRun}
            </button>
            {diffA && diffB && diffA === diffB && <p className="devtools-hint">{t.diffNeedSameSize}</p>}
            {diffA && diffB && diffA !== diffB && diffSizeMismatch && (
              <p className="devtools-hint diff-size-warn">{t.diffSizeWarn}</p>
            )}
            <div className="bl-row">
              <label>
                {t.blDevice}
                <select value={blDevice} onChange={(e) => onSetBlDevice(e.target.value)}>
                  <option value="">—</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="bl-actions">
                <button type="button" onClick={onSaveBaseline} disabled={!blDevice || blBusy !== null}>
                  {blBusy === 'save' ? t.blSaving : t.blSave}
                </button>
                <button
                  type="button"
                  onClick={onCompareBaseline}
                  disabled={!blDevice || blBusy !== null || !blInfo}
                >
                  {blBusy === 'compare' ? t.diffRunning : t.blCompare}
                </button>
              </div>
            </div>
            {blDevice && (
              <p className="devtools-hint">
                {blInfo ? `${t.blSavedAt} ${new Date(blInfo.ts).toLocaleTimeString()}` : t.blNone}
              </p>
            )}
            {diffResult && (
              <>
                <div className="diff-stats">
                  <strong className={diffResult.pct > 0 ? 'bad' : 'good'}>{diffResult.pct}%</strong>
                  <span>
                    {t.diffPixels}: {diffResult.count.toLocaleString()} ({diffResult.w}×{diffResult.h})
                  </span>
                </div>
                <div className="diff-canvas-wrap">
                  <canvas ref={diffCanvasRef} title="Base in grayscale, differences in red" />
                </div>
                <div className="diff-thumbs">
                  <figure>
                    <img src={diffResult.urlA} alt="" />
                    <figcaption>
                      {diffResult.via === 'baseline'
                        ? t.blBase
                        : `${devices.find((d) => d.id === diffA)?.name} (${browsers[diffA] || 'chromium'})`}
                    </figcaption>
                  </figure>
                  <figure>
                    <img src={diffResult.urlB} alt="" />
                    <figcaption>
                      {diffResult.via === 'baseline'
                        ? t.blNow
                        : `${devices.find((d) => d.id === diffB)?.name} (${browsers[diffB] || 'chromium'})`}
                    </figcaption>
                  </figure>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

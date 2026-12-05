import { useEffect } from 'react';
import type { DevicePreset } from './devices';
import './checkpanel.css';

export interface CheckIssue {
  type: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface CheckResult {
  device: DevicePreset;
  issues: CheckIssue[];
  error?: string;
}

const LABEL: Record<string, string> = {
  'no-viewport': 'Missing viewport tag',
  'horizontal-overflow': 'Horizontal overflow',
  'overflow-elements': 'Elements outside the screen',
  'small-text': 'Text too small',
  'small-tap-target': 'Tap targets too small',
};

interface Props {
  loading: boolean;
  results: CheckResult[] | null;
  onRerun: () => void;
  onClose: () => void;
}

export function CheckPanel({ loading, results, onRerun, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const all = (results ?? []).flatMap((r) => r.issues);
  const errors = all.filter((i) => i.severity === 'error').length;
  const warnings = all.length - errors;

  return (
    <aside className="ck-panel" role="dialog" aria-label="Responsive issues">
      <header>
        <div>
          <h2>Responsive check</h2>
          {results && !loading && (
            <p>
              {errors} errors, {warnings} warnings across {results.length} devices
            </p>
          )}
        </div>
        <div className="ck-actions">
          <button type="button" onClick={onRerun} disabled={loading}>
            {loading ? 'Checking' : 'Run again'}
          </button>
          <button type="button" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
      </header>

      {loading && <p className="ck-note">Scanning every open device…</p>}

      {!loading &&
        results?.map((r) => (
          <section key={r.device.id}>
            <h3>
              {r.device.name}
              <span>
                {r.device.width}×{r.device.height}
              </span>
            </h3>
            {r.error && <p className="ck-fail">Could not check: {r.error}</p>}
            {!r.error && r.issues.length === 0 && <p className="ck-ok">No issues found on this device.</p>}
            <ul>
              {r.issues.map((issue, i) => (
                <li key={`${issue.type}-${i}`} className={issue.severity}>
                  <b>
                    {issue.severity === 'error' ? 'Error' : 'Warning'}: {LABEL[issue.type] ?? issue.type}
                  </b>
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </aside>
  );
}
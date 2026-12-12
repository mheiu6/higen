import type { DevicePreset } from '../devices';
import type { WSDICTS } from '../i18n';
import { IconSparkle } from '../icons';

export interface AuditPanelProps {
  t: (typeof WSDICTS)['en'];
  devices: DevicePreset[];
  auditData: Record<string, any>;
  auditBusy: boolean;
  aiBusyFor: string | null;
  aiError: string | null;
  aiResult: { deviceId: string; kind: string; model: string; explain?: string; css: string } | null;
  onClose: () => void;
  onRunAudit: () => void;
  onScanDevice: (id: string) => void;
  onHighlightIssue: (id: string, iss: any) => void;
  onFixWithAi: (id: string, iss: any) => void;
  onClearAiResult: () => void;
  onAiTest: (deviceId: string, css: string) => void;
  onAiClearTest: (deviceId: string) => void;
}

export function AuditPanel({
  t,
  devices,
  auditData,
  auditBusy,
  aiBusyFor,
  aiError,
  aiResult,
  onClose,
  onRunAudit,
  onScanDevice,
  onHighlightIssue,
  onFixWithAi,
  onClearAiResult,
  onAiTest,
  onAiClearTest,
}: AuditPanelProps) {
  return (
    <aside className="tool-panel audit-panel">
      <div className="tool-panel-head">
        <span className="tool-panel-title">{t.audit}</span>
        <div className="tool-panel-actions">
          <button type="button" className="audit-run" onClick={onRunAudit} disabled={auditBusy}>
            {auditBusy ? t.auditRunning : t.auditRun}
          </button>
          <button type="button" className="tool-panel-close" onClick={onClose} title="Close">
            ×
          </button>
        </div>
      </div>
      <div className="tool-panel-body">
        {devices.length === 0 && <p className="devtools-hint">{t.diffNoDevices}</p>}
        {devices.map((d) => {
          const entry = auditData[d.id];
          const res = entry?.status === 'done' ? entry.result : undefined;
          const busyEntry = entry?.status === 'waiting' || entry?.status === 'scanning';
          return (
            <div key={d.id} className="audit-device">
              <div className="audit-device-head">
                <span>{d.name}</span>
                <span className="audit-head-right">
                  {res && (
                    <span className={`audit-badge${res.counts.error > 0 ? ' err' : res.counts.warn > 0 ? ' warn' : ' ok'}`}>
                      {res.counts.error} E · {res.counts.warn} W
                    </span>
                  )}
                  {!busyEntry && (
                    <button type="button" className="audit-retry" title={t.auditRetry} onClick={() => onScanDevice(d.id)}>
                      ↻
                    </button>
                  )}
                </span>
              </div>
              {entry?.at && (
                <p className="audit-at">
                  {t.auditScannedAt} {new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              )}
              {entry?.notReady && <p className="audit-notready">{t.auditNotReady}</p>}
              {entry?.status === 'waiting' && <p className="devtools-hint audit-waiting">{t.auditWaiting}</p>}
              {entry?.status === 'scanning' && <p className="devtools-hint audit-waiting">{t.auditScanning}</p>}
              {entry?.status === 'failed' && (
                <p className="audit-failed">
                  {t.auditFailed} ·{' '}
                  <button type="button" className="audit-retry-link" onClick={() => onScanDevice(d.id)}>
                    {t.auditRetry}
                  </button>
                </p>
              )}
              {!entry && <p className="devtools-hint">—</p>}
              {res && res.issues.length === 0 && <p className="audit-clean">{t.auditClean}</p>}
              {res?.issues.map((iss: any, i: number) => (
                <div key={`${iss.kind}:${i}`} className="audit-issue-row">
                  <button
                    type="button"
                    className={`audit-issue ${iss.sev}`}
                    onClick={() => onHighlightIssue(d.id, iss)}
                    title={t.auditShowOnDevice}
                  >
                    <span className="audit-kind">{iss.kind}</span>
                    <span className="audit-detail">{iss.detail}</span>
                    <span className="audit-target">{iss.snippet}</span>
                  </button>
                  <button
                    type="button"
                    className="audit-ai"
                    title={t.aiFix}
                    onClick={() => onFixWithAi(d.id, iss)}
                    disabled={aiBusyFor !== null}
                  >
                    {aiBusyFor === `${d.id}|${iss.path}` ? <IconSparkle className="spin" /> : <IconSparkle />}
                  </button>
                </div>
              ))}
            </div>
          );
        })}
        {aiError && <div className="ai-box err">{aiError}</div>}
        {aiResult && (
          <div className="ai-box">
            <div className="ai-box-head">
              <span>
                {aiResult.kind} · {aiResult.model}
              </span>
              <button type="button" onClick={onClearAiResult} title="Close">
                ×
              </button>
            </div>
            {aiResult.explain && <p className="ai-explain">{aiResult.explain}</p>}
            <pre className="ai-css">{aiResult.css}</pre>
            <div className="ai-actions">
              <button type="button" onClick={() => void navigator.clipboard.writeText(aiResult.css)}>
                {t.aiCopy}
              </button>
              <button type="button" onClick={() => onAiTest(aiResult.deviceId, aiResult.css)}>
                {t.aiTest}
              </button>
              <button type="button" onClick={() => onAiClearTest(aiResult.deviceId)}>
                {t.aiClear}
              </button>
            </div>
          </div>
        )}
        <p className="audit-at" style={{ margin: '4px 0 0', textAlign: 'center' }}>
          {t.auditDisclaimer}
        </p>
      </div>
    </aside>
  );
}

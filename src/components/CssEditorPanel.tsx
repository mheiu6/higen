import type { MutableRefObject } from 'react';
import type { DevicePreset } from '../devices';
import type { WSDICTS } from '../i18n';

export interface CssEditorPanelProps {
  t: (typeof WSDICTS)['en'];
  devices: DevicePreset[];
  devtoolsW: number;
  dtDragRef: MutableRefObject<{ startX: number; startW: number; w: number } | null>;
  sel: { deviceId: string; tag: string; origText: string | null } | null;
  dtTree: { anc: { node: string; tag: string }[]; children: { node: string; tag: string }[] } | null;
  dtDecls: { prop: string; value: string; on: boolean }[];
  dtNewProp: string;
  dtNewValue: string;
  editTextDraft: string;
  dtComputed: [string, string][];
  onSetDevtoolsW: (w: number) => void;
  onClose: () => void;
  onSelectNode: (node: string) => void;
  onSetDtDecls: (decls: { prop: string; value: string; on: boolean }[]) => void;
  onApplyDecls: (decls: { prop: string; value: string; on: boolean }[]) => void;
  onSetDtNewProp: (v: string) => void;
  onSetDtNewValue: (v: string) => void;
  onSetEditTextDraft: (v: string) => void;
  onApplyText: () => void;
  onResetEdits: () => void;
  onApplyStyleToAll: () => void;
  onCopyCss: () => void;
}

export function CssEditorPanel({
  t,
  devices,
  devtoolsW,
  dtDragRef,
  sel,
  dtTree,
  dtDecls,
  dtNewProp,
  dtNewValue,
  editTextDraft,
  dtComputed,
  onSetDevtoolsW,
  onClose,
  onSelectNode,
  onSetDtDecls,
  onApplyDecls,
  onSetDtNewProp,
  onSetDtNewValue,
  onSetEditTextDraft,
  onApplyText,
  onResetEdits,
  onApplyStyleToAll,
  onCopyCss,
}: CssEditorPanelProps) {
  return (
    <>
      <div
        className="devtools-resizer"
        onPointerDown={(e) => {
          dtDragRef.current = { startX: e.clientX, startW: devtoolsW, w: devtoolsW };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dtDragRef.current) return;
          const w = Math.min(600, Math.max(280, dtDragRef.current.startW - (e.clientX - dtDragRef.current.startX)));
          dtDragRef.current.w = w;
          onSetDevtoolsW(w);
        }}
        onPointerUp={() => {
          const w = dtDragRef.current?.w;
          dtDragRef.current = null;
          if (w) localStorage.setItem('higen-dtw', String(w));
        }}
      />
      <aside className="devtools" style={{ width: `${devtoolsW}px` }}>
        <div className="devtools-head">
          <span className="devtools-title">{t.dtElements}</span>
          {sel && <span className="devtools-device">{devices.find((d) => d.id === sel.deviceId)?.name || sel.deviceId}</span>}
          <button type="button" className="devtools-close" onClick={onClose} title="Close (Esc)">
            ×
          </button>
        </div>
        <div className="devtools-body">
          {!sel && <p className="devtools-hint">{t.dtPickHint}</p>}
          {sel && (
            <>
              <div className="dt-tree">
                {dtTree?.anc.map((n) => (
                  <button key={n.node} type="button" className="dt-node" onClick={() => onSelectNode(n.node)}>
                    {n.tag}
                  </button>
                ))}
                <button type="button" className="dt-node current">
                  {sel.tag}
                </button>
                {dtTree?.children.map((n) => (
                  <button key={n.node} type="button" className="dt-node child" onClick={() => onSelectNode(n.node)}>
                    {n.tag}
                  </button>
                ))}
              </div>
              <div className="dt-styles">
                <span className="dt-section">{t.dtStyles}</span>
                {dtDecls.length === 0 && <p className="devtools-hint">—</p>}
                {dtDecls.map((d, i) => (
                  <div key={`${d.prop}:${i}`} className={`dt-decl${d.on ? '' : ' off'}`}>
                    <input
                      type="checkbox"
                      checked={d.on}
                      onChange={(e) => {
                        const next = dtDecls.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x));
                        onApplyDecls(next);
                      }}
                      title={d.on ? 'Disable declaration' : 'Enable declaration'}
                    />
                    <input
                      type="text"
                      className="dt-prop"
                      value={d.prop}
                      spellCheck={false}
                      onChange={(e) => onSetDtDecls(dtDecls.map((x, j) => (j === i ? { ...x, prop: e.target.value } : x)))}
                      onBlur={() => onApplyDecls(dtDecls)}
                      onKeyDown={(e) => e.key === 'Enter' && onApplyDecls(dtDecls)}
                    />
                    <span className="dt-colon">:</span>
                    <input
                      type="text"
                      className="dt-value"
                      value={d.value}
                      spellCheck={false}
                      onChange={(e) => onSetDtDecls(dtDecls.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                      onBlur={() => onApplyDecls(dtDecls)}
                      onKeyDown={(e) => e.key === 'Enter' && onApplyDecls(dtDecls)}
                    />
                    <span className="dt-semi">;</span>
                    <button
                      type="button"
                      className="dt-del"
                      title="Delete declaration"
                      onClick={() => onApplyDecls(dtDecls.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <div className="dt-new">
                  <input
                    type="text"
                    placeholder="property"
                    aria-label={t.dtPropAria}
                    className="dt-prop"
                    value={dtNewProp}
                    spellCheck={false}
                    onChange={(e) => onSetDtNewProp(e.target.value)}
                  />
                  <span className="dt-colon">:</span>
                  <input
                    type="text"
                    placeholder="value"
                    aria-label={t.dtValueAria}
                    className="dt-value"
                    value={dtNewValue}
                    spellCheck={false}
                    onChange={(e) => onSetDtNewValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && dtNewProp.trim()) {
                        onApplyDecls([...dtDecls, { prop: dtNewProp.trim(), value: dtNewValue.trim(), on: true }]);
                        onSetDtNewProp('');
                        onSetDtNewValue('');
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="dt-add"
                    title={t.dtNewRule}
                    onClick={() => {
                      if (!dtNewProp.trim()) return;
                      onApplyDecls([...dtDecls, { prop: dtNewProp.trim(), value: dtNewValue.trim(), on: true }]);
                      onSetDtNewProp('');
                      onSetDtNewValue('');
                    }}
                  >
                    +
                  </button>
                </div>
                {sel.origText !== null && (
                  <label className="dt-text">
                    {t.editText}
                    <input
                      type="text"
                      value={editTextDraft}
                      spellCheck={false}
                      onChange={(e) => onSetEditTextDraft(e.target.value)}
                      onBlur={onApplyText}
                      onKeyDown={(e) => e.key === 'Enter' && onApplyText()}
                    />
                  </label>
                )}
                <div className="dt-actions">
                  <button type="button" onClick={onResetEdits}>
                    {t.editReset}
                  </button>
                  <button
                    type="button"
                    onClick={onApplyStyleToAll}
                    title="Apply the same inline CSS via the picked selector on every other device"
                  >
                    {t.editApplyAll}
                  </button>
                  <button type="button" onClick={onCopyCss}>
                    {t.dtCopyCss}
                  </button>
                </div>
              </div>
              <div className="dt-computed">
                <span className="dt-section">{t.dtComputed}</span>
                {dtComputed.map(([p, v]) => (
                  <div key={p} className="dt-crow">
                    <span className="dt-cprop">{p}</span>
                    <span className="dt-cval">{v}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

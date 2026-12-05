import { useState } from 'react';
import type { DeviceFamily } from './devices';

interface VirtualKeyboardProps {
  family: DeviceFamily;
  height: number;
  enterKeyHint?: string;
  inputType?: string;
  onType: (text: string) => void;
  onKey: (key: string) => void;
  onDismiss: () => void;
}

const IOS_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

const IOS_NUM_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
  ['.', ',', '?', '!', "'"],
];

const ANDROID_NUM_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

function formatReturnLabel(family: DeviceFamily, hint?: string, inputType?: string): { label: string; accent: boolean } {
  const h = (hint || '').toLowerCase();
  if (h === 'search' || inputType === 'search') return { label: family === 'android' ? '🔍' : 'search', accent: true };
  if (h === 'go') return { label: family === 'android' ? '→' : 'go', accent: true };
  if (h === 'send') return { label: family === 'android' ? '➤' : 'send', accent: true };
  if (h === 'next') return { label: family === 'android' ? '⇥' : 'next', accent: false };
  if (h === 'done') return { label: family === 'android' ? '✓' : 'done', accent: true };
  return { label: family === 'android' ? '↵' : 'return', accent: false };
}

export function VirtualKeyboard({
  family,
  height,
  enterKeyHint,
  inputType,
  onType,
  onKey,
  onDismiss,
}: VirtualKeyboardProps) {
  const [shifted, setShifted] = useState(false);
  const [symbols, setSymbols] = useState(false);

  const isAndroid = family === 'android';
  const isIpad = family === 'ipad';
  const ret = formatReturnLabel(family, enterKeyHint, inputType);

  const pressChar = (ch: string) => {
    const out = !symbols && shifted ? ch.toUpperCase() : ch;
    onType(out);
    if (shifted && !symbols) setShifted(false);
  };

  const preventFocusLoss = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const rows = symbols ? IOS_NUM_ROWS : IOS_ROWS;

  return (
    <div
      className={`vk-root vk-${isAndroid ? 'android' : isIpad ? 'ipad' : 'iphone'}`}
      style={{ height: `${height}px` }}
      onMouseDown={preventFocusLoss}
      aria-label="Virtual keyboard"
    >
      {/* Top suggestion / toolbar strip */}
      <div className="vk-strip">
        {isAndroid ? (
          <>
            <span className="vk-strip-pill">G</span>
            <span className="vk-strip-word">the</span>
            <span className="vk-strip-sep" />
            <span className="vk-strip-word">I</span>
            <span className="vk-strip-sep" />
            <span className="vk-strip-word">and</span>
          </>
        ) : (
          <>
            <span className="vk-strip-word">“the”</span>
            <span className="vk-strip-sep" />
            <span className="vk-strip-word">I</span>
            <span className="vk-strip-sep" />
            <span className="vk-strip-word">and</span>
          </>
        )}
      </div>

      {/* Android 4th top number row */}
      {isAndroid && !symbols && (
        <div className="vk-row vk-row-num">
          {ANDROID_NUM_ROW.map((n) => (
            <button key={n} type="button" className="vk-key vk-key-num" onClick={() => pressChar(n)}>
              {n}
            </button>
          ))}
        </div>
      )}

      {/* Row 1 */}
      <div className="vk-row">
        {isIpad && !symbols && (
          <button type="button" className="vk-key vk-fn vk-ipad-tab" onClick={() => onKey('Tab')}>
            tab
          </button>
        )}
        {rows[0].map((k) => (
          <button key={k} type="button" className="vk-key" onClick={() => pressChar(k)}>
            {!symbols && shifted ? k.toUpperCase() : k}
          </button>
        ))}
        {isIpad && (
          <button type="button" className="vk-key vk-fn vk-ipad-del" onClick={() => onKey('Backspace')}>
            ⌫
          </button>
        )}
      </div>

      {/* Row 2 */}
      <div className={`vk-row ${!symbols ? 'vk-row-mid' : ''}`}>
        {rows[1].map((k) => (
          <button key={k} type="button" className="vk-key" onClick={() => pressChar(k)}>
            {!symbols && shifted ? k.toUpperCase() : k}
          </button>
        ))}
        {isIpad && (
          <button
            type="button"
            className={`vk-key vk-fn vk-ipad-ret${ret.accent ? ' vk-accent' : ''}`}
            onClick={() => onKey('Enter')}
          >
            {ret.label}
          </button>
        )}
      </div>

      {/* Row 3 */}
      <div className="vk-row">
        {!symbols ? (
          <button
            type="button"
            className={`vk-key vk-fn vk-shift${shifted ? ' active' : ''}`}
            onClick={() => setShifted((v) => !v)}
            title="Shift"
          >
            ⇧
          </button>
        ) : (
          <button type="button" className="vk-key vk-fn vk-shift" onClick={() => setSymbols(false)}>
            #+=
          </button>
        )}

        {rows[2].map((k) => (
          <button key={k} type="button" className="vk-key" onClick={() => pressChar(k)}>
            {!symbols && shifted ? k.toUpperCase() : k}
          </button>
        ))}

        {isIpad && !symbols && (
          <>
            <button type="button" className="vk-key" onClick={() => pressChar(',')}>
              ,
            </button>
            <button type="button" className="vk-key" onClick={() => pressChar('.')}>
              .
            </button>
            <button
              type="button"
              className={`vk-key vk-fn vk-shift${shifted ? ' active' : ''}`}
              onClick={() => setShifted((v) => !v)}
            >
              ⇧
            </button>
          </>
        )}

        {!isIpad && (
          <button type="button" className="vk-key vk-fn vk-del" onClick={() => onKey('Backspace')} title="Backspace">
            ⌫
          </button>
        )}
      </div>

      {/* Bottom Row */}
      <div className="vk-row vk-row-bottom">
        <button
          type="button"
          className="vk-key vk-fn vk-mode"
          onClick={() => setSymbols((v) => !v)}
        >
          {symbols ? 'ABC' : isAndroid ? '?123' : '123'}
        </button>

        {!isIpad && (
          <button type="button" className="vk-key vk-fn vk-globe" onClick={() => pressChar(',')} title="Comma">
            {isAndroid ? ',' : '🌐'}
          </button>
        )}

        <button type="button" className="vk-key vk-space" onClick={() => onType(' ')}>
          {isAndroid ? 'English' : 'space'}
        </button>

        {isAndroid && (
          <button type="button" className="vk-key vk-fn vk-dot" onClick={() => pressChar('.')}>
            .
          </button>
        )}

        {isIpad ? (
          <button type="button" className="vk-key vk-fn vk-dismiss" onClick={onDismiss} title="Hide keyboard">
            ⌨⌄
          </button>
        ) : (
          <button
            type="button"
            className={`vk-key vk-fn vk-ret${ret.accent ? ' vk-accent' : ''}`}
            onClick={() => onKey('Enter')}
          >
            {ret.label}
          </button>
        )}
      </div>

      {/* Home indicator bar on modern iOS / Android */}
      {!isAndroid && <div className="vk-home-pad" />}
    </div>
  );
}

import React from 'react';
import { Delete, ArrowUp, CornerDownLeft, Smile } from 'lucide-react';

interface SamsungKeyboardProps {
  isOpen: boolean;
  onClose: () => void;
  onKeyPress?: (char: string) => void;
}

export const SamsungKeyboard: React.FC<SamsungKeyboardProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const numbers = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const row1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
  const row2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
  const row3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

  return (
    <div className="w-full bg-neutral-950 border-t border-neutral-800 p-1.5 flex flex-col gap-1 shrink-0 z-40 select-none animate-in slide-in-from-bottom duration-200">
      {/* Samsung Toolbar */}
      <div className="flex justify-between items-center px-2 py-0.5 text-xs text-emerald-400">
        <span className="text-[11px] text-neutral-400">Samsung One UI Keyboard</span>
        <button
          type="button"
          onClick={onClose}
          className="font-medium hover:text-emerald-300"
        >
          Close
        </button>
      </div>

      {/* Top Number Row */}
      <div className="flex justify-center gap-1 w-full">
        {numbers.map((n) => (
          <button
            key={n}
            type="button"
            className="flex-1 max-w-[36px] h-8 bg-neutral-900 hover:bg-neutral-800 rounded text-neutral-300 text-xs font-medium flex items-center justify-center shadow"
          >
            {n}
          </button>
        ))}
      </div>

      {/* Row 1 */}
      <div className="flex justify-center gap-1 w-full">
        {row1.map((k) => (
          <button
            key={k}
            type="button"
            className="flex-1 max-w-[36px] h-9 bg-neutral-800/90 hover:bg-neutral-700 active:bg-neutral-600 rounded text-white text-sm font-normal flex items-center justify-center shadow"
          >
            {k}
          </button>
        ))}
      </div>

      {/* Row 2 */}
      <div className="flex justify-center gap-1 w-full px-2">
        {row2.map((k) => (
          <button
            key={k}
            type="button"
            className="flex-1 max-w-[36px] h-9 bg-neutral-800/90 hover:bg-neutral-700 active:bg-neutral-600 rounded text-white text-sm font-normal flex items-center justify-center shadow"
          >
            {k}
          </button>
        ))}
      </div>

      {/* Row 3 */}
      <div className="flex justify-center gap-1 w-full">
        <button
          type="button"
          className="w-10 h-9 bg-neutral-900 hover:bg-neutral-800 rounded text-neutral-300 flex items-center justify-center shadow"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 flex justify-center gap-1">
          {row3.map((k) => (
            <button
              key={k}
              type="button"
              className="flex-1 max-w-[36px] h-9 bg-neutral-800/90 hover:bg-neutral-700 active:bg-neutral-600 rounded text-white text-sm font-normal flex items-center justify-center shadow"
            >
              {k}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="w-10 h-9 bg-neutral-900 hover:bg-neutral-800 rounded text-neutral-300 flex items-center justify-center shadow"
        >
          <Delete className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Row 4 */}
      <div className="flex justify-between gap-1 w-full pt-0.5">
        <button
          type="button"
          className="w-12 h-9 bg-neutral-900 rounded text-neutral-300 text-xs font-medium flex items-center justify-center shadow"
        >
          !#1
        </button>
        <button
          type="button"
          className="w-9 h-9 bg-neutral-900 rounded text-neutral-300 flex items-center justify-center shadow"
        >
          <Smile className="w-4 h-4" />
        </button>
        <button
          type="button"
          className="flex-1 h-9 bg-neutral-800/90 hover:bg-neutral-700 rounded text-white text-xs font-normal flex items-center justify-center shadow"
        >
          English (US)
        </button>
        <button
          type="button"
          className="w-10 h-9 bg-neutral-900 rounded text-neutral-300 text-xs font-bold flex items-center justify-center shadow"
        >
          .
        </button>
        <button
          type="button"
          className="w-14 h-9 bg-emerald-600 hover:bg-emerald-500 rounded text-white text-xs font-semibold flex items-center justify-center shadow"
        >
          <CornerDownLeft className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

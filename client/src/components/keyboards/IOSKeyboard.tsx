import React from 'react';
import { Delete, Globe, Mic, ArrowUp } from 'lucide-react';

interface IOSKeyboardProps {
  isOpen: boolean;
  onClose: () => void;
  onKeyPress?: (char: string) => void;
}

export const IOSKeyboard: React.FC<IOSKeyboardProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const row1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
  const row2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
  const row3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

  return (
    <div className="w-full bg-neutral-900/95 backdrop-blur-2xl border-t border-neutral-700/80 p-1.5 flex flex-col gap-1.5 shrink-0 z-40 select-none animate-in slide-in-from-bottom duration-200">
      {/* Keyboard Top Toolbar */}
      <div className="flex justify-between items-center px-2 py-0.5 text-xs text-blue-400">
        <span className="text-[11px] text-neutral-400">iOS Virtual Keyboard</span>
        <button
          type="button"
          onClick={onClose}
          className="font-semibold hover:text-blue-300"
        >
          Done
        </button>
      </div>

      {/* Row 1 */}
      <div className="flex justify-center gap-1 w-full">
        {row1.map((k) => (
          <button
            key={k}
            type="button"
            className="flex-1 max-w-[34px] h-10 bg-neutral-700/80 hover:bg-neutral-600 active:bg-neutral-500 rounded-md text-white text-base font-normal flex items-center justify-center shadow transition-colors"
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
            className="flex-1 max-w-[34px] h-10 bg-neutral-700/80 hover:bg-neutral-600 active:bg-neutral-500 rounded-md text-white text-base font-normal flex items-center justify-center shadow transition-colors"
          >
            {k}
          </button>
        ))}
      </div>

      {/* Row 3 */}
      <div className="flex justify-center gap-1 w-full">
        {/* Shift */}
        <button
          type="button"
          className="w-10 h-10 bg-neutral-600/90 hover:bg-neutral-500 rounded-md text-white flex items-center justify-center shadow"
        >
          <ArrowUp className="w-4 h-4" />
        </button>

        <div className="flex-1 flex justify-center gap-1">
          {row3.map((k) => (
            <button
              key={k}
              type="button"
              className="flex-1 max-w-[34px] h-10 bg-neutral-700/80 hover:bg-neutral-600 active:bg-neutral-500 rounded-md text-white text-base font-normal flex items-center justify-center shadow transition-colors"
            >
              {k}
            </button>
          ))}
        </div>

        {/* Backspace */}
        <button
          type="button"
          className="w-10 h-10 bg-neutral-600/90 hover:bg-neutral-500 rounded-md text-white flex items-center justify-center shadow"
        >
          <Delete className="w-4 h-4" />
        </button>
      </div>

      {/* Row 4 (Space, 123, Return) */}
      <div className="flex justify-between gap-1 w-full pt-0.5">
        <button
          type="button"
          className="w-12 h-10 bg-neutral-600/90 rounded-md text-white text-xs font-medium flex items-center justify-center shadow"
        >
          123
        </button>
        <button
          type="button"
          className="w-9 h-10 bg-neutral-600/90 rounded-md text-white flex items-center justify-center shadow"
        >
          <Globe className="w-4 h-4" />
        </button>
        <button
          type="button"
          className="flex-1 h-10 bg-neutral-700/80 hover:bg-neutral-600 rounded-md text-white text-sm font-normal flex items-center justify-center shadow"
        >
          space
        </button>
        <button
          type="button"
          className="w-16 h-10 bg-blue-600 hover:bg-blue-500 rounded-md text-white text-xs font-semibold flex items-center justify-center shadow"
        >
          return
        </button>
        <button
          type="button"
          className="w-9 h-10 bg-neutral-600/90 rounded-md text-white flex items-center justify-center shadow"
        >
          <Mic className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

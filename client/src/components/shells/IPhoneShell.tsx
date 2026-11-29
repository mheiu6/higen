import React, { useState } from 'react';
import {
  Wifi,
  Battery,
  RotateCcw,
  RotateCw,
  Share,
  BookOpen,
  Copy,
  Lock,
  Keyboard,
} from 'lucide-react';
import { IOSKeyboard } from '../keyboards/IOSKeyboard';

interface IPhoneShellProps {
  url: string;
  onNavigate: (newUrl: string) => void;
  isLoading: boolean;
  isLandscape?: boolean;
  onToggleOrientation?: () => void;
  children: React.ReactNode;
}

export const IPhoneShell: React.FC<IPhoneShellProps> = ({
  url,
  onNavigate,
  isLoading,
  isLandscape: _isLandscape = false,
  onToggleOrientation,
  children,
}) => {
  const [inputUrl, setInputUrl] = useState(url);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  React.useEffect(() => {
    setInputUrl(url);
  }, [url]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUrl.trim()) onNavigate(inputUrl.trim());
    setIsKeyboardOpen(false);
  };

  const getDomain = (raw: string) => {
    try {
      return new URL(raw).hostname.replace('www.', '');
    } catch {
      return raw || 'Search or enter website';
    }
  };

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-between bg-black text-white select-none overflow-hidden font-sans">
      {/* 1. iOS Status Bar with Dynamic Island */}
      <div className="w-full pt-3 px-7 flex items-center justify-between text-xs z-30 shrink-0 font-medium">
        {/* Time */}
        <span className="w-12 text-left font-semibold text-[13px] tracking-tight">9:41</span>

        {/* Dynamic Island Pill */}
        <div className="h-7 w-28 bg-black rounded-full border border-neutral-800/80 shadow-md flex items-center justify-between px-2.5">
          <div className="w-2.5 h-2.5 rounded-full bg-neutral-900 border border-neutral-800" />
          <div className="w-2 h-2 rounded-full bg-emerald-500/80 animate-pulse" />
        </div>

        {/* Status Icons */}
        <div className="w-12 flex items-center justify-end gap-1.5 text-neutral-200">
          <span className="text-[10px] font-bold">5G</span>
          <Wifi className="w-3.5 h-3.5" />
          <Battery className="w-4 h-4 fill-white" />
        </div>
      </div>

      {/* 2. Web Viewport (Iframe) */}
      <div className="flex-1 w-full bg-white relative overflow-hidden transition-all duration-200">
        {children}
      </div>

      {/* 3. Virtual Software Keyboard */}
      <IOSKeyboard
        isOpen={isKeyboardOpen}
        onClose={() => setIsKeyboardOpen(false)}
      />

      {/* 4. Authentic iOS Safari Bottom Bar & Floating URL Pill */}
      <div className="w-full bg-neutral-950/90 backdrop-blur-xl border-t border-neutral-800/60 pb-5 pt-2 px-4 flex flex-col gap-2 shrink-0 z-30">
        {/* Safari Floating Address Bar */}
        <form onSubmit={handleSubmit} className="w-full">
          <div className="bg-neutral-800/90 border border-neutral-700/60 rounded-2xl px-3 py-2 flex items-center justify-between text-xs text-neutral-200 shadow-sm focus-within:ring-2 focus-within:ring-blue-500">
            <span className="text-neutral-400 font-serif text-[11px] font-bold px-1">AA</span>

            <div className="flex items-center gap-1.5 flex-1 mx-2 justify-center">
              <Lock className="w-3 h-3 text-neutral-400 shrink-0" />
              <input
                type="text"
                value={inputUrl}
                onFocus={() => setIsKeyboardOpen(true)}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder={getDomain(url)}
                className="bg-transparent text-center text-xs font-normal text-white placeholder-neutral-400 focus:outline-none w-full max-w-[200px]"
              />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Toggle Virtual Keyboard"
                onClick={() => setIsKeyboardOpen(!isKeyboardOpen)}
                className={`p-1 rounded ${isKeyboardOpen ? 'text-blue-400 bg-blue-500/20' : 'text-neutral-400 hover:text-white'}`}
              >
                <Keyboard className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate(url)}
                className="text-neutral-400 hover:text-white p-0.5"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
              </button>
            </div>
          </div>
        </form>

        {/* Bottom Safari Navigation Controls */}
        <div className="flex items-center justify-around text-blue-400 pt-1">
          <button type="button" className="p-1 hover:opacity-80">
            <span className="text-lg">‹</span>
          </button>
          <button type="button" className="p-1 hover:opacity-80">
            <span className="text-lg">›</span>
          </button>
          <button type="button" className="p-1 hover:opacity-80">
            <Share className="w-4 h-4" />
          </button>
          <button type="button" className="p-1 hover:opacity-80">
            <BookOpen className="w-4 h-4" />
          </button>
          <button type="button" className="p-1 hover:opacity-80">
            <Copy className="w-4 h-4" />
          </button>
          {onToggleOrientation && (
            <button
              type="button"
              title="Flip Orientation"
              onClick={onToggleOrientation}
              className="p-1 text-neutral-400 hover:text-white"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* iOS Home Indicator Bar */}
        <div className="w-full flex justify-center pt-2">
          <div className="w-32 h-1 bg-white/70 rounded-full" />
        </div>
      </div>
    </div>
  );
};


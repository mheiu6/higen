import React, { useState } from 'react';
import {
  Wifi,
  Battery,
  RotateCw,
  RotateCcw,
  MoreVertical,
  Lock,
  Keyboard,
} from 'lucide-react';
import { SamsungKeyboard } from '../keyboards/SamsungKeyboard';

interface AndroidShellProps {
  url: string;
  onNavigate: (newUrl: string) => void;
  isLoading: boolean;
  isLandscape?: boolean;
  onToggleOrientation?: () => void;
  children: React.ReactNode;
}

export const AndroidShell: React.FC<AndroidShellProps> = ({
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

  const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-between bg-neutral-950 text-white select-none overflow-hidden font-sans">
      {/* 1. Samsung One UI Status Bar with Centered Punch-Hole Camera */}
      <div className="w-full pt-2 px-5 flex items-center justify-between text-xs z-30 shrink-0 font-medium">
        {/* Left: Time & notification dots */}
        <div className="flex items-center gap-2">
          <span className="font-semibold text-neutral-100">{currentTime}</span>
        </div>

        {/* Centered Punch-Hole Camera Cutout */}
        <div className="w-4 h-4 rounded-full bg-black border border-neutral-800 flex items-center justify-center">
          <div className="w-1.5 h-1.5 rounded-full bg-neutral-900" />
        </div>

        {/* Right: Network & Battery Status */}
        <div className="flex items-center gap-2 text-neutral-300">
          <span className="text-[10px] font-bold">LTE</span>
          <Wifi className="w-3.5 h-3.5" />
          <div className="flex items-center gap-0.5">
            <span className="text-[10px]">98%</span>
            <Battery className="w-3.5 h-3.5 fill-white" />
          </div>
        </div>
      </div>

      {/* 2. Google Chrome Mobile Address Bar */}
      <div className="w-full bg-neutral-900 border-b border-neutral-800 px-3 py-1.5 flex items-center gap-2 shrink-0 z-20">
        <form onSubmit={handleSubmit} className="flex-1">
          <div className="bg-neutral-800 border border-neutral-700/60 rounded-full px-3 py-1.5 flex items-center text-xs text-white">
            <Lock className="w-3.5 h-3.5 text-emerald-400 mr-2 shrink-0" />
            <input
              type="text"
              value={inputUrl}
              onFocus={() => setIsKeyboardOpen(true)}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="Search or type URL"
              className="w-full bg-transparent focus:outline-none text-neutral-200 text-xs placeholder-neutral-500"
            />
            <button
              type="button"
              onClick={() => onNavigate(url)}
              className="text-neutral-400 hover:text-white p-0.5 ml-1"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
          </div>
        </form>

        <div className="flex items-center gap-2 text-neutral-300">
          <button
            type="button"
            title="Toggle Samsung Keyboard"
            onClick={() => setIsKeyboardOpen(!isKeyboardOpen)}
            className={`p-1 rounded ${isKeyboardOpen ? 'text-emerald-400 bg-emerald-500/20' : 'text-neutral-400 hover:text-white'}`}
          >
            <Keyboard className="w-4 h-4" />
          </button>
          <div className="w-5 h-5 rounded border border-neutral-400 text-[10px] flex items-center justify-center font-bold">
            1
          </div>
          <button type="button" className="p-0.5 hover:text-white">
            <MoreVertical className="w-4 h-4" />
          </button>
          {onToggleOrientation && (
            <button
              type="button"
              title="Flip Orientation"
              onClick={onToggleOrientation}
              className="p-0.5 hover:text-white text-neutral-400"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 3. Web Viewport (Iframe) */}
      <div className="flex-1 w-full bg-white relative overflow-hidden transition-all duration-200">
        {children}
      </div>

      {/* 4. Samsung One UI Software Keyboard */}
      <SamsungKeyboard
        isOpen={isKeyboardOpen}
        onClose={() => setIsKeyboardOpen(false)}
      />

      {/* 5. Authentic Samsung 3-Button Navigation Bar */}
      <div className="w-full h-11 bg-black px-12 flex items-center justify-between text-neutral-400 shrink-0 z-30">
        {/* Recents Button (|||) */}
        <button
          type="button"
          title="Recent Apps"
          className="p-2 hover:text-white flex items-center gap-1 font-bold text-xs"
        >
          <div className="flex gap-0.5">
            <div className="w-0.5 h-3.5 bg-neutral-400" />
            <div className="w-0.5 h-3.5 bg-neutral-400" />
            <div className="w-0.5 h-3.5 bg-neutral-400" />
          </div>
        </button>

        {/* Home Button (Circle) */}
        <button
          type="button"
          title="Home"
          className="p-2 hover:text-white"
        >
          <div className="w-3.5 h-3.5 rounded-full border-2 border-neutral-400" />
        </button>

        {/* Back Button (<) */}
        <button
          type="button"
          title="Back"
          className="p-2 hover:text-white text-sm font-bold"
        >
          <span>‹</span>
        </button>
      </div>
    </div>
  );
};


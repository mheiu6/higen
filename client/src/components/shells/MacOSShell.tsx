import React, { useState } from 'react';
import {
  Wifi,
  Battery,
  Search,
  RotateCw,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Compass,
  Folder,
  MessageSquare,
  Settings,
  Trash2,
} from 'lucide-react';

interface MacOSShellProps {
  url: string;
  onNavigate: (newUrl: string) => void;
  isLoading: boolean;
  children: React.ReactNode;
}

export const MacOSShell: React.FC<MacOSShellProps> = ({
  url,
  onNavigate,
  isLoading,
  children,
}) => {
  const [inputUrl, setInputUrl] = useState(url);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  // Keep input in sync with external prop
  React.useEffect(() => {
    setInputUrl(url);
  }, [url]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUrl.trim()) onNavigate(inputUrl.trim());
  };

  const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="relative w-full h-full flex flex-col overflow-hidden font-sans select-none bg-cover bg-center"
      style={{
        backgroundImage: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 30%, #4338ca 60%, #6366f1 100%)',
      }}
    >
      {/* 1. Authentic macOS Top Menu Bar */}
      <div className="h-7 bg-slate-900/40 backdrop-blur-md border-b border-white/10 px-4 flex items-center justify-between text-xs text-white/90 z-20 font-medium">
        <div className="flex items-center gap-4">
          <span className="text-sm font-semibold tracking-wide hover:opacity-80 cursor-pointer"></span>
          <span className="font-bold text-white">Safari</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">File</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">Edit</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">View</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">History</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">Bookmarks</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">Window</span>
          <span className="cursor-pointer hover:text-white transition-opacity opacity-80 hidden sm:inline">Help</span>
        </div>

        <div className="flex items-center gap-3 text-white/80">
          <Wifi className="w-3.5 h-3.5" />
          <Battery className="w-4 h-4" />
          <Search className="w-3 h-3 cursor-pointer hover:opacity-100" />
          <span className="text-[11px] font-mono text-white/90">{currentTime}</span>
        </div>
      </div>

      {/* 2. Desktop Canvas Area */}
      <div className="flex-1 p-4 flex items-center justify-center relative overflow-hidden">
        {/* Safari Browser Window */}
        {!isMinimized && (
          <div
            className={`flex flex-col bg-slate-900/90 backdrop-blur-2xl rounded-xl shadow-2xl border border-white/15 overflow-hidden transition-all duration-200 ${
              isMaximized ? 'w-full h-full rounded-none' : 'w-[96%] h-[92%]'
            }`}
          >
            {/* Window Title & Safari Navigation Bar */}
            <div className="bg-slate-800/80 border-b border-white/10 px-3 py-2 flex items-center justify-between gap-3">
              {/* Traffic Light Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  title="Close Window"
                  onClick={() => setIsMinimized(true)}
                  className="w-3 h-3 rounded-full bg-red-500 hover:brightness-110 flex items-center justify-center text-[8px] text-red-950 font-bold group"
                >
                  <span className="opacity-0 group-hover:opacity-100">✕</span>
                </button>
                <button
                  type="button"
                  title="Minimize Window"
                  onClick={() => setIsMinimized(true)}
                  className="w-3 h-3 rounded-full bg-amber-500 hover:brightness-110 flex items-center justify-center text-[8px] text-amber-950 font-bold group"
                >
                  <span className="opacity-0 group-hover:opacity-100">—</span>
                </button>
                <button
                  type="button"
                  title="Zoom Window"
                  onClick={() => setIsMaximized(!isMaximized)}
                  className="w-3 h-3 rounded-full bg-emerald-500 hover:brightness-110 flex items-center justify-center text-[8px] text-emerald-950 font-bold group"
                >
                  <span className="opacity-0 group-hover:opacity-100">＋</span>
                </button>
              </div>

              {/* Navigation Back/Forward & Reload */}
              <div className="flex items-center gap-1 text-slate-300">
                <button type="button" className="p-1 hover:bg-white/10 rounded transition-colors">
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button type="button" className="p-1 hover:bg-white/10 rounded transition-colors">
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(url)}
                  className="p-1 hover:bg-white/10 rounded transition-colors"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
                </button>
              </div>

              {/* Safari Address Bar (Omnibox) */}
              <form onSubmit={handleSubmit} className="flex-1 max-w-lg">
                <div className="relative flex items-center bg-black/40 border border-white/10 hover:border-white/20 focus-within:border-blue-400 rounded-lg px-2.5 py-1 text-xs text-white">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mr-1.5" />
                  <input
                    type="text"
                    value={inputUrl}
                    onChange={(e) => setInputUrl(e.target.value)}
                    placeholder="Search or enter website name"
                    className="w-full bg-transparent focus:outline-none text-center font-normal text-slate-200 placeholder-slate-500 text-xs"
                  />
                </div>
              </form>

              <div className="w-16" />
            </div>

            {/* Window Content (Iframe) */}
            <div className="flex-1 bg-white relative overflow-hidden">{children}</div>
          </div>
        )}

        {isMinimized && (
          <div className="text-white/70 text-xs bg-slate-900/60 px-4 py-2 rounded-lg backdrop-blur-md">
            Safari is minimized. Click the Safari icon on the dock to restore.
          </div>
        )}
      </div>

      {/* 3. Authentic macOS Floating Dock */}
      <div className="h-16 flex items-center justify-center pb-2 z-20">
        <div className="bg-slate-900/60 backdrop-blur-xl border border-white/20 rounded-2xl px-3 py-1.5 flex items-center gap-3 shadow-2xl">
          <button
            type="button"
            title="Finder"
            className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-500 to-sky-400 flex items-center justify-center text-white shadow-md hover:scale-110 hover:-translate-y-1 transition-all"
          >
            <Folder className="w-5 h-5" />
          </button>
          <button
            type="button"
            title="Safari"
            onClick={() => setIsMinimized(false)}
            className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-400 to-blue-600 flex items-center justify-center text-white shadow-md hover:scale-110 hover:-translate-y-1 transition-all relative"
          >
            <Compass className="w-5 h-5" />
            <span className="w-1 h-1 rounded-full bg-white absolute bottom-0.5" />
          </button>
          <button
            type="button"
            title="Messages"
            className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-400 to-green-600 flex items-center justify-center text-white shadow-md hover:scale-110 hover:-translate-y-1 transition-all"
          >
            <MessageSquare className="w-5 h-5" />
          </button>
          <button
            type="button"
            title="System Settings"
            className="w-10 h-10 rounded-xl bg-gradient-to-tr from-slate-600 to-slate-400 flex items-center justify-center text-white shadow-md hover:scale-110 hover:-translate-y-1 transition-all"
          >
            <Settings className="w-5 h-5" />
          </button>
          <div className="w-[1px] h-8 bg-white/20 mx-1" />
          <button
            type="button"
            title="Trash"
            className="w-10 h-10 rounded-xl bg-slate-800/80 flex items-center justify-center text-white/80 shadow-md hover:scale-110 hover:-translate-y-1 transition-all"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

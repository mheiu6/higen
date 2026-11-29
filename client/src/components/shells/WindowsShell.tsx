import React, { useState } from 'react';
import {
  Wifi,
  Volume2,
  Battery,
  Search,
  RotateCw,
  ArrowLeft,
  ArrowRight,
  Shield,
  LayoutGrid,
  Globe,
  Folder,
  Sliders,
  X,
  Minus,
  Square,
} from 'lucide-react';

interface WindowsShellProps {
  url: string;
  onNavigate: (newUrl: string) => void;
  isLoading: boolean;
  children: React.ReactNode;
}

export const WindowsShell: React.FC<WindowsShellProps> = ({
  url,
  onNavigate,
  isLoading,
  children,
}) => {
  const [inputUrl, setInputUrl] = useState(url);
  const [isStartOpen, setIsStartOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  React.useEffect(() => {
    setInputUrl(url);
  }, [url]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUrl.trim()) onNavigate(inputUrl.trim());
  };

  const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const currentDate = new Date().toLocaleDateString([], { month: 'numeric', day: 'numeric', year: 'numeric' });

  return (
    <div
      className="relative w-full h-full flex flex-col overflow-hidden font-sans select-none bg-cover bg-center"
      style={{
        backgroundImage: 'linear-gradient(135deg, #0f172a 0%, #0369a1 50%, #0284c7 100%)',
      }}
      onClick={() => isStartOpen && setIsStartOpen(false)}
    >
      {/* 1. Desktop Canvas Area */}
      <div className="flex-1 p-3 flex items-center justify-center relative overflow-hidden">
        {/* Microsoft Edge Browser Window */}
        {!isMinimized && (
          <div
            className={`flex flex-col bg-slate-900/95 backdrop-blur-2xl rounded-xl shadow-2xl border border-sky-400/20 overflow-hidden transition-all duration-150 ${
              isMaximized ? 'w-full h-full rounded-none' : 'w-[97%] h-[95%]'
            }`}
          >
            {/* Windows 11 Fluent Title Bar & Tabs */}
            <div className="bg-slate-950/80 border-b border-white/10 px-2 py-1.5 flex items-center justify-between gap-3">
              {/* Edge Tab */}
              <div className="flex items-center gap-2">
                <div className="bg-slate-800 border-t-2 border-sky-400 text-white px-3 py-1 rounded-t-md text-xs flex items-center gap-2 max-w-xs shadow-sm">
                  <Globe className="w-3.5 h-3.5 text-sky-400" />
                  <span className="truncate max-w-[150px] font-medium">Microsoft Edge</span>
                  <button type="button" className="hover:bg-white/10 p-0.5 rounded">
                    <X className="w-3 h-3 text-slate-400 hover:text-white" />
                  </button>
                </div>
              </div>

              {/* Windows Window Control Buttons (—, □, ✕) */}
              <div className="flex items-center">
                <button
                  type="button"
                  title="Minimize"
                  onClick={() => setIsMinimized(true)}
                  className="w-10 h-7 hover:bg-white/10 flex items-center justify-center text-slate-300 transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={isMaximized ? 'Restore' : 'Maximize'}
                  onClick={() => setIsMaximized(!isMaximized)}
                  className="w-10 h-7 hover:bg-white/10 flex items-center justify-center text-slate-300 transition-colors"
                >
                  <Square className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Close"
                  onClick={() => setIsMinimized(true)}
                  className="w-10 h-7 hover:bg-red-600 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Edge URL Navigation Bar */}
            <div className="bg-slate-900 border-b border-white/10 px-3 py-1.5 flex items-center gap-2 text-xs">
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
                  <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
                </button>
              </div>

              {/* Edge Search / URL Box */}
              <form onSubmit={handleSubmit} className="flex-1">
                <div className="relative flex items-center bg-slate-950 border border-slate-700 focus-within:border-sky-400 rounded-full px-3 py-1 text-xs text-white">
                  <Shield className="w-3.5 h-3.5 text-sky-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={inputUrl}
                    onChange={(e) => setInputUrl(e.target.value)}
                    placeholder="Search or enter web address"
                    className="w-full bg-transparent focus:outline-none text-slate-200 placeholder-slate-500 text-xs"
                  />
                </div>
              </form>
            </div>

            {/* Window Content (Iframe) */}
            <div className="flex-1 bg-white relative overflow-hidden">{children}</div>
          </div>
        )}

        {/* Windows 11 Start Menu Popup */}
        {isStartOpen && (
          <div
            className="absolute bottom-4 z-40 w-96 bg-slate-900/95 backdrop-blur-2xl border border-white/20 rounded-2xl shadow-2xl p-5 text-white flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-4 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Type here to search..."
                className="w-full bg-slate-800/80 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Pinned Apps
              </div>
              <div className="grid grid-cols-4 gap-3 text-center text-xs">
                <div
                  onClick={() => {
                    setIsMinimized(false);
                    setIsStartOpen(false);
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 hover:bg-white/10 rounded-xl cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-xl bg-sky-500 flex items-center justify-center text-white shadow">
                    <Globe className="w-5 h-5" />
                  </div>
                  <span className="text-[11px]">Edge</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 p-2 hover:bg-white/10 rounded-xl cursor-pointer">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-white shadow">
                    <Folder className="w-5 h-5" />
                  </div>
                  <span className="text-[11px]">Explorer</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 p-2 hover:bg-white/10 rounded-xl cursor-pointer">
                  <div className="w-10 h-10 rounded-xl bg-slate-700 flex items-center justify-center text-white shadow">
                    <Sliders className="w-5 h-5" />
                  </div>
                  <span className="text-[11px]">Settings</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Authentic Windows 11 Centered Taskbar */}
      <div className="h-12 bg-slate-950/85 backdrop-blur-xl border-t border-white/10 px-4 flex items-center justify-between text-white z-30">
        {/* Left Side: Weather Widget placeholder */}
        <div className="w-32 text-xs text-slate-400 flex items-center gap-2">
          <span>72°F Mostly Sunny</span>
        </div>

        {/* Center: Windows 11 Centered App Icons */}
        <div className="flex items-center gap-1">
          {/* Windows Start Button */}
          <button
            type="button"
            title="Start"
            onClick={(e) => {
              e.stopPropagation();
              setIsStartOpen(!isStartOpen);
            }}
            className={`p-2 rounded-lg hover:bg-white/10 transition-colors ${
              isStartOpen ? 'bg-white/15' : ''
            }`}
          >
            <div className="grid grid-cols-2 gap-0.5 w-4 h-4">
              <span className="bg-sky-400 rounded-sm" />
              <span className="bg-sky-400 rounded-sm" />
              <span className="bg-sky-400 rounded-sm" />
              <span className="bg-sky-400 rounded-sm" />
            </div>
          </button>

          {/* Search Button */}
          <button type="button" title="Search" className="p-2 rounded-lg hover:bg-white/10 text-slate-300">
            <Search className="w-4 h-4" />
          </button>

          {/* Task View */}
          <button type="button" title="Task View" className="p-2 rounded-lg hover:bg-white/10 text-slate-300">
            <LayoutGrid className="w-4 h-4" />
          </button>

          {/* Microsoft Edge */}
          <button
            type="button"
            title="Microsoft Edge"
            onClick={() => setIsMinimized(false)}
            className="p-2 rounded-lg hover:bg-white/10 text-sky-400 relative"
          >
            <Globe className="w-4 h-4" />
            <span className="w-1.5 h-0.5 rounded-full bg-sky-400 absolute bottom-0.5 left-1/2 -translate-x-1/2" />
          </button>

          {/* File Explorer */}
          <button type="button" title="File Explorer" className="p-2 rounded-lg hover:bg-white/10 text-amber-400">
            <Folder className="w-4 h-4" />
          </button>
        </div>

        {/* Right Side: Windows System Tray & Clock */}
        <div className="w-36 flex items-center justify-end gap-3 text-xs text-slate-300">
          <div className="flex items-center gap-1.5 p-1 rounded hover:bg-white/10 cursor-pointer">
            <Wifi className="w-3.5 h-3.5" />
            <Volume2 className="w-3.5 h-3.5" />
            <Battery className="w-4 h-4" />
          </div>

          <div className="text-right text-[11px] leading-tight font-mono">
            <div>{currentTime}</div>
            <div className="text-[10px] text-slate-400">{currentDate}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

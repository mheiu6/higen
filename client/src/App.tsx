import { useState, useRef, useEffect } from 'react';
import { MacOSShell } from './components/shells/MacOSShell';
import { WindowsShell } from './components/shells/WindowsShell';
import { IPhoneShell } from './components/shells/IPhoneShell';
import { AndroidShell } from './components/shells/AndroidShell';
import { OSType, DEVICE_SPECS, RESOLUTION_PRESETS, DesktopResolution, formatUrlForProxy } from './types/os';
import { Monitor, Smartphone, Sliders } from 'lucide-react';

export default function App() {
  const [activeUrl, setActiveUrl] = useState('https://en.wikipedia.org');
  const [os, setOs] = useState<OSType>('macos');
  const [desktopRes, setDesktopRes] = useState<DesktopResolution>('default');
  const [isLoading, setIsLoading] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [scale, setScale] = useState(1);

  const containerRef = useRef<HTMLDivElement>(null);
  const isMobile = os === 'ios' || os === 'android';

  // Compute active dimensions based on OS, resolution preset, and orientation
  let currentWidth: number;
  let currentHeight: number;
  let currentBorderRadius = DEVICE_SPECS[os].borderRadius;

  if (isMobile) {
    const baseSpec = DEVICE_SPECS[os];
    currentWidth = isLandscape ? baseSpec.height : baseSpec.width;
    currentHeight = isLandscape ? baseSpec.width : baseSpec.height;
  } else {
    const resPreset = RESOLUTION_PRESETS[desktopRes];
    currentWidth = resPreset.width;
    currentHeight = resPreset.height;
  }

  // Dynamic Auto-Fit Scaler
  useEffect(() => {
    const updateScale = () => {
      if (!containerRef.current) return;
      const containerWidth = containerRef.current.clientWidth - 32;
      const containerHeight = containerRef.current.clientHeight - 32;

      const scaleX = containerWidth / currentWidth;
      const scaleY = containerHeight / currentHeight;
      const optimalScale = Math.min(scaleX, scaleY, 1.0);

      setScale(Math.max(optimalScale, 0.25));
    };

    updateScale();
    const resizeObserver = new ResizeObserver(updateScale);
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }
    window.addEventListener('resize', updateScale);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [os, desktopRes, currentWidth, currentHeight]);

  const handleNavigate = (rawUrl: string) => {
    if (!rawUrl.trim()) return;
    const formatted = formatUrlForProxy(rawUrl);
    setIsLoading(true);
    setActiveUrl(formatted);
  };

  const handleToggleOrientation = () => {
    setIsLandscape(!isLandscape);
  };

  // Build the destination proxy URL. If it's a direct YouTube embed, we can load it directly or via proxy.
  const isDirectEmbed = activeUrl.includes('youtube.com/embed');
  const proxySrc = isDirectEmbed
    ? activeUrl
    : `/api/proxy?url=${encodeURIComponent(activeUrl)}&os=${os}`;

  const renderActiveShell = () => {
    const iframeContent = (
      <iframe
        key={`${activeUrl}-${os}`}
        src={proxySrc}
        onLoad={() => setIsLoading(false)}
        className="w-full h-full border-0 block"
        title="Unblocked Website Preview"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write; microphone; camera"
        sandbox="allow-same-origin allow-scripts allow-popups allow-forms allow-presentation"
      />
    );

    switch (os) {
      case 'macos':
        return (
          <MacOSShell
            url={activeUrl}
            onNavigate={handleNavigate}
            isLoading={isLoading}
          >
            {iframeContent}
          </MacOSShell>
        );
      case 'win11':
        return (
          <WindowsShell
            url={activeUrl}
            onNavigate={handleNavigate}
            isLoading={isLoading}
          >
            {iframeContent}
          </WindowsShell>
        );
      case 'ios':
        return (
          <IPhoneShell
            url={activeUrl}
            onNavigate={handleNavigate}
            isLoading={isLoading}
            isLandscape={isLandscape}
            onToggleOrientation={handleToggleOrientation}
          >
            {iframeContent}
          </IPhoneShell>
        );
      case 'android':
        return (
          <AndroidShell
            url={activeUrl}
            onNavigate={handleNavigate}
            isLoading={isLoading}
            isLandscape={isLandscape}
            onToggleOrientation={handleToggleOrientation}
          >
            {iframeContent}
          </AndroidShell>
        );
      default:
        return iframeContent;
    }
  };

  return (
    <div className="h-screen w-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden font-sans select-none">
      {/* Global Top Studio Control Bar */}
      <div className="bg-slate-900 border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-3 shrink-0 z-40">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-bold text-sm text-blue-400">
            {isMobile ? <Smartphone className="w-4 h-4 text-emerald-400" /> : <Monitor className="w-4 h-4 text-sky-400" />}
            <span>OS Simulator Studio</span>
          </div>

          {/* OS Environment Selector */}
          <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => {
                setOs('macos');
                setIsLandscape(false);
                setIsLoading(true);
              }}
              className={`px-3 py-1 rounded-md font-medium transition-all ${
                os === 'macos' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              🍎 macOS
            </button>
            <button
              type="button"
              onClick={() => {
                setOs('win11');
                setIsLandscape(false);
                setIsLoading(true);
              }}
              className={`px-3 py-1 rounded-md font-medium transition-all ${
                os === 'win11' ? 'bg-sky-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              🪟 Windows 11
            </button>
            <button
              type="button"
              onClick={() => {
                setOs('ios');
                setIsLoading(true);
              }}
              className={`px-3 py-1 rounded-md font-medium transition-all ${
                os === 'ios' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              📱 iPhone
            </button>
            <button
              type="button"
              onClick={() => {
                setOs('android');
                setIsLoading(true);
              }}
              className={`px-3 py-1 rounded-md font-medium transition-all ${
                os === 'android' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              🤖 Samsung Galaxy
            </button>
          </div>

          {/* Dual-Layer Desktop Screen Resolution Presets (For macOS & Windows) */}
          {!isMobile && (
            <div className="flex items-center gap-1.5 bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700 text-xs text-slate-300">
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-slate-400 text-[11px]">Res:</span>
              <select
                value={desktopRes}
                onChange={(e) => setDesktopRes(e.target.value as DesktopResolution)}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                <option value="default">Default Laptop (1280×800)</option>
                <option value="1080p">1080p Full HD (1920×1080)</option>
                <option value="1440p">1440p 2K QHD (2560×1440)</option>
                <option value="4k">4K Ultra HD (3840×2160)</option>
              </select>
            </div>
          )}
        </div>

        {/* Quick Presets & Zoom Info */}
        <div className="flex items-center gap-3 text-xs">
          <div className="hidden md:flex items-center gap-1.5 text-slate-400">
            <span className="text-slate-500">Quick Test:</span>
            <button
              type="button"
              onClick={() => handleNavigate('https://en.wikipedia.org')}
              className="text-blue-400 hover:underline"
            >
              Wikipedia
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => handleNavigate('https://www.youtube.com/watch?v=dQw4w9WgXcQ')}
              className="text-blue-400 hover:underline"
            >
              YouTube Video
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => handleNavigate('https://news.ycombinator.com')}
              className="text-blue-400 hover:underline"
            >
              Hacker News
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => handleNavigate('https://www.google.com')}
              className="text-blue-400 hover:underline"
            >
              Google
            </button>
          </div>

          {/* Dynamic Auto-Fit Zoom Indicator */}
          <div className="bg-slate-800 border border-slate-700 px-2 py-0.5 rounded text-xs text-emerald-400 font-mono">
            Auto-Fit: {Math.round(scale * 100)}%
          </div>
        </div>
      </div>

      {/* Main Workspace Canvas */}
      <div
        ref={containerRef}
        className="flex-1 w-full h-full flex items-center justify-center p-4 overflow-hidden relative bg-slate-950"
      >
        {/* Scaled OS Container */}
        <div
          style={{
            width: `${currentWidth}px`,
            height: `${currentHeight}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
            borderRadius: currentBorderRadius,
            transition: 'width 0.25s ease, height 0.25s ease, transform 0.15s ease',
          }}
          className={`relative shadow-2xl overflow-hidden shrink-0 flex flex-col ${
            isMobile
              ? 'border-[12px] border-neutral-800 ring-1 ring-white/10'
              : 'border border-slate-700 ring-1 ring-white/10'
          }`}
        >
          {renderActiveShell()}
        </div>
      </div>
    </div>
  );
}

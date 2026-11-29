export type OSType = 'macos' | 'win11' | 'ios' | 'android';
export type DesktopResolution = 'default' | '1080p' | '1440p' | '4k';

export interface DeviceDimensions {
  width: number;
  height: number;
  borderRadius: string;
  name: string;
}

export const RESOLUTION_PRESETS: Record<DesktopResolution, { width: number; height: number; label: string }> = {
  default: { width: 1280, height: 800, label: 'MacBook/Laptop (1280×800)' },
  '1080p': { width: 1920, height: 1080, label: '1080p Full HD (1920×1080)' },
  '1440p': { width: 2560, height: 1440, label: '1440p 2K QHD (2560×1440)' },
  '4k': { width: 3840, height: 2160, label: '4K Ultra HD (3840×2160)' },
};

export const DEVICE_SPECS: Record<OSType, DeviceDimensions> = {
  macos: { width: 1280, height: 800, borderRadius: '16px', name: 'macOS Sonoma Desktop (1280×800)' },
  win11: { width: 1280, height: 800, borderRadius: '12px', name: 'Windows 11 Fluent Desktop (1280×800)' },
  ios: { width: 393, height: 852, borderRadius: '54px', name: 'iPhone 16 Pro (393×852)' },
  android: { width: 412, height: 915, borderRadius: '38px', name: 'Samsung Galaxy S24 (412×915)' },
};

/**
 * Checks if a URL is a YouTube video/playlist link and converts it to an embeddable URL
 * so it plays inside iframes without Google anti-embed/DRM blocks.
 */
export function formatUrlForProxy(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(trimmed)) {
    if (!trimmed.includes('.') || trimmed.includes(' ')) {
      normalized = `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    } else {
      normalized = `https://${trimmed}`;
    }
  }

  try {
    const urlObj = new URL(normalized);
    const host = urlObj.hostname.toLowerCase();

    // Check if it's a specific YouTube video link that needs embed conversion
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      // youtu.be/<id>
      if (host.includes('youtu.be')) {
        const videoId = urlObj.pathname.slice(1);
        if (videoId) {
          return `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1`;
        }
      }
      // youtube.com/watch?v=<id>
      if (urlObj.pathname === '/watch' && urlObj.searchParams.get('v')) {
        const videoId = urlObj.searchParams.get('v');
        return `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1`;
      }
      // youtube.com/shorts/<id>
      if (urlObj.pathname.startsWith('/shorts/')) {
        const videoId = urlObj.pathname.replace('/shorts/', '');
        return `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1`;
      }
      // For general youtube.com or m.youtube.com homepage/search/channels, route to the real YouTube page!
      return urlObj.href;
    }
    return urlObj.href;
  } catch {
    return normalized;
  }
}

export type NotchKind = 'none' | 'island' | 'notch' | 'punch-hole' | 'home-button';
export type DeviceFamily = 'iphone' | 'ipad' | 'android' | 'laptop' | 'tablet';

export interface DevicePreset {
  id: string;
  name: string;
  width: number;
  height: number;
  dpr: number;
  type: 'mobile' | 'tablet' | 'desktop';
  family: DeviceFamily;
  notch: NotchKind;
  cornerRadius: number;
  screenRadius: number;
  safeArea: { top: number; bottom: number };
  bezel: number;
  showFrame: boolean;
  keyboardHeight: number;
  pixelRatio?: number;
}

const IPHONE_ISLAND_SAFE = { top: 59, bottom: 34 };
const IPHONE_NOTCH_SAFE = { top: 47, bottom: 34 };
const IPHONE_SE_SAFE = { top: 20, bottom: 0 };
const ANDROID_SAFE = { top: 24, bottom: 0 };

export const DEVICE_PRESETS: DevicePreset[] = [
  {
    id: 'iphone-se',
    name: 'iPhone SE',
    width: 375,
    height: 667,
    dpr: 2,
    type: 'mobile',
    family: 'iphone',
    notch: 'home-button',
    cornerRadius: 40,
    screenRadius: 0,
    safeArea: IPHONE_SE_SAFE,
    bezel: 16,
    showFrame: true,
    keyboardHeight: 260,
  },
  {
    id: 'iphone-14',
    name: 'iPhone 14',
    width: 390,
    height: 844,
    dpr: 3,
    type: 'mobile',
    family: 'iphone',
    notch: 'notch',
    cornerRadius: 55,
    screenRadius: 44,
    safeArea: IPHONE_NOTCH_SAFE,
    bezel: 14,
    showFrame: true,
    keyboardHeight: 291,
  },
  {
    id: 'iphone-14pm',
    name: 'iPhone 14 Pro Max',
    width: 430,
    height: 932,
    dpr: 3,
    type: 'mobile',
    family: 'iphone',
    notch: 'island',
    cornerRadius: 58,
    screenRadius: 48,
    safeArea: IPHONE_ISLAND_SAFE,
    bezel: 14,
    showFrame: true,
    keyboardHeight: 300,
  },
  {
    id: 'iphone-15',
    name: 'iPhone 15',
    width: 393,
    height: 852,
    dpr: 3,
    type: 'mobile',
    family: 'iphone',
    notch: 'island',
    cornerRadius: 55,
    screenRadius: 44,
    safeArea: IPHONE_ISLAND_SAFE,
    bezel: 14,
    showFrame: true,
    keyboardHeight: 291,
  },
  {
    id: 'iphone-16-pro',
    name: 'iPhone 16 Pro',
    width: 402,
    height: 874,
    dpr: 3,
    type: 'mobile',
    family: 'iphone',
    notch: 'island',
    cornerRadius: 58,
    screenRadius: 48,
    safeArea: IPHONE_ISLAND_SAFE,
    bezel: 14,
    showFrame: true,
    keyboardHeight: 300,
  },
  {
    id: 'iphone-16-promax',
    name: 'iPhone 16 Pro Max',
    width: 440,
    height: 956,
    dpr: 3,
    type: 'mobile',
    family: 'iphone',
    notch: 'island',
    cornerRadius: 58,
    screenRadius: 48,
    safeArea: IPHONE_ISLAND_SAFE,
    bezel: 14,
    showFrame: true,
    keyboardHeight: 300,
  },
  {
    id: 'iphone-16e',
    name: 'iPhone 16e',
    width: 390,
    height: 844,
    dpr: 3,
    type: 'mobile',
    family: 'iphone',
    notch: 'notch',
    cornerRadius: 55,
    screenRadius: 44,
    safeArea: IPHONE_NOTCH_SAFE,
    bezel: 14,
    showFrame: true,
    keyboardHeight: 291,
  },
  {
    id: 'iphone-11',
    name: 'iPhone 11',
    width: 414,
    height: 896,
    dpr: 2,
    type: 'mobile',
    family: 'iphone',
    notch: 'notch',
    cornerRadius: 44,
    screenRadius: 40,
    safeArea: IPHONE_NOTCH_SAFE,
    bezel: 16,
    showFrame: true,
    keyboardHeight: 291,
  },
  {
    id: 'pixel-7',
    name: 'Pixel 7',
    width: 412,
    height: 915,
    dpr: 2.625,
    type: 'mobile',
    family: 'android',
    notch: 'punch-hole',
    cornerRadius: 34,
    screenRadius: 26,
    safeArea: ANDROID_SAFE,
    bezel: 12,
    showFrame: true,
    keyboardHeight: 285,
  },
  {
    id: 'pixel-8',
    name: 'Pixel 8',
    width: 412,
    height: 915,
    dpr: 2.625,
    type: 'mobile',
    family: 'android',
    notch: 'punch-hole',
    cornerRadius: 34,
    screenRadius: 26,
    safeArea: ANDROID_SAFE,
    bezel: 12,
    showFrame: true,
    keyboardHeight: 285,
  },
  {
    id: 'galaxy-s23',
    name: 'Galaxy S23',
    width: 360,
    height: 780,
    dpr: 3,
    type: 'mobile',
    family: 'android',
    notch: 'punch-hole',
    cornerRadius: 32,
    screenRadius: 24,
    safeArea: ANDROID_SAFE,
    bezel: 12,
    showFrame: true,
    keyboardHeight: 280,
  },
  {
    id: 'galaxy-s24',
    name: 'Galaxy S24',
    width: 360,
    height: 780,
    dpr: 3,
    type: 'mobile',
    family: 'android',
    notch: 'punch-hole',
    cornerRadius: 32,
    screenRadius: 24,
    safeArea: ANDROID_SAFE,
    bezel: 12,
    showFrame: true,
    keyboardHeight: 280,
  },
  {
    id: 'galaxy-s24-ultra',
    name: 'Galaxy S24 Ultra',
    width: 384,
    height: 824,
    dpr: 3.75,
    type: 'mobile',
    family: 'android',
    notch: 'punch-hole',
    cornerRadius: 26,
    screenRadius: 14,
    safeArea: ANDROID_SAFE,
    bezel: 8,
    showFrame: true,
    keyboardHeight: 280,
  },
  {
    id: 'fold',
    name: 'Galaxy Fold (cover)',
    width: 280,
    height: 653,
    dpr: 2.5,
    type: 'mobile',
    family: 'android',
    notch: 'punch-hole',
    cornerRadius: 28,
    screenRadius: 20,
    safeArea: { top: 20, bottom: 0 },
    bezel: 10,
    showFrame: true,
    keyboardHeight: 260,
  },
  {
    id: 'ipad-mini',
    name: 'iPad mini',
    width: 768,
    height: 1024,
    dpr: 2,
    type: 'tablet',
    family: 'ipad',
    notch: 'none',
    cornerRadius: 22,
    screenRadius: 18,
    safeArea: { top: 24, bottom: 20 },
    bezel: 10,
    showFrame: false,
    keyboardHeight: 310,
  },
  {
    id: 'ipad-pro',
    name: 'iPad Pro 12.9"',
    width: 1024,
    height: 1366,
    dpr: 2,
    type: 'tablet',
    family: 'ipad',
    notch: 'none',
    cornerRadius: 24,
    screenRadius: 20,
    safeArea: { top: 24, bottom: 20 },
    bezel: 10,
    showFrame: false,
    keyboardHeight: 340,
  },
  {
    id: 'ipad-air',
    name: 'iPad Air',
    width: 820,
    height: 1180,
    dpr: 2,
    type: 'tablet',
    family: 'ipad',
    notch: 'none',
    cornerRadius: 22,
    screenRadius: 18,
    safeArea: { top: 24, bottom: 20 },
    bezel: 10,
    showFrame: false,
    keyboardHeight: 310,
  },
  {
    id: 'ipad-pro-11',
    name: 'iPad Pro 11"',
    width: 834,
    height: 1194,
    dpr: 2,
    type: 'tablet',
    family: 'ipad',
    notch: 'none',
    cornerRadius: 22,
    screenRadius: 18,
    safeArea: { top: 24, bottom: 20 },
    bezel: 10,
    showFrame: false,
    keyboardHeight: 310,
  },
  {
    id: 'macbook-air',
    name: 'MacBook Air',
    width: 1280,
    height: 800,
    dpr: 2,
    type: 'desktop',
    family: 'laptop',
    notch: 'none',
    cornerRadius: 10,
    screenRadius: 6,
    safeArea: { top: 0, bottom: 0 },
    bezel: 8,
    showFrame: false,
    keyboardHeight: 0,
  },
  {
    id: 'desktop-hd',
    name: 'Desktop 1366×768',
    width: 1366,
    height: 768,
    dpr: 1,
    type: 'desktop',
    family: 'laptop',
    notch: 'none',
    cornerRadius: 8,
    screenRadius: 4,
    safeArea: { top: 0, bottom: 0 },
    bezel: 8,
    showFrame: false,
    keyboardHeight: 0,
  },
  {
    id: 'macbook-pro',
    name: 'MacBook Pro 16"',
    width: 1536,
    height: 960,
    dpr: 2,
    type: 'desktop',
    family: 'laptop',
    notch: 'none',
    cornerRadius: 10,
    screenRadius: 6,
    safeArea: { top: 0, bottom: 0 },
    bezel: 8,
    showFrame: false,
    keyboardHeight: 0,
  },
  {
    id: 'windows-fhd',
    name: 'Windows FHD',
    width: 1920,
    height: 1080,
    dpr: 1,
    type: 'desktop',
    family: 'laptop',
    notch: 'none',
    cornerRadius: 8,
    screenRadius: 4,
    safeArea: { top: 0, bottom: 0 },
    bezel: 8,
    showFrame: false,
    keyboardHeight: 0,
  },
];

export type Browser = 'chromium' | 'firefox' | 'webkit' | 'edge';

export const BROWSERS: { id: Browser; label: string }[] = [
  { id: 'chromium', label: 'Chromium' },
  { id: 'edge', label: 'Edge' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'webkit', label: 'WebKit (Safari)' },
];

// WebKit builds exist for iOS/iPadOS only (Safari is the default engine on
// Apple devices); on Windows/Linux the Playwright WebKit binary still renders
// Safari's engine, but it is offered just where users actually test it.
export function browsersFor(family: DeviceFamily): Browser[] {
  switch (family) {
    case 'iphone':
    case 'ipad':
      return ['chromium', 'edge', 'firefox', 'webkit'];
    case 'android':
    case 'laptop':
    default:
      return ['chromium', 'edge', 'firefox'];
  }
}

export const findDevice = (id: string) => DEVICE_PRESETS.find((d) => d.id === id);

// Build a full preset from the custom-device form; visual defaults follow the
// family so the bezel/notch renderer always has sane values.
export function makeCustomDevice(input: {
  name: string;
  width: number;
  height: number;
  dpr: number;
  type: 'mobile' | 'tablet' | 'desktop';
  notch?: NotchKind;
}): DevicePreset {
  const type = input.type;
  const family: DeviceFamily = type === 'mobile' ? 'android' : type === 'tablet' ? 'ipad' : 'laptop';
  const id = `custom-${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'device'}-${Math.random().toString(36).slice(2, 6)}`;
  const mobile = type === 'mobile';
  const tablet = type === 'tablet';
  return {
    id,
    name: input.name.trim() || 'Custom device',
    width: Math.max(200, Math.min(2560, Math.round(input.width))),
    height: Math.max(200, Math.min(2560, Math.round(input.height))),
    dpr: Math.max(1, Math.min(4, input.dpr || (mobile ? 3 : 2))),
    type,
    family,
    notch: input.notch ?? 'none',
    cornerRadius: mobile ? 34 : tablet ? 22 : 10,
    screenRadius: mobile ? 26 : tablet ? 18 : 6,
    safeArea:
      type === 'desktop'
        ? { top: 0, bottom: 0 }
        : input.notch === 'island' || input.notch === 'notch'
          ? { top: 47, bottom: 34 }
          : { top: mobile ? 24 : 24, bottom: mobile ? 0 : 20 },
    bezel: mobile ? 12 : tablet ? 10 : 8,
    showFrame: mobile,
    keyboardHeight: type === 'desktop' ? 0 : mobile ? 285 : 310,
  };
}

export const isCustomDevice = (d: DevicePreset) => d.id.startsWith('custom-');

export const DEVICE_GROUPS: { label: string; family: DeviceFamily[] }[] = [
  { label: 'iPhone', family: ['iphone'] },
  { label: 'Android', family: ['android'] },
  { label: 'iPad', family: ['ipad'] },
  { label: 'Desktop', family: ['laptop'] },
];

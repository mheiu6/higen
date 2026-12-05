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

export const findDevice = (id: string) => DEVICE_PRESETS.find((d) => d.id === id);

export const DEVICE_GROUPS: { label: string; family: DeviceFamily[] }[] = [
  { label: 'iPhone', family: ['iphone'] },
  { label: 'Android', family: ['android'] },
  { label: 'iPad', family: ['ipad'] },
  { label: 'Desktop', family: ['laptop'] },
];

// Minimal i18n for the landing page. English is the source of truth.
export type Lang = 'en' | 'vi' | 'de' | 'zh';

export const LANGS: { code: Lang; flag: string; label: string }[] = [
  { code: 'en', flag: '🇬🇧', label: 'EN' },
  { code: 'vi', flag: '🇻🇳', label: 'VI' },
  { code: 'de', flag: '🇩🇪', label: 'DE' },
  { code: 'zh', flag: '🇨🇳', label: '中文' },
];

interface Dict {
  navFeatures: string;
  navHow: string;
  navWho: string;
  navWorkspace: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSub: string;
  getStarted: string;
  seeFeatures: string;
  badges: [string, string, string];
  featuresEyebrow: string;
  featuresTitle: string;
  featuresSub: string;
  featureCards: { title: string; text: string }[];
  howEyebrow: string;
  howTitle: string;
  steps: { title: string; text: string }[];
  whoEyebrow: string;
  whoTitle: string;
  personas: { title: string; text: string }[];
  ctaTitle: string;
  ctaText: string;
  ctaButton: string;
  devicesEyebrow: string;
  devicesTitle: string;
  devicesSub: string;
  deviceFilterAll: string;
  deviceFilterMobile: string;
  deviceFilterTablet: string;
  deviceFilterDesktop: string;
  faqEyebrow: string;
  faqTitle: string;
  faqs: { q: string; a: string }[];
  footerNote: string;
}

const en: Dict = {
  navFeatures: 'Features',
  navHow: 'How it works',
  navWho: "Who it's for",
  navWorkspace: 'Open Workspace',
  heroEyebrow: 'Real browsers, running locally. Nothing to install.',
  heroTitle: 'Preview any site. Any screen.',
  heroSub:
    'Higen renders your site in real iPhone, iPad, Android and desktop panels at the same time — streamed from a real Chromium — so you can catch responsive bugs before your users do.',
  getStarted: 'Get Started',
  seeFeatures: 'See features',
  badges: ['Real browser contexts', 'Up to 6 devices', 'Works with localhost'],
  featuresEyebrow: 'Features',
  featuresTitle: 'Everything for responsive work',
  featuresSub: 'Powerful where it matters, simple everywhere else.',
  featureCards: [
    {
      title: 'Up to 6 devices at once',
      text: 'iPhone, iPad, Android and desktop panels side by side — each one a real Chromium context, not a resized iframe. Media queries and touch behave exactly like the target screen.',
    },
    {
      title: 'Synced scrolling & clicks',
      text: 'Scroll one panel and every panel follows. Click-sync mode mirrors interactions across devices so you can test a flow once, everywhere.',
    },
    {
      title: 'Virtual keyboard',
      text: 'A realistic iOS or Android keyboard slides up when an input is focused, shrinking the viewport like a real phone — so your sticky footers and layouts behave.',
    },
    {
      title: 'Rotate, emulate, throttle',
      text: 'Rotate any panel without reopening it. Emulate dark mode and color schemes, or throttle the network to 3G — per device, independently.',
    },
    {
      title: 'Team workspaces',
      text: 'Save your device set and URL to a committed .higen.json. Everyone who clones the repo opens the exact same workspace.',
    },
    {
      title: 'MCP server for AI agents',
      text: 'Let Cursor or Claude open URLs, run page JS and take device screenshots through the built-in MCP tools — your agent can verify responsive layouts itself.',
    },
  ],
  howEyebrow: 'Three steps',
  howTitle: 'How it works',
  steps: [
    {
      title: 'Launch Higen',
      text: 'npm run dev and open localhost:5173. No accounts, no configuration, no browser extension.',
    },
    {
      title: 'Enter your URL',
      text: 'Type any http(s) URL — localhost works — and press Load All. Every panel navigates together.',
    },
    {
      title: 'Compare and interact',
      text: 'Scroll, click and type on any panel. Rotate, emulate dark mode, throttle to 3G and catch responsive bugs before your users do.',
    },
  ],
  whoEyebrow: 'For everyone',
  whoTitle: 'Built for the way you work',
  personas: [
    { title: 'Developers', text: 'Verify layouts at true device sizes without DevTools or window resizing.' },
    { title: 'Designers', text: 'See your work inside authentic device frames — rotate and compare in one glance.' },
    { title: 'QA', text: 'Smoke-test the same page across six screens, with synced interactions.' },
  ],
  ctaTitle: 'See both breakpoints at once',
  ctaText: 'Open the workspace and load your site on every device in one click.',
  ctaButton: 'Open Workspace',
  devicesEyebrow: 'Device presets',
  devicesTitle: 'Ready for every viewport',
  devicesSub: '22 calibrated presets out of the box, plus custom dimensions.',
  deviceFilterAll: 'All',
  deviceFilterMobile: 'Mobile',
  deviceFilterTablet: 'Tablet',
  deviceFilterDesktop: 'Desktop',
  faqEyebrow: 'Details',
  faqTitle: 'Common questions',
  faqs: [
    {
      q: 'Why real Chromium contexts instead of iframes?',
      a: 'Many sites block iframe embedding via X-Frame-Options or CSP, and resized iframes do not replicate real mobile viewports, safe areas, or touch events. Each Higen panel is an isolated Playwright Chromium context.',
    },
    {
      q: 'Does it work with localhost and private dev servers?',
      a: 'Yes. Higen runs completely on your machine, so http://localhost:3000, Vite, Next.js, or any local dev URL loads directly with zero tunneling.',
    },
    {
      q: 'How does team sharing work with .higen.json?',
      a: 'Click Save in the workspace toolbar to write your active URL, device set, and custom presets to .higen.json. Commit it to your repo so teammates open the exact same layout.',
    },
    {
      q: 'Can AI coding agents inspect the rendered screens?',
      a: 'Yes. Start the built-in MCP server (npm run mcp) to let Cursor, Claude, or other agents open URLs, execute page JS, and capture per-device screenshots.',
    },
  ],
  footerNote:
    'Multi-device previewer for local development. A real-browser tool for testing your own sites — it does not bypass Cloudflare or any anti-bot system.',
};

const vi: Dict = {
  navFeatures: 'Tính năng',
  navHow: 'Cách hoạt động',
  navWho: 'Dành cho ai',
  navWorkspace: 'Mở Workspace',
  heroEyebrow: 'Browser thật, chạy local. Không cần cài đặt.',
  heroTitle: 'Xem trước mọi trang web. Mọi màn hình.',
  heroSub:
    'Higen hiển thị trang của bạn đồng thời trên các khung iPhone, iPad, Android và desktop thật — stream từ Chromium thật — để bạn bắt lỗi responsive trước khi người dùng gặp phải.',
  getStarted: 'Bắt đầu',
  seeFeatures: 'Xem tính năng',
  badges: ['Browser context thật', 'Tối đa 6 thiết bị', 'Hỗ trợ localhost'],
  featuresEyebrow: 'Tính năng',
  featuresTitle: 'Đủ mọi thứ cho công việc responsive',
  featuresSub: 'Mạnh ở chỗ quan trọng, đơn giản ở mọi nơi khác.',
  featureCards: [
    {
      title: 'Tối đa 6 thiết bị cùng lúc',
      text: 'iPhone, iPad, Android và desktop nằm cạnh nhau — mỗi khung là một Chromium context thật, không phải iframe thu nhỏ. Media query và cảm ứng hoạt động đúng như thiết bị thật.',
    },
    {
      title: 'Đồng bộ cuộn và click',
      text: 'Cuộn một khung thì mọi khung theo theo. Chế độ click-sync phản chiếu thao tác trên tất cả thiết bị — kiểm thử một lần, áp dụng mọi nơi.',
    },
    {
      title: 'Bàn phím ảo',
      text: 'Bàn phím iOS hoặc Android trượt lên khi bạn focus vào ô nhập, thu nhỏ viewport như điện thoại thật — để footer dính và layout hoạt động đúng.',
    },
    {
      title: 'Xoay, mô phỏng, giới hạn mạng',
      text: 'Xoay bất kỳ khung nào mà không cần mở lại. Mô phỏng dark mode và color scheme, hoặc giới hạn mạng 3G — riêng từng thiết bị.',
    },
    {
      title: 'Workspace cho cả team',
      text: 'Lưu bộ thiết bị và URL vào file .higen.json commit cùng repo. Ai clone repo cũng mở đúng workspace giống hệt.',
    },
    {
      title: 'MCP server cho AI agent',
      text: 'Cho Cursor hoặc Claude mở URL, chạy JS trong trang và chụp màn hình thiết bị qua bộ tool MCP — AI agent tự kiểm tra layout responsive.',
    },
  ],
  howEyebrow: 'Ba bước',
  howTitle: 'Cách hoạt động',
  steps: [
    {
      title: 'Khởi chạy Higen',
      text: 'Chạy npm run dev và mở localhost:5173. Không cần tài khoản, không cấu hình, không extension.',
    },
    {
      title: 'Nhập URL',
      text: 'Nhập bất kỳ URL http(s) nào — localhost cũng được — rồi nhấn Load All. Mọi khung điều hướng cùng nhau.',
    },
    {
      title: 'So sánh và tương tác',
      text: 'Cuộn, click và gõ trên bất kỳ khung nào. Xoay, bật dark mode, giới hạn 3G và bắt lỗi responsive trước người dùng.',
    },
  ],
  whoEyebrow: 'Dành cho mọi người',
  whoTitle: 'Xây dựng theo cách bạn làm việc',
  personas: [
    { title: 'Lập trình viên', text: 'Kiểm tra layout ở kích thước thiết bị thật, không cần DevTools hay resize cửa sổ.' },
    { title: 'Designer', text: 'Xem sản phẩm trong khung thiết bị thật — xoay và so sánh trong một cái nhìn.' },
    { title: 'QA', text: 'Smoke-test cùng một trang trên sáu màn hình, với thao tác đồng bộ.' },
  ],
  ctaTitle: 'Xem cả hai breakpoint cùng lúc',
  ctaText: 'Mở workspace và load trang của bạn trên mọi thiết bị chỉ bằng một cú click.',
  ctaButton: 'Mở Workspace',
  devicesEyebrow: 'Thiết bị dựng sẵn',
  devicesTitle: 'Sẵn sàng cho mọi khung hình',
  devicesSub: '22 cấu hình chuẩn có sẵn, kèm tuỳ chọn kích thước riêng.',
  deviceFilterAll: 'Tất cả',
  deviceFilterMobile: 'Di động',
  deviceFilterTablet: 'Tablet',
  deviceFilterDesktop: 'Desktop',
  faqEyebrow: 'Chi tiết',
  faqTitle: 'Câu hỏi thường gặp',
  faqs: [
    {
      q: 'Tại sao dùng Chromium context thật thay vì iframe?',
      a: 'Nhiều trang chặn nhúng iframe bằng X-Frame-Options hoặc CSP, và iframe thu nhỏ không mô phỏng đúng viewport, safe area hay thao tác chạm. Mỗi khung Higen là một Chromium context độc lập.',
    },
    {
      q: 'Có dùng được với localhost và dev server nội bộ không?',
      a: 'Có. Higen chạy hoàn toàn trên máy bạn nên http://localhost:3000, Vite, Next.js hay bất kỳ URL local nào đều mở trực tiếp, không cần tunnel.',
    },
    {
      q: 'Chia sẻ workspace cho team qua .higen.json như thế nào?',
      a: 'Nhấn Lưu trên thanh công cụ workspace để ghi URL, bộ thiết bị và thiết bị tuỳ chỉnh vào .higen.json. Commit file này lên repo để cả team mở cùng một cấu hình.',
    },
    {
      q: 'AI agent có thể tự kiểm tra giao diện được không?',
      a: 'Có. Chạy MCP server tích hợp (npm run mcp) để Cursor, Claude hoặc các AI agent tự mở URL, chạy JS và chụp ảnh từng thiết bị.',
    },
  ],
  footerNote:
    'Trình xem trước đa thiết bị cho phát triển local. Công cụ browser thật để test trang của bạn — không vượt qua Cloudflare hay bất kỳ hệ thống chống bot nào.',
};

const de: Dict = {
  navFeatures: 'Funktionen',
  navHow: 'So funktioniert es',
  navWho: 'Für wen',
  navWorkspace: 'Workspace öffnen',
  heroEyebrow: 'Echte Browser, lokal. Keine Installation nötig.',
  heroTitle: 'Jede Website. Jeder Bildschirm.',
  heroSub:
    'Higen zeigt Ihre Website gleichzeitig auf echten iPhone-, iPad-, Android- und Desktop-Panels — gestreamt aus einem echten Chromium — damit Sie Responsive-Bugs finden, bevor Ihre Nutzer sie tun.',
  getStarted: 'Jetzt starten',
  seeFeatures: 'Funktionen ansehen',
  badges: ['Echte Browser-Kontexte', 'Bis zu 6 Geräte', 'Funktioniert mit localhost'],
  featuresEyebrow: 'Funktionen',
  featuresTitle: 'Alles für Responsive-Arbeit',
  featuresSub: 'Stark, wo es zählt — einfach überall sonst.',
  featureCards: [
    {
      title: 'Bis zu 6 Geräte gleichzeitig',
      text: 'iPhone, iPad, Android und Desktop nebeneinander — jedes Panel ein echter Chromium-Kontext, kein verkleinertes iframe. Media Queries und Touch verhalten sich exakt wie auf dem Zielgerät.',
    },
    {
      title: 'Synchronisiertes Scrollen & Klicken',
      text: 'Scrollen Sie in einem Panel und alle folgen. Der Klick-Sync spiegelt Interaktionen auf alle Geräte — einmal testen, überall prüfen.',
    },
    {
      title: 'Virtuelle Tastatur',
      text: 'Eine realistische iOS- oder Android-Tastatur erscheint beim Fokussieren eines Eingabefelds und verkleinert den Viewport wie ein echtes Telefon.',
    },
    {
      title: 'Drehen, emulieren, drosseln',
      text: 'Drehen Sie jedes Panel ohne Neustart. Emulieren Sie Dark Mode und Farbschemata oder drosseln Sie auf 3G — pro Gerät, unabhängig.',
    },
    {
      title: 'Team-Workspaces',
      text: 'Speichern Sie Ihr Geräte-Set und die URL in einer committed .higen.json. Wer das Repo klont, öffnet exakt denselben Workspace.',
    },
    {
      title: 'MCP-Server für KI-Agenten',
      text: 'Lassen Sie Cursor oder Claude URLs öffnen, Seiten-JS ausführen und Geräte-Screenshots machen — Ihr Agent prüft Responsive-Layouts selbst.',
    },
  ],
  howEyebrow: 'Drei Schritte',
  howTitle: 'So funktioniert es',
  steps: [
    {
      title: 'Higen starten',
      text: 'npm run dev ausführen und localhost:5173 öffnen. Keine Konten, keine Konfiguration, keine Browser-Erweiterung.',
    },
    {
      title: 'URL eingeben',
      text: 'Geben Sie eine beliebige http(s)-URL ein — localhost funktioniert — und drücken Sie Load All. Alle Panels navigieren zusammen.',
    },
    {
      title: 'Vergleichen und interagieren',
      text: 'Scrollen, klicken und tippen Sie in jedem Panel. Drehen, Dark Mode emulieren, auf 3G drosseln — und Bugs finden, bevor die Nutzer es tun.',
    },
  ],
  whoEyebrow: 'Für alle',
  whoTitle: 'Gebaut für Ihre Arbeitsweise',
  personas: [
    { title: 'Entwickler', text: 'Layouts in echten Gerätegrößen prüfen — ohne DevTools oder Fenster-Resize.' },
    { title: 'Designer', text: 'Ihre Arbeit in authentischen Geräte-Rahmen sehen — drehen und vergleichen auf einen Blick.' },
    { title: 'QA', text: 'Dieselbe Seite auf sechs Bildschirmen testen — mit synchronisierten Interaktionen.' },
  ],
  ctaTitle: 'Beide Breakpoints auf einen Blick',
  ctaText: 'Öffnen Sie den Workspace und laden Sie Ihre Website mit einem Klick auf allen Geräten.',
  ctaButton: 'Workspace öffnen',
  devicesEyebrow: 'Geräte-Presets',
  devicesTitle: 'Bereit für jeden Viewport',
  devicesSub: '22 kalibrierte Voreinstellungen ab Werk sowie eigene Maße.',
  deviceFilterAll: 'Alle',
  deviceFilterMobile: 'Mobil',
  deviceFilterTablet: 'Tablet',
  deviceFilterDesktop: 'Desktop',
  faqEyebrow: 'Details',
  faqTitle: 'Häufige Fragen',
  faqs: [
    {
      q: 'Warum echte Chromium-Kontexte statt iframes?',
      a: 'Viele Websites blockieren iframes über X-Frame-Options oder CSP, und skalierte iframes bilden echte Viewports, Safe Areas oder Touch-Events nicht korrekt ab. Jedes Higen-Panel nutzt einen isolierten Chromium-Kontext.',
    },
    {
      q: 'Funktioniert es mit localhost und lokalen Dev-Servern?',
      a: 'Ja. Higen läuft vollständig lokal auf Ihrem Rechner — http://localhost:3000, Vite oder Next.js lassen sich direkt ohne Tunneling laden.',
    },
    {
      q: 'Wie funktioniert das Team-Sharing mit .higen.json?',
      a: 'Klicken Sie in der Workspace-Leiste auf Speichern, um URL, aktive Geräte und eigene Presets in .higen.json zu sichern. Committen Sie die Datei im Repo.',
    },
    {
      q: 'Können KI-Agenten die Ansichten direkt prüfen?',
      a: 'Ja. Starten Sie den integrierten MCP-Server (npm run mcp), damit Cursor oder Claude URLs öffnen, JS ausführen und Screenshots pro Gerät aufnehmen können.',
    },
  ],
  footerNote:
    'Multi-Geräte-Previewer für die lokale Entwicklung. Ein Echt-Browser-Werkzeug zum Testen Ihrer eigenen Websites — es umgeht weder Cloudflare noch Anti-Bot-Systeme.',
};

const zh: Dict = {
  navFeatures: '功能',
  navHow: '使用方法',
  navWho: '适合谁',
  navWorkspace: '打开工作区',
  heroEyebrow: '真实浏览器，本地运行。无需安装。',
  heroTitle: '预览任何网站。任何屏幕。',
  heroSub:
    'Higen 同时在真实的 iPhone、iPad、Android 和桌面面板中渲染您的网站 — 由真实 Chromium 串流 — 让您在用户之前发现响应式问题。',
  getStarted: '开始使用',
  seeFeatures: '查看功能',
  badges: ['真实浏览器上下文', '最多 6 台设备', '支持 localhost'],
  featuresEyebrow: '功能',
  featuresTitle: '响应式开发所需的一切',
  featuresSub: '关键之处强大，其余之处简单。',
  featureCards: [
    {
      title: '最多 6 台设备同时显示',
      text: 'iPhone、iPad、Android 和桌面面板并排显示 — 每个面板都是真实的 Chromium 上下文，而非缩小的 iframe。媒体查询和触摸行为与目标设备完全一致。',
    },
    {
      title: '滚动与点击同步',
      text: '滚动一个面板，所有面板跟随。点击同步模式将操作镜像到所有设备 — 测试一次，处处验证。',
    },
    {
      title: '虚拟键盘',
      text: '输入框聚焦时弹出逼真的 iOS 或 Android 键盘，像真手机一样缩小视口 — 让吸底布局的表现真实可信。',
    },
    {
      title: '旋转、模拟、限速',
      text: '无需重开面板即可旋转。单独模拟深色模式和配色方案，或将网络限速至 3G — 每台设备独立设置。',
    },
    {
      title: '团队工作区',
      text: '将设备组合和 URL 保存到提交到仓库的 .higen.json。任何人克隆仓库都会打开完全相同的工作区。',
    },
    {
      title: '面向 AI 代理的 MCP 服务器',
      text: '让 Cursor 或 Claude 通过内置的 MCP 工具打开 URL、执行页面 JS 并截取设备屏幕 — AI 代理可以自行验证响应式布局。',
    },
  ],
  howEyebrow: '三个步骤',
  howTitle: '使用方法',
  steps: [
    {
      title: '启动 Higen',
      text: '运行 npm run dev 并打开 localhost:5173。无需账号、无需配置、无需浏览器扩展。',
    },
    {
      title: '输入网址',
      text: '输入任意 http(s) 网址 — localhost 也可以 — 然后按 Load All。所有面板一起导航。',
    },
    {
      title: '对比与交互',
      text: '在任意面板滚动、点击和输入。旋转、模拟深色模式、限速 3G — 在用户之前发现响应式问题。',
    },
  ],
  whoEyebrow: '适合每个人',
  whoTitle: '为你的工作方式而建',
  personas: [
    { title: '开发者', text: '以真实设备尺寸验证布局，无需 DevTools 或调整窗口大小。' },
    { title: '设计师', text: '在真实的设备边框中查看作品 — 一眼旋转、对比。' },
    { title: '测试', text: '在六块屏幕上对同一页面进行冒烟测试，交互完全同步。' },
  ],
  ctaTitle: '同时查看两个断点',
  ctaText: '打开工作区，一键在所有设备上加载您的网站。',
  ctaButton: '打开工作区',
  devicesEyebrow: '内置设备',
  devicesTitle: '适配每一种视口',
  devicesSub: '开箱即用 22 款校准预设，也支持自定义尺寸。',
  deviceFilterAll: '全部',
  deviceFilterMobile: '手机',
  deviceFilterTablet: '平板',
  deviceFilterDesktop: '桌面',
  faqEyebrow: '技术细节',
  faqTitle: '常见问题',
  faqs: [
    {
      q: '为什么使用真实 Chromium 上下文而不是 iframe？',
      a: '许多站点会通过 X-Frame-Options 或 CSP 禁止 iframe 嵌入，且缩放 iframe 无法准确还原视口、安全区和触控事件。Higen 的每个面板都是独立的 Playwright Chromium 上下文。',
    },
    {
      q: '支持 localhost 和本地开发服务器吗？',
      a: '支持。Higen 完全运行在本地，http://localhost:3000、Vite、Next.js 等本地地址无需内网穿透即可直接加载。',
    },
    {
      q: '如何通过 .higen.json 在团队内共享配置？',
      a: '点击工作区工具栏中的保存按钮，即可将当前 URL、设备列表和自定义设备写入 .higen.json，提交到仓库后团队成员可一键同步。',
    },
    {
      q: 'AI 编程代理可以自动检查页面效果吗？',
      a: '可以。启动内置 MCP 服务器（npm run mcp），即可让 Cursor、Claude 等代理打开网页、执行 JS 并截取各设备画面。',
    },
  ],
  footerNote:
    '面向本地开发的多设备预览器。用于测试自己网站的真实浏览器工具 — 它不会绕过 Cloudflare 或任何反机器人系统。',
};

export const DICTS: Record<Lang, Dict> = { en, vi, de, zh };

export const detectLang = (): Lang => {
  const saved = localStorage.getItem('higen-lang');
  if (saved && saved in DICTS) return saved as Lang;
  const nav = navigator.language.slice(0, 2);
  if (nav === 'vi') return 'vi';
  if (nav === 'de') return 'de';
  if (nav === 'zh') return 'zh';
  return 'en';
};

// ---------------------------------------------------------------------------
// Shared reactive language store — landing page and workspace stay in sync.
// ---------------------------------------------------------------------------
import { useSyncExternalStore } from 'react';

let currentLang: Lang = detectLang();
const langListeners = new Set<() => void>();

export const getLang = (): Lang => currentLang;

export const setLang = (lang: Lang) => {
  currentLang = lang;
  localStorage.setItem('higen-lang', lang);
  langListeners.forEach((fn) => fn());
};

export const useLang = (): Lang =>
  useSyncExternalStore(
    (onStoreChange) => {
      langListeners.add(onStoreChange);
      return () => langListeners.delete(onStoreChange);
    },
    getLang,
    getLang,
  );

// ---------------------------------------------------------------------------
// Workspace strings (preview toolbar, device popover, toasts).
// ---------------------------------------------------------------------------
interface WDict {
  back: string;
  devices: string;
  loadAll: string;
  wrap: string;
  row: string;
  grid: string;
  fit: string;
  custom: string;
  customDevice: string;
  addDevice: string;
  name: string;
  add: string;
  cancel: string;
  mobile: string;
  tablet: string;
  desktop: string;
  colorScheme: string;
  network: string;
  online: string;
  offline: string;
  invalidUrl: string;
  deviceLimit: string;
  saved: string;
  couldNotSave: string;
  loading: string;
  deleteCustom: string;
  rerun: string;
  measure: string;
  mediaBar: string;
  liveEdit: string;
  editCss: string;
  editText: string;
  editApply: string;
  editApplyAll: string;
  editReset: string;
  editHint: string;
  kbdMixed: string;
  dtElements: string;
  dtStyles: string;
  dtComputed: string;
  dtPickHint: string;
  dtNewRule: string;
  dtPropAria: string;
  dtValueAria: string;
  dtCopyCss: string;
  dtCopied: string;
  dtLost: string;
  urlAria: string;
  browser: string;
  browserFirefoxHint: string;
  backendError: string;
  audit: string;
  auditRun: string;
  auditRunning: string;
  auditScanning: string;
  auditWaiting: string;
  auditFailed: string;
  auditRetry: string;
  auditScannedAt: string;
  auditNotReady: string;
  auditClean: string;
  auditShowOnDevice: string;
  diffTool: string;
  diffRun: string;
  diffRunning: string;
  diffNeedSameSize: string;
  diffSizeWarn: string;
  diffPixels: string;
  diffBase: string;
  diffCompare: string;
  diffNoDevices: string;
  aiFix: string;
  aiFail: string;
  aiCopy: string;
  aiTest: string;
  aiClear: string;
  blDevice: string;
  blSave: string;
  blSaving: string;
  blCompare: string;
  blSaved: string;
  blSavedAt: string;
  blNone: string;
  blBase: string;
  blNow: string;
}

const wen: WDict = {
  back: 'Back',
  devices: 'Devices',
  loadAll: 'Load All',
  wrap: 'Wrap',
  row: 'Row',
  grid: 'Grid',
  fit: 'Fit',
  custom: 'Custom',
  customDevice: 'Custom device',
  addDevice: 'Add device…',
  name: 'Name',
  add: 'Add',
  cancel: 'Cancel',
  mobile: 'Mobile',
  tablet: 'Tablet',
  desktop: 'Desktop',
  colorScheme: 'Color scheme',
  network: 'Network',
  online: 'Online',
  offline: 'Offline',
  invalidUrl: 'Invalid URL: ',
  deviceLimit: 'Device limit reached ({limit}). Remove one first.',
  saved: 'Workspace saved to .higen.json',
  couldNotSave: 'Could not save .higen.json',
  loading: 'Loading...',
  rerun: 'Rerun',
  measure: 'Measure',
  mediaBar: 'Media queries',
  liveEdit: 'Live edit',
  editCss: 'Inline CSS',
  editText: 'Text',
  editApply: 'Apply',
  editApplyAll: 'Style to all',
  editReset: 'Reset',
  editHint: 'Click an element on a device to edit it. Changes are temporary (gone on reload).',
  dtElements: 'Elements',
  dtStyles: 'Styles',
  dtComputed: 'Computed',
  dtPickHint: 'Click an element on any device to inspect it.',
  dtNewRule: 'New',
  dtPropAria: 'CSS property',
  dtValueAria: 'CSS value',
  dtCopyCss: 'Copy CSS',
  dtCopied: 'CSS copied to clipboard',
  dtLost: 'element lost (page changed?)',
  urlAria: 'URL to open',
  kbdMixed: 'Mixed',
  deleteCustom: 'Delete custom device',
  browser: 'Browser',
  browserFirefoxHint: 'Firefox has no mobile emulation: touch/isMobile are off.',
  backendError: 'Error occurred, make sure backend is running',
  audit: 'Layout audit',
  auditRun: 'Scan all devices',
  auditRunning: 'Scanning devices…',
  auditScanning: 'Scanning…',
  auditWaiting: 'Waiting for page to load…',
  auditFailed: 'Scan failed',
  auditRetry: 'Rescan',
  auditScannedAt: 'Scanned',
  auditNotReady: 'Page not fully loaded — results may be inaccurate',
  auditClean: 'No layout issues found',
  auditShowOnDevice: 'Show on panel',
  diffTool: 'Engine diff',
  diffRun: 'Compare',
  diffRunning: 'Comparing…',
  diffNeedSameSize: 'Pick two different devices to compare',
  diffSizeWarn: 'Different viewport sizes — B is rescaled to A, so the diff is indicative only.',
  diffPixels: 'different pixels',
  diffBase: 'Base',
  diffCompare: 'Compare',
  diffNoDevices: 'Open at least two devices with the same viewport size',
  aiFix: 'Fix with AI',
  aiFail: 'AI request failed',
  aiCopy: 'Copy CSS',
  aiTest: 'Test on device',
  aiClear: 'Remove test CSS',
  blDevice: 'Device',
  blSave: 'Save baseline',
  blSaving: 'Saving…',
  blCompare: 'Compare baseline',
  blSaved: 'Baseline saved',
  blSavedAt: 'Baseline:',
  blNone: 'No baseline saved for this device yet',
  blBase: 'Baseline',
  blNow: 'Current',
};

const wvi: WDict = {
  back: 'Quay lại',
  devices: 'Thiết bị',
  loadAll: 'Tải tất cả',
  wrap: 'Xuống dòng',
  row: 'Hàng ngang',
  grid: 'Lưới',
  fit: 'Vừa khung',
  custom: 'Tuỳ chỉnh',
  customDevice: 'Thiết bị tuỳ chỉnh',
  addDevice: 'Thêm thiết bị…',
  name: 'Tên',
  add: 'Thêm',
  cancel: 'Huỷ',
  mobile: 'Di động',
  tablet: 'Tablet',
  desktop: 'Desktop',
  colorScheme: 'Giao diện màu',
  network: 'Mạng',
  online: 'Online',
  offline: 'Offline',
  invalidUrl: 'URL không hợp lệ: ',
  deviceLimit: 'Đã đạt giới hạn thiết bị ({limit}). Hãy xoá bớt một thiết bị.',
  saved: 'Đã lưu workspace vào .higen.json',
  couldNotSave: 'Không thể lưu .higen.json',
  loading: 'Đang tải...',
  rerun: 'Chạy lại',
  measure: 'Đo',
  mediaBar: 'Media queries',
  liveEdit: 'Chỉnh sửa trực tiếp',
  editCss: 'CSS inline',
  editText: 'Văn bản',
  editApply: 'Áp dụng',
  editApplyAll: 'Áp mọi thiết bị',
  editReset: 'Hoàn tác',
  editHint: 'Bấm vào một phần tử trên thiết bị để chỉnh sửa. Thay đổi tạm thời (mất khi reload).',
  dtElements: 'Phần tử',
  dtStyles: 'Kiểu',
  dtComputed: 'Giá trị tính',
  dtPickHint: 'Bấm vào một phần tử trên bất kỳ thiết bị nào để xem.',
  dtNewRule: 'Thêm',
  dtPropAria: 'Thuộc tính CSS',
  dtValueAria: 'Giá trị CSS',
  dtCopyCss: 'Copy CSS',
  dtCopied: 'Đã copy CSS vào clipboard',
  dtLost: 'mất phần tử (trang đã đổi?)',
  urlAria: 'URL cần mở',
  kbdMixed: 'Không đồng nhất',
  deleteCustom: 'Xoá thiết bị tuỳ chỉnh',
  browser: 'Trình duyệt',
  browserFirefoxHint: 'Firefox không có giả lập di động: tắt cảm ứng/isMobile.',
  backendError: 'Đã xảy ra lỗi, hãy chắc chắn backend đang chạy',
  audit: 'Kiểm tra layout',
  auditRun: 'Quét tất cả thiết bị',
  auditRunning: 'Đang quét thiết bị…',
  auditScanning: 'Đang quét…',
  auditWaiting: 'Đang chờ trang tải xong…',
  auditFailed: 'Quét lỗi',
  auditRetry: 'Quét lại',
  auditScannedAt: 'Đã quét',
  auditNotReady: 'Trang chưa tải xong — kết quả có thể không chính xác',
  auditClean: 'Không tìm thấy lỗi layout',
  auditShowOnDevice: 'Hiện trên panel',
  diffTool: 'So sánh engine',
  diffRun: 'So sánh',
  diffRunning: 'Đang so sánh…',
  diffNeedSameSize: 'Chọn hai thiết bị khác nhau để so sánh',
  diffSizeWarn: 'Kích thước viewport khác nhau — B được resize về cỡ A, diff chỉ mang tính tham khảo.',
  diffPixels: 'pixel khác nhau',
  diffBase: 'Gốc',
  diffCompare: 'So sánh',
  diffNoDevices: 'Mở ít nhất hai thiết bị cùng kích thước viewport',
  aiFix: 'Sửa bằng AI',
  aiFail: 'Lỗi gọi AI',
  aiCopy: 'Copy CSS',
  aiTest: 'Thử trên thiết bị',
  aiClear: 'Gỡ CSS thử',
  blDevice: 'Thiết bị',
  blSave: 'Lưu baseline',
  blSaving: 'Đang lưu…',
  blCompare: 'So với baseline',
  blSaved: 'Đã lưu baseline',
  blSavedAt: 'Baseline:',
  blNone: 'Chưa có baseline cho thiết bị này',
  blBase: 'Baseline',
  blNow: 'Hiện tại',
};

const wde: WDict = {
  back: 'Zurück',
  devices: 'Geräte',
  loadAll: 'Alle laden',
  wrap: 'Umbruch',
  row: 'Zeile',
  grid: 'Raster',
  fit: 'Einpassen',
  custom: 'Eigene',
  customDevice: 'Eigenes Gerät',
  addDevice: 'Gerät hinzufügen…',
  name: 'Name',
  add: 'Hinzufügen',
  cancel: 'Abbrechen',
  mobile: 'Mobil',
  tablet: 'Tablet',
  desktop: 'Desktop',
  colorScheme: 'Farbschema',
  network: 'Netzwerk',
  online: 'Online',
  offline: 'Offline',
  invalidUrl: 'Ungültige URL: ',
  deviceLimit: 'Gerätelimit erreicht ({limit}). Bitte zuerst eines entfernen.',
  saved: 'Workspace in .higen.json gespeichert',
  couldNotSave: '.higen.json konnte nicht gespeichert werden',
  loading: 'Wird geladen...',
  rerun: 'Neu starten',
  measure: 'Messen',
  mediaBar: 'Media Queries',
  liveEdit: 'Live-Bearbeitung',
  editCss: 'Inline-CSS',
  editText: 'Text',
  editApply: 'Anwenden',
  editApplyAll: 'Auf alle Geräte',
  editReset: 'Zurücksetzen',
  editHint: 'Klicke auf ein Element eines Geräts, um es zu bearbeiten. Änderungen sind temporär (beim Neuladen weg).',
  dtElements: 'Elemente',
  dtStyles: 'Stile',
  dtComputed: 'Berechnet',
  dtPickHint: 'Klicke auf ein Element eines Geräts, um es zu inspizieren.',
  dtNewRule: 'Neu',
  dtPropAria: 'CSS-Eigenschaft',
  dtValueAria: 'CSS-Wert',
  dtCopyCss: 'CSS kopieren',
  dtCopied: 'CSS in die Zwischenablage kopiert',
  dtLost: 'Element verloren (Seite geändert?)',
  urlAria: 'URL zum Öffnen',
  kbdMixed: 'Gemischt',
  deleteCustom: 'Eigenes Gerät löschen',
  browser: 'Browser',
  browserFirefoxHint: 'Firefox hat keine Mobile-Emulation: Touch/isMobile sind aus.',
  backendError: 'Fehler aufgetreten, bitte sicherstellen, dass das Backend läuft',
  audit: 'Layout-Audit',
  auditRun: 'Alle Geräte scannen',
  auditRunning: 'Geräte werden gescannt…',
  auditScanning: 'Scanne…',
  auditWaiting: 'Warte auf Laden der Seite…',
  auditFailed: 'Scan fehlgeschlagen',
  auditRetry: 'Neu scannen',
  auditScannedAt: 'Gescannt',
  auditNotReady: 'Seite nicht vollständig geladen — Ergebnisse können ungenau sein',
  auditClean: 'Keine Layout-Probleme gefunden',
  auditShowOnDevice: 'Auf dem Panel zeigen',
  diffTool: 'Engine-Diff',
  diffRun: 'Vergleichen',
  diffRunning: 'Vergleich läuft…',
  diffNeedSameSize: 'Zwei unterschiedliche Geräte zum Vergleichen wählen',
  diffSizeWarn: 'Unterschiedliche Viewport-Größen — B wird auf A skaliert, der Diff ist nur richtungsweisend.',
  diffPixels: 'unterschiedliche Pixel',
  diffBase: 'Basis',
  diffCompare: 'Vergleich',
  diffNoDevices: 'Mindestens zwei Geräte mit gleichem Viewport öffnen',
  aiFix: 'Mit KI beheben',
  aiFail: 'KI-Anfrage fehlgeschlagen',
  aiCopy: 'CSS kopieren',
  aiTest: 'Auf Gerät testen',
  aiClear: 'Test-CSS entfernen',
  blDevice: 'Gerät',
  blSave: 'Baseline speichern',
  blSaving: 'Speichern…',
  blCompare: 'Mit Baseline vergleichen',
  blSaved: 'Baseline gespeichert',
  blSavedAt: 'Baseline:',
  blNone: 'Noch keine Baseline für dieses Gerät',
  blBase: 'Baseline',
  blNow: 'Aktuell',
};

const wzh: WDict = {
  back: '返回',
  devices: '设备',
  loadAll: '全部加载',
  wrap: '换行',
  row: '一行',
  grid: '网格',
  fit: '适应',
  custom: '自定义',
  customDevice: '自定义设备',
  addDevice: '添加设备…',
  name: '名称',
  add: '添加',
  cancel: '取消',
  mobile: '手机',
  tablet: '平板',
  desktop: '桌面',
  colorScheme: '配色方案',
  network: '网络',
  online: '在线',
  offline: '离线',
  invalidUrl: '无效 URL：',
  deviceLimit: '已达设备上限（{limit}），请先移除一个。',
  saved: '工作区已保存到 .higen.json',
  couldNotSave: '无法保存 .higen.json',
  loading: '加载中...',
  rerun: '重新运行',
  measure: '测量',
  mediaBar: '媒体查询',
  liveEdit: '实时编辑',
  editCss: '内联 CSS',
  editText: '文本',
  editApply: '应用',
  editApplyAll: '应用到全部',
  editReset: '还原',
  editHint: '点击设备上的元素进行编辑。更改是临时的（重新加载后消失）。',
  dtElements: '元素',
  dtStyles: '样式',
  dtComputed: '计算值',
  dtPickHint: '点击任意设备上的元素以查看。',
  dtNewRule: '新建',
  dtPropAria: 'CSS 属性',
  dtValueAria: 'CSS 值',
  dtCopyCss: '复制 CSS',
  dtCopied: 'CSS 已复制到剪贴板',
  dtLost: '元素丢失（页面已变化？）',
  urlAria: '要打开的 URL',
  kbdMixed: '不一致',
  deleteCustom: '删除自定义设备',
  browser: '浏览器',
  browserFirefoxHint: 'Firefox 不支持移动端模拟：触摸/isMobile 已关闭。',
  backendError: '无法连接后端：请确认后端已启动，然后重试。',
  audit: '布局检查',
  auditRun: '扫描所有设备',
  auditRunning: '正在扫描设备…',
  auditScanning: '扫描中…',
  auditWaiting: '等待页面加载完成…',
  auditFailed: '扫描失败',
  auditRetry: '重新扫描',
  auditScannedAt: '已扫描',
  auditNotReady: '页面未完全加载 — 结果可能不准确',
  auditClean: '未发现布局问题',
  auditShowOnDevice: '在面板上显示',
  diffTool: '引擎对比',
  diffRun: '对比',
  diffRunning: '对比中…',
  diffNeedSameSize: '选择两个不同的设备进行比较',
  diffSizeWarn: '视口尺寸不同 — B 会缩放到 A 的尺寸，结果仅供参考。',
  diffPixels: '个差异像素',
  diffBase: '基准',
  diffCompare: '对比',
  diffNoDevices: '请先打开至少两个相同视口尺寸的设备',
  aiFix: 'AI 修复',
  aiFail: 'AI 请求失败',
  aiCopy: '复制 CSS',
  aiTest: '在设备上测试',
  aiClear: '移除测试 CSS',
  blDevice: '设备',
  blSave: '保存基线',
  blSaving: '保存中…',
  blCompare: '与基线比较',
  blSaved: '基线已保存',
  blSavedAt: '基线：',
  blNone: '此设备尚无基线',
  blBase: '基线',
  blNow: '当前',
};

export const WSDICTS: Record<Lang, WDict> = { en: wen, vi: wvi, de: wde, zh: wzh };

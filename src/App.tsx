import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { initHeroCanvas } from './webgl/heroCanvas';

const ResponsivePreview = lazy(() => import('./ResponsivePreview'));
import { DEVICE_PRESETS } from './devices';
import { DICTS, LANGS, setLang, useLang } from './i18n';
import {
  IconArrowRight,
  IconArrowsVertical,
  IconChevronRight,
  IconClipboardCheck,
  IconCode,
  IconCursorClick,
  IconDevices,
  IconHelpCircle,
  IconKeyboard,
  IconMinus,
  IconMonitor,
  IconMoon,
  IconPalette,
  IconPlus,
  IconRotate,
  IconSave,
  IconSmartphone,
  IconSun,
  IconTablet,
} from './icons';

const FEATURE_ICONS = [IconDevices, IconArrowsVertical, IconKeyboard, IconRotate, IconSave, IconCursorClick];
const PERSONA_ICONS = [IconCode, IconPalette, IconClipboardCheck];

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [view, setView] = useState<'landing' | 'app'>('landing');
  const lang = useLang();
  const [langOpen, setLangOpen] = useState(false);
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'mobile' | 'tablet' | 'desktop'>('all');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const langRef = useRef<HTMLDivElement | null>(null);

  const t = DICTS[lang];

  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const tiltWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!langOpen) return;
    const onDown = (e: PointerEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) setLangOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [langOpen]);

  useEffect(() => {
    if (view !== 'landing') return;

    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const cleanupHeroGl = initHeroCanvas(heroCanvasRef.current);

    let targetRotX = 0;
    let targetRotY = 0;
    let curRotX = 0;
    let curRotY = 0;
    let velX = 0;
    let velY = 0;
    let tiltTicker: (() => void) | null = null;

    const heroStage = heroStageRef.current;
    const onHeroMove = (e: PointerEvent) => {
      if (!heroStage) return;
      const rect = heroStage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetRotY = nx * 10;
      targetRotX = -ny * 7;
    };
    const onHeroLeave = () => {
      targetRotX = 0;
      targetRotY = 0;
    };

    if (heroStage && tiltWrapRef.current && !prefersReduced) {
      heroStage.addEventListener('pointermove', onHeroMove);
      heroStage.addEventListener('pointerleave', onHeroLeave);
      tiltTicker = () => {
        const ax = (targetRotX - curRotX) * 0.08;
        const ay = (targetRotY - curRotY) * 0.08;
        velX = (velX + ax) * 0.82;
        velY = (velY + ay) * 0.82;
        curRotX += velX;
        curRotY += velY;
        if (tiltWrapRef.current) {
          tiltWrapRef.current.style.transform = `rotateX(${curRotX.toFixed(2)}deg) rotateY(${curRotY.toFixed(2)}deg)`;
        }
      };
      gsap.ticker.add(tiltTicker);
    }

    return () => {
      cleanupHeroGl();
      if (tiltTicker) gsap.ticker.remove(tiltTicker);
      heroStage?.removeEventListener('pointermove', onHeroMove);
      heroStage?.removeEventListener('pointerleave', onHeroLeave);
    };
  }, [view]);

  if (view === 'app') {
    return (
      <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>Loading...</div>}>
        <ResponsivePreview onBack={() => setView('landing')} />
      </Suspense>
    );
  }

  const activeLang = LANGS.find((l) => l.code === lang)!;
  const visiblePresets =
    deviceFilter === 'all'
      ? DEVICE_PRESETS
      : DEVICE_PRESETS.filter((d) => d.type === deviceFilter);

  return (
    <div className="page-wrapper">
      <div className="grain-overlay" aria-hidden="true" />

      <header className="site-header" id="site-header">
        <div className="container header-inner">
          <a href="#hero" className="brand-lockup" aria-label="Higen Home">
            <img src="/logo.png" alt="Higen Logo" className="brand-logo" />
            <span className="brand-wordmark">Higen</span>
          </a>

          <nav className="header-nav" aria-label="Primary">
            <a className="header-link" href="#features">{t.navFeatures}</a>
            <a className="header-link" href="#how">{t.navHow}</a>
            <a className="header-link" href="#who">{t.navWho}</a>
          </nav>

          <div className="header-actions">
            <div className="lang-menu" ref={langRef}>
              <button
                type="button"
                className={`lang-btn${langOpen ? ' open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                onClick={() => setLangOpen((v) => !v)}
                title="Language"
              >
                <span aria-hidden="true">{activeLang.flag}</span>
                <span>{activeLang.label}</span>
                <IconChevronRight size={13} className="lang-caret" />
              </button>
              {langOpen && (
                <div className="lang-dropdown" role="listbox">
                  {LANGS.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      role="option"
                      aria-selected={l.code === lang}
                      className={`lang-option${l.code === lang ? ' active' : ''}`}
                      onClick={() => {
                        setLang(l.code);
                        setLangOpen(false);
                      }}
                    >
                      <span aria-hidden="true">{l.flag}</span>
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setView('app')}>
              {t.navWorkspace}
            </button>
            <button
              type="button"
              className="landing-icon-btn theme-toggle"
              aria-label="Toggle color theme"
              title="Switch light or dark theme"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? <IconMoon size={17} /> : <IconSun size={17} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        <section id="hero" className="hero">
          <canvas ref={heroCanvasRef} id="hero-gl-canvas" className="hero-canvas" aria-hidden="true" />
          <div className="hero-glow" aria-hidden="true" />

          <div className="container hero-grid">
            <div className="hero-copy">
              <span className="hero-eyebrow">
                {t.heroEyebrow}
              </span>
              <h1 className="hero-title">{t.heroTitle}</h1>
              <p className="hero-sub">{t.heroSub}</p>

              <div className="hero-actions">
                <button type="button" className="btn btn-primary magnetic-btn" onClick={() => setView('app')}>
                  <span>{t.getStarted}</span>
                  <IconArrowRight size={16} />
                </button>
                <a className="btn btn-ghost" href="#features">
                  {t.seeFeatures}
                </a>
              </div>

              <ul className="hero-badges" aria-label="Highlights">
                {t.badges.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>

            <div className="hero-stage" ref={heroStageRef} id="hero-stage" aria-hidden="true">
              <div className="flask-tilt-wrap" ref={tiltWrapRef} id="flask-tilt-wrap">
                <div className="macbook-mockup">
                  <div className="macbook-lid">
                    <div className="macbook-bezel">
                      <div className="macbook-camera-notch">
                        <span className="macbook-camera-lens" />
                      </div>
                      <div className="macbook-screen">
                        <div className="macos-menubar">
                          <div className="macos-menubar-left">
                            <svg className="macos-apple-svg" viewBox="0 0 14 17" width="9" height="11" fill="currentColor">
                              <path d="M11.6 9.1c0-2 1.6-3 1.7-3.1-.9-1.3-2.4-1.5-2.9-1.5-1.2-.1-2.4.7-3 .7s-1.6-.7-2.6-.7c-1.3 0-2.6.8-3.3 2-.1.2-1.4 2.5-.3 5.7.6 1.6 1.4 3.1 2.5 3.1 1 0 1.4-.6 2.6-.6s1.5.6 2.6.6c1.1 0 1.8-1.4 2.4-3 .7-1.6.9-3.1.9-3.2-.1 0-1.6-.6-1.6-2.9zM9.6 3.1c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2z" />
                            </svg>
                            <span>File</span>
                            <span>Edit</span>
                            <span>View</span>
                            <span>Window</span>
                          </div>
                          <div className="macos-menubar-right">
                            <span>Wi-Fi</span>
                            <span>10:41</span>
                          </div>
                        </div>

                        <div className="macos-window">
                          <div className="mock-browser-chrome">
                            <div className="macos-lights">
                              <span className="light-close" />
                              <span className="light-min" />
                              <span className="light-max" />
                            </div>
                            <div className="mock-browser-tab">localhost:5173</div>
                          </div>

                          <div className="mock-ws-toolbar">
                            <span className="mock-ws-pill">&lt; Back</span>
                            <div className="mock-ws-nav">
                              <span />
                              <span />
                              <span />
                            </div>
                            <div className="mock-ws-url">http://localhost:3000/</div>
                            <span className="mock-ws-load">Load All</span>
                            <div className="mock-ws-seg">
                              <span className="active" />
                              <span />
                              <span />
                            </div>
                          </div>

                          <div className="mock-ws-stage">
                            <div className="mock-ws-panel panel-phone">
                              <div className="mock-ws-label">
                                <span>iPhone 14</span>
                                <span className="dim">390×844</span>
                              </div>
                              <div className="mock-screen">
                                <div className="mock-site-nav">
                                  <span className="mock-brand-dot" />
                                  <span className="mock-line w-45" />
                                </div>
                                <div className="mock-site-hero">
                                  <span className="mock-line w-85 h-lg" />
                                  <span className="mock-line w-65" />
                                </div>
                                <div className="mock-site-cards cols-1">
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                </div>
                              </div>
                            </div>

                            <div className="mock-ws-panel panel-tablet">
                              <div className="mock-ws-label">
                                <span>iPad mini</span>
                                <span className="dim">768×1024</span>
                              </div>
                              <div className="mock-screen">
                                <div className="mock-site-nav">
                                  <span className="mock-brand-dot" />
                                  <span className="mock-line w-30" />
                                  <span className="mock-pill-btn" />
                                </div>
                                <div className="mock-site-hero">
                                  <span className="mock-line w-75 h-lg" />
                                  <span className="mock-line w-55" />
                                </div>
                                <div className="mock-site-cards cols-2">
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                </div>
                              </div>
                            </div>

                            <div className="mock-ws-panel panel-desktop">
                              <div className="mock-ws-label">
                                <span>MacBook Air</span>
                                <span className="dim">1280×800</span>
                              </div>
                              <div className="mock-screen">
                                <div className="mock-site-nav">
                                  <span className="mock-brand-dot" />
                                  <span className="mock-line w-30" />
                                  <span className="mock-pill-btn" />
                                </div>
                                <div className="mock-site-hero">
                                  <span className="mock-line w-65 h-lg" />
                                  <span className="mock-line w-45" />
                                </div>
                                <div className="mock-site-cards cols-3">
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                  <div className="mock-card" />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="macos-dock">
                          <span className="dock-dot accent" />
                          <span className="dock-dot" />
                          <span className="dock-dot" />
                          <span className="dock-dot" />
                          <span className="dock-sep" />
                          <span className="dock-dot" />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="macbook-base">
                    <div className="macbook-thumb" />
                  </div>
                  <div className="macbook-shadow" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="landing-section">
          <div className="container">
            <div className="section-head">
              <span className="section-eyebrow">{t.featuresEyebrow}</span>
              <h2 className="section-title">{t.featuresTitle}</h2>
              <p className="section-sub">{t.featuresSub}</p>
            </div>
            <div className="feature-grid">
              {t.featureCards.map((f, i) => {
                const Icon = FEATURE_ICONS[i];
                return (
                  <article key={f.title} className="feature-card">
                    <div className="feature-icon">
                      <Icon size={20} />
                    </div>
                    <div className="landing-row-body">
                      <h3>{f.title}</h3>
                      <p>{f.text}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="how" className="landing-section">
          <div className="container">
            <div className="section-head">
              <span className="section-eyebrow">{t.howEyebrow}</span>
              <h2 className="section-title">{t.howTitle}</h2>
            </div>
            <div className="steps-grid">
              {t.steps.map((s, i) => (
                <article key={s.title} className="step-card">
                  <span className="step-number">{`0${i + 1}`}</span>
                  <div className="landing-row-body">
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="who" className="landing-section">
          <div className="container">
            <div className="section-head">
              <span className="section-eyebrow">{t.whoEyebrow}</span>
              <h2 className="section-title">{t.whoTitle}</h2>
            </div>
            <div className="persona-grid">
              {t.personas.map((p, i) => {
                const Icon = PERSONA_ICONS[i];
                return (
                  <article key={p.title} className="persona-card">
                    <div className="persona-icon">
                      <Icon size={20} />
                    </div>
                    <div className="landing-row-body">
                      <h3>{p.title}</h3>
                      <p>{p.text}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="devices" className="landing-section">
          <div className="container">
            <div className="section-head section-head-split">
              <div>
                <span className="section-eyebrow">{t.devicesEyebrow}</span>
                <h2 className="section-title">{t.devicesTitle}</h2>
                <p className="section-sub">{t.devicesSub}</p>
              </div>
              <div className="preset-filter" role="tablist" aria-label={t.devicesTitle}>
                {(
                  [
                    ['all', t.deviceFilterAll],
                    ['mobile', t.deviceFilterMobile],
                    ['tablet', t.deviceFilterTablet],
                    ['desktop', t.deviceFilterDesktop],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={deviceFilter === key}
                    className={`preset-tab${deviceFilter === key ? ' active' : ''}`}
                    onClick={() => setDeviceFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="preset-grid">
              {visiblePresets.map((d) => {
                const TypeIcon =
                  d.type === 'mobile'
                    ? IconSmartphone
                    : d.type === 'tablet'
                      ? IconTablet
                      : IconMonitor;
                const osLabel = d.id.startsWith('macbook')
                  ? 'macOS'
                  : d.family === 'laptop'
                    ? 'Windows'
                    : d.family === 'android'
                      ? 'Android'
                      : d.family === 'ipad'
                        ? 'iPadOS'
                        : 'iOS';
                return (
                  <div key={d.id} className="preset-item">
                    <div className="preset-left">
                      <span className="preset-icon">
                        <TypeIcon size={16} />
                      </span>
                      <span className="preset-name">{d.name}</span>
                      <span className="preset-os">{osLabel}</span>
                    </div>
                    <div className="preset-specs">
                      <span className="preset-dim">{`${d.width}×${d.height}`}</span>
                      <span className="preset-dpr">{`@${d.dpr}x`}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="faq" className="landing-section">
          <div className="container faq-layout">
            <div className="faq-intro">
              <span className="section-eyebrow">{t.faqEyebrow}</span>
              <h2 className="section-title">
                <span className="faq-title-icon" aria-hidden="true">
                  <IconHelpCircle size={22} />
                </span>
                {t.faqTitle}
              </h2>
            </div>

            <div className="faq-list">
              {t.faqs.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`faq-item${isOpen ? ' open' : ''}`}>
                    <button
                      type="button"
                      className="faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <span className="faq-toggle-icon" aria-hidden="true">
                        {isOpen ? <IconMinus size={16} /> : <IconPlus size={16} />}
                      </span>
                    </button>
                    {isOpen && <p className="faq-answer">{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="landing-section cta-section">
          <div className="container">
            <div className="cta-banner">
              <h2>{t.ctaTitle}</h2>
              <p>{t.ctaText}</p>
              <button type="button" className="btn btn-cta magnetic-btn" onClick={() => setView('app')}>
                <span>{t.ctaButton}</span>
                <IconArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-brand-col">
            <a href="#hero" className="brand-lockup">
              <img src="/logo.png" alt="" className="brand-logo-sm" />
              <span className="brand-wordmark">Higen</span>
            </a>
            <p className="footer-note">{t.footerNote}</p>
          </div>

          <div className="footer-links">
            <a href="#features">{t.navFeatures}</a>
            <a href="#how">{t.navHow}</a>
            <a href="#who">{t.navWho}</a>
            <button type="button" className="footer-workspace-link" onClick={() => setView('app')}>
              {t.navWorkspace}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

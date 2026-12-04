import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { initHeroCanvas } from './webgl/heroCanvas';
import ResponsivePreview from './ResponsivePreview';
import { DICTS, LANGS, detectLang } from './i18n';
import type { Lang } from './i18n';
import {
  IconArrowsVertical,
  IconChevronRight,
  IconCursorClick,
  IconDevices,
  IconKeyboard,
  IconMoon,
  IconRotate,
  IconSave,
  IconSun,
} from './icons';

const FEATURE_ICONS = [IconDevices, IconArrowsVertical, IconKeyboard, IconRotate, IconSave, IconCursorClick];

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [view, setView] = useState<'landing' | 'app'>('landing');
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement | null>(null);

  const t = DICTS[lang];

  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const tiltWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('higen-lang', lang);
  }, [lang]);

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
      targetRotY = nx * 14;
      targetRotX = -ny * 10;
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
    return <ResponsivePreview onBack={() => setView('landing')} />;
  }

  const activeLang = LANGS.find((l) => l.code === lang)!;

  return (
    <div className="page-wrapper">
      <div className="grain-overlay" aria-hidden="true" />

      <header className="site-header" id="site-header">
        <div className="container header-inner">
          <a href="#hero" className="brand-lockup" aria-label="Higen Home">
            <img src="/logo.png" alt="Higen Logo" style={{ width: '28px', height: 'auto' }} />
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
              className="icon-btn theme-toggle"
              aria-label="Toggle color theme"
              title="Switch light or dark theme"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? <IconMoon size={19} /> : <IconSun size={19} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        <section id="hero" className="hero">
          <canvas ref={heroCanvasRef} id="hero-gl-canvas" className="hero-canvas" aria-hidden="true" />

          <div className="container hero-grid">
            <div className="hero-copy">
              <span className="hero-eyebrow">{t.heroEyebrow}</span>
              <h1 className="hero-title">{t.heroTitle}</h1>
              <p className="hero-sub">{t.heroSub}</p>

              <div className="hero-actions">
                <button type="button" className="btn btn-primary magnetic-btn" onClick={() => setView('app')}>
                  {t.getStarted}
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

            <div className="hero-stage" ref={heroStageRef} id="hero-stage">
              <div className="flask-tilt-wrap" ref={tiltWrapRef} id="flask-tilt-wrap"></div>
            </div>
          </div>
        </section>

        <section id="features" className="landing-section">
          <div className="container">
            <span className="section-eyebrow">{t.featuresEyebrow}</span>
            <h2 className="section-title">{t.featuresTitle}</h2>
            <p className="section-sub">{t.featuresSub}</p>
            <div className="feature-grid">
              {t.featureCards.map((f, i) => (
                <article key={f.title} className="feature-card">
                  <div className="feature-icon">{(() => {
                    const Icon = FEATURE_ICONS[i];
                    return <Icon size={22} />;
                  })()}</div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="landing-section">
          <div className="container">
            <span className="section-eyebrow">{t.howEyebrow}</span>
            <h2 className="section-title">{t.howTitle}</h2>
            <div className="steps-grid">
              {t.steps.map((s, i) => (
                <article key={s.title} className="step-card">
                  <span className="step-number">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="who" className="landing-section">
          <div className="container">
            <span className="section-eyebrow">{t.whoEyebrow}</span>
            <h2 className="section-title">{t.whoTitle}</h2>
            <div className="persona-grid">
              {t.personas.map((p, i) => (
                <article key={p.title} className="persona-card">
                  <span className="persona-emoji" aria-hidden="true">{['👨‍💻', '🎨', '🧪'][i]}</span>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section">
          <div className="container">
            <div className="cta-banner">
              <h2>{t.ctaTitle}</h2>
              <p>{t.ctaText}</p>
              <button type="button" className="btn btn-primary magnetic-btn" onClick={() => setView('app')}>
                {t.ctaButton}
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="brand-lockup">
            <img src="/logo.png" alt="" style={{ width: '20px', height: 'auto' }} />
            <span className="brand-wordmark">Higen</span>
          </div>
          <p className="footer-note">{t.footerNote}</p>
        </div>
      </footer>
    </div>
  );
}

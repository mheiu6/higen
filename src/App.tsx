import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { initHeroCanvas } from './webgl/heroCanvas';
import ResponsivePreview from './ResponsivePreview';

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [view, setView] = useState<'landing' | 'app'>('landing');

  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const tiltWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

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

  return (
    <div className="page-wrapper">
      <div className="grain-overlay" aria-hidden="true" />
      <div className="hero-aura" aria-hidden="true" />

      <header className="site-header" id="site-header">
        <div className="container header-inner">
          <a href="#hero" className="brand-lockup" aria-label="Higen Home">
            <img src="/logo.png" alt="Higen Logo" className="brand-logo" />
            <span className="brand-wordmark">Higen</span>
          </a>

          <nav className="header-nav" aria-label="Primary">
            <button
              type="button"
              className="landing-theme-btn"
              aria-label="Toggle color theme"
              title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4.5" />
                  <line x1="12" y1="2.5" x2="12" y2="4.5" />
                  <line x1="12" y1="19.5" x2="12" y2="21.5" />
                  <line x1="2.5" y1="12" x2="4.5" y2="12" />
                  <line x1="19.5" y1="12" x2="21.5" y2="12" />
                  <line x1="5.28" y1="5.28" x2="6.7" y2="6.7" />
                  <line x1="17.3" y1="17.3" x2="18.72" y2="18.72" />
                  <line x1="5.28" y1="18.72" x2="6.7" y2="17.3" />
                  <line x1="17.3" y1="6.7" x2="18.72" y2="5.28" />
                </svg>
              )}
            </button>
          </nav>
        </div>
      </header>

      <main className="main-content">
        <section id="hero" className="hero">
          <canvas ref={heroCanvasRef} id="hero-gl-canvas" className="hero-canvas" aria-hidden="true" />

          <div className="container hero-grid">
            <div className="hero-copy">
              <div className="hero-eyebrow">
                <span className="hero-eyebrow-dot" aria-hidden="true" />
                Multi-Device Remote Previewer
              </div>
              <h1 className="hero-title">
                Preview any site.
                <br />
                <span className="hero-title-accent">Any screen.</span>
              </h1>
              <p className="hero-sub">
                Higen lets developers preview websites across iPhones, MacBooks,
                and Windows devices at once — powered by real Chromium viewports
                so you catch responsive bugs before users do.
              </p>

              <div className="hero-actions">
                <button type="button" className="btn btn-primary magnetic-btn" onClick={() => setView('app')}>
                  <span>Get Started</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </button>
              </div>

              <div className="hero-highlights" aria-label="Highlights">
                <span>Real Chromium</span>
                <i aria-hidden="true" />
                <span>Synced Scroll &amp; Click</span>
                <i aria-hidden="true" />
                <span>AI Issue Check</span>
              </div>
            </div>

            <div className="hero-stage" ref={heroStageRef} id="hero-stage">
              <div className="flask-tilt-wrap" ref={tiltWrapRef} id="flask-tilt-wrap">
                <div className="hero-showcase" aria-hidden="true">
                  <div className="mock-desktop">
                    <div className="mock-desktop-bar">
                      <div className="mock-dots">
                        <i />
                        <i />
                        <i />
                      </div>
                      <div className="mock-url-pill">localhost:3000</div>
                      <span className="mock-badge">MacBook · 1440×900</span>
                    </div>
                    <div className="mock-desktop-body">
                      <div className="mock-nav">
                        <span className="mock-brand-pill" />
                        <div className="mock-nav-links">
                          <span />
                          <span />
                          <span />
                        </div>
                      </div>
                      <div className="mock-hero-block">
                        <div className="mock-hero-lines">
                          <span className="w-60 h-lg" />
                          <span className="w-85" />
                          <span className="w-45" />
                        </div>
                        <span className="mock-cta-pill" />
                      </div>
                      <div className="mock-cards">
                        <div className="mock-mini-card">
                          <span className="mock-card-icon" />
                          <span className="w-70" />
                          <span className="w-45 faint" />
                        </div>
                        <div className="mock-mini-card">
                          <span className="mock-card-icon alt" />
                          <span className="w-65" />
                          <span className="w-45 faint" />
                        </div>
                        <div className="mock-mini-card">
                          <span className="mock-card-icon" />
                          <span className="w-75" />
                          <span className="w-45 faint" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mock-phone">
                    <div className="mock-phone-island" />
                    <div className="mock-phone-meta">
                      <span>iPhone 14</span>
                      <span>390×844</span>
                    </div>
                    <div className="mock-phone-screen">
                      <div className="mock-phone-hero">
                        <span className="w-75 h-lg" />
                        <span className="w-90" />
                        <span className="mock-cta-pill sm" />
                      </div>
                      <div className="mock-phone-card">
                        <span className="mock-card-icon sm" />
                        <span className="w-70" />
                      </div>
                      <div className="mock-phone-card">
                        <span className="mock-card-icon sm alt" />
                        <span className="w-60" />
                      </div>
                    </div>
                  </div>

                  <div className="mock-float-chip">
                    <span className="mock-float-dot" />
                    <span>Synced · 0 issues</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

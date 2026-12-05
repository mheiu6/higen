// Responsive issue checks. The function passed to page.evaluate runs INSIDE the page,
// so it cannot use outside variables. To add a rule, add another issues.push({...}).
export async function runChecks(page, { mobile }) {
  return page.evaluate(({ mobile }) => {
    const issues = [];
    const doc = document.documentElement;

    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const hasOwnText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const describe = (el) =>
      el.tagName.toLowerCase() +
      (el.id ? '#' + el.id : '') +
      (el.className && typeof el.className === 'string'
        ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '');

    // 1. Missing viewport meta tag
    if (!document.querySelector('meta[name="viewport"]')) {
      issues.push({
        type: 'no-viewport',
        severity: 'error',
        message: 'Missing <meta name="viewport">: phones will render this page as a shrunken desktop page.',
      });
    }

    // 2. Horizontal overflow
    if (doc.scrollWidth > doc.clientWidth + 1) {
      issues.push({
        type: 'horizontal-overflow',
        severity: 'error',
        message: `Page scrolls sideways: content is ${doc.scrollWidth}px wide but the screen is ${doc.clientWidth}px.`,
      });
      const culprits = [];
      document.querySelectorAll('body *').forEach((el) => {
        if (culprits.length >= 5 || !isVisible(el)) return;
        if (el.getBoundingClientRect().right > window.innerWidth + 1) culprits.push(describe(el));
      });
      if (culprits.length) {
        issues.push({
          type: 'overflow-elements',
          severity: 'warning',
          message: 'Elements sticking out of the screen: ' + culprits.join(', '),
        });
      }
    }

    if (mobile) {
      // 3. Text that is too small
      const small = [];
      document.querySelectorAll('body *').forEach((el) => {
        if (!hasOwnText(el) || !isVisible(el)) return;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size > 0 && size < 12) small.push(`${describe(el)} (${size}px)`);
      });
      if (small.length) {
        issues.push({
          type: 'small-text',
          severity: 'warning',
          message: `${small.length} elements use text smaller than 12px, e.g. ${small.slice(0, 6).join(', ')}`,
        });
      }

      // 4. Tap targets that are too small
      const tiny = [];
      document.querySelectorAll('a, button, input, select, textarea, [role="button"]').forEach((el) => {
        if (!isVisible(el)) return;
        if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') return;
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 24) {
          tiny.push(`${describe(el)} (${Math.round(r.width)}×${Math.round(r.height)})`);
        }
      });
      if (tiny.length) {
        issues.push({
          type: 'small-tap-target',
          severity: 'warning',
          message: `${tiny.length} buttons or links are smaller than 24px, hard to tap, e.g. ${tiny.slice(0, 6).join(', ')}`,
        });
      }
    }

    return issues;
  }, { mobile });
}
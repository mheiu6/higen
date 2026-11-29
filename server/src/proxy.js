import axios from 'axios';
import http from 'http';
import https from 'https';

// 4MB header buffer ceiling + lenient parsing to tolerate transfer-encoding quirks
const MAX_HEADER_SIZE = 4194304;
const agentOptions = {
  maxHeaderSize: MAX_HEADER_SIZE,
  keepAlive: true,
  insecureHTTPParser: true,
};

const httpAgent = new http.Agent(agentOptions);
const httpsAgent = new https.Agent(agentOptions);

// Authentic modern User-Agent strings
export const USER_AGENTS = {
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Mobile Safari/537.36',
  macos: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  win11: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
};

// Smart URL Normalization & Autocorrect
export function normalizeUrl(rawUrl) {
  if (!rawUrl) return null;
  let target = rawUrl.trim();

  if (/^https?:\/\//i.test(target)) {
    try {
      return new URL(target).href;
    } catch {
      return null;
    }
  }

  if (!target.includes('.') || target.includes(' ')) {
    return `https://www.google.com/search?q=${encodeURIComponent(target)}`;
  }

  try {
    const parsed = new URL(`https://${target}`);
    return parsed.href;
  } catch {
    return null;
  }
}

// Injected styling, link & form locking, and environment emulation
function getInjectedSnippet(os, resolvedUrl) {
  const isMobile = os === 'ios' || os === 'android';
  const isIOS = os === 'ios';

  return `
  <!-- Simulator Base & Environment Optimization -->
  <base href="${resolvedUrl}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=yes">
  <style id="os-simulator-core-styles">
    html, body {
      width: 100% !important;
      min-height: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      box-sizing: border-box !important;
    }
    ${
      isMobile
        ? `
    ::-webkit-scrollbar {
      width: 5px !important;
      height: 5px !important;
    }
    ::-webkit-scrollbar-button {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
    }
    ::-webkit-scrollbar-track {
      background: transparent !important;
    }
    ::-webkit-scrollbar-thumb {
      background: rgba(120, 120, 128, 0.4) !important;
      border-radius: 9999px !important;
    }
    ::-webkit-scrollbar-thumb:hover {
      background: rgba(120, 120, 128, 0.7) !important;
    }
    html, body {
      -webkit-text-size-adjust: 100% !important;
      -webkit-overflow-scrolling: touch !important;
      overscroll-behavior-y: contain;
    }
    * {
      -webkit-tap-highlight-color: ${isIOS ? 'rgba(0, 0, 0, 0.1)' : 'rgba(0, 0, 0, 0.05)'} !important;
    }
    `
        : ''
    }
  </style>

  <!-- Navigation Interceptor: Keeps Links, Forms (GET/POST), window.open, fetch, XHR inside proxy -->
  <script id="os-simulator-navigation-interceptor">
    (function() {
      try {
        window.top = window.self;
        window.parent = window.self;
      } catch (e) {}

      var currentResolvedOrigin = "${resolvedUrl}";
      function toProxyUrl(rawUrl) {
        if (!rawUrl) return rawUrl;
        if (typeof rawUrl !== 'string') {
          if (rawUrl instanceof URL) rawUrl = rawUrl.href;
          else if (rawUrl.url) rawUrl = rawUrl.url;
          else rawUrl = String(rawUrl);
        }
        if (rawUrl.startsWith('/api/proxy')) return rawUrl;
        try {
          var fullUrl = new URL(rawUrl, currentResolvedOrigin).href;
          return '/api/proxy?url=' + encodeURIComponent(fullUrl) + '&os=${os}';
        } catch (e) {
          return rawUrl;
        }
      }

      // 1. Intercept Link Clicks
      document.addEventListener('click', function(e) {
        var anchor = e.target.closest('a');
        if (!anchor) return;

        var href = anchor.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

        anchor.target = '_self';

        try {
          var targetFullUrl = new URL(href, "${resolvedUrl}").href;
          e.preventDefault();
          e.stopPropagation();
          window.location.href = '/api/proxy?url=' + encodeURIComponent(targetFullUrl) + '&os=${os}';
        } catch (err) {}
      }, true);

      // 2. Intercept Form Submissions (GET & POST)
      document.addEventListener('submit', function(e) {
        var form = e.target;
        if (!form) return;

        var action = form.getAttribute('action') || '';
        var method = (form.getAttribute('method') || 'GET').toUpperCase();

        try {
          var fullActionUrl = new URL(action, "${resolvedUrl}").href;

          if (method === 'GET') {
            var formData = new FormData(form);
            var params = new URLSearchParams();
            formData.forEach(function(value, key) {
              params.append(key, value);
            });
            var queryString = params.toString();
            var parsed = new URL(fullActionUrl);
            var finalUrl = parsed.origin + parsed.pathname + (queryString ? '?' + queryString : '');

            e.preventDefault();
            e.stopPropagation();
            window.location.href = '/api/proxy?url=' + encodeURIComponent(finalUrl) + '&os=${os}';
          } else {
            // Rewrite form action to post directly to our proxy endpoint
            form.action = '/api/proxy?url=' + encodeURIComponent(fullActionUrl) + '&os=${os}';
          }
        } catch (err) {}
      }, true);

      // 3. Intercept window.open (popups and target="_blank")
      try {
        var originalWindowOpen = window.open;
        window.open = function(url, target, features) {
          if (url) {
            var proxyUrl = toProxyUrl(url);
            window.location.href = proxyUrl;
            return window;
          }
          return originalWindowOpen ? originalWindowOpen.call(window, url, target, features) : null;
        };
      } catch (e) {}

      // 4. Intercept fetch() API
      try {
        var originalFetch = window.fetch;
        window.fetch = function(input, init) {
          var proxiedInput = input;
          if (typeof input === 'string') {
            proxiedInput = toProxyUrl(input);
          } else if (input instanceof Request) {
            var newUrl = toProxyUrl(input.url);
            proxiedInput = new Request(newUrl, input);
          } else if (input && input.url) {
            proxiedInput = toProxyUrl(input.url);
          }
          return originalFetch.call(this, proxiedInput, init);
        };
      } catch (e) {}

      // 5. Intercept XMLHttpRequest (AJAX)
      try {
        var originalXHROpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function(method, url, async, user, password) {
          var proxiedUrl = toProxyUrl(url);
          return originalXHROpen.call(this, method, proxiedUrl, async !== false, user, password);
        };
      } catch (e) {}

      // 6. Hook into History API (SPA navigation)
      try {
        var originalPushState = history.pushState;
        var originalReplaceState = history.replaceState;
        history.pushState = function(state, unused, url) {
          if (url) {
            try {
              currentResolvedOrigin = new URL(url, currentResolvedOrigin).href;
            } catch (e) {}
          }
          return originalPushState.apply(this, arguments);
        };
        history.replaceState = function(state, unused, url) {
          if (url) {
            try {
              currentResolvedOrigin = new URL(url, currentResolvedOrigin).href;
            } catch (e) {}
          }
          return originalReplaceState.apply(this, arguments);
        };
      } catch (e) {}

      ${
        isMobile
          ? `
      // Mobile touch & platform emulation
      try {
        window.ontouchstart = window.ontouchstart || function() {};
        if (!('maxTouchPoints' in navigator)) {
          Object.defineProperty(navigator, 'maxTouchPoints', { get: function() { return 5; } });
        }
        var fakePlatform = "${isIOS ? 'iPhone' : 'Linux armv8l'}";
        Object.defineProperty(navigator, 'platform', { get: function() { return fakePlatform; } });
      } catch (e) {}
      `
          : ''
      }
    })();
  </script>
  `;
}

// Main proxy handler
export async function handleProxyRequest(req, res) {
  const targetUrl = normalizeUrl(req.query.url);
  const os = req.query.os || 'macos';

  if (!targetUrl) {
    return res.status(400).send('Invalid or missing URL parameter.');
  }

  const userAgent = USER_AGENTS[os] || USER_AGENTS.macos;

  const headers = {
    'User-Agent': userAgent,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Upgrade-Insecure-Requests': '1',
  };

  if (os === 'win11') {
    headers['sec-ch-ua'] = '"Microsoft Edge";v="131", "Chromium";v="131", "Not_A Brand";v="24"';
    headers['sec-ch-ua-mobile'] = '?0';
    headers['sec-ch-ua-platform'] = '"Windows"';
  } else if (os === 'ios') {
    headers['sec-ch-ua'] = '"Safari";v="17", "AppleWebKit";v="605"';
    headers['sec-ch-ua-mobile'] = '?1';
    headers['sec-ch-ua-platform'] = '"iOS"';
  } else if (os === 'android') {
    headers['sec-ch-ua'] = '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"';
    headers['sec-ch-ua-mobile'] = '?1';
    headers['sec-ch-ua-platform'] = '"Android"';
  }

  if (req.headers.cookie) {
    headers['Cookie'] = req.headers.cookie;
  }

  // Forward content-type for POST/PUT data payloads
  if (req.headers['content-type']) {
    headers['Content-Type'] = req.headers['content-type'];
  }

  try {
    const isPayloadMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    let requestData = undefined;

    if (isPayloadMethod && req.body) {
      if (Buffer.isBuffer(req.body)) {
        requestData = req.body;
      } else if (typeof req.body === 'object' && Object.keys(req.body).length > 0) {
        if (req.headers['content-type']?.includes('application/x-www-form-urlencoded')) {
          requestData = new URLSearchParams(req.body).toString();
        } else {
          requestData = JSON.stringify(req.body);
        }
      }
    }

    const response = await axios({
      method: req.method,
      url: targetUrl,
      headers,
      data: requestData,
      httpAgent,
      httpsAgent,
      insecureHTTPParser: true,
      responseType: 'arraybuffer',
      validateStatus: () => true,
      maxRedirects: 8,
      timeout: 25000,
    });

    const contentType = response.headers['content-type'] || 'text/html';
    const finalUrl = response.request?.res?.responseUrl || targetUrl;

    // Strip frame-blocking and conflicting transfer headers
    Object.keys(response.headers).forEach((header) => {
      const lower = header.toLowerCase();
      if (
        lower === 'x-frame-options' ||
        lower === 'content-security-policy' ||
        lower === 'content-security-policy-report-only' ||
        lower === 'frame-options' ||
        lower === 'transfer-encoding'
      ) {
        return;
      }
      res.setHeader(header, response.headers[header]);
    });

    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (response.headers['set-cookie']) {
      res.setHeader('Set-Cookie', response.headers['set-cookie']);
    }

    if (contentType.includes('text/html')) {
      let html = response.data.toString('utf-8');
      const injection = getInjectedSnippet(os, finalUrl);

      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, `$&${injection}`);
      } else {
        html = `${injection}${html}`;
      }

      return res.status(response.status).send(html);
    }

    return res.status(response.status).send(response.data);
  } catch (error) {
    console.error(`[Proxy Error] Failed to fetch ${targetUrl}:`, error.message);
    return res.status(502).send(`
      <!DOCTYPE html>
      <html>
        <head><title>Connection Error</title></head>
        <body style="font-family: sans-serif; padding: 24px; color: #333; background: #fafafa;">
          <h2 style="color: #e11d48;">Could not connect to website</h2>
          <p>Target: <code>${targetUrl}</code></p>
          <p style="color: #666; font-size: 14px;">Reason: ${error.message}</p>
        </body>
      </html>
    `);
  }
}

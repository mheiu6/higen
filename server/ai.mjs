const ISSUE_LABELS = {
  'no-viewport': 'Missing viewport meta tag',
  'horizontal-overflow': 'Horizontal overflow',
  'overflow-elements': 'Elements overflowing viewport',
  'small-text': 'Text smaller than 12px',
  'small-tap-target': 'Tap targets smaller than 24px',
};

function detectVietnamese(text) {
  if (!text) return true;
  return /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]|\b(lỗi|sửa|tại sao|như thế nào|giải thích|thiết bị|trên|điện thoại|chữ|nút|khung|tràn|không|được|màn hình|cách|giúp|với|nào)\b/i.test(
    text,
  );
}

function summarizeResultsText(results = [], url = '') {
  if (!Array.isArray(results) || results.length === 0) {
    return 'No scan results available yet.';
  }
  const lines = [];
  if (url) lines.push(`Target URL: ${url}`);
  for (const r of results) {
    const dev = r.device || {};
    const header = `- ${dev.name || 'Device'} (${dev.width || '?'}x${dev.height || '?'}, ${dev.type || 'unknown'})`;
    if (r.error) {
      lines.push(`${header}: scan error -> ${r.error}`);
      continue;
    }
    const issues = Array.isArray(r.issues) ? r.issues : [];
    if (issues.length === 0) {
      lines.push(`${header}: 0 issues`);
      continue;
    }
    lines.push(`${header}: ${issues.length} issue(s)`);
    for (const issue of issues) {
      lines.push(`  * [${issue.severity}] ${issue.type}: ${issue.message}`);
    }
  }
  return lines.join('\n');
}

function explainIssueRule(issue, deviceLabel, vi) {
  const type = issue.type;
  const msg = issue.message || '';

  if (type === 'no-viewport') {
    return vi
      ? [
          `**${deviceLabel} — Thiếu thẻ \`<meta name="viewport">\`**`,
          `Trình duyệt di động mặc định render trang ở chiều rộng ~980px rồi thu nhỏ lại, khiến chữ rất nhỏ và layout mobile (\`@media\`) không kích hoạt đúng.`,
          `Cách sửa: thêm vào trong \`<head>\`:`,
          '```html\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n```',
        ].join('\n\n')
      : [
          `**${deviceLabel} — Missing \`<meta name="viewport">\`**`,
          `Mobile browsers fall back to a ~980px virtual viewport and zoom out, breaking responsive breakpoints and shrinking text.`,
          `Fix inside \`<head>\`:`,
          '```html\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n```',
        ].join('\n\n');
  }

  if (type === 'horizontal-overflow') {
    return vi
      ? [
          `**${deviceLabel} — Tràn màn hình ngang** (${msg})`,
          `Có phần tử rộng hơn viewport của thiết bị nên trang bị cuộn ngang ngoài ý muốn.`,
          `Nguyên nhân thường gặp: width cố định (px), \`100vw\` khi có scrollbar, ảnh/video thiếu \`max-width: 100%\`, hoặc flex/grid child thiếu \`min-width: 0\`.`,
          '```css\nimg, video, svg, canvas {\n  max-width: 100%;\n}\n/* Với flex/grid item bị đẩy tràn ngang */\n.flex-child, .grid-child {\n  min-width: 0;\n}\n```',
        ].join('\n\n')
      : [
          `**${deviceLabel} — Horizontal overflow** (${msg})`,
          `Content exceeds the device viewport width, causing unwanted horizontal scrolling.`,
          `Common culprits: fixed pixel widths, uncontained \`100vw\`, media missing \`max-width: 100%\`, or flex/grid children missing \`min-width: 0\`.`,
          '```css\nimg, video, svg, canvas {\n  max-width: 100%;\n}\n.flex-child, .grid-child {\n  min-width: 0;\n}\n```',
        ].join('\n\n');
  }

  if (type === 'overflow-elements') {
    const elementsPart = msg.replace(/^Elements sticking out of the screen:\s*/i, '');
    return vi
      ? [
          `**${deviceLabel} — Phần tử nhô ra ngoài màn hình**: \`${elementsPart}\``,
          `Các selector trên có cạnh phải vượt quá \`window.innerWidth\`. Hãy kiểm tra \`width\`, \`white-space: nowrap\`, \`margin/padding\` hoặc \`position: absolute\` trên các phần tử này.`,
          '```css\n/* Kiểm tra nhanh hoặc bọc an toàn cho container */\n.container {\n  max-width: 100%;\n  overflow-x: clip;\n}\n```',
        ].join('\n\n')
      : [
          `**${deviceLabel} — Overflowing elements**: \`${elementsPart}\``,
          `These elements extend past \`window.innerWidth\`. Check fixed \`width\`, \`white-space: nowrap\`, negative margins, or wide absolute elements on those selectors.`,
          '```css\n.container {\n  max-width: 100%;\n  overflow-x: clip;\n}\n```',
        ].join('\n\n');
  }

  if (type === 'small-text') {
    return vi
      ? [
          `**${deviceLabel} — Chữ quá nhỏ (< 12px)** (${msg})`,
          `Chữ dưới 12px khó đọc trên màn hình điện thoại và trên iOS Safari có thể bị tự động phóng to không đồng đều.`,
          `Cách sửa: dùng kích thước tối thiểu 14px–16px cho nội dung chính (hoặc ít nhất 12px cho nhãn phụ) với \`clamp()\`:`,
          '```css\nbody {\n  font-size: clamp(14px, 1vw + 12px, 16px);\n}\n.caption {\n  font-size: 12px;\n}\n```',
        ].join('\n\n')
      : [
          `**${deviceLabel} — Text too small (< 12px)** (${msg})`,
          `Text below 12px hurts mobile legibility and can trigger inconsistent font inflation on mobile browsers.`,
          `Fix by keeping body copy at 14–16px and labels at >= 12px:`,
          '```css\nbody {\n  font-size: clamp(14px, 1vw + 12px, 16px);\n}\n.caption {\n  font-size: 12px;\n}\n```',
        ].join('\n\n');
  }

  if (type === 'small-tap-target') {
    return vi
      ? [
          `**${deviceLabel} — Vùng chạm quá nhỏ (< 24px)** (${msg})`,
          `Nút hoặc link nhỏ hơn 24×24px dễ bấm nhầm trên màn hình cảm ứng (chuẩn khuyến nghị tối thiểu 44×44px).`,
          `Cách sửa: tăng \`padding\` hoặc đặt \`min-width\` / \`min-height\` cho nút tương tác:`,
          '```css\nbutton, a.btn, [role="button"] {\n  min-width: 44px;\n  min-height: 44px;\n  padding: 8px 12px;\n}\n```',
        ].join('\n\n')
      : [
          `**${deviceLabel} — Small tap targets (< 24px)** (${msg})`,
          `Interactive controls smaller than 24×24px are hard to tap accurately on touchscreens (44×44px is the recommended target).`,
          `Fix by adding padding or minimum hit-area dimensions:`,
          '```css\nbutton, a.btn, [role="button"] {\n  min-width: 44px;\n  min-height: 44px;\n  padding: 8px 12px;\n}\n```',
        ].join('\n\n');
  }

  return vi
    ? `**${deviceLabel} — ${ISSUE_LABELS[type] || type}**: ${msg}`
    : `**${deviceLabel} — ${ISSUE_LABELS[type] || type}**: ${msg}`;
}

export function buildLocalAiReply({ mode, results = [], url = '', messages = [], focusIssue = null }) {
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const vi = detectVietnamese(lastUserMsg || (mode === 'explain' ? 'giải thích' : ''));

  if (focusIssue) {
    const label = `${focusIssue.deviceName || 'Device'} (${focusIssue.width || '?'}×${focusIssue.height || '?'})`;
    return explainIssueRule(focusIssue, label, vi);
  }

  const flatIssues = [];
  const scanErrors = [];
  for (const r of results) {
    const dev = r.device || {};
    const label = `${dev.name || 'Device'} (${dev.width || '?'}×${dev.height || '?'})`;
    if (r.error) {
      scanErrors.push({ label, error: r.error });
      continue;
    }
    for (const issue of r.issues || []) {
      flatIssues.push({ ...issue, deviceName: dev.name, width: dev.width, height: dev.height, label });
    }
  }

  if (flatIssues.length === 0 && scanErrors.length === 0) {
    if (mode === 'explain') {
      return vi
        ? `Tất cả ${results.length} thiết bị đều không phát hiện lỗi responsive cơ bản nào${url ? ` trên \`${url}\`` : ''}. Bạn vẫn có thể hỏi thêm về layout, breakpoint hoặc kiểm tra thủ công bằng cách cuộn và xoay màn hình.`
        : `All ${results.length} checked device(s) passed without responsive issues${url ? ` on \`${url}\`` : ''}. Feel free to ask about breakpoints, layout polish, or mobile UX.`;
    }
  }

  const q = lastUserMsg.toLowerCase();

  // Targeted chat filtering by topic or device
  if (mode === 'chat' && q) {
    const matchedByDevice = flatIssues.filter(
      (it) => it.deviceName && q.includes(it.deviceName.toLowerCase()),
    );
    const topicMatchers = [
      { test: /viewport|meta/, types: ['no-viewport'] },
      { test: /overflow|tràn|cuộn ngang|sideways|scroll|width/, types: ['horizontal-overflow', 'overflow-elements'] },
      { test: /text|font|chữ|nhỏ|small/, types: ['small-text'] },
      { test: /tap|button|link|nút|bấm|chạm|target/, types: ['small-tap-target'] },
    ];
    const matchedTypes = topicMatchers.filter((m) => m.test.test(q)).flatMap((m) => m.types);

    if (matchedTypes.length > 0) {
      const pool = matchedByDevice.length ? matchedByDevice : flatIssues;
      const picked = pool.filter((it) => matchedTypes.includes(it.type));
      if (picked.length > 0) {
        const seenTypes = new Set();
        const unique = picked.filter((it) => {
          const key = `${it.type}:${it.label}`;
          if (seenTypes.has(key)) return false;
          seenTypes.add(key);
          return true;
        });
        return unique.slice(0, 3).map((it) => explainIssueRule(it, it.label, vi)).join('\n\n---\n\n');
      }
      return vi
        ? `Không phát hiện lỗi thuộc nhóm bạn hỏi trong lần quét hiện tại. Nếu bạn nghi ngờ lỗi giao diện khác, hãy mô tả thêm element hoặc thiết bị đang gặp vấn đề.`
        : `No issues of that category were detected in the current scan. Describe the element or device you're inspecting if you'd like targeted CSS advice.`;
    }

    if (matchedByDevice.length > 0) {
      return matchedByDevice.slice(0, 3).map((it) => explainIssueRule(it, it.label, vi)).join('\n\n---\n\n');
    }

    if (/priority|ưu tiên|trước|first|nên sửa/i.test(q)) {
      const errs = flatIssues.filter((i) => i.severity === 'error');
      const warns = flatIssues.filter((i) => i.severity !== 'error');
      return vi
        ? [
            `**Thứ tự ưu tiên sửa lỗi (${errs.length} error, ${warns.length} warning):**`,
            `1. **Sửa Error trước**: \`no-viewport\` và \`horizontal-overflow\` ảnh hưởng trực tiếp đến toàn bộ bố cục và trải nghiệm cuộn trang.`,
            `2. **Xử lý \`overflow-elements\`**: xác định phần tử cụ thể gây tràn ngang và thêm \`max-width: 100%\` / \`min-width: 0\`.`,
            `3. **Tinh chỉnh Warning trên mobile**: tăng \`font-size >= 12px\` và mở rộng vùng bấm \`min-height/min-width >= 44px\`.`,
          ].join('\n\n')
        : [
            `**Recommended fix priority (${errs.length} error, ${warns.length} warning):**`,
            `1. **Errors first**: fix \`no-viewport\` and \`horizontal-overflow\` since they affect the entire page layout.`,
            `2. **Resolve \`overflow-elements\`**: constrain the reported selectors with \`max-width: 100%\` or \`min-width: 0\`.`,
            `3. **Polish mobile warnings**: raise small text above \`12px\` and enlarge tap targets toward \`44×44px\`.`,
          ].join('\n\n');
    }
  }

  // Default overview explanation of current issues (by unique issue type)
  if (scanErrors.length > 0 && flatIssues.length === 0) {
    return vi
      ? `Chưa thể quét được trang trên: ${scanErrors.map((e) => `${e.label} (${e.error})`).join(', ')}. Hãy bấm **Load All** để mở trang trước rồi chạy **Check issues** lại.`
      : `Could not scan: ${scanErrors.map((e) => `${e.label} (${e.error})`).join(', ')}. Load a page with **Load All** first, then re-run **Check issues**.`;
  }

  const byType = new Map();
  for (const item of flatIssues) {
    if (!byType.has(item.type)) byType.set(item.type, []);
    byType.get(item.type).push(item);
  }

  const errs = flatIssues.filter((i) => i.severity === 'error').length;
  const warns = flatIssues.length - errs;
  const intro = vi
    ? `Phát hiện **${errs} lỗi** và **${warns} cảnh báo** trên ${results.length} thiết bị${url ? ` (\`${url}\`)` : ''}. Tóm tắt nguyên nhân & cách sửa nhanh:`
    : `Found **${errs} error(s)** and **${warns} warning(s)** across ${results.length} device(s)${url ? ` (\`${url}\`)` : ''}. Here is what is happening and how to fix it:`;

  const blocks = [intro];
  for (const [, items] of byType.entries()) {
    const first = items[0];
    const devicesList = [...new Set(items.map((x) => x.deviceName).filter(Boolean))].join(', ');
    blocks.push(explainIssueRule(first, devicesList || first.label, vi));
  }

  return blocks.join('\n\n---\n\n');
}

function buildSystemPrompt({ url, results, focusIssue }) {
  const summary = summarizeResultsText(results, url);
  const focusNote = focusIssue
    ? `\nThe user specifically asked about this issue:\n- Device: ${focusIssue.deviceName} (${focusIssue.width}x${focusIssue.height})\n- [${focusIssue.severity}] ${focusIssue.type}: ${focusIssue.message}`
    : '';
  return [
    'You are a concise, practical frontend & responsive CSS debugging assistant built into Higen (a multi-device browser previewer).',
    'Reply in the same language as the user (Vietnamese if the user writes in Vietnamese or asks for explanation without English text; otherwise match their language).',
    'Explain why the issue happens on the affected device viewports and give short, actionable HTML/CSS fixes referencing the exact selectors or pixel values from the scan when available.',
    '',
    'Current responsive scan context:',
    summary,
    focusNote,
  ].join('\n');
}

async function callGemini({ apiKey, model, systemPrompt, messages }) {
  const chosenModel = model || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '') }],
  }));
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 900 },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini API returned ${res.status}`);
  }
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini returned an empty response');
  return { reply: text, provider: 'gemini', model: chosenModel };
}

async function callOpenAI({ apiKey, model, baseUrl, systemPrompt, messages }) {
  const root = String(baseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const chosenModel = model || 'gpt-4o-mini';
  const res = await fetch(`${root}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: chosenModel,
      temperature: 0.3,
      max_tokens: 900,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || ''),
        })),
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API returned ${res.status}`);
  }
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('OpenAI returned an empty response');
  return { reply: text, provider: 'openai', model: chosenModel };
}

export async function runAiAssist(payload = {}) {
  const mode = payload.mode === 'chat' ? 'chat' : 'explain';
  const results = Array.isArray(payload.results) ? payload.results : [];
  const url = typeof payload.url === 'string' ? payload.url : '';
  const focusIssue = payload.focusIssue && typeof payload.focusIssue === 'object' ? payload.focusIssue : null;
  const rawMessages = Array.isArray(payload.messages) ? payload.messages : [];
  const config = payload.config && typeof payload.config === 'object' ? payload.config : {};

  const messages =
    rawMessages.length > 0
      ? rawMessages.slice(-12)
      : [
          {
            role: 'user',
            content: focusIssue
              ? `Giải thích ngắn gọn lỗi "${focusIssue.type}" trên ${focusIssue.deviceName} (${focusIssue.width}×${focusIssue.height}) và cách sửa CSS.`
              : 'Giải thích ngắn gọn các lỗi responsive vừa quét được và gợi ý cách sửa CSS.',
          },
        ];

  const requestedProvider = config.provider || 'auto';
  const userKey = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
  const systemPrompt = buildSystemPrompt({ url, results, focusIssue });

  if (requestedProvider !== 'local') {
    let target = requestedProvider;
    let resolvedKey = userKey;

    if (target === 'auto') {
      if (userKey) {
        target = userKey.startsWith('AIza') && !config.baseUrl ? 'gemini' : 'openai';
      } else if (process.env.GEMINI_API_KEY) {
        target = 'gemini';
        resolvedKey = process.env.GEMINI_API_KEY;
      } else if (process.env.OPENAI_API_KEY) {
        target = 'openai';
        resolvedKey = process.env.OPENAI_API_KEY;
      } else {
        target = 'local';
      }
    } else if (target === 'gemini') {
      resolvedKey = userKey || process.env.GEMINI_API_KEY || '';
      if (!resolvedKey) throw new Error('Missing Gemini API key');
    } else if (target === 'openai') {
      resolvedKey = userKey || process.env.OPENAI_API_KEY || '';
      if (!resolvedKey) throw new Error('Missing OpenAI API key');
    }

    if (target === 'gemini') {
      return callGemini({ apiKey: resolvedKey, model: config.model, systemPrompt, messages });
    }
    if (target === 'openai') {
      return callOpenAI({
        apiKey: resolvedKey,
        model: config.model,
        baseUrl: config.baseUrl,
        systemPrompt,
        messages,
      });
    }
  }

  return {
    reply: buildLocalAiReply({ mode, results, url, messages, focusIssue }),
    provider: 'local',
    model: 'higen-local',
  };
}

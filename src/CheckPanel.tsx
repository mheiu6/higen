import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { DevicePreset } from './devices';
import './checkpanel.css';

export interface CheckIssue {
  type: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface CheckResult {
  device: DevicePreset;
  issues: CheckIssue[];
  error?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
}

type AiProvider = 'auto' | 'local' | 'gemini' | 'openai';

interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
}

const AI_CONFIG_KEY = 'higen-ai-config';

const LABEL: Record<string, string> = {
  'no-viewport': 'Missing viewport tag',
  'horizontal-overflow': 'Horizontal overflow',
  'overflow-elements': 'Elements outside the screen',
  'small-text': 'Text too small',
  'small-tap-target': 'Tap targets too small',
};

const QUICK_PROMPTS = [
  'Giải thích tất cả lỗi',
  'Gợi ý CSS sửa nhanh',
  'Ưu tiên sửa lỗi nào trước?',
];

interface Props {
  loading: boolean;
  results: CheckResult[] | null;
  targetUrl?: string;
  onRerun: () => void;
  onClose: () => void;
}

function loadAiConfig(): AiConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(AI_CONFIG_KEY) || '{}');
    const provider: AiProvider =
      raw.provider === 'local' || raw.provider === 'gemini' || raw.provider === 'openai' ? raw.provider : 'auto';
    return {
      provider,
      apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : '',
      model: typeof raw.model === 'string' ? raw.model : '',
    };
  } catch {
    return { provider: 'auto', apiKey: '', model: '' };
  }
}

function renderInline(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const segments = content.split(/(```[\s\S]*?```)/g);
  return (
    <div className="ck-msg-body">
      {segments.map((seg, i) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre key={i} className="ck-code">
              <code>{inner.trim()}</code>
            </pre>
          );
        }
        const blocks = seg
          .split(/\n{2,}/)
          .map((b) => b.trim())
          .filter(Boolean);
        return blocks.map((block, j) => {
          if (block === '---') return <hr key={`${i}-${j}`} className="ck-divider" />;
          return (
            <p key={`${i}-${j}`}>
              {block.split('\n').map((line, k, arr) => (
                <Fragment key={k}>
                  {renderInline(line)}
                  {k < arr.length - 1 && <br />}
                </Fragment>
              ))}
            </p>
          );
        });
      })}
    </div>
  );
}

export function CheckPanel({ loading, results, targetUrl, onRerun, onClose }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [activeProvider, setActiveProvider] = useState<string>('local');
  const [configOpen, setConfigOpen] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiConfig>(loadAiConfig);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastAutoExplainedRef = useRef<CheckResult[] | null>(null);
  const msgCounter = useRef(0);

  const nextId = () => {
    msgCounter.current += 1;
    return `msg-${msgCounter.current}`;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    try {
      localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(aiConfig));
    } catch {}
  }, [aiConfig]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, aiLoading]);

  const requestAi = useCallback(
    async (opts: {
      mode: 'explain' | 'chat';
      promptText?: string;
      focusIssue?: {
        deviceName: string;
        width: number;
        height: number;
        type: string;
        severity: 'error' | 'warning';
        message: string;
      };
      appendUserBubble?: boolean;
      history?: ChatMessage[];
    }) => {
      const userPrompt = opts.promptText?.trim();
      const baseHistory = opts.history ?? messages;
      const nextHistory: ChatMessage[] =
        opts.appendUserBubble && userPrompt
          ? [...baseHistory, { id: nextId(), role: 'user', content: userPrompt }]
          : baseHistory;

      if (opts.appendUserBubble && userPrompt) {
        setMessages(nextHistory);
      }

      setAiLoading(true);
      try {
        const apiMessages =
          opts.mode === 'chat' || opts.appendUserBubble
            ? nextHistory
                .filter((m) => !m.isError)
                .map((m) => ({ role: m.role, content: m.content }))
            : [];

        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: opts.mode,
            url: targetUrl || '',
            results: (results ?? []).map((r) => ({
              device: {
                id: r.device.id,
                name: r.device.name,
                width: r.device.width,
                height: r.device.height,
                type: r.device.type,
              },
              issues: r.issues,
              error: r.error,
            })),
            focusIssue: opts.focusIssue ?? null,
            messages: apiMessages,
            config: {
              provider: aiConfig.provider,
              apiKey: aiConfig.apiKey.trim() || undefined,
              model: aiConfig.model.trim() || undefined,
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.reply) {
          throw new Error(data.error || `AI request failed (${res.status})`);
        }
        if (typeof data.provider === 'string') {
          setActiveProvider(data.provider);
        }
        setMessages((prev) => [
          ...prev,
          { id: nextId(), role: 'assistant', content: String(data.reply) },
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            role: 'assistant',
            content: `Không thể gọi AI: ${msg}`,
            isError: true,
          },
        ]);
      } finally {
        setAiLoading(false);
      }
    },
    [aiConfig, messages, results, targetUrl],
  );

  // Automatically generate a concise AI explanation whenever a new scan finishes.
  useEffect(() => {
    if (loading || !results || results === lastAutoExplainedRef.current) return;
    lastAutoExplainedRef.current = results;
    setMessages([]);
    void requestAi({ mode: 'explain', history: [] });
  }, [loading, results, requestAi]);

  const handleExplainIssue = (device: DevicePreset, issue: CheckIssue) => {
    if (aiLoading) return;
    const label = LABEL[issue.type] ?? issue.type;
    void requestAi({
      mode: 'explain',
      promptText: `Giải thích lỗi "${label}" trên ${device.name} (${device.width}×${device.height})`,
      focusIssue: {
        deviceName: device.name,
        width: device.width,
        height: device.height,
        type: issue.type,
        severity: issue.severity,
        message: issue.message,
      },
      appendUserBubble: true,
    });
  };

  const handleSendChat = (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault();
    const text = (overridePrompt ?? chatInput).trim();
    if (!text || aiLoading) return;
    if (!overridePrompt) setChatInput('');
    void requestAi({
      mode: 'chat',
      promptText: text,
      appendUserBubble: true,
    });
  };

  const all = (results ?? []).flatMap((r) => r.issues);
  const errors = all.filter((i) => i.severity === 'error').length;
  const warnings = all.length - errors;

  const providerBadge =
    activeProvider === 'gemini' ? 'Gemini' : activeProvider === 'openai' ? 'OpenAI' : 'Local AI';

  return (
    <aside className="ck-panel" role="dialog" aria-label="Responsive issues & AI assistant">
      <header className="ck-header">
        <div className="ck-title-wrap">
          <div className="ck-title-row">
            <h2>Responsive check</h2>
            <span className="ck-ai-badge" title="Active AI engine">
              ✦ {providerBadge}
            </span>
          </div>
          {results && !loading && (
            <p className="ck-summary">
              {errors} errors, {warnings} warnings across {results.length} devices
            </p>
          )}
        </div>
        <div className="ck-actions">
          <button type="button" onClick={onRerun} disabled={loading}>
            {loading ? 'Checking…' : 'Run again'}
          </button>
          <button
            type="button"
            className={configOpen ? 'active' : ''}
            onClick={() => setConfigOpen((v) => !v)}
            title="AI provider settings"
          >
            ⚙ AI
          </button>
          <button type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
      </header>

      {configOpen && (
        <div className="ck-ai-config">
          <div className="ck-config-row">
            <label htmlFor="ck-ai-provider">Engine</label>
            <select
              id="ck-ai-provider"
              value={aiConfig.provider}
              onChange={(e) => setAiConfig((c) => ({ ...c, provider: e.target.value as AiProvider }))}
            >
              <option value="auto">Auto (Env / Key / Local)</option>
              <option value="local">Local AI (Offline)</option>
              <option value="gemini">Gemini</option>
              <option value="openai">OpenAI-compatible</option>
            </select>
          </div>
          {aiConfig.provider !== 'local' && (
            <>
              <div className="ck-config-row">
                <label htmlFor="ck-ai-key">API key</label>
                <input
                  id="ck-ai-key"
                  type="password"
                  value={aiConfig.apiKey}
                  onChange={(e) => setAiConfig((c) => ({ ...c, apiKey: e.target.value }))}
                  placeholder="Optional (leave empty for Local AI)"
                />
              </div>
              <div className="ck-config-row">
                <label htmlFor="ck-ai-model">Model</label>
                <input
                  id="ck-ai-model"
                  type="text"
                  value={aiConfig.model}
                  onChange={(e) => setAiConfig((c) => ({ ...c, model: e.target.value }))}
                  placeholder={aiConfig.provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash'}
                />
              </div>
            </>
          )}
        </div>
      )}

      <div className="ck-body">
        <div className="ck-issues">
          {loading && <p className="ck-note">Scanning every open device…</p>}

          {!loading &&
            results?.map((r) => (
              <section key={r.device.id}>
                <h3>
                  <span>{r.device.name}</span>
                  <span className="ck-dim">
                    {r.device.width}×{r.device.height}
                  </span>
                </h3>
                {r.error && <p className="ck-fail">Could not check: {r.error}</p>}
                {!r.error && r.issues.length === 0 && (
                  <p className="ck-ok">No issues found on this device.</p>
                )}
                <ul>
                  {r.issues.map((issue, i) => (
                    <li key={`${issue.type}-${i}`} className={issue.severity}>
                      <div className="ck-issue-top">
                        <b>
                          {issue.severity === 'error' ? 'Error' : 'Warning'}: {LABEL[issue.type] ?? issue.type}
                        </b>
                        <button
                          type="button"
                          className="ck-explain-btn"
                          onClick={() => handleExplainIssue(r.device, issue)}
                          disabled={aiLoading}
                          title="Ask AI to explain this issue"
                        >
                          ✦ Explain
                        </button>
                      </div>
                      <span>{issue.message}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>

        <div className="ck-chat">
          <div className="ck-chat-head">
            <span>✦ AI Assistant</span>
            <div className="ck-chat-head-actions">
              {results && !loading && (
                <button
                  type="button"
                  onClick={() => void requestAi({ mode: 'explain', promptText: 'Giải thích toàn bộ lỗi hiện tại', appendUserBubble: true })}
                  disabled={aiLoading}
                >
                  Explain all
                </button>
              )}
              {messages.length > 0 && (
                <button type="button" onClick={() => setMessages([])} disabled={aiLoading}>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="ck-chat-messages">
            {messages.length === 0 && !aiLoading && (
              <p className="ck-chat-empty">
                Nhấn <strong>✦ Explain</strong> trên từng lỗi hoặc đặt câu hỏi bên dưới để được giải thích và gợi ý CSS sửa lỗi.
              </p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`ck-msg ${m.role}${m.isError ? ' is-error' : ''}`}>
                <FormattedMessage content={m.content} />
              </div>
            ))}
            {aiLoading && (
              <div className="ck-msg assistant ck-msg-loading">
                <span className="ck-dots" aria-label="AI thinking">
                  <i />
                  <i />
                  <i />
                </span>
                Đang phân tích…
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="ck-chat-chips">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="ck-chip"
                onClick={() => handleSendChat(undefined, prompt)}
                disabled={aiLoading || loading}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form className="ck-chat-form" onSubmit={(e) => handleSendChat(e)}>
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Hỏi AI về lỗi responsive hoặc cách sửa CSS…"
              disabled={aiLoading}
            />
            <button type="submit" className="ck-send-btn" disabled={aiLoading || !chatInput.trim()}>
              Send
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

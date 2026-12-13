// Shared by the control server and the frontend address bar.
// "localhost:3000/foo" is host:port, not a "localhost:" scheme — only treat
// the prefix as a scheme when it is a real one, so bare host:port input still
// gets the default http:// prefix instead of being rejected.
export function normalizeUrl(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) throw new Error('URL is empty');
  let withScheme = trimmed;
  if (!/^https?:\/\//i.test(trimmed)) {
    const schemeLike = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    const portLike = schemeLike && /^\d/.test(trimmed.slice(schemeLike[1].length + 1));
    if (!schemeLike || portLike) withScheme = `http://${trimmed}`;
  }
  const u = new URL(withScheme);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  return u.toString();
}

/** Conservative, deterministic hints only. Never treat the results as trusted. */
export interface VerificationHints {
  code: { value: string; confidence: 'medium'; context: string } | null;
  link: { url: string; confidence: 'medium' } | null;
}

const indicator = /\b(?:verification|verify|authentication|authenticate|security|one[ -]time|otp|sign[ -]?in|log[ -]?in)\b/i;
const explicitCode = /\b(?:verification|authentication|security|one[ -]time|sign[ -]?in|log[ -]?in)\s+(?:code|pin|password)\b|\b(?:otp|passcode)\b/i;

export function extractVerification(subject: string, content: string): VerificationHints {
  // Bound work on attacker-controlled input and avoid harvesting arbitrary numbers.
  const text = `${subject.slice(0, 1000)}\n${content.slice(0, 100_000)}`;
  let code: VerificationHints['code'] = null;
  for (const line of text.split(/\r?\n/)) {
    if (!explicitCode.test(line)) continue;
    const match = line.match(/(?<![\w\d-])\d{4,8}(?![\w\d-])/);
    if (match) {
      code = { value: match[0], confidence: 'medium', context: line.trim().slice(0, 160) };
      break;
    }
  }
  let link: VerificationHints['link'] = null;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']{1,2048}/gi)) {
    const raw = match[0].replace(/[.,;!?)\]}]+$/, '');
    const context = text.slice(Math.max(0, match.index - 120), Math.min(text.length, match.index + raw.length + 120));
    if (!indicator.test(context)) continue;
    try {
      const url = new URL(raw);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
        link = { url: url.href, confidence: 'medium' };
        break;
      }
    } catch { /* Ignore malformed links. */ }
  }
  return { code, link };
}

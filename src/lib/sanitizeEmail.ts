import createDOMPurify from 'dompurify';

// No links, images, CSS or external resources are allowed in email previews.
// The sandboxed frame provides a second, independent isolation boundary.
export function sanitizeEmailHtml(html: string, browserWindow: Window = window): string {
  const purifier = createDOMPurify(browserWindow as unknown as Parameters<typeof createDOMPurify>[0]);
  return purifier.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'link', 'meta', 'base', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'video', 'audio', 'img'],
    FORBID_ATTR: ['style', 'href', 'src', 'srcset', 'background', 'action', 'formaction', 'target'],
    ALLOW_DATA_ATTR: false,
  });
}

export function isolatedEmailDocument(sanitized: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>body{color:#e8def5;background:transparent;font:15px/1.6 system-ui,sans-serif;overflow-wrap:anywhere}table{max-width:100%}pre{white-space:pre-wrap}</style></head><body>${sanitized}</body></html>`;
}

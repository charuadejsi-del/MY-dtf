// Only the existing business protocols may be passed to the OS shell.
function safeExternalUrl(value) {
  if (typeof value !== 'string' || /[\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol)) {
      if (!url.hostname || url.username || url.password) return null;
    } else if (!['tel:', 'mailto:'].includes(url.protocol) || !url.pathname) return null;
    return url.href;
  } catch (_) { return null; }
}
module.exports = { safeExternalUrl };

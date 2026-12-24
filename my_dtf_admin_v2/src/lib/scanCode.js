/** Normalise ce que tape la douchette : chiffres AZERTY sans Maj, chiffres arabes, séparateurs. */
const AZ = { '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0' };
export function normCode(s) {
  return String(s || '').split('').map(ch => {
    if (AZ[ch]) return AZ[ch];
    const c = ch.charCodeAt(0);
    if (c >= 0x660 && c <= 0x669) return String(c - 0x660);
    if (c >= 0x6f0 && c <= 0x6f9) return String(c - 0x6f0);
    return /\d/.test(ch) ? ch : '';
  }).join('');
}

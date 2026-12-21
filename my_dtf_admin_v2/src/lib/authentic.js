// AUTHENTIC — calculations are local quotation estimates, never accounting entries.
// Keep business data and financial ledger operations on the authorized server side.
export function canAccessMultiCompany(profile) {
  return profile?.active === true && profile?.role === 'admin';
}
function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}
function amount(value) {
  return Math.round(safeNumber(value) * 100) / 100;
}
export function estimateAuthenticQuote(input = {}) {
  const quantity = safeNumber(input.quantity);
  const printing = amount(safeNumber(input.meters) * safeNumber(input.pricePerMeter));
  const mounting = amount(quantity * safeNumber(input.mountingPerUnit));
  const pressing = amount(quantity * safeNumber(input.pressingPerUnit));
  const boxes = amount(quantity * safeNumber(input.boxPerUnit));
  const debiebPart = amount(printing + mounting + pressing + boxes);
  const salePrice = amount(input.salePrice);
  return {
    printing, mounting, pressing, boxes, debiebPart, salePrice,
    authenticGrossMargin: amount(Math.max(0, salePrice - debiebPart)),
    deficit: amount(Math.max(0, debiebPart - salePrice)),
  };
}
export function formatDzd(value) {
  return new Intl.NumberFormat('fr-DZ', {maximumFractionDigits:2}).format(value) + ' DA';
}

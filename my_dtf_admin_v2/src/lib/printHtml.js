// Print an HTML document from a hidden iframe. Works in the Windows app, where window.open is blocked.
import { phoneApp } from './voice.js';
export function printHtml(html) {
  if (typeof document === 'undefined') return false;
  const app = phoneApp(); if (app) { app.postMessage(JSON.stringify({ cmd: 'print', html })); return true; } // application debieb AI : impression Android
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  const go = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally { setTimeout(() => frame.remove(), 60000); } };
  if (doc.readyState === 'complete') setTimeout(go, 250); else frame.onload = () => setTimeout(go, 250);
  return true;
}

// Vérification locale du propriétaire de l'appareil (empreinte / visage / code via Windows Hello, Android…).
// Protège l'écran de l'admin ; le serveur vérifie de son côté que l'appelant est admin ou gérant.
const KEY = 'dg_bio_cred';
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function bioAvailable() {
  try { return !!window.PublicKeyCredential && window.isSecureContext && location.hostname && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch (_) { return false; }
}

/** true si l'utilisateur a confirmé (empreinte, ou confirmation simple quand l'appareil n'a pas de verrou biométrique). */
export async function verifyOwner(reason = 'تأكيد الهوية') {
  if (!(await bioAvailable())) return confirm(reason + '\n(هذا الجهاز لا يدعم البصمة — اضغط موافق للمتابعة)');
  let id = null; try { id = localStorage.getItem(KEY); } catch (_) {}
  try {
    if (!id) {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: rand(32), rp: { name: 'debieb Graphic', id: location.hostname },
        user: { id: rand(16), name: 'admin@' + location.hostname, displayName: 'debieb Graphic — المدير' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000,
      } });
      try { localStorage.setItem(KEY, b64(cred.rawId)); } catch (_) {}
      return true;
    }
    await navigator.credentials.get({ publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: unb64(id) }], userVerification: 'required', timeout: 60000 } });
    return true;
  } catch (e) {
    if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return false;
    try { localStorage.removeItem(KEY); } catch (_) {}
    return verifyOwner(reason);
  }
}

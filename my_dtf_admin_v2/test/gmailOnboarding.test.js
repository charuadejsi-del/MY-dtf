import test from 'node:test';
import assert from 'node:assert/strict';
import {onboardingMail} from '../../my_dtf/supabase/functions/dtf-gmail-preview/onboarding-mail.mjs';
test('bilingual invitation includes actual activation link and escaped recipient',()=>{
 const link='https://example.supabase.co/auth/v1/verify?token=sample&redirect_to=https%3A%2F%2Fdebiebgraphicpro.com';
 const m=onboardingMail('client@example.com',link);
 assert.ok(m.text.includes(link));assert.ok(m.html.includes('&amp;redirect_to='));assert.ok(m.html.includes('client@example.com'));assert.ok(m.html.includes('تفعيل حسابي وإنشاء كلمة المرور'));assert.ok(m.html.includes('Activer mon compte et créer mon mot de passe'));
});
test('existing client gets no activation link or new-password promise',()=>{
 const m=onboardingMail('client@example.com');assert.ok(m.text.includes('Votre mot de passe reste inchangé'));assert.ok(!m.html.includes('/auth/v1/verify'));assert.ok(!m.html.includes('Activer mon compte et créer mon mot de passe'));
});

test('premium email uses bilingual responsive tables and the same activation URL in both buttons',()=>{
 const link='https://example.supabase.co/auth/v1/verify?token=sample&redirect_to=https%3A%2F%2Fdebiebgraphicpro.com';
 const m=onboardingMail('client@example.com',link);
 assert.ok(m.html.includes('bgcolor="#101714"'));assert.ok(m.html.includes('bgcolor="#168044"'));assert.ok(m.html.includes('lang="ar" dir="rtl"'));assert.ok(m.html.includes('max-width:640px'));
 assert.equal(m.html.split('href="'+link.replace('&','&amp;')+'"').length-1,2);
 assert.ok(!m.html.includes('client@example.com')||m.html.includes('Identifiant :'));
});

test('invitation with link states the 24 hour validity in both languages; link-less mail does not',()=>{
 const link='https://example.supabase.co/auth/v1/verify?token=sample';
 const m=onboardingMail('client@example.com',link);
 assert.ok(m.html.includes('valable 24 heures')&&m.html.includes('صالح لمدة 24 ساعة'));
 assert.ok(m.text.includes('valable 24 heures')&&m.text.includes('صالح لمدة 24 ساعة'));
 const n=onboardingMail('client@example.com');
 assert.ok(!n.html.includes('24 heures')&&!n.text.includes('24 ساعة'));
});

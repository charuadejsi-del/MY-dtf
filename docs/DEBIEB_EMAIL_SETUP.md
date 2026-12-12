# Debieb Graphic — récupération sécurisée
Production client: https://debiebgraphicpro.com/ (www aussi). Conserver https://mydtf.pages.dev/ pour la compatibilité.
- Configurer un fournisseur SMTP transactionnel vérifié. Ajouter uniquement ses enregistrements SPF/DKIM/DMARC validés sans remplacer les CNAME du site.
- Supabase Auth: ajouter les URL de redirection HTTPS exactes du site et conserver les anciennes autorisées. Vérifier les flux équipe avant modification de Site URL.
- Configurer SMTP dans Supabase Dashboard, sans inscrire de secret dans GitHub. Désactiver le tracking des liens Auth.
- Tester les liens valides, expirés et réutilisés sur un compte de test non administrateur. Activer la confirmation d'inscription seulement après validation SMTP.
- Maintenir l'aide manuelle par l'atelier. Les notifications de commande par e-mail nécessitent un mécanisme distinct, avec préférence client, déduplication et limites d'envoi.

## Reset Password template
Subject: Debieb Graphic — Réinitialisation du mot de passe / إعادة تعيين كلمة السر
<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;color:#17251c"><h2>Debieb Graphic · MY DTF</h2><p dir="rtl">لقد طلبت إعادة تعيين كلمة السر لحسابك. اختر كلمة سر جديدة.</p><p>Vous avez demandé à réinitialiser votre mot de passe.</p><p><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#168447;color:white;padding:14px 20px;border-radius:8px;text-decoration:none">Réinitialiser / تغيير كلمة السر</a></p><p dir="rtl">إن لم تطلب هذا التغيير، تجاهل هذه الرسالة.</p><p>Si vous n'avez pas demandé ce changement, ignorez ce message.</p></div>

## Confirm signup template
Subject: Debieb Graphic — Confirmez votre e-mail / تأكيد البريد الإلكتروني
<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;color:#17251c"><h2>Debieb Graphic · MY DTF</h2><p dir="rtl">مرحباً بك! أكّد بريدك الإلكتروني لتفعيل حسابك.</p><p>Bienvenue ! Confirmez votre adresse e-mail.</p><p><a href="{{ .ConfirmationURL }}" style="background:#168447;color:white;padding:14px 20px;border-radius:8px;text-decoration:none">Confirmer / تأكيد</a></p><p>Si vous n'avez pas demandé cette inscription, ignorez ce message.</p></div>

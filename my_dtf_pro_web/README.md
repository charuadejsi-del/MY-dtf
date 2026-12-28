# debieb Graphic — site vitrine et studio 3D

Site public pour visiteurs et entreprises : https://pro.debiebgraphicpro.com

Indépendant du site client (`my_dtf_client_web`), de l'admin et de la base de données : aucune clé, aucune donnée client. Les boutons de commande ouvrent `https://debiebgraphicpro.com/#/new`.

- `src/page.html` : contenu de la page · `src/styles.css` : style
- `src/app.js` : studio et sections · `src/engine.js` : rendu 3D (WebGL2) · `src/film.js` : transitions liquides · `src/runtime.js` : gabarits
- `assets/` : photos, polices, maillages 3D · `public/` : fichiers copiés tels quels (`_headers` = règles de sécurité)

```
npm install
npm run still   # après un changement de page.html ou app.js : régénère la première vue statique
npm run build
npm test        # Chrome réel : ordinateur, téléphone, sans 3D
```

Une poussée sur `main` qui touche ce dossier teste puis publie (workflow `my_dtf_pro_web.yml`, projet Cloudflare Pages `mydtf-pro`).

## زر «اطلب»

`src/order.js` يجهّز صورتي المنتج وملف الطباعة (PNG شفاف بالمقاس الحقيقي، من الصورة الأصلية حتى 2400 نقطة)، ويفحص الخلفية والدقة والحواف والمقاس.
يسلّمها إلى `debiebgraphicpro.com/bridge` داخل إطار مخفي، فتُحفظ في متصفح الزائر نفسه (IndexedDB)، ثم يُفتح `debiebgraphicpro.com/#/product` حيث يؤكد الزبون الكمية والتوصيل.
`test/handoff.mjs` يجرّب الرحلة كاملة محلياً (يحتاج `dist` للموقعين).

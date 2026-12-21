# AUTHENTIC V3 — boutique en ligne

Site public : https://authentic-dz-shop.pages.dev — produits gérés dans l'administration AUTHENTIC (mydtf-admin.pages.dev).

| Dossier | Rôle |
|---|---|
| `src/index.html` | Accueil complet, lisible sans JavaScript |
| `src/js/lib` | Règles métier, panier, session, moteur du coffret (`box.js`) |
| `src/js/views` | Pages et panneaux, chargés à la demande |
| `worker/worker.js` | Catalogue en cache (60 s), SEO des fiches, sitemap, en-têtes de sécurité |
| `public/photos` | Photos réelles issues d'authenticdz.com |

`npm ci && npm test && npm run build` produit `dist/`. Le déploiement est fait par `.github/workflows/authentic_shop.yml` à chaque fusion dans `main`.

Règles : aucun produit ni prix en dur ; les prix sont recalculés par `authentic_shop_checkout` ; aucun coût interne ne sort du worker ; aucun fichier client dans le bucket public `authentic-product-images`.

Évolutions qui demandent une modification du schéma ou de l'administration : plusieurs photos par produit, dimensions / couleurs / variantes, produits vedettes, envoi de fichiers dans un bucket privé, statut « prête » et notifications.

`supabase/196_…`, `197_…` et `198_…sql` : migrations déjà appliquées au projet `rgvstogngayhbyvijrbd`. Elles sont rangées ici, et non dans `my_dtf/supabase/`, parce que toute modification sous `my_dtf/` publie une nouvelle release de l'application client debieb Graphic. Le prochain numéro libre est 199. `197_authentic_business_test.sql` se termine par un ROLLBACK.

Ventes AUTHENTIC : `authentic_sales` regroupe les articles (`authentic_orders.sale_id`), les paiements sont dans `authentic_payments`. La liaison avec l'atelier (`authentic_settings.workshop_link`) est éteinte par défaut ; une fois allumée, la confirmation d'une vente crée une commande debieb Graphic normale au nom du client « AUTHENTIC », sans le nom du client final ni le prix de vente.

# Clé de signature Android (permanente)

`release.jks.enc` est la clé qui signe toutes les applications (client, pro, admin, livreur).
Elle est chiffrée (AES-256-CBC, PBKDF2 600 000 itérations) avec le secret GitHub `MYDTF_SIGNING_PASS`.

- Ne pas supprimer ce fichier ni changer le secret : sinon une nouvelle clé est créée et
  tous les téléphones doivent désinstaller puis réinstaller une fois.
- Garder une copie du secret hors de GitHub.
- La clé en clair n'existe que pendant le build, sur la machine du CI.

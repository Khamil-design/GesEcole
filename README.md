# GesEcole — Horizon Scolaire / الأفق المدرسي

Application **hors-ligne** de gestion scolaire bilingue (français / arabe) pour Windows : élèves & classes, import Excel, photos d’élèves, logo d’établissement, notes, absences, bulletins, scolarité & reçus, enseignants, emplois du temps, notes de service, paie automatique et paramétrage complet (matières, niveaux, trimestres).

## Installer sur Windows

1. Télécharger le dernier installateur **`GesEcole-Setup-X.Y.Z.exe`** dans l’onglet [Releases](../../releases) du dépôt.
2. Exécuter l’installateur et choisir le dossier d’installation.
3. Lancer **GesEcole** depuis le menu Démarrer ou le raccourci Bureau.

> L’installateur n’étant pas signé avec un certificat de code, Windows Defender SmartScreen peut afficher un avertissement « Éditeur inconnu » : cliquer sur **Informations complémentaires** puis **Exécuter quand même**.

Aucune connexion Internet n’est requise pour utiliser l’application : les données sont enregistrées localement dans le profil Windows de l’utilisateur (`%APPDATA%\GesEcole`). Elles sont **conservées lors des mises à jour** et ne sont pas supprimées lors de la désinstallation.

### Mises à jour automatiques

Au démarrage (et toutes les 6 heures), l’application vérifie les nouvelles versions publiées sur GitHub Releases. Lorsqu’une mise à jour est prête, une bannière propose **« Installer et redémarrer »**. Si l’ordinateur est hors-ligne, l’application continue de fonctionner normalement.

## Utiliser en mode navigateur (développement)

```bash
npm ci
npm run dev                 # http://localhost:3000
npm run build               # génère dist/
node serve-dist.mjs         # http://localhost:4173 (accessible sur le réseau local)
```

Raccourcis Windows fournis sur le poste de développement : `Lancer GesEcole.cmd` (développement) et `Lancer GesEcole (Build).cmd` (build servi localement).

> Les données du navigateur et celles de l’application Windows sont stockées séparément ; il n’y a pas de migration automatique entre les deux.

## Publier une nouvelle version (mainteneur)

1. Mettre à jour `"version"` dans `package.json` (ex. `1.1.0`).
2. `git commit -am "Version 1.1.0"` puis `git tag v1.1.0`.
3. `git push && git push origin v1.1.0`.

Le workflow GitHub Actions (`.github/workflows/release.yml`) construit alors l’installateur NSIS et le publie automatiquement dans la Release du tag, avec `latest.yml` pour les mises à jour automatiques.

Commandes locales équivalentes :

```bash
npm run lint
npm run dist          # construit release/GesEcole-Setup-<version>.exe
npm run dist:publish  # construit et publie sur GitHub Releases (GH_TOKEN requis)
```

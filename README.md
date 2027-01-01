# Prénoms à deux

Application web installable (PWA) pour choisir un prénom à deux : catalogue, votes datés avec historique, synthèse, et nombre de naissances en France d'après l'INSEE.

Ce dépôt est public. Il ne contient ni prénoms choisis, ni votes, ni code secret, ni configuration Firebase : tout cela reste dans vos appareils et dans votre base Firebase.

## Publier l'app

Dans GitHub : **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**. L'app est servie après quelques minutes à l'adresse indiquée sur cette page.

## Activer la synchronisation

À faire une seule fois, par une seule personne, de préférence sur PC. Les intitulés de la console Firebase peuvent avoir légèrement changé.

1. Sur [console.firebase.google.com](https://console.firebase.google.com), créez un projet. Google Analytics est inutile. Restez sur l'offre gratuite **Spark**.
2. Menu **Databases & Storage → Firestore → Create database** ([documentation](https://firebase.google.com/docs/firestore/quickstart)). Choisissez une région européenne et le **mode production**, pas le mode test. Si une édition est demandée, prenez **Standard**.
3. Dans l'app, **Réglages → Copier les règles Firebase**. Dans Firestore, onglet **Règles**, remplacez tout par ce texte et cliquez sur **Publier**. Ce texte contient votre code secret.
4. Dans **Paramètres du projet → Général → Vos applications**, ajoutez une application web (`</>`), sans Firebase Hosting ([documentation](https://firebase.google.com/docs/web/setup)). Copiez le bloc `firebaseConfig`.
5. Dans l'app, **sur le même appareil qu'à l'étape 3**, collez ce bloc dans **Réglages → Synchronisation**. Les données déjà saisies sont envoyées dans la base.
6. **Réglages → Copier l'invitation**, puis envoyez-la à l'autre appareil par message privé.

Toute personne qui possède l'invitation peut lire et voter. En cas de fuite, il faut changer le code dans les règles et repartir d'une sauvegarde.

## Installer sur les téléphones

- **iPhone** : ouvrez l'adresse dans Safari, **Partager → Sur l'écran d'accueil**, laissez **Ouvrir comme app web** activé, puis **Ajouter** ([aide Apple](https://support.apple.com/fr-fr/guide/iphone/iphea86e5236/ios)). Ouvrez ensuite l'app **depuis son icône**, puis collez l'invitation dans « Rejoindre ».
- **Android** : ouvrez l'adresse dans Chrome, menu **⋮ → Ajouter à l'écran d'accueil / Installer**.
- **PC** : dans Chrome ou Edge, icône d'installation dans la barre d'adresse ([aide Chrome](https://support.google.com/chrome/answer/9658361?hl=fr)).

Installez l'app avant de saisir quoi que ce soit : sur iPhone, l'app installée et Safari peuvent garder des données séparées.

## Données INSEE

Source : Insee, [Fichier des prénoms](https://www.insee.fr/fr/statistiques/8595113), [téléchargement](https://www.insee.fr/fr/statistiques/8595130), sous [Licence Ouverte 2.0](https://www.insee.fr/fr/information/2008466). `data/insee.json` en est un extrait reformaté, sans estimation :

- effectifs arrondis par l'INSEE au multiple de 5 le plus proche ;
- un prénom donné 2 fois ou moins à un sexe dans l'année n'est pas publié : l'app affiche « non communiqué » ;
- les accentuations d'un même prénom sont additionnées (total « ≈ ») et détaillées dans la fiche ; les autres orthographes proches sont montrées à part.

Le **rang** affiché à côté des naissances porte sur la dernière année ; la fiche donne aussi celui des 5 dernières années cumulées. Il est calculé par l'app sur ces effectifs arrondis, accentuations réunies, et n'est plus affiché au-delà du 500e. **Catalogue → Ajouter → Les plus donnés en France** ajoute les 200 premiers de chaque sexe (ou 100, 300, 500).

**Mise à jour annuelle** : onglet **Actions → Mettre à jour les données INSEE → Run workflow**. L'app le rappelle dans ses réglages quand une nouvelle édition est probable. Si l'INSEE change l'adresse ou le format, la mise à jour s'arrête sans rien modifier.

## Origines, significations et personnes connues

`data/fiches/` contient environ 10 000 fiches, rangées par initiale et affichées automatiquement quand un prénom est au catalogue. Elles sont générées avec les mêmes règles pour tous les prénoms du fichier de l'INSEE, et ne sont jamais écrites dans votre base : ce que vous saisissez dans une fiche les remplace à l'affichage.

- **200 plus donnés de chaque sexe, et quelques autres** : origine et signification résumées à la main.
- **Autres prénoms** : extrait cité du Wiktionnaire, ou langue d'origine indiquée par le Wiktionary anglais.
- **Orthographe non trouvée** : étymologie d'une orthographe proche, signalée comme un rapprochement automatique.
- **Personnes connues** : Wikidata, scientifiques et philosophes d'abord, triés par nombre d'éditions de Wikipédia. Sélection automatique, qui peut contenir des erreurs.

Un champ sans source reste vide. Sources et licences : [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing/fr) (CC0) ; textes du [Wiktionnaire](https://fr.wiktionary.org), du [Wiktionary anglais](https://en.wiktionary.org) et de [Wikipédia](https://fr.wikipedia.org), abrégés ou adaptés, sous [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.fr), licence qui s'applique aussi à `data/fiches/`. Chaque fiche renvoie à ses pages sources. Les données des Wiktionnaires proviennent des exports de [kaikki.org](https://kaikki.org), décembre 2026.

Un fichier de sauvegarde qui contient `"enrichir": true` peut aussi compléter vos fiches (**Réglages → Importer un JSON**), sans ajouter de prénom ni écraser un champ rempli. Champs reconnus : `origine`, `signification`, `connus` (`nom`, `desc`, `url`) et `refs` (`nom`, `url`).

## Développement

Aucune étape de construction. `python3 -m http.server` pour lancer, `npm test` pour les tests. `vendor/firebase.js` est la bibliothèque Firebase 13.5 regroupée avec esbuild.

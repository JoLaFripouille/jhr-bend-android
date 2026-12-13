<p align="center"><img src="jhr-bend.svg" width="72" alt="JHR Bend"></p>

# JHR Bend pour Android

**Dessinez une tôle au doigt, simulez le pliage sur une presse 3D et préparez le plan d’atelier.** L’application fonctionne hors ligne sur téléphone Android ARM64.

[**Télécharger l’APK 0.2.29**](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/JHR-Bend-0.2.29-arm64.apk) · [Voir la démo vidéo](media/demo.mp4) · [Version PC](https://github.com/JoLaFripouille/jhr-bend-simulator)

Version d’essai signée avec une clé de développement. Android 7 ou plus récent et WebView compatible WebGL et WebAssembly requis. Ouvrez l’APK sur le téléphone pour l’installer. Pensez à exporter vos pièces en JSON avant de changer de dessin.

| Créer une tôle | Vérifier le volume | Simuler le pliage |
|:---:|:---:|:---:|
| [![Éditeur tactile](media/modelisation.png)](media/modelisation.png) | [![Bac percé en 3D](media/bac.png)](media/bac.png) | [![Bac en cours de pliage](media/presse.png)](media/presse.png) |
| Tracez les plis en coupe. Touchez deux fois une cote pour la modifier. | Contrôlez les retours, les perçages et les découpes. | Suivez la pièce, changez de côté et consultez les contacts détectés. |

## Démonstrations sur téléphone

Suivez la même pièce de 95 plis, du croquage à la mise en page. Chaque vignette ouvre une vidéo MP4 sans son.

| [Croquage de profil](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/croquage-profil.mp4) | [Simulation en 3D](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/presse-3d.mp4) | [Mise en plan A3](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/plan-mobile.mp4) |
|:---:|:---:|:---:|
| [![Croquage de profil](media/croquage-profil.jpg)](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/croquage-profil.mp4)<br>▶ 2 min 08 | [![Simulation en 3D](media/presse-3d.jpg)](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/presse-3d.mp4)<br>▶ 59 s | [![Mise en plan A3](media/plan-mobile.jpg)](https://github.com/JoLaFripouille/jhr-bend-android/releases/download/v0.2.29/plan-mobile.mp4)<br>▶ 2 min 11 |

## Croquage en U

Dans **Modéliser → Plis → Ajouter un croquage**, choisissez le rayon, l’angle et le sens. L’éditeur répartit les passes et permet de modifier l’arc entier. Le plan donne le pas et l’angle de chaque passe.

| Coupe cotée | U à 180° | Aperçu du plan |
|:---:|:---:|:---:|
| [![Croquage coté en coupe](media/croquage.png)](media/croquage.png) | [![Profil en U](media/u.png)](media/u.png) | [![Coupe tournée et plan de croquage](media/plan-u.png)](examples/EX-02.pdf) |

## Du modèle au plan d’atelier

Dans **Export → PDF**, déplacez les vues et le tableau, réglez les échelles et faites pivoter ou masquez une coupe. Les paramètres du projet alimentent le cartouche. La mise en page est conservée dans le JSON de la pièce.

| Exemple | Plan A3 | Développé DXF |
|---|---|---|
| **Bac percé**<br>[Ouvrir le JSON](examples/EX-01.json) | [![Plan du bac](media/EX-01.png)](examples/EX-01.pdf) | [![Découpe et quatre lignes de pli](media/EX-01-dxf.png)](examples/EX-01.dxf) |
| **U croqué**<br>[Ouvrir le JSON](examples/EX-02.json) | [![Plan du U](media/EX-02.png)](examples/EX-02.pdf) | [![Répartition des passes](media/EX-02-dxf.png)](examples/EX-02.dxf) |

Cliquez sur une image du tableau pour accéder au PDF ou au DXF. La démo accélérée en tête de page utilise l’environnement de test. Les trois vidéos sur téléphone ont été enregistrées sur Xiaomi avant la dernière mise à jour des cotations.

**Limites de la simulation.** Les contrôles portent sur des positions échantillonnées. Le développé utilise un facteur K de 0,44 et des rayons estimés. La pression, le retour élastique et le bombage restent à valider en atelier. Les STEP sont consultables en 3D. Pour modifier une pièce, ouvrez son JSON JHR Bend.

## Compilation locale

Dans PowerShell, exécuter `./build.ps1` pour la variante autonome ou `./build.ps1 -Variant debug` pour le client de développement Expo. Le script prépare les fichiers de travail dans `%LOCALAPPDATA%\JHR\BendMobile`. Utiliser Node.js, JDK 17, le SDK Android 36 et le NDK 27.1.12297006. La première compilation télécharge les dépendances npm et Gradle.

Dans le dossier de travail, `node test.cjs pièce.step` teste directement l’import et `node test-worker.cjs pièce.step` teste le moteur WebAssembly intégré et les commandes de caméra, avec un rendu simulé. Le contrôle final de l’affichage et du sélecteur de fichiers nécessite un téléphone.

Bibliothèques embarquées : [occt-import-js](https://github.com/kovacsv/occt-import-js), [Open CASCADE](https://github.com/Open-Cascade-SAS/OCCT) et [Three.js](https://github.com/mrdoob/three.js). Leurs licences accompagnent les ressources de la vue dans l’APK.

## Licence

Le code de JHR Bend est publié sous [licence MIT](LICENSE). Les bibliothèques tierces conservent leurs licences respectives.

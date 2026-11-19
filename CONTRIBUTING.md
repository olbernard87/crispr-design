# Contributing

*English below, français plus bas.*

## In short

Contributions are welcome. Open an issue before writing code for anything
larger than a typo: this project has conventions that are easier to agree on
before the work than after it.

**Donations go to the maintainer.** They cover the domain name, the hosting
and the time spent, and they are not shared between contributors. This is
stated here, and on the site's **Dons** tab, so that nobody has to ask.

## What a change has to carry

The rules below are not style preferences. Every one of them exists because
something shipped wrong without it, and each is enforced by a tool rather
than by review:

- **An assertion that states the rule, not the instance.** `tools/test.mjs`
  describes behaviour; a test that pins one example passes while the rule
  behind it rots.
- **A mutation proof.** Break the code on purpose and show the new assertion
  failing. An assertion nobody has seen fail is a sentence, not a test.
- **A re-stamp.** `node tools/stamp.mjs` after any change to a shipped file.
  `js/version.js` carries a hash of everything the site serves, and the suite
  recomputes it — an unstamped change fails.
- **Both languages.** Every string a reader sees lives in `js/core/i18n.js` in
  French and in English. A new term is translated in the same change.
- **The guards, green.** `node tools/test.mjs`, `node tools/audit.js js`,
  `node tools/prose.mjs`, `node tools/e2e-all.mjs`, `node tools/smoke-all.mjs`.
  The last two drive real browsers; `smoke-all` runs three engines, because
  this site is used in labs on whatever browser is installed.

Comments explain *why*, including what went wrong before. A comment that
describes what the next line does is noise; one that records the failure the
line prevents is the only documentation that survives.

## Licensing of contributions

By submitting a contribution you agree that it is licensed to the project
under the licence in `LICENSE` (currently Apache License 2.0), and that the
maintainer may release the project as a whole under a different OSI-approved
open-source licence in future, your contribution included. This keeps one
door open — the project may move to a copyleft licence — and closes none that
matters to you: whatever is published stays published under the terms it was
published with.

Third-party code keeps its own terms. See `NOTICE`.

---

# Contribuer

## En bref

Les contributions sont bienvenues. Ouvrez une issue avant d'écrire du code
pour autre chose qu'une coquille : ce projet a des conventions sur lesquelles
il est plus simple de s'entendre avant le travail qu'après.

**Les dons vont au mainteneur.** Ils couvrent le nom de domaine, l'hébergement
et le temps passé, et ils ne sont pas partagés entre les contributeurs. C'est
écrit ici et sur l'onglet **Dons** du site, pour que personne n'ait à poser la
question.

## Ce qu'une modification doit porter

Les règles ci-dessous ne sont pas des préférences de style. Chacune existe
parce que quelque chose est parti en production sans elle, et chacune est
vérifiée par un outil plutôt que par une relecture :

- **Une assertion qui énonce la règle, pas le cas particulier.** Un test qui
  épingle un exemple continue de passer pendant que la règle derrière lui
  pourrit.
- **Une preuve par mutation.** Cassez le code exprès et montrez la nouvelle
  assertion qui échoue. Une assertion que personne n'a vue échouer est une
  phrase, pas un test.
- **Un nouveau tampon.** `node tools/stamp.mjs` après toute modification d'un
  fichier servi. `js/version.js` porte une empreinte de tout ce que le site
  sert, et la suite la recalcule : une modification non tamponnée échoue.
- **Les deux langues.** Chaque texte lu par un utilisateur vit dans
  `js/core/i18n.js` en français et en anglais. Un terme nouveau est traduit
  dans la même modification.
- **Les garde-fous au vert.** `node tools/test.mjs`, `node tools/audit.js js`,
  `node tools/prose.mjs`, `node tools/e2e-all.mjs`, `node tools/smoke-all.mjs`.
  Les deux derniers pilotent de vrais navigateurs, et `smoke-all` en teste
  trois moteurs : ce site est utilisé dans des laboratoires, sur le navigateur
  qui s'y trouve installé.

Les commentaires expliquent *pourquoi*, y compris ce qui a échoué avant. Un
commentaire qui décrit ce que fait la ligne suivante est du bruit ; celui qui
consigne la panne que cette ligne empêche est la seule documentation qui
survive.

## Licence des contributions

En soumettant une contribution, vous acceptez qu'elle soit concédée au projet
sous la licence du fichier `LICENSE` (actuellement Apache License 2.0), et que
le mainteneur puisse publier le projet dans son ensemble sous une autre
licence libre approuvée par l'OSI, votre contribution comprise. Cela garde une
porte ouverte — le projet peut passer à une licence copyleft — et n'en ferme
aucune qui vous concerne : ce qui est publié reste publié aux conditions sous
lesquelles il l'a été.

Le code tiers conserve ses propres conditions. Voir `NOTICE`.

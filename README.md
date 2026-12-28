# Dosage

Classer les jeux vidéo, rôle par rôle, entre trois ensembles :

- **Micro** : l'exécution. Un aimbot casserait le jeu.
- **Macro** : le meilleur choix. Une IA qui calcule tout casserait le jeu.
- **Méso** : l'information, le bluff, le hasard. Un wallhack casserait le jeu.

Le modèle vient de la vidéo « Quel Type de Joueur es-tu Vraiment ? » de Cam : https://youtu.be/EtI5DT7twd8

À gauche, la liste des jeux et leurs trois taux. Au milieu, le schéma. À droite, la fiche du jeu ouvert. On règle un taux avec sa barre, ou on glisse le jeton sur le schéma comme dans un sélecteur de couleur.

Le site s'ouvre en mode sombre. Le bouton en haut à droite passe en clair, et le navigateur retient le choix.

Un axe compte dans la zone d'un jeu s'il atteint au moins la moitié de son axe le plus fort (`SHARE` dans `src/model.ts`).

Les taux de départ viennent d'un débat entre agents Claude, avec un argument pour et un argument contre par axe. Ils sont dans `src/data/classement-initial.json`, à corriger librement.

## Lancer

```
npm install
npm run dev
```

`npm test` vérifie le calcul des zones et des positions. `npm run build` produit le site dans `dist`.

## Où sont les choses

- `src/GameList.tsx`, `src/GameMap.tsx`, `src/Sheet.tsx` : la liste, le schéma, la fiche
- `src/theme.ts` : mode sombre ou clair
- `src/model.ts` : zones, position sur le schéma, profil
- `db/` : tables, moyenne et règles d'accès pour Supabase, avec leurs tests (Postgres 17 jetable, lancé par `npm test`)
- `src/store.ts` : classement perso, enregistré pour l'instant dans le navigateur, et historique (Ctrl+Z)
- `src/Invite.tsx` : invitation affichée quand on veut modifier la moyenne
- `src/seeds.ts` : jeux de départ, qui servent de moyenne tant qu'il n'y a pas de comptes
- `src/motion.ts` : règles de mouvement

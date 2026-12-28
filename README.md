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

L'API n'accepte que l'adresse du site : en local, on voit le classement de départ. `VITE_API_URL` et `VITE_API_KEY` visent un autre Supabase.

`npm test` vérifie le calcul des zones et des positions. `npm run build` produit le site dans `dist`.

## Où sont les choses

- `src/GameList.tsx`, `src/GameMap.tsx`, `src/Sheet.tsx` : la liste, le schéma, la fiche
- `src/theme.ts` : mode sombre ou clair
- `src/model.ts` : zones, position sur le schéma, profil
- `db/` : tables, moyenne et règles d'accès pour Supabase, avec leurs tests (Postgres 17 jetable, lancé par `npm test`)
- `src/api.ts` : adresse publique de l'API et connexion (Discord, Google, lien par e-mail)
- `src/average.ts`, `src/mean.ts` : lecture de la moyenne
- `src/who.ts`, `src/Invite.tsx`, `src/Account.tsx` : compte, fenêtres de connexion et de pseudo, réglages du compte
- `src/others.ts`, `src/guest.ts`, `src/Voices.tsx` : pages des autres (`#de/pseudo`) et leurs avis sur chaque fiche
- `src/debate.ts`, `src/Talk.tsx` : débats, signalements et modération
- `src/ranking.ts` : ce qui est personnel, recouvrant la moyenne, et historique (Ctrl+Z)
- `src/store.ts`, `src/sync.ts` : classement perso, et son envoi à la base, même après une coupure
- `src/seeds.ts` : jeux de départ, montrés si la moyenne ne répond pas
- `src/motion.ts` : règles de mouvement

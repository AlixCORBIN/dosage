// Écrit db/002_depart.sql à partir du classement de départ : node db/seed.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const { jeux } = JSON.parse(readFileSync(new URL('../src/data/classement-initial.json', import.meta.url), 'utf8'))
const q = (s) => `'${s.replaceAll("'", "''")}'`
const games = jeux.map((g) => `  (${q(g.id)}, ${q(g.name)}, null, 'common')`)
const roles = jeux.flatMap((g) => g.roles.map((r) => `  (${q(g.id)}, ${q(r.id)}, ${q(r.name)}, null, 'common', ${r.mi}, ${r.ma}, ${r.me})`))
writeFileSync(new URL('002_depart.sql', import.meta.url), `-- Classement de départ, écrit par db/seed.mjs : ne pas modifier à la main.
-- Peut être relancé : il corrige les noms et les taux de départ sans toucher aux votes.
begin;
insert into dosage.games (id, name, author, status) values
${games.join(',\n')}
on conflict (id) do update set name = excluded.name;
insert into dosage.roles (game_id, id, name, author, status, micro, macro, meso) values
${roles.join(',\n')}
on conflict (game_id, id) do update set name = excluded.name, micro = excluded.micro, macro = excluded.macro, meso = excluded.meso;
commit;
`)

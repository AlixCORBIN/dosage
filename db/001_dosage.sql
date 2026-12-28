-- Dosage : tables, moyenne et règles d'accès.
-- À lancer une fois, en une seule transaction, sur le Supabase auto-hébergé.
-- Tout vit dans deux schémas : `dosage`, visible par l'API, et `dosage_private`, qui ne doit jamais l'être.
begin;

create schema dosage;
create schema dosage_private;
grant usage on schema dosage to anon, authenticated, service_role;
-- Les règles d'accès appellent les fonctions de ce schéma. Il n'est pas ouvert par l'API pour autant.
grant usage on schema dosage_private to anon, authenticated, service_role;

/* ---------- Tables ---------- */

create table dosage.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  handle text not null check (handle ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9_-]{3,24}$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  check (lower(handle) not in ('admin', 'administrateur', 'dosage', 'moderateur', 'modérateur', 'moderation', 'modération', 'support'))
);
create unique index profiles_handle on dosage.profiles (lower(handle));

create table dosage.moderators (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table dosage.games (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  author uuid default auth.uid() references dosage.profiles (user_id) on delete set null,
  status text not null default 'proposed' check (status in ('common', 'proposed', 'hidden')),
  created_at timestamptz not null default now()
);
create index games_author on dosage.games (author);

create table dosage.roles (
  game_id text not null references dosage.games (id) on delete cascade,
  id text not null check (id ~ '^[a-z0-9-]{1,80}$'),
  -- Vide quand le jeu n'est pas divisé par rôle.
  name text not null default '' check (name = btrim(name) and char_length(name) <= 80),
  author uuid default auth.uid() references dosage.profiles (user_id) on delete set null,
  status text not null default 'proposed' check (status in ('common', 'proposed', 'hidden')),
  -- Taux de départ. Absents pour un jeu proposé.
  micro smallint check (micro between 0 and 100),
  macro smallint check (macro between 0 and 100),
  meso smallint check (meso between 0 and 100),
  created_at timestamptz not null default now(),
  primary key (game_id, id),
  check (num_nonnulls(micro, macro, meso) in (0, 3))
);
create index roles_author on dosage.roles (author);

create table dosage.ratings (
  user_id uuid not null default auth.uid() references dosage.profiles (user_id) on delete cascade,
  game_id text not null,
  role_id text not null,
  -- Les trois taux sont vides quand la personne donne un avis sans voter.
  micro smallint check (micro between 0 and 100),
  macro smallint check (macro between 0 and 100),
  meso smallint check (meso between 0 and 100),
  -- Place exacte du jeton sur le schéma.
  x real check (x between 0 and 680),
  y real check (y between 0 and 640),
  taste smallint not null default 0 check (taste in (-1, 0, 1, 2)),
  why text not null default '' check (char_length(why) <= 2000),
  debated boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id, role_id),
  foreign key (game_id, role_id) references dosage.roles (game_id, id) on delete cascade,
  check (num_nonnulls(micro, macro, meso) in (0, 3)),
  -- Même seuil que le site : en dessous de 10 partout, le jeu n'est pas classé.
  check (micro is null or greatest(micro, macro, meso) >= 10)
);
create index ratings_role on dosage.ratings (game_id, role_id);

create table dosage.messages (
  id uuid primary key default gen_random_uuid(),
  game_id text not null,
  role_id text not null,
  author uuid not null default auth.uid() references dosage.profiles (user_id) on delete cascade,
  reply_to uuid,
  body text not null check (char_length(btrim(body)) between 1 and 2000 and char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  hidden_at timestamptz,
  foreign key (game_id, role_id) references dosage.roles (game_id, id) on delete cascade,
  unique (id, game_id, role_id),
  -- Une réponse reste dans le débat du même rôle.
  foreign key (reply_to, game_id, role_id) references dosage.messages (id, game_id, role_id) on delete set null (reply_to)
);
create index messages_role on dosage.messages (game_id, role_id, created_at);
create index messages_author on dosage.messages (author);
create index messages_reply on dosage.messages (reply_to);

create table dosage.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references dosage.profiles (user_id) on delete cascade,
  -- Un signalement vise un message, ou l'argument écrit sur une page.
  message_id uuid references dosage.messages (id) on delete cascade,
  rating_user uuid,
  rating_game text,
  rating_role text,
  reason text not null default '' check (char_length(reason) <= 500),
  -- Texte au moment du signalement : le corriger ensuite n'efface pas la preuve.
  copy text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (rating_user, rating_game, rating_role) references dosage.ratings (user_id, game_id, role_id) on delete cascade,
  check (
    (message_id is not null and num_nonnulls(rating_user, rating_game, rating_role) = 0)
    or (message_id is null and num_nonnulls(rating_user, rating_game, rating_role) = 3)
  )
);
create unique index reports_once on dosage.reports (reporter, message_id, rating_user, rating_game, rating_role) nulls not distinct;

/** Qui a écrit quoi récemment, pour freiner le spam. Supprimer son message ne remet pas le compteur à zéro. */
create table dosage_private.activity (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  at timestamptz not null default now()
);
create index activity_recent on dosage_private.activity (user_id, kind, at);

/* ---------- Questions posées par les règles ---------- */
-- Elles lisent les tables sans passer par les règles : sinon, les règles s'appelleraient entre elles.

/** Vrai compte, pas un compte anonyme. On lit la base, car le jeton peut dater d'avant un changement. */
create function dosage_private.is_person() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and u.is_anonymous is false)
$$;

create function dosage_private.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select dosage_private.is_person() and exists (select 1 from dosage.moderators m where m.user_id = auth.uid())
$$;

create function dosage_private.page_open(owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from dosage.profiles p where p.user_id = owner and not p.hidden)
$$;

/** Une page cachée garde son pseudo visible à côté de ses messages. */
create function dosage_private.speaks(owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from dosage.messages m
    join dosage.roles r on r.game_id = m.game_id and r.id = m.role_id and r.status = 'common'
    join dosage.games g on g.id = m.game_id and g.status = 'common'
    where m.author = owner and m.hidden_at is null
  )
$$;

/** Rôle commun à tous : c'est là qu'on débat et que la moyenne se calcule. */
create function dosage_private.is_common(game text, role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from dosage.roles r join dosage.games g on g.id = r.game_id
    where r.game_id = game and r.id = role and r.status = 'common' and g.status = 'common'
  )
$$;

/** On vote sur les rôles communs, et sur ceux qu'on a proposés soi-même. */
create function dosage_private.can_rate(game text, role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from dosage.roles r join dosage.games g on g.id = r.game_id
    where r.game_id = game and r.id = role
      and (r.status = 'common' or (r.status = 'proposed' and r.author = auth.uid()))
      and (g.status = 'common' or (g.status = 'proposed' and g.author = auth.uid()))
  )
$$;

create function dosage_private.can_split(game text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from dosage.games g
    where g.id = game and (g.status = 'common' or (g.status = 'proposed' and g.author = auth.uid()))
  )
$$;

/* ---------- Automatismes ---------- */

/** Refuse au-delà de `tg_argv[1]` écritures en `tg_argv[2]`. */
create function dosage_private.slow_down() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  -- Sans personne connectée, c'est l'installation ou l'administration.
  if me is null then return new; end if;
  -- Une écriture à la fois par personne, sinon des envois simultanés passeraient sous la limite.
  perform pg_advisory_xact_lock(hashtextextended('dosage' || me::text, 0));
  delete from dosage_private.activity a where a.user_id = me and a.at < now() - interval '1 day';
  if (select count(*) from dosage_private.activity a
      where a.user_id = me and a.kind = tg_argv[0] and a.at > now() - tg_argv[2]::interval) >= tg_argv[1]::int then
    raise exception 'Trop d''envois en peu de temps. Réessaie plus tard.' using errcode = 'P0001', hint = 'slow_down';
  end if;
  if tg_nargs < 4 then
    insert into dosage_private.activity (user_id, kind) values (me, tg_argv[0]);
  end if;
  return new;
end
$$;
-- Le quatrième argument veut dire « vérifier sans compter » : la limite suivante s'en charge.
create trigger slow_1 before insert on dosage.messages for each row execute function dosage_private.slow_down('message', '100', '1 day', 'check');
create trigger slow_2 before insert on dosage.messages for each row execute function dosage_private.slow_down('message', '10', '10 minutes');
create trigger slow before insert on dosage.games for each row execute function dosage_private.slow_down('game', '30', '1 day');
create trigger slow before insert on dosage.roles for each row execute function dosage_private.slow_down('role', '150', '1 day');
create trigger slow before insert on dosage.reports for each row execute function dosage_private.slow_down('report', '20', '1 day');

create function dosage_private.stamp_rating() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;
create trigger stamp before insert or update on dosage.ratings for each row execute function dosage_private.stamp_rating();

create function dosage_private.stamp_message() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end
$$;
create trigger stamp before update on dosage.messages for each row execute function dosage_private.stamp_message();

create function dosage_private.copy_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.copy := coalesce(
    (select m.body from dosage.messages m where m.id = new.message_id),
    (select r.why from dosage.ratings r where r.user_id = new.rating_user and r.game_id = new.rating_game and r.role_id = new.rating_role),
    '');
  return new;
end
$$;
create trigger copy before insert on dosage.reports for each row execute function dosage_private.copy_reported();

/** Un jeu jamais validé part avec son auteur. Un jeu commun reste, sans nom d'auteur. */
create function dosage_private.forget_drafts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from dosage.games g where g.author = old.user_id and g.status <> 'common';
  delete from dosage.roles r where r.author = old.user_id and r.status <> 'common';
  return old;
end
$$;
create trigger forget before delete on dosage.profiles for each row execute function dosage_private.forget_drafts();

/* ---------- Moyenne ---------- */

/**
 * Le classement de départ pèse autant que 5 votes. Un jeu proposé n'en a pas : seuls les votes comptent.
 * La vue lit tous les votes, pages cachées comprises, et ne montre que des totaux.
 */
create view dosage.averages with (security_invoker = false) as
  select r.game_id, r.id as role_id, v.votes,
    round((w.weight * coalesce(r.micro, 0) + v.micro) / nullif(w.weight + v.votes, 0))::int as micro,
    round((w.weight * coalesce(r.macro, 0) + v.macro) / nullif(w.weight + v.votes, 0))::int as macro,
    round((w.weight * coalesce(r.meso, 0) + v.meso) / nullif(w.weight + v.votes, 0))::int as meso,
    -- Désaccord entre les votes, de 0 à 50. À partir de trois votes seulement.
    case when v.votes >= 3 then round(v.spread)::int end as spread
  from dosage.roles r
  join dosage.games g on g.id = r.game_id
  cross join lateral (select case when r.micro is null then 0 else 5 end::numeric as weight) w
  cross join lateral (
    select count(t.micro)::int as votes,
      coalesce(sum(t.micro), 0)::numeric as micro, coalesce(sum(t.macro), 0)::numeric as macro, coalesce(sum(t.meso), 0)::numeric as meso,
      greatest(stddev_pop(t.micro), stddev_pop(t.macro), stddev_pop(t.meso)) as spread
    from dosage.ratings t where t.game_id = r.game_id and t.role_id = r.id
  ) v
  where r.status = 'common' and g.status = 'common';

/* ---------- Règles d'accès ---------- */

alter table dosage.profiles enable row level security;
alter table dosage.moderators enable row level security;
alter table dosage.games enable row level security;
alter table dosage.roles enable row level security;
alter table dosage.ratings enable row level security;
alter table dosage.messages enable row level security;
alter table dosage.reports enable row level security;
alter table dosage_private.activity enable row level security;

-- On repart de zéro : certaines installations donnent des droits par défaut.
revoke all on all tables in schema dosage, dosage_private from public, anon, authenticated;
grant all on all tables in schema dosage to service_role;
grant select on dosage.profiles, dosage.games, dosage.roles, dosage.ratings, dosage.messages, dosage.averages to anon, authenticated;
grant select on dosage.moderators, dosage.reports to authenticated;
-- Seules ces colonnes s'écrivent depuis le site. État, dates et taux de départ n'en font pas partie.
grant insert (user_id, handle, hidden), update (handle, hidden) on dosage.profiles to authenticated;
grant insert (id, name, author), update (name), delete on dosage.games to authenticated;
grant insert (game_id, id, name, author), update (name), delete on dosage.roles to authenticated;
grant insert (user_id, game_id, role_id, micro, macro, meso, x, y, taste, why, debated), delete on dosage.ratings to authenticated;
-- La clé est modifiable pour permettre « insérer ou remplacer ». La règle plus bas empêche de changer de propriétaire.
grant update (user_id, game_id, role_id, micro, macro, meso, x, y, taste, why, debated) on dosage.ratings to authenticated;
grant insert (id, game_id, role_id, author, reply_to, body), update (body), delete on dosage.messages to authenticated;
grant insert (reporter, message_id, rating_user, rating_game, rating_role, reason) on dosage.reports to authenticated;

-- Supabase donne aux comptes anonymes le même rôle qu'aux vrais : cette règle s'ajoute à toutes les autres.
create policy person_insert on dosage.profiles as restrictive for insert to authenticated with check ((select dosage_private.is_person()));
create policy person_update on dosage.profiles as restrictive for update to authenticated using ((select dosage_private.is_person()));
create policy person_insert on dosage.games as restrictive for insert to authenticated with check ((select dosage_private.is_person()));
create policy person_update on dosage.games as restrictive for update to authenticated using ((select dosage_private.is_person()));
create policy person_delete on dosage.games as restrictive for delete to authenticated using ((select dosage_private.is_person()));
create policy person_insert on dosage.roles as restrictive for insert to authenticated with check ((select dosage_private.is_person()));
create policy person_update on dosage.roles as restrictive for update to authenticated using ((select dosage_private.is_person()));
create policy person_delete on dosage.roles as restrictive for delete to authenticated using ((select dosage_private.is_person()));
create policy person_insert on dosage.ratings as restrictive for insert to authenticated with check ((select dosage_private.is_person()));
create policy person_update on dosage.ratings as restrictive for update to authenticated using ((select dosage_private.is_person()));
create policy person_delete on dosage.ratings as restrictive for delete to authenticated using ((select dosage_private.is_person()));
create policy person_insert on dosage.messages as restrictive for insert to authenticated with check ((select dosage_private.is_person()));
create policy person_update on dosage.messages as restrictive for update to authenticated using ((select dosage_private.is_person()));
create policy person_delete on dosage.messages as restrictive for delete to authenticated using ((select dosage_private.is_person()));
create policy person_insert on dosage.reports as restrictive for insert to authenticated with check ((select dosage_private.is_person()));

create policy read on dosage.profiles for select to anon, authenticated
  using (not hidden or user_id = (select auth.uid()) or dosage_private.speaks(user_id) or (select dosage_private.is_moderator()));
create policy write_own on dosage.profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy edit_own on dosage.profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy read_self on dosage.moderators for select to authenticated using (user_id = (select auth.uid()));

create policy read on dosage.games for select to anon, authenticated
  using (status = 'common' or author = (select auth.uid()) or (select dosage_private.is_moderator()) or (status = 'proposed' and dosage_private.page_open(author)));
create policy propose on dosage.games for insert to authenticated with check (author = (select auth.uid()) and status = 'proposed');
create policy rename_own on dosage.games for update to authenticated
  using (author = (select auth.uid()) and status = 'proposed') with check (author = (select auth.uid()) and status = 'proposed');
create policy drop_own on dosage.games for delete to authenticated using (author = (select auth.uid()) and status = 'proposed');

create policy read on dosage.roles for select to anon, authenticated
  using (
    -- Un rôle n'est jamais plus visible que son jeu.
    exists (select 1 from dosage.games g where g.id = game_id)
    and (status = 'common' or author = (select auth.uid()) or (select dosage_private.is_moderator()) or (status = 'proposed' and dosage_private.page_open(author)))
  );
create policy propose on dosage.roles for insert to authenticated
  with check (author = (select auth.uid()) and status = 'proposed' and dosage_private.can_split(game_id));
create policy rename_own on dosage.roles for update to authenticated
  using (author = (select auth.uid()) and status = 'proposed') with check (author = (select auth.uid()) and status = 'proposed');
create policy drop_own on dosage.roles for delete to authenticated using (author = (select auth.uid()) and status = 'proposed');

create policy read on dosage.ratings for select to anon, authenticated
  using (user_id = (select auth.uid()) or (dosage_private.page_open(user_id) and exists (select 1 from dosage.roles r where r.game_id = ratings.game_id and r.id = role_id)));
create policy write_own on dosage.ratings for insert to authenticated
  with check (user_id = (select auth.uid()) and dosage_private.can_rate(game_id, role_id));
create policy edit_own on dosage.ratings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and dosage_private.can_rate(game_id, role_id));
create policy drop_own on dosage.ratings for delete to authenticated using (user_id = (select auth.uid()));

create policy read on dosage.messages for select to anon, authenticated
  using ((dosage_private.is_common(game_id, role_id) and hidden_at is null) or author = (select auth.uid()) or (select dosage_private.is_moderator()));
create policy write_own on dosage.messages for insert to authenticated
  with check (author = (select auth.uid()) and dosage_private.is_common(game_id, role_id));
create policy edit_own on dosage.messages for update to authenticated
  using (author = (select auth.uid()) and hidden_at is null) with check (author = (select auth.uid()));
create policy drop_own on dosage.messages for delete to authenticated using (author = (select auth.uid()));

create policy read on dosage.reports for select to authenticated using ((select dosage_private.is_moderator()));
-- On ne signale que ce qu'on peut lire : ces deux recherches passent par les règles ci-dessus.
create policy report on dosage.reports for insert to authenticated
  with check (
    reporter = (select auth.uid())
    and (message_id is null or exists (select 1 from dosage.messages m where m.id = message_id))
    and (rating_user is null or exists (select 1 from dosage.ratings r where r.user_id = rating_user and r.game_id = rating_game and r.role_id = rating_role and r.why <> ''))
  );

/* ---------- Actions ---------- */

create function dosage_private.need_moderator() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not dosage_private.is_moderator() then
    raise exception 'Réservé à la modération.' using errcode = '42501';
  end if;
end
$$;

/** Valide ou masque un jeu proposé, avec les rôles que son auteur y a mis. */
create function dosage.review_game(game text, decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
begin
  perform dosage_private.need_moderator();
  update dosage.games set status = decision where id = game returning author into owner;
  if not found then raise exception 'Jeu introuvable.' using errcode = 'P0002'; end if;
  if decision = 'common' then
    update dosage.roles set status = 'common' where game_id = game and status = 'proposed' and author is not distinct from owner;
  end if;
end
$$;

/** Valide ou masque un seul rôle, par exemple un poste ajouté à un jeu commun. */
create function dosage.review_role(game text, role text, decision text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform dosage_private.need_moderator();
  update dosage.roles set status = decision where game_id = game and id = role;
  if not found then raise exception 'Rôle introuvable.' using errcode = 'P0002'; end if;
end
$$;

create function dosage.hide_message(message uuid, hide boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform dosage_private.need_moderator();
  update dosage.messages set hidden_at = case when hide then now() end where id = message;
  if not found then raise exception 'Message introuvable.' using errcode = 'P0002'; end if;
end
$$;

/** Efface l'argument écrit sur une page. Le vote reste. */
create function dosage.clear_argument(owner uuid, game text, role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform dosage_private.need_moderator();
  update dosage.ratings set why = '' where user_id = owner and game_id = game and role_id = role;
  if not found then raise exception 'Argument introuvable.' using errcode = 'P0002'; end if;
end
$$;

create function dosage.resolve_report(report uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform dosage_private.need_moderator();
  update dosage.reports set resolved_at = now() where id = report;
  if not found then raise exception 'Signalement introuvable.' using errcode = 'P0002'; end if;
end
$$;

/** Efface tout ce que la personne a mis sur Dosage. Son compte de connexion, commun aux autres sites, reste. */
create function dosage.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion nécessaire.' using errcode = '42501'; end if;
  delete from dosage.profiles where user_id = auth.uid();
  delete from dosage.moderators where user_id = auth.uid();
end
$$;

-- Postgres laisse tout le monde appeler une nouvelle fonction : on ferme, puis on ouvre au cas par cas.
revoke all on all functions in schema dosage, dosage_private from public, anon, authenticated;
grant execute on all functions in schema dosage to authenticated, service_role;
grant execute on function dosage_private.is_person(), dosage_private.is_moderator(), dosage_private.page_open(uuid), dosage_private.speaks(uuid),
  dosage_private.is_common(text, text), dosage_private.can_rate(text, text), dosage_private.can_split(text) to anon, authenticated;

commit;

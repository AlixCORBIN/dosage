-- Imite le strict nécessaire de Supabase, pour les tests seulement. Ne jamais lancer sur le serveur.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
-- Comme sur Supabase, l'installation se fait sans être superutilisateur.
create role installateur nologin bypassrls;
grant usage on schema auth to installateur;
grant select, references, delete on auth.users to installateur;
do $$ begin execute format('alter database %I owner to installateur', current_database()); end $$;

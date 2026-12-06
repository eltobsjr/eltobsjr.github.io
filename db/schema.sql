-- Aplicado pelo `npm run configurar`. Pode rodar mais de uma vez.
create table if not exists publicacoes (
  id            integer generated always as identity primary key,
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  titulo        text not null check (length(titulo) between 1 and 200),
  subtitulo     text not null default '',
  descricao     text not null default '',
  categoria     text not null,
  tags          text[] not null default '{}',
  corpo         text not null default '',
  capa          text not null default '',
  capa_alt      text not null default '',
  capa_legenda  text not null default '',
  status        text not null default 'rascunho' check (status in ('rascunho', 'publicado')),
  destaque      boolean not null default false,
  data          date not null default current_date,
  atualizado_em timestamptz not null default now()
);

create table if not exists comentarios (
  id            integer generated always as identity primary key,
  publicacao_id integer not null references publicacoes(id) on delete cascade,
  nome          text not null check (length(nome) between 1 and 60),
  texto         text not null check (length(texto) between 1 and 1000),
  status        text not null default 'pendente' check (status in ('pendente', 'aprovado')),
  visitante     text not null,
  criado_em     timestamptz not null default now()
);

create table if not exists curtidas (
  publicacao_id integer not null references publicacoes(id) on delete cascade,
  visitante     text not null,
  criado_em     timestamptz not null default now(),
  primary key (publicacao_id, visitante)
);

-- Menor privilégio: o que está exposto na internet não consegue mexer em publicações.
do $$ begin
  if not exists (select from pg_roles where rolname = 'site_api') then create role site_api; end if;
  if not exists (select from pg_roles where rolname = 'site_build') then create role site_build; end if;
end $$;

grant usage on schema public to site_api, site_build;
-- API pública: não lê o texto de nada, não aprova, não edita e não apaga comentário.
grant select (id, slug, status) on publicacoes to site_api;
grant select on comentarios to site_api;
grant insert (publicacao_id, nome, texto, visitante) on comentarios to site_api;
grant select, insert, delete on curtidas to site_api;
-- Build do site: somente leitura das publicações.
grant select on publicacoes to site_build;

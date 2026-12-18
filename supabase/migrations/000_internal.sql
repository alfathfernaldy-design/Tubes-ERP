-- Skema internal: fungsi bantu yang TIDAK diekspos lewat API (PostgREST hanya membuka skema public)
create schema if not exists internal;
grant usage on schema internal to authenticated, anon;

create table internal.nomor_urut (prefix text primary key, n integer not null default 0);

create or replace function internal.gen_id(p_prefix text, p_digits int default 4)
returns text language plpgsql security definer set search_path = internal, public as $$
declare v int;
begin
  insert into internal.nomor_urut(prefix, n) values (p_prefix, 1)
  on conflict (prefix) do update set n = internal.nomor_urut.n + 1
  returning n into v;
  return p_prefix || '-' || lpad(v::text, p_digits, '0');
end $$;
grant execute on function internal.gen_id(text, int) to authenticated;

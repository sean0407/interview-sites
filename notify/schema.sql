-- 等候名單。每個品牌各有自己的資料庫，結構相同。用資料庫擁有者執行一次。
-- 執行前先用 SQL 建立網站用的帳號：create role notify_web login password '…';
-- 不要在 Neon 主控台按鈕建立，那樣建的帳號讀得到所有資料（最後的檢查會擋下並全部取消）。
-- 這個帳號只能呼叫下面三個函式，讀不到名單，
-- 所以網站的密鑰外洩也倒不出 Email。
begin;

-- Email 的格式和 src/email.js 是同一條，改一邊要改另一邊（測試會比對）。
create table waitlist (
  email       text primary key check (email = lower(email) and length(email) between 6 and 254 and email ~ '^[a-z0-9_][a-z0-9_.+''&=~-]*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$'),
  place       text not null check (place in ('practice', 'price', 'score', 'cost')),
  notice      text not null check (length(notice) <= 10), -- 登記時看到的說明版本
  created_at  timestamptz not null default now(),
  notified_at timestamptz                                  -- 開放通知寄出的時間
);
revoke all on waitlist from public;

-- 重複登記：以最後一次為準，因為對方又看過並同意了一次新的說明。
create function notify_add(p_email text, p_place text, p_notice text) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into public.waitlist (email, place, notice) values (p_email, p_place, p_notice)
  on conflict (email) do update set place = excluded.place, notice = excluded.notice, created_at = now(), notified_at = null;
$$;

create function notify_forget(p_email text) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  delete from public.waitlist where email = p_email;
$$;

-- 通知寄出後 30 天、登記後 12 個月，先到先刪。
create function notify_sweep() returns integer
language sql security definer set search_path = pg_catalog, pg_temp as $$
  with gone as (
    delete from public.waitlist
    where notified_at <= now() - interval '30 days' or created_at <= now() - interval '12 months'
    returning 1
  ) select count(*)::int from gone;
$$;

revoke all on function notify_add(text, text, text), notify_forget(text), notify_sweep() from public;
grant execute on function notify_add(text, text, text), notify_forget(text), notify_sweep() to notify_web;

do $$ begin
  if has_table_privilege('notify_web', 'public.waitlist', 'select') or has_table_privilege('notify_web', 'public.waitlist', 'insert, update, delete, truncate') then
    raise exception 'notify_web 讀得到或改得到名單，已全部取消。請改用 SQL 的 create role 重建這個帳號。';
  end if;
end $$;

commit;

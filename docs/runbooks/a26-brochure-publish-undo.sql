-- Takes supabase/migrations/20261231500000_brochure_publish.sql back. First switch admin_brochure_publish off and take
-- BROCHURES_IN_NEW_ADMIN away from the configurator server. It stops if a brochure is offline: that page would be drawn
-- again. What was published stays published; who agreed at the client is lost, so copy brochures.publish_requests first.
begin;
do $$
begin
  if exists (select 1 from brochures.published p where p.offline and p.taken_down_at is not null) then
    raise exception 'a brochure is offline: bring it back to its earlier page, or remove its file from the brochure site, first';
  end if;
end $$;
drop function public.admin_brochure(text, text, text);
drop function public.admin_brochures_offline();
drop function public.admin_request_brochure_publish(text, text, text, text, text, bigint, text, date, text, timestamptz, text);
drop function public.admin_take_down_brochure(text, text, text, boolean, text, timestamptz, text);
drop function brochures.take_publish(uuid);
drop function brochures.finish_publish(uuid, text, jsonb, text);
drop function app_auth.brochure_history(brochures.publish_requests);
drop function app_auth.brochure_agreed(text, text);
drop function app_auth.brochure_requests_expired(text, text, text);
drop function app_auth.brochure_locked(text, text, text);
drop function app_auth.require_brochure_publisher();
drop trigger published_live_again on brochures.published;
drop function app_auth.brochure_live_again();
drop table brochures.publish_requests;
alter table brochures.published drop column offline;
commit;

-- To stop prices and Arabic names being changed in the admin, after
-- supabase/migrations/20261231490000_car_prices_writes.sql. A live change: only on the owner's yes. Run the whole
-- file at once in the SQL editor. A second run changes nothing. Proven by supabase/tests/0089.
--
-- Switch the flag admin_car_prices off first. The four functions stay and nobody may call them: a car's page then has
-- its table of prices, to look at only. No price, name or
-- history is changed: a wrong price is put right by setting the earlier one, which its history shows. The columns
-- stay, because they say what somebody typed, and the import goes on leaving that alone.
-- To switch it on again: the four `grant execute` lines of the migration.
revoke execute on function public.admin_car_prices(uuid) from authenticated;
revoke execute on function public.admin_set_trim_price(uuid, text, timestamptz, numeric, boolean, boolean, text, date, text) from authenticated;
revoke execute on function public.admin_remove_trim_price(uuid, text, timestamptz, text) from authenticated;
revoke execute on function public.admin_set_car_arabic_name(uuid, text, text, text) from authenticated;

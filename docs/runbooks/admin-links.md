# Runbook: the admin's Links page

`/links`: the links the team hands out. Every active staff member may open it. It isn't an area of its own: it is listed after the Overview (`MENU_PAGES` in `apps/admin/lib/areas.ts`). Code: `apps/admin/app/links/`.

## The flag

`admin_links` in PostHog, for the fixed distinct id `admin-portal`. Off, missing or unreachable: `/links` answers "There's no admin page at this address", the menu and the search don't have it, no link is read and every action is refused.

## Who does what

- **Sees:** everybody (area overview, read). A link for some roles is seen by those and the owner only, also when somebody may change links; "Only the owner" is the owner's to choose. To anybody else it isn't there, and adding its address again isn't refused, so the owner can find one address twice. A hidden link is seen only by who may change it. The database decides, in `public.admin_staff_links`.
- **Changes, hides, puts in order:** owner, operations and marketing (area brochures, write), through `admin-mutate`. If somebody else saved first, nothing is written and the form keeps what was typed.
- **Presses "Check now":** everybody.

A link that is taken down, hidden or didn't answer has no Copy, WhatsApp or Email. One in "Team only" can't be sent. The digital brochures and the configurators are only counted here; their links are on their own pages.

## "Check now"

The admin's server asks each link the person sees once, except those taken down and those checked in the last 30 seconds, six at a time, six seconds each. There is no timer. A page that asks for a password (401 or 403) works when the link says that it needs a password or a sign-in.

Because people type these addresses, the server is held to websites (`check.ts`): https on the usual port, never a number for a host; every address behind the name must be public, and the connection goes to exactly those; a redirect is followed three times at most, under the same rules. Only the status is read.

## Visits

From Analytics' "Our pages" (the last 30 days, kept ten minutes), for people who can open Analytics, when `admin_page_visits` and `admin_our_pages` are on. What counts a link is chosen in its form. "Visits aren't counted" is never 0.

## Log events

| Event                     | Level         | Meaning                                                                                                |
| ------------------------- | ------------- | ------------------------------------------------------------------------------------------------------ |
| `staff_links_read`        | info          | the list was read (`rows`)                                                                             |
| `staff_links_read_failed` | warn or error | `reason`: `PGRST202` (warn: the database hasn't the function), another code, `shape`, or an error name |
| `staff_links_checked`     | info          | `asked` and `failed`: how many                                                                         |
| `link_action_refused`     | warn          | the admin refused an action itself (`reason`)                                                          |

Never an address or a word of a link. Alert on `staff_links_read_failed` with `shape` or `42501`: any one.

## If a change says "This isn't switched on yet"

`admin-mutate` isn't deployed with the links' actions. Its README has the two commands.

# Runbook: the cars' small pictures (A12)

One picture of each car for the admin's own pages, 640 px wide, WebP. It is the first view the car's configurator opens with. Each market side of a car has its own. The configurator's frames, their keys and its public pages aren't touched.

## Switch it on

1. `20261231150000_car_pictures.sql` is applied: the private bucket `car-pictures`.
2. The configurator server answers `POST /api/internal/car-frame`, and `ADMIN_SERVER_SECRET` (24 characters or more) is the same there and in the admin's Vercel project (Production, Sensitive). `ADMIN_CONFIGURATOR_URL` is set in the admin.
3. `admin_car_pictures` in PostHog, for the distinct id `admin-portal`.
4. Nothing else: open the Catalogue as somebody who may change it (owner, operations, artist, tech), and the missing pictures make themselves.

Off, missing or unreachable, the flag means drawn cars, and both addresses below answer 404.

## Where they are

On the Catalogue's cards and rows, a brand's rows, and the car's page, for the market in the top bar. A car in two markets shows its main side's picture, or the other's when only that one is there; choosing a market shows that side's. A car without one is drawn in the same frame. If the bucket can't be listed, every car is drawn and none is made.

**They make themselves.** When somebody who may change the Catalogue opens a page of it, the cars listed there without a picture are made in the background, one after another, and each appears when it is ready. It goes on while the person moves through the admin, and stops when the tab is closed. A new car gets its picture the first time such a page lists it: today's cars come in through an import that runs outside the admin, so there is no earlier moment. No timer and no job does it.

**When one can't be made**, the car stays drawn and nobody is told, because there is nothing to do in the admin; the log has the reason. It isn't asked for again until the tab is closed. If the configurator is busy or not connected, the rest wait for the next page.

## The pictures behind an interaction's button

The Interactions tab of a car shows each button on two pictures of the car's turn, A and B: the numbers its settings name (`interactions[].positions[].frame`), in the colour and trim the configurator turns it in (`interactionBase`). They are asked for at `POST /api/internal/turn-frame`, one number at a time, made small the same way and kept in the same bucket as `turn/<brand>.<car>.<look>.<number>.webp`. The look is eight hex characters for the colour and trim, so another choice is another file. They need `20261231350000_turn_pictures.sql`.

Unlike a list, the tab says why a picture isn't there. "Another colour or trim than here" means the live settings changed after the admin's copy was taken: take the copy again. "Can't be fetched from the configurator yet" means the server is away, has another secret, or doesn't have the address yet. "Couldn't be made or read" with `StorageApiError` in the log means the migration isn't applied.

## How it works

| Address                        | Who                      | What                                                                                                                       |
| ------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `POST /catalogue/picture/make` | may change the Catalogue | asks the configurator server for one car's first view, makes it small, saves it. One car a request, 20 seconds, no retry   |
| `GET /catalogue/picture`       | may open the Catalogue   | the picture from the private bucket. The person's own browser keeps it for an hour; a picture made again has a new address |

Both read and write the bucket with the person's own token: the admin holds no service key. A protected car is opened on the configurator server, so its key never comes here.

**A first view that changes later isn't noticed.** The admin's copy of a car's settings is from the import, not live, so comparing with it would say nothing. To have a picture made again, delete its file (`<brand>.<car>.webp`) from the bucket in Supabase Storage; the next open makes it.

**Turn pictures.** The bucket also takes `turn/<brand>.<car>.<look>.<number>.webp` (`20261231350000_turn_pictures.sql`): one picture of the turn a car's interaction buttons sit on. The look is eight hex characters for the colour and trim it turns in, so another choice is another file. The same people see and save them.

## Log events

| Event                   | Level        | Meaning                                                                                                                                                                                                                       |
| ----------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `car_picture_asked`     | info / error | one request: `of` is `first_view` or `turn`; `result` is `made`, `none` (no such picture), `changed` (another colour or trim by now), `busy`, `not_connected` or `failed`; `reason` is a code, `ms` how long. Never which car |
| `car_picture_missing`   | warn         | a page asked for a picture that isn't in the bucket                                                                                                                                                                           |
| `car_pictures_unlisted` | warn         | the bucket couldn't be listed: every car is drawn                                                                                                                                                                             |

Alert on `car_picture_asked` with `failed` more than five times in ten minutes. `not_connected` with `http_401` means the two secrets differ; with `http_503`, the configurator server has none.

## Switch it off

Turn the flag off. To forget the pictures too, empty the bucket in Supabase Storage.

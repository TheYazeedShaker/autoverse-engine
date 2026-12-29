# Runbook: the cars' small pictures (A12)

One picture of each car for the admin's own pages, 640 px wide, WebP. It is the first view the car's configurator opens with. Each market side of a car has its own. The configurator's frames, their keys and its public pages aren't touched.

## Switch it on

1. `20261231150000_car_pictures.sql` is applied: the private bucket `car-pictures`.
2. The configurator server answers `POST /api/internal/car-frame`, and `ADMIN_SERVER_SECRET` (24 characters or more) is the same there and in the admin's Vercel project (Production, Sensitive). `ADMIN_CONFIGURATOR_URL` is set in the admin.
3. `admin_car_pictures` in PostHog, for the distinct id `admin-portal`.
4. Somebody who may change the Catalogue (owner, operations, artist, tech) presses "Make missing pictures" and keeps the page open.

Off, missing or unreachable, the flag means drawn cars, and both addresses below answer 404.

## How it works

| Address                        | Who                      | What                                                                                                                               |
| ------------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `POST /catalogue/picture/make` | may change the Catalogue | asks the configurator server for one car's first view, makes it small, saves it. One car a request, 20 seconds, no retry, no timer |
| `GET /catalogue/picture`       | may open the Catalogue   | the picture from the private bucket. The person's own browser keeps it for an hour; a picture made again has a new address         |

Both read and write the bucket with the person's own token: the admin holds no service key. A protected car is opened on the configurator server, so its key never comes here.

When a car's first view changes in the configurator, make its picture again: nothing does it by itself.

## Log events

| Event                   | Level        | Meaning                                                                                                                                          |
| ----------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `car_picture_asked`     | info / error | one request: `result` is `made`, `none` (no first view), `busy`, `not_connected` or `failed`; `reason` is a code, `ms` how long. Never which car |
| `car_picture_missing`   | warn         | a page asked for a picture that isn't in the bucket                                                                                              |
| `car_pictures_unlisted` | warn         | the bucket couldn't be listed: every car is drawn                                                                                                |

Alert on `car_picture_asked` with `failed` more than five times in ten minutes. `not_connected` with `http_401` means the two secrets differ; with `http_503`, the configurator server has none.

## Switch it off

Turn the flag off. To forget the pictures too, empty the bucket in Supabase Storage.

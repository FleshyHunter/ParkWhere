# 🚗 ParkWhere

**"LTA tells you if it's full. We tell you if it's tight."**

ParkWhere is a community-driven parking app designed for the Singaporean driver. While standard apps focus solely on real-time lot availability, we bridge the gap by providing "driver-intelligence"-crowdsourced reviews on ramp widths, lighting, and those notorious narrow corners.

## Commands
#### Run server commands

From the base directory of this project, run the following commands
```
npm install
npm run server // Runs the node.js server
npm run client // Runs the React server
npm run all // Runs both node.js and React server
```


## Additional Requirements
A `.env` file is required at the base directory of this project, along with the following variables:
- MONGODB_URI
- URL
- FRONT_END_URL
- VITE_API_URL (Optional in development mode, required when deployed)
- VITE_WEB_PUSH_PUBLIC_KEY (Optional, required to create browser push subscriptions)
- WEB_PUSH_PRIVATE_KEY (Optional, required on the server to sign remote push messages)
- WEB_PUSH_SUBJECT (Optional, recommended `mailto:` contact used for VAPID configuration)
- LTA_DATAMALL_KEY
- DATA_GOV_SG_KEY
- GOOGLE_PLACES_KEY
- URA_DATA_SERVICE_API_KEY
- STRIPE_SECRET_KEY
- JWT_SECRET
- GMAIL_ADDRESS
- GMAIL_PASSWORD

### Push notifications setup
The client now includes a browser push notifications manager and a service worker at `client/public/push-notifications-sw.js`.

To enable real push subscriptions in the browser:
1. Generate a Web Push VAPID key pair.
2. Add the public key to `.env` as `VITE_WEB_PUSH_PUBLIC_KEY`.
3. Add the private key to `.env` as `WEB_PUSH_PRIVATE_KEY`.
4. Optionally add `WEB_PUSH_SUBJECT=mailto:your-email@example.com`.
5. Serve the client over `https` or `localhost`, since the Notifications and Service Worker APIs require a secure context.

You can generate a matching VAPID key pair with:
```
npm run generate:web-push-keys -w server
```

This prints the exact `.env` entries to paste into your local configuration.

Without `VITE_WEB_PUSH_PUBLIC_KEY`, the UI can still request notification permission and send a local test notification, but it will not create a remote push subscription.

Without `WEB_PUSH_PRIVATE_KEY`, the server cannot sign remote push messages even if the browser has an active subscription.

Authenticated browsers now store their push subscriptions in MongoDB through `/api/user/push-subscription`, can remove them when unsubscribing, and can trigger a real remote test push through `/api/user/push-subscription/test`.

### Google Places API setup
The Reviews feature pulls reviews from Google's **Places API (New)** using `GOOGLE_PLACES_KEY`. Before the integration will return data:
1. Create a Google Cloud project and an API key.
2. Enable **Places API (New)** at https://console.developers.google.com/apis/api/places.googleapis.com/overview
3. Paste the key into `.env` as `GOOGLE_PLACES_KEY`.

If the key is missing or the API is disabled, the in-app review CRUD still works — the UI simply shows "N/A" for the Google rating and an empty Google reviews section. Server-side errors are logged once and negative-cached for 5 minutes to avoid retry storms.

## Carpark Listings API

The carpark listings are served from a server-side snapshot cache (5-minute TTL) combined with a live LTA availability feed refreshed every minute. All endpoints below are under `/api/carpark`.

### Browse endpoints (`/api/carpark/listings/...`)

| Method | Path | Description |
|---|---|---|
| GET | `/listings` | Full combined listing (all carparks) — kept for backward compatibility |
| GET | `/listings/nearby?lat=<lat>&lng=<lng>&limit=<n>` | Top `n` nearest carparks (default 8) sorted by Haversine distance. Optionally filter by `distance=<km>`. |
| GET | `/listings/az-letters` | Returns the set of first letters that have at least one car-lot carpark (e.g. `{ letters: ["A","B",...] }`). |
| GET | `/listings/az?letter=<L>` | Carparks whose name starts with letter `L` (A–Z or `#` for non-alpha). |
| GET | `/listings/search?q=<query>` | Full-text search across carpark code, name, address and area (minimum 2 characters). |

The browse page lazy-loads each section independently — nearby fetches only on location grant, A–Z fetches per letter click, and search debounces 300 ms before querying the server.

### Details endpoint

| Method | Path | Description |
|---|---|---|
| GET | `/details/:source/:code` | Full details for a single carpark (rates, lots, attributes). |

---

## Reviews API
The Reviews module lets users post reviews on carparks (referenced by their LTA `CarParkID` or URA `ppCode`) and merges in up to five Google reviews for the same carpark.

### Authentication
All write endpoints expect the caller's user id in an `x-user-id` request header (the same convention used by `/api/user`). The frontend stores this in `localStorage` under `carpark-auth-user` after login.

### User-facing endpoints (`/api/review`)
| Method | Path | Description |
|---|---|---|
| GET  | `/api/review?carparkId=<id>&carparkSource=LTA\|URA&carparkName=<optional>` | List in-app + Google reviews for a carpark |
| GET  | `/api/review/me` | List the authenticated user's own reviews |
| POST | `/api/review` | Create a review (auth required) |
| PATCH | `/api/review/:id` | Update a review (owner only) |
| DELETE | `/api/review/:id` | Soft-delete a review (owner only) |

### Admin endpoints (`/api/admin/review`)
| Method | Path | Description |
|---|---|---|
| GET    | `/api/admin/review`     | List all reviews across all carparks |
| DELETE | `/api/admin/review/:id` | Soft-delete any review (moderation) |

### Review payload (POST / PATCH body)
```json
{
  "carparkId": "TESTCP1",
  "carparkSource": "LTA",
  "carparkName": "Wheelock Place",
  "rating": 5,
  "title": "Great",
  "body": "Wide ramps, well lit.",
  "tags": ["Well-lit", "Spacious"]
}
```
- `rating` is an integer 1–5.
- `body` is required and capped at 2000 characters.
- `title` is optional (max 200 characters).
- `tags` is optional, capped at 5, and must come from the fixed whitelist: `Well-lit`, `Tight Parking`, `EV Charging`, `Family-Friendly`, `Sheltered`, `Clean`, `Spacious`, `Affordable`, `Killer Kerbs`, `Narrow Entrance`. Duplicates are silently deduped server-side.
- On `PATCH`, only `rating`, `title`, `body`, and `tags` may be changed.

### Response shape (GET list)
```json
{
  "carparkId": "TESTCP1",
  "carparkSource": "LTA",
  "appReviews": [ { "source": "app", "_id": "...", "userName": "...", "rating": 5, "body": "...", "tags": ["Well-lit"], ... } ],
  "googleReviews": [ { "source": "google", "externalId": "...", "author": "...", "rating": 4, "body": "...", "relativeTime": "2 years ago" } ],
  "appAverageRating": 4.5,
  "googlePlace": { "placeId": "...", "displayName": "...", "rating": 4.1, "userRatingCount": 8 }
}
```
Each review carries a `source` field (`"app"` or `"google"`) so the frontend can clearly distinguish between in-app reviews and Google reviews.

### Caching
Google Places lookups are cached in-memory per carpark with a 24-hour TTL on success and a 5-minute TTL on error, so the integration does not hit the Places API on every request.

### Google review filtering (client-side)
On the carpark detail page, Google reviews are filtered to those whose title or body mentions "carpark", "car park", or "parking". Google returns reviews for the matched place overall (e.g. a mall), so this keeps the feed focused on parking-relevant feedback. The filter runs in the frontend; the API still returns the full raw Google review list.
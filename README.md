# 🚗 Carpark-Kaki

**"LTA tells you if it's full. We tell you if it's tight."**

Carpark-Kaki is a community-driven parking app designed for the Singaporean driver. While standard apps focus solely on real-time lot availability, we bridge the gap by providing "driver-intelligence"—crowdsourced reviews on ramp widths, lighting, and those notorious narrow corners.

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
- MONGODB_USERNAME
- MONGODB_PASSWORD
- MONGODB_CLUSTERNAME
- MONGODB_DBNAME
- URL
- FRONT_END_URL
- VITE_API_URL (Optional in development mode, required when deployed)
- LTA_DATAMALL_KEY
- DATA_GOV_SG_KEY
- GOOGLE_PLACES_KEY
- JWT_SECRET

### Google Places API setup
The Reviews feature pulls reviews from Google's **Places API (New)** using `GOOGLE_PLACES_KEY`. Before the integration will return data:
1. Create a Google Cloud project and an API key.
2. Enable **Places API (New)** at https://console.developers.google.com/apis/api/places.googleapis.com/overview
3. Paste the key into `.env` as `GOOGLE_PLACES_KEY`.

If the key is missing or the API is disabled, the in-app review CRUD still works — the UI simply shows "N/A" for the Google rating and an empty Google reviews section. Server-side errors are logged once and negative-cached for 5 minutes to avoid retry storms.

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
  "body": "Wide ramps, well lit."
}
```
- `rating` is an integer 1–5.
- `body` is required and capped at 2000 characters.
- `title` is optional (max 200 characters).
- On `PATCH`, only `rating`, `title`, and `body` may be changed.

### Response shape (GET list)
```json
{
  "carparkId": "TESTCP1",
  "carparkSource": "LTA",
  "appReviews": [ { "source": "app", "_id": "...", "userName": "...", "rating": 5, "body": "...", ... } ],
  "googleReviews": [ { "source": "google", "externalId": "...", "author": "...", "rating": 4, "body": "...", "relativeTime": "2 years ago" } ],
  "appAverageRating": 4.5,
  "googlePlace": { "placeId": "...", "displayName": "...", "rating": 4.1, "userRatingCount": 8 }
}
```
Each review carries a `source` field (`"app"` or `"google"`) so the frontend can clearly distinguish between in-app reviews and Google reviews.

### Caching
Google Places lookups are cached in-memory per carpark with a 24-hour TTL on success and a 5-minute TTL on error, so the integration does not hit the Places API on every request.
const axios = require('axios');

const MAX_PLACE_PHOTOS = 4;

async function fetchPhotoUri(photoName, maxHeightPx = 720) {
    if (!photoName) {
        return null;
    }

    const url = `https://places.googleapis.com/v1/${photoName}/media`;
    const response = await axios.get(url, {
        params: {
            key: process.env.GOOGLE_PLACES_KEY,
            maxHeightPx,
            skipHttpRedirect: true,
        },
    });

    return response.data && response.data.photoUri ? response.data.photoUri : null;
}

async function normalizePlacePhotos(rawPhotos) {
    const photos = Array.isArray(rawPhotos) ? rawPhotos.slice(0, MAX_PLACE_PHOTOS) : [];
    const normalized = await Promise.all(photos.map(async (photo) => ({
        photoUri: await fetchPhotoUri(photo.name),
        googleMapsUri: photo.googleMapsUri || null,
        widthPx: photo.widthPx || null,
        heightPx: photo.heightPx || null,
        authorAttributions: Array.isArray(photo.authorAttributions)
            ? photo.authorAttributions.map((author) => ({
                displayName: author.displayName || null,
                uri: author.uri || null,
            }))
            : [],
    })));

    return normalized.filter((photo) => photo.photoUri);
}

// Resolves a free-text query (e.g. carpark name + "Singapore") to a Google Place ID
// using the Places API (New) :searchText endpoint.
async function resolvePlaceId(query) {
    const url = 'https://places.googleapis.com/v1/places:searchText';
    const response = await axios.post(
        url,
        { textQuery: query },
        {
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': process.env.GOOGLE_PLACES_KEY,
                'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress'
            }
        }
    );

    const places = response.data && response.data.places;
    if (!Array.isArray(places) || places.length === 0) {
        return null;
    }

    return {
        placeId: places[0].id,
        displayName: places[0].displayName && places[0].displayName.text,
        formattedAddress: places[0].formattedAddress
    };
}

// Fetches reviews + aggregate rating for a given Place ID using the
// Places API (New) places/{place_id} endpoint.
async function fetchPlaceDetails(placeId) {
    const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`;
    const response = await axios.get(url, {
        headers: {
            'X-Goog-Api-Key': process.env.GOOGLE_PLACES_KEY,
            'X-Goog-FieldMask': 'id,displayName,rating,userRatingCount,reviews,photos,googleMapsLinks,googleMapsUri'
        }
    });

    return response.data || null;
}

// Public helper: given a free-text query, return a normalized object
// shaped like { placeId, displayName, rating, userRatingCount, reviews: [normalized] }.
// Each normalized review matches the in-app review shape (source: 'google').
async function fetchGoogleReviewsForPlace(query) {
    if (!query || typeof query !== 'string' || query.trim().length === 0) {
        return null;
    }

    console.log(`[${new Date().toLocaleTimeString()}] [Google Places Reviews] Fetching reviews for "${query}"...`);

    try {
        const place = await resolvePlaceId(query);
        if (!place || !place.placeId) {
            console.log(`[${new Date().toLocaleTimeString()}] [Google Places Reviews] No place match for "${query}".`);
            return {
                placeId: null,
                displayName: null,
                rating: null,
                userRatingCount: 0,
                reviews: []
            };
        }

        const details = await fetchPlaceDetails(place.placeId);
        const rawReviews = (details && Array.isArray(details.reviews)) ? details.reviews : [];
        const normalizedPhotos = await normalizePlacePhotos(details && details.photos);

        const normalizedReviews = rawReviews.map((r) => ({
            source: 'google',
            externalId: r.name || null,
            author: (r.authorAttribution && r.authorAttribution.displayName) || 'Google User',
            authorPhoto: (r.authorAttribution && r.authorAttribution.photoUri) || null,
            rating: typeof r.rating === 'number' ? r.rating : null,
            body: (r.text && r.text.text) || (r.originalText && r.originalText.text) || '',
            createdAt: r.publishTime || null,
            relativeTime: r.relativePublishTimeDescription || null,
            googleMapsUri: r.googleMapsUri || null,
        }));

        console.log(`[${new Date().toLocaleTimeString()}] [Google Places Reviews] Fetched ${normalizedReviews.length} review(s) for "${query}".`);

        return {
            placeId: place.placeId,
            displayName: (details && details.displayName && details.displayName.text) || place.displayName || null,
            rating: (details && typeof details.rating === 'number') ? details.rating : null,
            userRatingCount: (details && details.userRatingCount) || 0,
            photos: normalizedPhotos,
            googleMapsUri: (details && details.googleMapsUri) || null,
            reviewsUri: (details && details.googleMapsLinks && details.googleMapsLinks.reviewsUri) || null,
            photosUri: (details && details.googleMapsLinks && details.googleMapsLinks.photosUri) || null,
            reviews: normalizedReviews
        };
    } catch (error) {
        const detail = error.response && error.response.data ? JSON.stringify(error.response.data) : error.message;
        console.error(`[Google Places Reviews] Error for "${query}":`, detail);
        return null;
    }
}

module.exports = fetchGoogleReviewsForPlace;

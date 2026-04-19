require('dotenv').config({ path: '../.env' });

const { configureWebPush } = require('./config/webPush');

// const requiredEnvVars = ['MONGODB_URI', 'URL', 'FRONT_END_URL', 'VITE_API_URL', 'VITE_WEB_PUSH_PUBLIC_KEY', 'WEB_PUSH_PRIVATE_KEY', 'WEB_PUSH_SUBJECT', 'LTA_DATAMALL_KEY', 'DATA_GOV_SG_KEY', 'GOOGLE_PLACES_KEY', 'URA_DATA_SERVICE_API_KEY', 'JWT_SECRET', 'GMAIL_ADDRESS', 'GMAIL_PASSWORD'];

// try {
//     let missingEnvVars = [];
//     for (const varName of requiredEnvVars) {
//         if (!process.env[varName]) {
//             missingEnvVars.push(varName);
//         }
//     }
//     if (missingEnvVars.length != 0) {
//         throw new Error(`Missing required environment variable: ${missingEnvVars}. Please add it to your .env file or environment configuration.`);
//     }
//     console.log('All required environment variables are present and valid.');
// } catch (error) {
//     console.error(error.message);
//     process.exit(1);
// }

const webPushConfig = configureWebPush();
if (webPushConfig.configured) {
    console.log('Web Push VAPID keys configured.');
} else {
    console.log('Web Push VAPID keys not configured. Set VITE_WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY to enable remote push delivery.');
}

console.log("Starting...");

// NodeJS uses the CommonJS module system (i.e. the "require()") 
// as opposed to ES6 modules (similar concept) but different syntax 
const express = require("express");
const expressLayouts = require("express-ejs-layouts");
const bodyParser = require("body-parser");
const cors = require("cors");
const cookieParser = require('cookie-parser');
const app = express();
const port = 3000;

const connectDB = require('./config/db');
const { getDBStatus } = require('./config/db');
const {
    ensureMockAdminAccount,
    ensureCarparkCsvData,
    ensureURAParkingPlacesData,
    ensureEVChargingPointsData,
    syncGenericCarparkData,
    syncCarparkRatesData
} = require('./models/createInitialData');
const { startEVChargingSyncJobs } = require('./handlers/api_ev_charging.handlers');
const { startAdExpiryReminderJob } = require('./handlers/api_admin_ad.handlers');
const { startLTACarparkSyncJob } = require('./handlers/api_carpark.handlers');

let startupPromise = null;
let startupCompleted = false;

if (require.main === module) {
    initializeSeedData().catch((error) => {
        console.error('Failed to initialize seed data:', error.message);
    });

    app.listen(port, () => {
        console.log(`Example app listening at ${process.env.URL}`);
    });
}

function shouldRunHeavyStartupTasks() {
    return !process.env.VERCEL;
}

async function ensureStartup() {
    if (startupCompleted) {
        return;
    }

    if (!startupPromise) {
        startupPromise = initializeSeedData()
            .then(() => {
                startupCompleted = true;
            })
            .catch((error) => {
                console.error('Failed to initialize seed data:', error.message);
                throw error;
            })
            .finally(() => {
                startupPromise = null;
            });
    }

    return startupPromise;
}

async function initializeSeedData() {
    try {
        await connectDB();
    } catch (error) {
        console.error(`MongoDB unavailable at startup: ${error.message}`);
        console.error('Continuing without DB-backed seed sync. API server remains available.');
        return;
    }

    // Always populate the LTA live availability cache on startup.
    // The cron is skipped on Vercel (see startLTACarparkSyncJob), but the
    // immediate fetch still runs so the cache isn't empty on the first request.
    startLTACarparkSyncJob();

    if (!shouldRunHeavyStartupTasks()) {
        return;
    }

    await ensureMockAdminAccount();
    await ensureCarparkCsvData();
    await ensureURAParkingPlacesData();
    await ensureEVChargingPointsData().catch((error) => {
        console.error(`[EVChargingPointsSeed] startup seed failed: ${error.message}`);
        return null;
    });
    await syncGenericCarparkData();
    await syncCarparkRatesData().catch((error) => {
        console.error(`[CarparkRatesSync] startup sync failed: ${error.message}`);
        return null;
    });

    startEVChargingSyncJobs();
    startAdExpiryReminderJob();
}

// Configure CORS to allow requests from the frontend
const configuredFrontEndUrl = String(process.env.FRONT_END_URL || '').trim();
const allowedOrigins = new Set(
    [configuredFrontEndUrl, 'http://localhost:5173', 'http://localhost:3000']
        .map((origin) => String(origin || '').trim())
        .filter(Boolean)
);

function isAllowedOrigin(origin) {
    const normalizedOrigin = String(origin || '').trim();

    if (!normalizedOrigin) {
        return true;
    }

    if (allowedOrigins.has(normalizedOrigin) || /^http:\/\/localhost:\d+$/.test(normalizedOrigin)) {
        return true;
    }

    if (/^https:\/\/[a-z0-9-]+-client\.vercel\.app$/i.test(normalizedOrigin)) {
        return true;
    }

    if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalizedOrigin) && normalizedOrigin.includes('-client')) {
        return true;
    }

    return false;
}

app.use(cors({
    origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
            callback(null, true);
            return;
        }

        callback(new Error('Not allowed by CORS'));
    },
    credentials: true
}));

// can be placed anywhere 
app.set("view engine", "ejs");

const path = require('path');
app.set('views', path.join(__dirname, '/views'));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Enable express-ejs-layouts middleware
app.use(expressLayouts);

// Set default layout 'layouts/main' with express-ejs-layouts package
app.set('layout', 'layouts/main');

// Built-in middleware for parsing JSON data
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Built-in middleware for parsing URL-encoded form data
app.use(express.urlencoded({ extended: true })); // 'extended: true' allows for rich objects and arrays

app.use((req, res, next) => {
    ensureStartup()
        .then(() => next())
        .catch(() => next());
});

app.get('/', (req, res) => {
    const dbStatus = getDBStatus();

    res.render('index', {
        title: 'Server Running',
        serverStatus: 'Online',
        startedAt: new Date().toISOString(),
        apiBasePath: '/api',
        dbStatus,
    });
});

const apiUserRoutes = require('./routes/api_user.routes');
const apiAdminUserRoutes = require('./routes/api_admin_user.routes');
const apiCarparkRoutes = require('./routes/api_carpark.routes');
const apiReviewRoutes = require('./routes/api_review.routes');
const apiAdminReviewRoutes = require('./routes/api_admin_review.routes');
const apiAdminCarparkRoutes = require('./routes/api_admin_carpark.routes');
const apiTrafficRoutes = require('./routes/api_traffic.routes');
const apiBusinessAuthRoutes = require('./routes/api_business_auth.routes');
const apiBusinessAdRoutes = require('./routes/api_business_ad.routes');
const apiAdminAdRoutes = require('./routes/api_admin_ad.routes');
const apiAdRoutes = require('./routes/api_ad.routes');
const apiEVChargingRoutes = require('./routes/api_ev_charging.routes');
app.use('/api/user', apiUserRoutes);
app.use('/api/admin/user', apiAdminUserRoutes);
app.use('/api/carpark', apiCarparkRoutes);
app.use('/api/review', apiReviewRoutes);
app.use('/api/admin/review', apiAdminReviewRoutes);
app.use('/api/admin/carpark', apiAdminCarparkRoutes);
app.use('/api/traffic', apiTrafficRoutes);
app.use('/api/business/auth', apiBusinessAuthRoutes);
app.use('/api/business/ad', apiBusinessAdRoutes);
app.use('/api/admin/ad', apiAdminAdRoutes);
app.use('/api/ad', apiAdRoutes);
app.use('/api/ev-charging', apiEVChargingRoutes);

module.exports = app;

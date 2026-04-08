require('dotenv').config({ path: '../.env' });

const requiredEnvVars = ['MONGODB_USERNAME', 'MONGODB_PASSWORD', 'MONGODB_CLUSTERNAME', 'MONGODB_DBNAME', 'URL', 'FRONT_END_URL', 'LTA_DATAMALL_KEY', 'DATA_GOV_SG_KEY', 'GOOGLE_PLACES_KEY', 'JWT_SECRET'];

try {
    let missingEnvVars = [];
    for (const varName of requiredEnvVars) {
        if (!process.env[varName]) {
            missingEnvVars.push(varName);
        }
    }
    if (missingEnvVars.length != 0) {
        throw new Error(`Missing required environment variable: ${missingEnvVars}. Please add it to your .env file or environment configuration.`);
    }
    console.log('All required environment variables are present and valid.');
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

// NodeJS uses the CommonJS module system (i.e. the "require()") 
// as opposed to ES6 modules (similar concept) but different syntax 
const express = require("express");
const expressLayouts = require("express-ejs-layouts");
const bodyParser = require("body-parser");
const cors = require("cors");
const session = require('express-session');
const app = express();
const port = 3000;

const connectDB = require('./config/db');
connectDB(); // Connect to MongoDB via mongoose

// Configure CORS to allow requests from the frontend
app.use(cors({
    origin: ['http://localhost:5173', 'http://localhost:3000'],
    credentials: true
}));

app.use(session({
    secret: process.env.JWT_SECRET || 'carpark-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24,
    },
}));

// can be placed anywhere 
app.set("view engine", "ejs");

const path = require('path');
app.set('views', path.join(__dirname, '/views'));

// Enable express-ejs-layouts middleware
app.use(expressLayouts);

// Set default layout 'layouts/main' with express-ejs-layouts package
app.set('layout', 'layouts/main');

// Built-in middleware for parsing JSON data
app.use(express.json());

// Built-in middleware for parsing URL-encoded form data
app.use(express.urlencoded({ extended: true })); // 'extended: true' allows for rich objects and arrays

// app.get("/", (req, res) => { 
//     res.render("index");
// });

const apiUserRoutes = require('./routes/api_user.routes');
const apiAdminUserRoutes = require('./routes/api_admin_user.routes');
const apiCarparkRoutes = require('./routes/api_carpark.routes');
const apiReviewRoutes = require('./routes/api_review.routes');
const apiAdminReviewRoutes = require('./routes/api_admin_review.routes');
app.use('/api/user', apiUserRoutes);
app.use('/api/admin/user', apiAdminUserRoutes);
app.use('/api/carpark', apiCarparkRoutes);
app.use('/api/review', apiReviewRoutes);
app.use('/api/admin/review', apiAdminReviewRoutes);

app.listen(port, () => { 
    console.log(`Example app listening at http://localhost:${port}`); 
}); 

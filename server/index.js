require('dotenv').config({ path: '../.env' });

const requiredEnvVars = ['MONGODB_USERNAME', 'MONGODB_PASSWORD', 'MONGODB_CLUSTERNAME', 'MONGODB_DBNAME', 'URL', 'FRONT_END_URL', 'LTA_DATAMALL_KEY', 'DATA_GOV_SG_KEY'];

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
const app = express();
const port = 3000;

const connectDB = require('./config/db');
connectDB(); // Connect to MongoDB via mongoose

// Configure CORS to allow requests from the frontend
app.use(cors({
    origin: ['http://localhost:5173', 'http://localhost:3000'],
    credentials: true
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

/**
 * @swagger
 * /:
 *   get:
 *     description: Server-side home page
 *     responses:
 *       200:
 *         description: Returns the server-side home page
 */
app.get("/", (req, res) => { 
    res.render("index");
});

const userRoutes = require('./routes/user.routes');
const carparkRoutes = require('./routes/carpark.routes');
app.use('/user', userRoutes);
app.use('/carpark', carparkRoutes);

// Swagger API documentor
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');

const swaggerOptions = {
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'IS3108 Carpark Project',
            version: '1.0.0',
        },
    },
    // Path to the API docs (can be your main file or a folder of routes)
    apis: [path.join(__dirname, 'index.js'), path.join(__dirname, 'routes', '*.js')], 
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);

// Serve the Swagger UI at /api-docs
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { explorer: true }));

app.listen(port, () => { 
    console.log(`Example app listening at http://localhost:${port}`); 
}); 

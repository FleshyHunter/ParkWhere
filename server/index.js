// NodeJS uses the CommonJS module system (i.e. the "require()") 
// as opposed to ES6 modules (similar concept) but different syntax 
const express = require("express");
const expressLayouts = require("express-ejs-layouts");
const bodyParser = require("body-parser");
const app = express(); 
const port = 3000; 

// can be placed anywhere 
app.set("view engine", "ejs");

// Enable express-ejs-layouts middleware
app.use(expressLayouts);

// Set default layout 'layouts/main' with express-ejs-layouts package
app.set('layout', 'layouts/main');

// Built-in middleware for parsing JSON data
app.use(express.json());

// Built-in middleware for parsing URL-encoded form data
app.use(express.urlencoded({ extended: true })); // 'extended: true' allows for rich objects and arrays

app.get("/", (req, res) => { 
    res.render("index");
});

app.listen(port, () => { 
    console.log(`Example app listening at http://localhost:${port}`); 
}); 

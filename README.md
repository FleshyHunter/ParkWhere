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
- JWT_SECRET
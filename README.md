# 🚗 Carpark-Kaki

**"LTA tells you if it's full. We tell you if it's tight."**

Carpark-Kaki is a community-driven parking app designed for the Singaporean driver. While standard apps focus solely on real-time lot availability, we bridge the gap by providing "driver-intelligence"—crowdsourced reviews on ramp widths, lighting, and those notorious narrow corners.

## Commands
#### Run node.js server

From the base directory of this project, run the following commands
```
npm install
cd server
node index.js
```

## Additional Requirements
A `.env` file is required at the base directory of this project, along with the following variables:
- MONGODB_USERNAME
- MONGODB_PASSWORD
- MONGODB_CLUSTERNAME
- MONGODB_DBNAME
- LTA_DATAMALL_KEY
- DATA_GOV_SG_KEY

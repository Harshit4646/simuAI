# SimuCity AI — Intelligent Smart City Digital Twin & Multi-Agent Simulation Platform

SimuCity AI is a full-stack Smart City Digital Twin, Urban Infrastructure Simulation, and Multi-Agent Decision-Support Platform. Users can create virtual cities or import bounded OpenStreetMap regions, visualize cities in 2D (Leaflet) and a standalone editable 3D environment (React Three Fiber/Three.js), manage urban infrastructure, build isolated what-if scenarios, execute traffic, energy/water, and facility accessibility simulations, and review explainable recommendations from specialized AI agents.

## Monorepo Structure

```text
SimuCity-AI/
├── frontend/             # React + TypeScript + Vite + Tailwind CSS + Leaflet + React Three Fiber
├── backend/              # Node.js + Express + TypeScript + Socket.IO + PostgreSQL/PostGIS
├── simulation-service/   # Python FastAPI + NetworkX + OR-Tools + GeoPandas + OSMnx + Multi-Agent AI
├── database/
│   ├── migrations/       # Ordered SQL migrations
│   ├── schema/           # Consolidated schema.sql
│   └── seeds/            # Seed SQL scripts
├── docs/                 # Architecture and API documentation
├── scripts/              # Migration & helper scripts
├── docker-compose.yml    # Local containerized stack (PostGIS + services)
├── .env.example          # Environment variable template
└── DEVELOPMENT_STATUS.md # Phase-by-phase progress & verification log
```

## Prerequisites

- **Node.js** >= 20 (tested with v24.20.0) & **npm**
- **Python** >= 3.11 (tested with Python 3.13.5)
- **PostgreSQL** >= 15 with **PostGIS** extension enabled

## Quick Start (Local Development)

1. **Configure Environment**
   ```bash
   cp .env.example .env
   # Update PGPASSWORD and JWT_SECRET in .env
   ```

2. **Initialize PostgreSQL + PostGIS Database**
   ```bash
   node scripts/migrate.mjs
   ```
   For a fresh containerized setup, `docker compose up --build` initializes the database from the ordered migration files. Docker's init scripts only run on an empty data volume; use `node scripts/migrate.mjs` for an existing database.
   Migration `008_local_3d_transforms.sql` adds point-asset transforms. Migration `009_city_builder_models_and_roads.sql` adds persisted road properties and supported facility types. Both are additive and preserve existing city records.

3. **Start Python Simulation Service (Port 8000)**
   ```bash
   cd simulation-service
   python -m venv .venv
   # Activate .venv for your shell, then install requirements and run:
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```
   On Windows, activate with `.venv\Scripts\activate`; on macOS/Linux, use `source .venv/bin/activate`.

4. **Start Node.js Backend API (Port 5000)**
   ```bash
   cd backend
   npm run dev
   ```

5. **Start React Frontend (Port 5173)**
   ```bash
   cd frontend
   npm run dev
   ```

6. **Verify Health Endpoints**
   - Python FastAPI: `GET http://localhost:8000/health`
   - Node.js Backend: `GET http://localhost:5000/api/health`
   - Frontend Control Center: `http://localhost:5173`

### 3D digital-twin editor

The 3D module uses React Three Fiber, Three.js and Drei to build a standalone local scene from
the selected city's saved PostgreSQL/PostGIS data. It requires no Cesium Ion account, map tiles,
imagery or external terrain service. Saved building footprints become individual extruded
meshes with category-specific facades, doors, windows and roofs; saved road geometries become
lane-aware road meshes with persisted road profiles, markings, sidewalks and snapped endpoint
intersections. Hospitals, schools/colleges, police/fire stations, parks, transit facilities and
utility plants use distinct procedural models. The ground is a flat local surface when no elevation
data exists and is not represented as measured terrain.

The city-centered UTM projection converts WGS84 longitude/latitude to meters
for scene geometry and back for persistence. Authorized users can select objects, use translate,
rotate and scale gizmos, edit properties, add assets, reshape roads, and delete with confirmation.
Changes use the existing infrastructure APIs and remain available to the 2D map and simulation
services. Traffic consumes saved road class, lanes, direction and speed limit; pedestrian streets
are excluded from the vehicle graph. Missing building dimensions/heights are labeled as estimated,
not measured.

`VITE_MAP_TILE_URL` remains an optional setting for the separate 2D Leaflet map only. The 3D
editor does not read or request it.

## Role-Based Access Control (RBAC)

- **Admin (`admin`)**: Full access (`users:manage`, `audit:read`, `cities:read`, `cities:write`, `scenarios:write`, `simulations:run`, `reports:export`)
- **City Planner (`city_planner`)**: `cities:read`, `cities:write`, `scenarios:write`, `simulations:run`, `reports:export`
- **Analyst (`analyst`)**: `cities:read`, `scenarios:write`, `simulations:run`, `reports:export`
- **Viewer (`viewer`)**: `cities:read`

## Running Automated Tests

- **Backend**: `cd backend && npm test`
- **Frontend**: `cd frontend && npm test`
- **Python Simulation Service**: activate its `.venv`, then run `pytest`

## Completion documentation

- [Master compliance audit](./docs/MASTER_COMPLIANCE_AUDIT.md)
- [Implementation changelog](./docs/IMPLEMENTATION_CHANGELOG.md)
- [Testing and verification](./docs/TESTING_AND_VERIFICATION.md)
- [Final project status](./docs/FINAL_PROJECT_STATUS.md)

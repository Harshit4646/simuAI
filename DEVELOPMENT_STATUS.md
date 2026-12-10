# SimuCity AI — Development Status

Last Updated: 2026-12-10

## Phase 1–5 Audit Update (2026-12-08)

- The original project Master Prompt was not present in the repository or available in the conversation content. This audit therefore records evidence against the phase descriptions and concrete requirements already documented here; it cannot certify compliance with an unavailable source specification.
- Current live health probes succeeded for the backend, PostgreSQL/PostGIS, and Python simulation service. The connected development database contains the existing Delhi OSM city; the observed inventory was 588 buildings, 648 roads, 342 intersections, and 6 facilities. Temporary verification fixtures created during this work were removed. A recent generic `New road` with two linked endpoint intersections was preserved because its ownership/intent could not be established.
- OSM city import previously returned `buildings: []`. The bounded OSM features query now includes buildings and returns tagged polygon footprints, estimated/known height metadata, centroids, and supported facilities. Mocked importer and backend persistence-path regression tests pass; a live Overpass import and database persistence check remain outstanding.
- Traffic signal timing previously received road-ID-keyed metrics while looking up intersection IDs, so it optimized against zero demand. The engine now aggregates adjacent road volume and queues by intersection before optimization; a focused regression test passes.
- Ownerless seeded/shared cities were allowed by city APIs but rejected by infrastructure and simulation routes. Those routes now consistently allow authenticated access to ownerless shared cities while continuing to restrict owned cities. Scenario reads/writes, parent scenarios, and simulation scenario selection now enforce city ownership and same-city membership. Public registration now assigns the least-privileged `viewer` role; elevated roles must be assigned by an administrator.
- Docker review found the frontend image ignored the runtime `VITE_*` settings and had no API/WebSocket proxy, while Postgres mounted a schema wrapper whose relative include target was unavailable in the container. Compose now initializes a fresh database from ordered migrations and Nginx proxies `/api` and Socket.IO to the backend. Compose syntax is verified; a fresh-volume container startup has not been run.
- **Latest automated verification (2026-12-10)**: backend 28 tests passed and TypeScript build passed; frontend 15 tests passed and production build passed; Python 22 tests passed. The frontend build retains its large-chunk warning; Python tests emit a Starlette/httpx deprecation warning.
- **Dependency audit**: production-only npm audits report one high-severity backend Zod advisory and three high-severity frontend `ws` dependency advisories. No forced major dependency upgrade was made; see [docs/TESTING_REPORT.md](./docs/TESTING_REPORT.md).
- Detailed scope, statuses, and limitations are recorded in [docs/MASTER_PROMPT_COMPLIANCE.md](./docs/MASTER_PROMPT_COMPLIANCE.md) and [docs/TESTING_REPORT.md](./docs/TESTING_REPORT.md).

## Phase Summary

| Phase | Name | Status | Notes |
| --- | --- | --- | --- |
| Phase 1 | Foundation | **Completed & Verified** | Monorepo, FastAPI service, Express backend, React Vite frontend, PostgreSQL/PostGIS schema and migrations; current live `/api/health` reports PostGIS 3.4.3. |
| Phase 2 | Authentication & Dashboard | **Implemented & Test-Verified** | JWT auth, bcrypt hashing, RBAC, audit logging, and profile/admin UI. Public sign-up is viewer-only; live deployment configuration is not fully verified. |
| Phase 3 | Digital City & 2D Map | **Implemented; Partially Live-Verified** | Virtual generation, bounded OSM import (including newly added building feature extraction), PostGIS persistence, GeoJSON, and Leaflet. Current database is empty; a live OSM import was not run. |
| Phase 4 | Infrastructure Management | **Implemented; Not Live-Verified** | PostGIS inventory CRUD, ownership/RBAC validation, map layers, and management UI. Automated tests pass; current database contains no test city. |
| Phase 5 | Traffic Simulation Engine | **Implemented & Test-Verified** | NetworkX simulation, synthetic vehicle movement, congestion metrics, queue estimates, and intersection-based signal optimization. Live city-backed execution remains unverified. |
| Phase 6 | Energy & Accessibility | **Pending** | Not started; Phase 5 was the stopping point. |
| Phase 7 | Multi-Agent AI | **Pending** | Not started in this development pass. |
| Phase 8 | Scenario Engine | **Pending** | Not started in this development pass. |
| Phase 9 | Standalone 3D City Editor (React Three Fiber/Three.js) | **Implemented; browser and database CRUD partially verified** | Cesium/Ion and external 3D map/terrain services removed. Live Chromium rendered saved PostGIS city data without external requests; editor facility create/edit and road API geometry/property persistence were verified. Transform-gizmo manipulation and simulations against edited rows remain unverified. |
| Phase 10 | Reports & Finalization | **Pending** | Not started in this development pass. |

---

## City Building Statistics (2026-12-08)

- **Root cause**: Virtual city generation returned and persisted buildings correctly. The city detail endpoint returned only city metadata, however, and the details panel had no city-scoped statistics request or building count. The dashboard's existing building count is global, not per-city.
- **Changes**:
  - Added `GET /api/cities/:id/statistics`, returning database counts for buildings, roads, and facilities filtered by `city_id` after the existing city ownership check.
  - Added live infrastructure counts to the city details panel; an empty city's count displays as zero.
  - Added backend API/repository and frontend regression coverage for generated counts, city scoping, ownership, and empty cities.
- **Prior live verification**: Generated a temporary virtual city requesting 7 buildings; PostgreSQL contained 7 matching `buildings.city_id` rows and the statistics API returned `{ buildings: 7, roads: 12, facilities: 9 }`. The verification city was deleted afterward. At that time, OSM import did not include buildings; the latest audit fixes that omission and adds mocked regression tests. The current development database contains the existing Delhi OSM city and its saved infrastructure.
- **Tests/build**: Backend: 17 tests passed and TypeScript build succeeded. Frontend: 8 tests passed and production build succeeded (existing large-bundle-size warning remains).

---

## Map and Gateway Repair (2026-12-08)

- **Root causes**:
  - CARTO light raster tiles displayed an API-key-required watermark. The repository-root `.env` was outside Vite's default frontend env directory, so `VITE_MAP_TILE_URL` was not being read until Vite was configured to load the repository root.
  - PostgreSQL had zero city records, so the city dropdown correctly reported "No cities available."
  - Frontend API/socket defaults used hardcoded `localhost` URLs, which are unreliable in browser-forwarded Codespaces environments.
- **Changes**:
  - Both Leaflet map components now use the policy-standard `https://tile.openstreetmap.org/{z}/{x}/{y}.png` endpoint; the 2D map keeps `VITE_MAP_TILE_URL` configurable and defaults to this endpoint.
  - The maps display linked `© OpenStreetMap contributors` attribution. Removed the CARTO URL and `VITE_MAP_TILE_ATTRIBUTION` setting from the map configuration and environment files.
  - Kept the existing `errorTileUrl` fallback and visible tile-error notice; no tile retry loop, bulk download, or offline prefetch was added.
  - Configured Vite to load the repository-root `.env`, matching the location of the existing configuration.
  - API requests now default to `/api`; Socket.IO now defaults to the current browser origin.
  - Added Vite `/socket.io` WebSocket proxying.
  - Socket.IO reconnection and health polling were added to the system context.
  - City loading now includes loading/error states and a proper empty state.
  - Shared ownerless demo cities are included in authenticated non-admin city listings.
  - Applied migration `005_demo_city.sql`, seeding a real Metroville PostGIS city with zones, roads, intersections, buildings, facilities, utilities, signals, and a baseline scenario.
- **Live verification**:
  - The OpenStreetMap standard tile URL returned a decodable 256×256 PNG image (not just an HTTP success response).
  - The [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) was checked: the map uses the exact HTTPS endpoint, visible attribution, normal interactive viewport loading, and does not add prefetching or no-cache behavior.
  - Browser-policy diagnosis: the app had no explicit referrer directive, but no restrictive directive was present. A real Chromium session against the built Vite preview loaded the map and its visible tile images; all 16 tile requests sent the app-origin `Referer`, no tile request sent `Cache-Control: no-cache` or `Pragma`, and all 16 responses were PNG images with HTTP 200 rendered by the browser. Vite now explicitly sends `Referrer-Policy: strict-origin-when-cross-origin`, and `index.html` declares the same policy for static builds.
  - The reported block message was not reproduced against the built preview. The repository's browser requests comply; if it persists in the forwarded Codespaces browser, the forwarded browser's actual tile request/response must be inspected to determine whether an upstream proxy or client policy is changing it.
  - Historical verification found a seeded demo city and complete map layers. The current live development database contains Delhi OSM infrastructure; the seed migration remains configured for fresh database initialization.
  - Backend health: database, PostGIS, and Python service reachable.
  - Socket.IO: live WebSocket handshake succeeded.
- **Test verification**:
  - Frontend: all 6 tests passed; the map test verifies the configured OSM URL, attribution, and all 7 GeoJSON layer components.
  - Production frontend build succeeded.
- **Remaining limitation**:
  - The Compose frontend now proxies API/socket requests through Nginx. Non-Compose production deployments still need an equivalent same-origin proxy or explicit build-time API/socket configuration.

---

## Completed in Phase 5 (2026-12-08)

- **Python traffic engine**:
  - Builds a NetworkX directed graph from persisted roads and intersections.
  - Applies road direction, status, length, speed, capacity, and lane count.
  - Supports closed-road edges, disconnected components, normal/peak/increased-demand profiles, and configurable duration.
  - Moves synthetic vehicles through shortest paths and records travel time, waiting time, average speed, road utilization, queue length, congestion, and timeline volume.
  - Provides explainable queue-and-volume-based signal timing comparisons. This is a prototype heuristic, not real-world optimality.
- **Database**:
  - Applied `004_phase5_traffic.sql`.
  - Added `traffic_simulation_metrics` for persisted road-level traffic volumes, utilization, speed, queue length, and congestion.
- **Backend**:
  - `POST /api/traffic/simulations` queues an authenticated, city-owned traffic run.
  - `GET /api/traffic/simulations/:cityId` lists traffic runs.
  - `GET /api/traffic/simulations/run/:runId` retrieves status and persisted results.
  - Zod validates duration, demand, profile, multiplier, scenario, and closed-road IDs.
  - Simulation work executes asynchronously with `setImmediate`; PostgreSQL status transitions are `queued`, `running`, `completed`, or `failed`.
- **Frontend**:
  - Replaced the traffic placeholder with city selection, scenario configuration, duration/demand controls, async start/status workflow, Leaflet congestion overlay, Recharts timeline, road-level metrics, and baseline/optimized signal comparison.
- **Files created or modified**:
  - `simulation-service/app/traffic/engine.py`
  - `simulation-service/app/api/simulations.py`
  - `backend/src/validators/trafficValidators.ts`
  - `backend/src/routes/platformRoutes.ts`
  - `frontend/src/services/platformApi.ts`
  - `frontend/src/pages/PlatformPage.tsx`
  - `database/migrations/004_phase5_traffic.sql`
  - `backend/tests/traffic.test.ts`
  - `frontend/src/test/Traffic.test.tsx`
  - `simulation-service/tests/test_engines.py`
- **Methodology**:
  - Discrete minute-by-minute synthetic demand.
  - Vehicles are routed over the existing road graph using shortest travel-time paths.
  - Congestion is derived from modeled edge utilization and capacity; road delays increase as utilization exceeds 75%.
  - Queue estimates are heuristic and derived from lane count and excess utilization.
  - Average speed is speed limit multiplied by an explainable congestion factor.
- **Tests**:
  - Backend: 14 tests passed.
  - Frontend: 5 tests passed; production build succeeded.
  - Python: 14 tests passed.
- **Known limitations**:
  - Traffic demand is synthetic and cannot represent real-world sensor or calibrated traffic.
  - Signal optimization is an explainable heuristic, not a globally optimal or field-proven schedule.
  - Vehicle movement is aggregated by minute and does not model individual vehicle queues continuously.
  - SUMO integration is not included.

---

## Completed in Phase 4 (2026-12-08)

- **Database**:
  - Applied `003_infrastructure_indexes.sql`.
  - Added lookup indexes for road, building, facility, utility, and traffic-signal status/type filtering.
  - Existing normalized PostGIS tables and GIST geometry columns are used; no new `JSON` infrastructure storage was introduced.
- **Backend APIs**:
  - `GET /api/infrastructure/:cityId`
  - `POST/PATCH/DELETE /api/roads/:id` and `POST /api/roads`
  - `POST/PATCH/DELETE /api/intersections/:id`
  - `POST/PATCH/DELETE /api/buildings/:id`
  - `POST/PATCH/DELETE /api/facilities/:id`
  - `POST/PATCH/DELETE /api/utilities/:id`
  - `POST/PATCH/DELETE /api/traffic-signals/:id`
  - Zod validation, `cities:write`/`cities:read` permissions, city ownership checks, and entity ownership checks.
- **Frontend**:
  - Infrastructure inventory now shows roads, intersections, buildings, facilities, utility assets, and traffic signals.
  - Working quick-create and delete actions are implemented for each category.
  - Roads can be closed through the management screen.
  - The 2D map includes toggles and GeoJSON rendering for intersections, utilities, and traffic signals.
- **Files created or modified**:
  - `backend/src/validators/infrastructureValidators.ts`
  - `backend/src/routes/platformRoutes.ts`
  - `backend/tests/infrastructure.test.ts`
  - `frontend/src/services/platformApi.ts`
  - `frontend/src/pages/PlatformPage.tsx`
  - `frontend/src/pages/Map2DPage.tsx`
  - `frontend/src/types/city.ts`
  - `frontend/src/test/Infrastructure.test.tsx`
  - `backend/src/repositories/cityRepository.ts`
  - `database/migrations/003_infrastructure_indexes.sql`
  - `simulation-service/tests/test_engines.py`
- **Tests**:
  - Backend: 11 tests passed (`npm test`)
  - Frontend: 4 tests passed and production build succeeded after the final rerun.
  - Python: 11 tests passed.
- **Known limitations**:
  - Quick-create actions use deterministic demonstration coordinates near the selected city center.
  - Full custom forms for every asset attribute are not implemented; management operations can be extended through the validated API.
  - Road connectivity and disconnected-road validation remain simulation-adjacent and are not a substitute for a dedicated graph-edit validation workflow.

---

## Completed in Phase 3 (2026-12-08)

- **Python Geospatial Service (`simulation-service/`)**:
  - `app/geospatial/virtual_city.py`: Deterministic, seeded virtual city generator creating connected road grids, intersections, zones, buildings, and facilities.
  - `app/geospatial/osm_importer.py`: Bounded OpenStreetMap importer using `osmnx` (max `0.05° × 0.05°` bounding box) with ODbL attribution.
  - `app/api/geospatial.py`: `POST /geospatial/generate-virtual` and `POST /geospatial/import-osm`.
- **Backend City & GeoJSON APIs (`backend/`)**:
  - `GET /api/cities`, `POST /api/cities`, `POST /api/cities/generate-virtual`, `POST /api/cities/import-osm`
  - `GET /api/cities/:id`, `PATCH /api/cities/:id`, `DELETE /api/cities/:id`
  - `GET /api/cities/:id/map` (PostGIS `ST_AsGeoJSON` FeatureCollections), `POST /api/cities/:id/features`
  - Transaction-safe PostGIS persistence (`persistGeneratedCity`) with immutable `Baseline` scenario creation and ownership/RBAC enforcement.
- **Frontend Cities & 2D Map (`frontend/`)**:
  - `CitiesPage.tsx` (list, search, virtual generator modal, OSM import modal, delete)
  - `CityDetailPage.tsx` (metadata & edit form)
  - `Map2DPage.tsx` (React Leaflet + OpenStreetMap, layer toggles, feature search/filter, feature inspector, click-to-add hospital)
- **Test Results**:
  - Python (`pytest -v`): **6 passed** (`tests/test_health.py`, `tests/test_geospatial.py`)
  - Backend (`tsc --noEmit`, `tsc`, `vitest run`): **8 passed** (`tests/health.test.ts`, `tests/auth.test.ts`, `tests/cities.test.ts`)
  - Frontend (`tsc -b --noEmit`, `vite build`, `vitest run`): **3 passed** (`src/test/App.test.tsx`, `src/test/Cities.test.tsx`)

## Completed in Phase 2 (2026-12-08)

- **Database Migration (`002_phase2_auth_roles.sql`)**:
  - Updated `users.role` constraint to support `admin`, `city_planner`, `analyst`, `viewer` (default `viewer`).
  - Added `organization`, `job_title`, and `idx_users_is_active` on `users`.
  - Enhanced `audit_logs` with `status` (`success`/`failure`), `user_agent`, and `idx_audit_logs_created_at`.
- **Backend Auth, RBAC & Dashboard APIs**:
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
  - `GET /api/users/profile`, `PATCH /api/users/profile`, `POST /api/users/change-password`
  - `GET /api/users`, `PATCH /api/users/:id/role` (`admin` only)
  - `GET /api/dashboard/overview` (real PostgreSQL counts + recent simulations + seeded AI agents)
  - `GET /api/admin/audit-logs` (`admin` only)
  - Zod request validation, bcrypt (cost 12), JWT expiration, `authRateLimiter`, and audit logging for register/login/failed-login/logout/profile/admin actions.
- **Frontend Auth & Authenticated Dashboard**:
  - `LoginPage`, `RegisterPage`, `ProfilePage` (with admin user-role management & audit log viewer), `ProtectedRoute`, `AuthContext`, and role-aware `ControlCenterLayout`.
  - `DashboardPage` displaying real PostgreSQL counts (`0` when empty), recent simulation runs, AI agent registry, live system health, and quick navigation to all 12 modules.
- **Test Results**:
  - Backend: `tsc --noEmit`, `tsc`, `vitest run` — **6 passed** (`tests/health.test.ts`, `tests/auth.test.ts`).
  - Frontend: `tsc -b --noEmit`, `vite build`, `vitest run` — **2 passed** (`src/test/App.test.tsx`).
  - Python: `pytest` — **2 passed** (`tests/test_health.py`).

- **Environment & Tooling Verified**:
  - Node.js `v24.20.0`, npm `11.19.0`
  - Python `3.13.5` (`.venv` created under `simulation-service/.venv`)
  - PostgreSQL `18.6` (`postgresql-x64-18` Windows service running on `localhost:5432`)
- **Monorepo Structure Created**:
  - `frontend/`, `backend/`, `simulation-service/`, `database/` (`migrations/`, `schema/`, `seeds/`), `docs/`, `scripts/`
  - Root configs: `.gitignore`, `.env.example`, `docker-compose.yml`, `README.md`
- **Python Simulation Service (`simulation-service/`)**:
  - FastAPI application (`app/main.py`, `app/config.py`, `app/api/health.py`)
  - Modular package directories created (`traffic`, `infrastructure`, `energy`, `accessibility`, `agents`, `optimization`, `geospatial`)
  - Dependencies installed in `.venv`: `fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `httpx`, `networkx`, `numpy`, `pandas`, `scipy`, `ortools`, `geopandas`, `osmnx`, `psycopg[binary]`, `pytest`
  - `/health` endpoint verified (`engines`: all 7 libraries reported `true`)
- **Node.js + Express Backend (`backend/`)**:
  - TypeScript Express server with `helmet`, `cors`, `express-rate-limit`, centralized error handler, and Socket.IO gateway (`src/app.ts`, `src/server.ts`)
  - PostgreSQL pool & PostGIS health probe (`src/config/database.ts`)
  - Simulation service HTTP client & health probe (`src/services/simulationClient.ts`)
  - `GET /api/health` controller & route (`src/controllers/healthController.ts`, `src/routes/healthRoutes.ts`)
- **React + TypeScript + Vite Frontend (`frontend/`)**:
  - Tailwind CSS v4 dark smart-city control center layout (`src/layouts/ControlCenterLayout.tsx`) with collapsible 12-item sidebar
  - Live system health dashboard (`src/pages/DashboardPage.tsx`) connected to `/api/health` and Socket.IO (`src/context/SystemContext.tsx`)
  - Route scaffolding for all 12 sidebar modules (`src/App.tsx`, `src/pages/ModuleStatusPage.tsx`)
- **Database Schema & Migration Runner (`database/`, `scripts/`)**:
  - Initial PostGIS migration `database/migrations/001_initial_schema.sql` with all 18 normalized tables, foreign keys, check constraints, B-tree indexes, GIST spatial indexes (`EPSG:4326`), and `updated_at` triggers
  - Seed script `database/seeds/001_seed_agents.sql` for the 6 specialized AI agents
  - Consolidated `database/schema/schema.sql` and Node migration runner `scripts/migrate.mjs`

---

## Test Results (Phase 1)

- **Python Simulation Service**: `pytest` (`tests/test_health.py`) — **2 passed**
- **Backend**: `tsc --noEmit` + `tsc` build + `vitest run` (`tests/health.test.ts`) — **3 passed** (DB & simulation client mocked in unit test)
- **Frontend**: `tsc -b --noEmit` + `vite build` + `vitest run` (`src/test/App.test.tsx`) — **1 passed** (API service mocked in unit test)
- **Live Integration Check (Backend <-> Python Service)**:
  - `GET http://localhost:8000/health` returned `status: "ok"` with all 7 engines `true`
  - `GET http://localhost:5000/api/health` returned `simulationService.reachable: true` and `database.connected: false` (pending `.env` DB credentials and PostGIS setup)

---

## Database Verification (2026-12-08)

- **Migration**: `node scripts/migrate.mjs` created `simucity_ai`, applied `001_initial_schema.sql`, and ran `001_seed_agents.sql`.
- **Tables**: All 18 application tables + `schema_migrations` (19 total) verified in `public` schema.
- **PostGIS**: Extension `3.7.0` active; 10 geometry columns verified with `SRID 4326`; 10 `GIST` spatial indexes verified.
- **Constraints & Triggers**: 33 foreign keys, 223 check constraints, and 18 `updated_at` triggers verified.
- **Seed Data**: 6 AI agents seeded in `ai_agents` (`accessibility_agent`, `coordinator_agent`, `energy_agent`, `infrastructure_agent`, `optimization_agent`, `traffic_agent`).
- **Live Health Check**: `GET http://localhost:5000/api/health` returned `status: "ok"`, `database.connected: true`, `postgisInstalled: true` (`3.7.0`), and `simulationService.reachable: true`.

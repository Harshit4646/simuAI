# Phase 1–5 Testing Report

Date: 2026-12-08

## Automated verification

| Component | Command | Result |
| --- | --- | --- |
| Backend | `cd backend && npm test` | **20 tests passed** across 6 files. |
| Backend TypeScript | `cd backend && npm run build` | Passed. |
| Frontend | `cd frontend && npm test` | **8 tests passed** across 6 files. |
| Frontend type-check and production bundle | `cd frontend && npm run build` | Passed. Existing Vite warning: a generated chunk exceeds 500 kB. |
| Python simulation service | `cd simulation-service && .venv/bin/pytest -q` | **16 tests passed**. Starlette reports a deprecation warning for its current httpx TestClient integration. |
| Docker Compose configuration | `docker compose config --quiet` | Passed. |
| Frontend container image | `docker compose build frontend` | Passed, including Vite production build and Nginx config copy. npm reported 9 dependency advisories across the build dependency tree (3 moderate, 4 high, 2 critical); production-only audit reports 3 high `ws` advisories. |
| Backend production dependencies | `cd backend && npm audit --omit=dev --audit-level=moderate` | Reports 1 high Zod advisory. The recommended automatic fix is a major-version upgrade, so no dependency change was made in this task. |

Focused Python checks during implementation also passed: geospatial importer and traffic engine tests (14 tests total). Tests use mocked OSMnx/network data and do not make a live Overpass request.

## Live checks

- At 2026-12-08 12:34 UTC, `GET /api/health` reported backend status `ok`, PostgreSQL/PostGIS connected (PostGIS 3.4.3), and simulation service reachable.
- `GET /health` reported the Python service and installed simulation libraries healthy.
- The repository-root `.env` currently selects the standard OpenStreetMap tile endpoint; the value was checked without printing the URL or any other environment entries.
- A read-only query against the connected database returned 0 cities, 0 buildings, 0 roads, and 0 facilities. No city was created or imported during this audit, so end-to-end persistence in the current live database could not be verified.
- An earlier live verification (from the prior city-statistics task) created a temporary virtual city, observed 7 persisted building rows and API counts `{ buildings: 7, roads: 12, facilities: 9 }`, and deleted that temporary city afterward. This is historical evidence, not the current database state.
- An earlier production-preview Chromium check (from the prior tile-policy task) verified browser tile requests sent an app-origin `Referer`, did not send `Cache-Control: no-cache` or `Pragma`, and decoded tile responses as PNG images. It was not repeated during this audit.
- `docker compose config` checks Compose syntax only. Fresh named-volume database initialization and full Compose startup were not run.
- The frontend image was built separately, and `docker run --rm simuai-frontend nginx -t` verified its Nginx configuration. The backend upstream was not resolved until request time because the standalone one-shot check did not join the Compose service network.

## Coverage of the repaired paths

- OSM importer mock test verifies a building footprint, category, known height/floors, and supported hospital facility are returned; an empty feature set returns zero buildings.
- Backend city API test verifies OSM-import response buildings are passed to persistence and included in city statistics.
- Traffic engine regression verifies traffic volume is aggregated and supplied under intersection IDs before signal optimization.
- Traffic API regression rejects a scenario whose ID does not belong to the requested city.
- Authentication regression verifies public registration defaults to `viewer` and rejects self-assigned `city_planner`.
- Frontend tests cover the OSM map layer/attribution, city statistics display, infrastructure, and traffic UI.

## Known limitations

- The original Master Prompt was unavailable; this report cannot assert its full acceptance criteria.
- OSM retrieval is mocked in tests; availability, tagging coverage, and actual imported counts from Overpass were not verified.
- Current live DB is empty, so live city ownership, spatial persistence, infrastructure CRUD, and traffic simulation are not verified in this run.
- Existing Postgres volumes do not rerun `/docker-entrypoint-initdb.d` scripts. Apply migrations through the repository migration runner when upgrading an existing deployment.
- The standalone React Three Fiber renderer now builds meshes from persisted road/building geometries and uses a flat local ground surface. Automated mesh/projection checks pass; browser interactions and live database persistence are not yet verified.

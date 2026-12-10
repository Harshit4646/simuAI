# Testing and Verification

## Commands and results

| Command | Result |
|---|---|
| `cd backend && npm test` | 28 tests passed across 7 test files |
| `cd backend && npm run build` | Passed |
| `cd frontend && npm test` | 15 tests passed across 7 test files |
| `cd frontend && npm run build` | Passed; 3D editor is split into a lazy chunk; Rollup reports existing large application chunks |
| `cd simulation-service && .venv/bin/pytest -q` | 22 passed; one existing Starlette/httpx deprecation warning |
| `docker compose config --quiet` | Passed |
| OSM geospatial test suite | 8 tests passed, including timeout retry, malformed response, endpoint exhaustion, and successful mocked imports |
| Live 3D editor browser check | React Three Fiber scene rendered saved Delhi infrastructure in Chromium; zero external requests and zero console errors |
| Live editor persistence check | Created and edited a bus station through the 3D editor; verified the updated name and 1.5 scale on the real PostgreSQL row |
| Live road API persistence check | Created, reshaped, read, and deleted a road against the development API/PostGIS; width 11.5 m, lanes, direction, surface, geometry, and endpoint links round-tripped |
| Development migrations | Migrations 008 and 009 are recorded in `schema_migrations`; the live `roads.road_width_meters` column is `DOUBLE PRECISION NOT NULL DEFAULT 6.4` |
| Live virtual-city generation and infrastructure | Passed; temporary city had 20 buildings, 24 roads, 8 facilities |
| Live async traffic simulation | Passed; completed with 742 vehicles, average speed 54.13 km/h |
| Live energy/water/accessibility | Passed; 25,591 kWh, 243,645 L/day, 80% utilization, accessibility coverage returned |
| Live six-agent orchestration | Passed; four specialists plus optimization/coordinator persisted |
| Live recommendation approvals | Passed; one approved and one rejected |
| Live scenario isolation | Passed; baseline and modified runs completed and baseline roads remained open |
| Live PDF extraction | Passed; city ID, 20 buildings, 24 roads, 8 facilities, 7 runs, 6 recommendations verified |
| Fresh isolated Postgres | Passed; PostGIS 3.4.3, 22 tables, demo city/data verified; throwaway volume removed |
| `curl http://localhost:5000/api/health` | Backend, PostgreSQL/PostGIS, and simulation service reported healthy |
| `curl http://localhost:8000/health` | Simulation service reported healthy |

## Verification coverage

- Authentication, city CRUD, infrastructure, traffic, city repository, and health backend tests.
- Frontend authentication/dashboard, 2D map, infrastructure, traffic, city detail, cities, and local 3D editor tests.
- Python geospatial, traffic, utility, accessibility, infrastructure, and agent-engine tests.

## Not verified live

- Live Overpass OSM import: blocked. Primary endpoint returned a permanent-ban/capacity response; alternate endpoints were exercised and no successful live response was returned.
- Full isolated Docker build: blocked at PyPI by repeated `SSLEOFError: UNEXPECTED_EOF_WHILE_READING` for `/simple/fastapi/`.
- Transform-gizmo manipulation and simulation runs against the edited database rows were not verified in the browser.
- Live PDF download and scenario comparison browser flow.


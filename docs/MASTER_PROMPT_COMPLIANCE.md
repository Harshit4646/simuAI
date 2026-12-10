# Phase 1–5 Compliance and Evidence Matrix

## Specification availability

The original SimuCity AI Master Prompt was not found in the repository, and its full text was not available in the conversation content supplied for this audit. This matrix is therefore limited to the phase summaries, source code, tests, and concrete acceptance items available in the checkout. It is not a claim of compliance with an unavailable prompt. Phase 6 and later were not started or expanded.

## Status definitions

- **COMPLETE AND VERIFIED** — required behavior is present and was verified with relevant automated or live evidence.
- **IMPLEMENTED BUT NOT VERIFIED** — implementation is present, but required end-to-end/live verification is missing.
- **PARTIALLY IMPLEMENTED** — some required behavior exists, but a material limitation or omission remains.
- **MISSING** — required artifact or behavior is absent.
- **BROKEN** — present behavior is incorrect or fails its intended purpose.
- **NOT APPLICABLE BEFORE PHASE 6** — explicitly outside the audited phase boundary.

## Matrix

| Area | Status | Evidence and remaining gap |
| --- | --- | --- |
| Original Master Prompt | **MISSING** | No authoritative source prompt could be located. The historical project README and development notes are not a substitute. |
| Phase 1 service foundation | **COMPLETE AND VERIFIED** | Backend, simulation-service, and PostGIS health probes succeeded. Backend/frontend/Python automated suites and builds pass. Fresh Compose database startup has not been tested. |
| Phase 2 authentication/RBAC | **IMPLEMENTED BUT NOT VERIFIED** | Auth, permission gates, audit logging, and administrator role management are implemented and covered by tests. Public self-registration now defaults to `viewer` and rejects elevated role assignment. No production identity-provider or deployment review was performed. |
| Phase 3 virtual-city generation and statistics | **COMPLETE AND VERIFIED** | Virtual generation and count behavior have automated regression coverage. Earlier live verification created a temporary 7-building city, checked matching PostgreSQL rows and API counts, and removed the temporary city. Current live database is empty. |
| Phase 3 OSM import of buildings | **IMPLEMENTED BUT NOT VERIFIED** | The importer now queries bounded OSM features for buildings and supported amenities, converts polygon footprints/centroids, and returns building records. Mocked importer and backend persistence-path tests pass. No live Overpass import or current-database persistence was run. |
| 2D map and OpenStreetMap tile policy | **COMPLETE AND VERIFIED** | Prior Chromium verification against the production preview observed app-origin `Referer`, no cache-bypass request headers, and browser-decoded PNG tiles. The frontend displays OSM attribution. The current repository-root `.env` selects OSM; this browser check was not repeated during the latest audit. |
| Phase 4 infrastructure layers and CRUD | **IMPLEMENTED BUT NOT VERIFIED** | Roads, intersections, buildings, facilities, utilities, and traffic signals are represented in code and map tests; backend regression tests pass. Current live database has no records, so live CRUD and layer retrieval are not verified now. |
| Phase 5 traffic simulation | **IMPLEMENTED BUT NOT VERIFIED** | Python tests cover traffic movement and metrics. The traffic-to-signal optimizer previously keyed metrics by road ID while looking up intersection IDs; it now aggregates adjacent road traffic by intersection, with a regression test. A live database-backed run was not performed. |
| Shared/ownerless city access | **COMPLETE AND VERIFIED** | Infrastructure and city ownership checks now permit authenticated access to ownerless shared cities, consistent with city listing/details behavior; traffic API tests verify the intended SQL predicate. Live shared-city workflows remain unverified. |
| Scenario and recommendation access control | **IMPLEMENTED BUT NOT VERIFIED** | Scenario read/write, parent-scenario selection, and scenario-backed simulation paths now check ownership and same-city membership. Recommendation approval checks city access. Automated tests cover mismatched traffic scenario/city selection; the full route matrix lacks live integration coverage. |
| Docker Compose deployment | **PARTIALLY IMPLEMENTED** | Compose syntax validates. Fresh Postgres initialization now mounts ordered migration files; frontend Nginx proxies API and Socket.IO and serves SPA routes. No fresh-volume full-stack build/start was performed. Existing named volumes are not retroactively migrated by entrypoint scripts. |
| Production dependency audit | **PARTIALLY IMPLEMENTED** | `npm audit --omit=dev` reports one high-severity Zod advisory in the backend and three high-severity `ws` advisories in the frontend dependency tree. No forced major-version dependency upgrade was made during this scoped repair; assess compatible patches before deployment. |
| Standalone local 3D city editor | **IMPLEMENTED; UNIT-VERIFIED** | React Three Fiber generates local ground, building-footprint meshes, road meshes, and procedural infrastructure from saved PostGIS geometry. Cesium/Ion and 3D imagery/terrain services were removed. Browser persistence workflows remain to be verified. |
| Phase 6 and later | **NOT APPLICABLE BEFORE PHASE 6** | No new functionality for later phases was started. Existing repository modules/pages are not evidence that those phases are complete. |

## Material defects repaired in this audit

1. **OSM building import omission**: `osm_importer.py` returned an empty building list, so real-OSM cities could not persist or count imported buildings. The bounded feature query now processes building tags and footprints; tests cover both buildings and facilities.
2. **Traffic signal metric key mismatch**: road-level metrics were passed to a function expecting intersection IDs, causing signal timing recommendations to ignore observed simulated demand. Road metrics are now aggregated by adjacent intersection.
3. **Ownerless city inconsistency**: city APIs treated ownerless rows as shared, but infrastructure routes rejected them. The infrastructure and city checks now follow the same shared-city rule.
4. **Scenario authorization gaps**: scenario changes could be read/written without scenario-city access checks, and traffic/full-suite runs could select another city's scenario. Checks now enforce city ownership and same-city membership; recommendation approval verifies access.
5. **Public role escalation**: registration allowed users to assign themselves `city_planner` or `analyst`. New accounts are now `viewer`; administrators retain role assignment.
6. **Container routing and schema initialization**: the frontend image ignored runtime Vite environment variables and lacked API/WebSocket proxying; Postgres init mounted an unusable relative schema include. Nginx now proxies application APIs and Compose mounts ordered migration scripts for fresh databases.

## Current live environment snapshot

At 2026-12-08 12:34 UTC, `/api/health` and `/health` both reported healthy services, including a reachable PostgreSQL/PostGIS connection and simulation service. A read-only count against that connected database returned 0 cities, 0 buildings, 0 roads, and 0 facilities. A live city-creation/import validation therefore remains outstanding; no test records were inserted or left behind during this audit.

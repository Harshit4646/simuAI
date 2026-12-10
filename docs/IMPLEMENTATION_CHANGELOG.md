# Implementation Changelog

## 2026-12-10

- Replaced the Cesium-based 3D viewer with a standalone React Three Fiber/Three.js/Drei city editor.
- Removed Cesium, Ion token configuration, Cesium runtime asset bundling, and all 3D imagery/terrain-provider requests. `VITE_MAP_TILE_URL` remains scoped to the existing 2D Leaflet map.
- Added city-centered UTM coordinate projection, generated building extrusions from stored footprints, width-aware road meshes from saved line geometries, local flat ground, and procedural intersection/signal/facility/utility assets.
- Added transform gizmos, inspectors, construction mode, PostGIS CRUD persistence, traffic-signal property updates, and additive migration `008_local_3d_transforms.sql` for point-asset rotation and scale.

## 2026-12-09

- Expanded the Cesium 3D digital-twin editor with authorized editing of imported OSM and virtual-city assets.
- Added object delete confirmation, road geometry redraw, building footprint rotate/scale controls, unsaved-state indicators, and undo/redo history for persisted update operations.
- Added geographic/local transform handling for building footprint rotation and scaling and retained database IDs and PostGIS geometries through 2D/3D CRUD.

- Reduced OSM bounding-box maximum span from `0.05°` to `0.02°`.
- Added timed Overpass endpoint fallback across three public endpoints with two retries per endpoint and exponential backoff.
- Added `OsmImportError` and API 502 handling for timeout, ban, capacity, malformed-response, and endpoint exhaustion cases.
- Added geospatial tests for timeout retry, malformed response, exhausted endpoints, and successful imports.
- Pinned simulation-service Python dependencies to exact versions and added pip timeout/retry environment settings.
- Installed Playwright and Chromium for release browser verification.
- Verified Cesium canvas loading, pan, zoom, right-drag rotation/tilt, placement/save, reload, API persistence, and console cleanliness in headless Chromium.

- Raised backend default simulation/OSM service timeout from 30 seconds to 120 seconds and updated `.env.example`.
- Configured Express to trust one reverse-proxy hop for deployment behind Nginx.
- Added a backend regression assertion for reverse-proxy trust configuration.
- Performed live persisted-city traffic, energy, water, accessibility, full-suite, agent, approval, and scenario verification.
- Verified live PDF text extraction against city counts, simulation run count, and recommendation count.
- Performed fresh throwaway PostGIS initialization and verified PostGIS 3.4.3 plus 22 migration-created tables.

- Completed working energy/water and accessibility module states in the frontend, replacing the earlier Phase 5 placeholder.
- Added an in-memory scenario snapshot path for road capacity/speed/lanes/status, facility creation/deletion, and building occupancy/energy-profile modifications before full-suite execution.
- Added scenario selection and execution/comparison controls to the scenario page.
- Added recommendation approve/reject controls backed by the existing authorized backend approval endpoint.
- Added backend routes for dedicated `/simulations/energy/:cityId`, `/simulations/water/:cityId`, and `/simulations/accessibility/:cityId` runs.
- Preserved scenario isolation: scenario changes are not written back to baseline city tables.
- Removed duplicate Cesium traffic-signal entity creation.
- Changed 3D building polygons to use fixed ellipsoid-relative base/extrusion values instead of mixing `RELATIVE_TO_GROUND` references with ellipsoid terrain.
- Updated Cesium regression expectations for fixed footprint heights.


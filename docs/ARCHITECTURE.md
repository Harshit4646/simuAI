# SimuCity AI — Architecture Overview

## Service Topology

```text
React Frontend (Vite, TypeScript, Tailwind, Leaflet, React Three Fiber/Three.js, Recharts, Socket.IO Client)
        │
        │ REST API (/api/*) + WebSocket (Socket.IO)
        ▼
Node.js + Express Backend (TypeScript, JWT, Zod, pg, Socket.IO)
        │
        ├──────────────────────────────┐
        ▼                              ▼
PostgreSQL + PostGIS          Python FastAPI Simulation Service
(Spatial geometries, GIST,     ├── Traffic Engine (NetworkX)
 scenarios, simulation runs,   ├── Energy & Water Engine (NumPy/Pandas)
 AI executions, audit logs)    ├── Accessibility Engine (Dijkstra / A*)
                               ├── Geospatial Importer (OSMnx / GeoPandas)
                               └── Multi-Agent AI + Optimization (OR-Tools)
```

## Design Principles

1. **Non-destructive What-If Scenarios**: Baseline city entities remain immutable; scenarios store delta operations in `scenario_changes`.
2. **Real Numerical Simulation**: Traffic, utility demand, and accessibility coverage metrics are computed by Python simulation engines, never fabricated.
3. **Explainable Multi-Agent AI**: Rule-based agents and OR-Tools optimization operate over structured JSON simulation outputs; optional LLM integration enriches natural-language explanations only.
4. **GeoJSON Data Exchange**: Spatial features are stored in PostGIS (`EPSG:4326`) with GIST indexes and exchanged as GeoJSON.
5. **Standalone 3D City Editor**: React Three Fiber builds procedural building facades, facility models, road meshes, markings and intersection details from saved PostGIS coordinates. A city-centered WGS84 UTM projection converts longitude/latitude to meter-scale scene coordinates; the 3D scene uses no imagery, terrain tiles, or external map service. Migration `008_local_3d_transforms.sql` stores point-asset transforms; migration `009_city_builder_models_and_roads.sql` persists road construction properties and additional supported facility types. New and reshaped road endpoints are snapped to intersection records and linked in the road graph. Missing terrain elevations use a clearly labeled flat ground surface; estimated building attributes remain distinguishable from recorded values.

## Simulation Methodology

- **Traffic**: NetworkX shortest paths distribute synthetic demand across connected, open vehicle roads. Road direction, lane count, class speed caps and saved speed limits affect routing/congestion; pedestrian streets are omitted from vehicle routes. Signal timings use a deterministic queue-and-volume balancing rule.
- **Energy**: Building electricity demand is occupants × category kWh profile × time-of-day factor × energy profile factor. Water demand uses occupants × category liters/day. Missing capacity is represented with a conservative synthetic fallback.
- **Accessibility**: Open roads form a NetworkX graph. Facilities are evaluated by shortest road-network travel time against the configured threshold.
- **Agents**: Four specialist agents analyze traffic, infrastructure, energy/water, and accessibility; optimization and coordinator agents rank and synthesize structured recommendations.

# SimuCity AI — Architecture Overview

## Service Topology

```text
React Frontend (Vite, TypeScript, Tailwind, Leaflet, CesiumJS, Recharts, Socket.IO Client)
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

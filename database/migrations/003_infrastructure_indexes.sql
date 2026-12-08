-- Phase 4 infrastructure lookup and map performance indexes
CREATE INDEX IF NOT EXISTS idx_roads_status ON roads(status);
CREATE INDEX IF NOT EXISTS idx_buildings_category ON buildings(category);
CREATE INDEX IF NOT EXISTS idx_facilities_status ON facilities(status);
CREATE INDEX IF NOT EXISTS idx_utility_assets_status ON utility_assets(status);
CREATE INDEX IF NOT EXISTS idx_traffic_signals_status ON traffic_signals(status);

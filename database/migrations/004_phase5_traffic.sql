-- Phase 5: persisted road-level traffic metrics and signal optimization comparison
CREATE TABLE IF NOT EXISTS traffic_simulation_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    simulation_run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    road_id UUID,
    minute INTEGER NOT NULL CHECK (minute >= 0),
    volume INTEGER NOT NULL DEFAULT 0 CHECK (volume >= 0),
    utilization DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (utilization >= 0),
    average_speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (average_speed_kmh >= 0),
    queue_length_meters DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (queue_length_meters >= 0),
    is_congested BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_traffic_sim_metrics_run_id
    ON traffic_simulation_metrics(simulation_run_id);
CREATE INDEX IF NOT EXISTS idx_traffic_sim_metrics_road_id
    ON traffic_simulation_metrics(road_id);
CREATE INDEX IF NOT EXISTS idx_traffic_sim_metrics_congested
    ON traffic_simulation_metrics(is_congested);

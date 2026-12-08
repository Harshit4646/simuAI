-- Seed specialized Multi-Agent AI agents
INSERT INTO ai_agents (agent_key, name, specialty, description, is_enabled, config)
VALUES
  ('traffic_agent', 'Traffic Agent', 'Congestion & Signal Optimization', 'Detects traffic congestion, analyzes road utilization, evaluates alternative routes, and recommends signal timing adjustments.', TRUE, '{"congestion_threshold": 0.75}'::jsonb),
  ('infrastructure_agent', 'Infrastructure Agent', 'Connectivity & Capacity Validation', 'Identifies infrastructure gaps, detects disconnected road components, analyzes capacity bottlenecks, and evaluates proposed construction.', TRUE, '{"min_connectivity_ratio": 0.95}'::jsonb),
  ('energy_agent', 'Energy & Water Agent', 'Utility Demand & Substation Load', 'Analyzes electricity and water demand, detects overloaded substations and supply gaps, and recommends capacity upgrades.', TRUE, '{"overload_threshold_pct": 85}'::jsonb),
  ('accessibility_agent', 'Accessibility Agent', 'Public Facility Coverage', 'Identifies underserved population zones, evaluates hospital/school travel-time coverage, and recommends optimal new facility locations.', TRUE, '{"target_travel_minutes": 15}'::jsonb),
  ('optimization_agent', 'Optimization Agent', 'Multi-Objective Intervention Ranking', 'Generates candidate planning interventions and ranks them across travel time, energy load, accessibility, and cost objectives.', TRUE, '{"algorithm": "weighted_pareto_ortools"}'::jsonb),
  ('coordinator_agent', 'Coordinator Agent', 'Cross-Agent Synthesis & Conflict Resolution', 'Aggregates findings from all specialized agents, resolves conflicting recommendations, and generates a cohesive city assessment.', TRUE, '{"llm_enrichment_optional": true}'::jsonb)
ON CONFLICT (agent_key) DO NOTHING;

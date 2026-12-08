from unittest.mock import patch
import networkx as nx
from fastapi.testclient import TestClient
from app.main import app
from app.geospatial.virtual_city import generate_virtual_city

client = TestClient(app)


def test_virtual_city_deterministic_and_connected():
    cfg = {"road_density": 4, "num_zones": 4, "num_buildings": 20, "seed": 42}
    city_a = generate_virtual_city(cfg)
    city_b = generate_virtual_city(cfg)

    assert city_a == city_b
    assert len(city_a["intersections"]) == 16
    assert len(city_a["roads"]) == 24
    assert len(city_a["buildings"]) == 20

    g = nx.Graph()
    for node in city_a["intersections"]:
        g.add_node(node["index"])
    for road in city_a["roads"]:
        g.add_edge(road["from_index"], road["to_index"])
    assert nx.is_connected(g)


def test_geospatial_generate_virtual_endpoint():
    res = client.post("/geospatial/generate-virtual", json={"road_density": 3, "num_buildings": 10, "seed": 7})
    assert res.status_code == 200
    data = res.json()
    assert len(data["intersections"]) == 9
    assert len(data["buildings"]) == 10


def test_osm_import_rejects_unbounded_bbox():
    res = client.post("/geospatial/import-osm", json={"north": 29.0, "south": 28.0, "east": 78.0, "west": 77.0})
    assert res.status_code == 400
    assert "exceeds maximum" in res.json()["detail"]


def test_osm_import_with_mocked_osmnx():
    mock_graph = nx.MultiDiGraph()
    mock_graph.add_node(1, x=77.209, y=28.613)
    mock_graph.add_node(2, x=77.210, y=28.614)
    mock_graph.add_edge(1, 2, osmid=101, name="Connaught Place", length=140.0)

    with patch("app.geospatial.osm_importer.ox.graph_from_bbox", return_value=mock_graph), \
         patch("app.geospatial.osm_importer.ox.features_from_bbox", side_effect=Exception("no pois")):
        res = client.post(
            "/geospatial/import-osm",
            json={"north": 28.62, "south": 28.61, "east": 77.22, "west": 77.20},
        )
    assert res.status_code == 200
    data = res.json()
    assert len(data["intersections"]) == 2
    assert len(data["roads"]) == 1
    assert data["osm_attribution"] == "© OpenStreetMap contributors (ODbL)"

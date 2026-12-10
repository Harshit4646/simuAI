from unittest.mock import patch
import geopandas as gpd
import networkx as nx
from shapely.geometry import MultiPolygon, Polygon
from fastapi.testclient import TestClient
from app.main import app
from app.geospatial.virtual_city import generate_virtual_city
from app.geospatial.osm_importer import OsmImportError, _call_with_overpass_retry

client = TestClient(app)


def test_virtual_city_deterministic_and_connected():
    cfg = {"road_density": 4, "num_zones": 4, "num_buildings": 20, "seed": 42}
    city_a = generate_virtual_city(cfg)
    city_b = generate_virtual_city(cfg)

    assert city_a == city_b
    assert len(city_a["intersections"]) == 16
    assert len(city_a["roads"]) == 24
    assert len(city_a["buildings"]) == 20
    assert len({str(building["footprint"]) for building in city_a["buildings"]}) > 1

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

    empty_features = gpd.GeoDataFrame(geometry=[], crs="EPSG:4326")
    with patch("app.geospatial.osm_importer.ox.graph_from_bbox", return_value=mock_graph), \
         patch("app.geospatial.osm_importer.ox.features_from_bbox", return_value=empty_features):
        res = client.post(
            "/geospatial/import-osm",
            json={"north": 28.62, "south": 28.61, "east": 77.22, "west": 77.20},
        )
    assert res.status_code == 200
    data = res.json()
    assert len(data["intersections"]) == 2
    assert len(data["roads"]) == 1
    assert data["osm_attribution"] == "© OpenStreetMap contributors (ODbL)"
    assert data["buildings"] == []


def test_osmnx_retry_succeeds_after_timeout():
    operation = __import__("builtins").iter([TimeoutError("timed out"), {"ok": True}])

    def flaky_operation():
        value = next(operation)
        if isinstance(value, Exception):
            raise value
        return value

    with patch("app.geospatial.osm_importer.sleep", return_value=None):
        result = _call_with_overpass_retry(flaky_operation)

    assert result == {"ok": True}


def test_osmnx_retry_rejects_malformed_response():
    def malformed_operation():
        raise ValueError("unexpected XML parse response")

    with patch("app.geospatial.osm_importer.sleep", return_value=None):
        try:
            _call_with_overpass_retry(malformed_operation)
            assert False, "Malformed OSM response should raise"
        except OsmImportError as exc:
            assert "Malformed or unsupported OSM response" in str(exc)


def test_osmnx_retry_exhaustion_returns_clear_error():
    def unavailable_operation():
        raise TimeoutError("gateway timeout")

    with patch("app.geospatial.osm_importer.sleep", return_value=None):
        try:
            _call_with_overpass_retry(unavailable_operation)
            assert False, "Unavailable OSM should raise"
        except OsmImportError as exc:
            assert "temporarily unavailable" in str(exc)
            assert "overpass-api.de" in str(exc)
            assert "gateway timeout" in str(exc)


def test_osm_import_persists_bounded_building_footprints():
    mock_graph = nx.MultiDiGraph()
    mock_graph.add_node(1, x=77.209, y=28.613)
    mock_graph.add_node(2, x=77.210, y=28.614)
    mock_graph.add_edge(1, 2, osmid=101, name="Main Road", length=140.0)
    features = gpd.GeoDataFrame(
        [
            {
                "building": "commercial",
                "building:levels": "5",
                "height": "18m",
                "name": "Market Hall",
                "amenity": None,
                "geometry": Polygon([
                    (77.208, 28.612),
                    (77.210, 28.612),
                    (77.210, 28.614),
                    (77.208, 28.614),
                    (77.208, 28.612),
                ]),
            },
            {
                "building": "industrial",
                "building:levels": None,
                "height": None,
                "name": "Twin Warehouse",
                "amenity": None,
                "geometry": MultiPolygon([
                    Polygon(
                        [(77.213, 28.612), (77.214, 28.612), (77.214, 28.613), (77.213, 28.613)],
                        holes=[[(77.2132, 28.6122), (77.2134, 28.6122), (77.2134, 28.6124), (77.2132, 28.6122)]],
                    ),
                    Polygon([(77.215, 28.612), (77.216, 28.612), (77.216, 28.613), (77.215, 28.613)]),
                ]),
            },
            {
                "building": None,
                "amenity": "hospital",
                "name": "City Hospital",
                "geometry": Polygon([
                    (77.211, 28.612),
                    (77.212, 28.612),
                    (77.212, 28.613),
                    (77.211, 28.613),
                    (77.211, 28.612),
                ]),
            },
        ],
        geometry="geometry",
        crs="EPSG:4326",
    )
    with patch("app.geospatial.osm_importer.ox.graph_from_bbox", return_value=mock_graph), \
         patch("app.geospatial.osm_importer.ox.features_from_bbox", return_value=features):
        response = client.post(
            "/geospatial/import-osm",
            json={"north": 28.62, "south": 28.61, "east": 77.22, "west": 77.20},
        )

    assert response.status_code == 200
    data = response.json()
    assert len(data["buildings"]) == 2
    building = data["buildings"][0]
    assert building["name"] == "Market Hall"
    assert building["category"] == "commercial"
    assert building["floors"] == 5
    assert building["height_meters"] == 18
    assert building["height_is_estimated"] is False
    assert building["footprint"]["type"] == "Polygon"
    assert building["footprint"]["coordinates"][0][0] == [77.208, 28.612]
    multipolygon = data["buildings"][1]
    assert multipolygon["footprint"]["type"] == "MultiPolygon"
    assert len(multipolygon["footprint"]["coordinates"]) == 2
    assert len(multipolygon["footprint"]["coordinates"][0]) == 2
    assert multipolygon["floors"] is None
    assert multipolygon["height_meters"] is None
    assert multipolygon["height_is_estimated"] is True
    assert len(data["facilities"]) == 1
    assert data["facilities"][0]["facility_type"] == "hospital"

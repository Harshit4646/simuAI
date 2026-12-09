import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Cesium from 'cesium';
import {
  CesiumCityViewer,
  type CityInfrastructureData,
  type CreateInfrastructurePayload,
  type UpdateInfrastructurePayload,
} from '../components/CesiumCityViewer';
import type { City } from '../types/city';

const mocks = vi.hoisted(() => ({
  viewers: [] as Array<{
    options: Record<string, unknown>;
    entities: {
      items: Array<Record<string, unknown>>;
      values: Array<Record<string, unknown>>;
      add: ReturnType<typeof vi.fn>;
      removeAll: ReturnType<typeof vi.fn>;
    };
    imageryLayers: {
      added: Array<unknown>;
      addImageryProvider: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    };
    scene: {
      canvas: Record<string, unknown>;
      globe: { ellipsoid: Record<string, unknown>; pick: ReturnType<typeof vi.fn> };
      pick: ReturnType<typeof vi.fn>;
      requestRender: ReturnType<typeof vi.fn>;
      renderError: { addEventListener: ReturnType<typeof vi.fn> };
    };
    camera: {
      flyTo: ReturnType<typeof vi.fn>;
      getPickRay: ReturnType<typeof vi.fn>;
      pickEllipsoid: ReturnType<typeof vi.fn>;
    };
    renderErrorHandler?: (scene: unknown, error: unknown) => void;
    useDefaultRenderLoop: boolean;
    destroyed: boolean;
    terrainProvider: unknown;
    destroy: ReturnType<typeof vi.fn>;
    resize: ReturnType<typeof vi.fn>;
  }>,
  imageryProviders: [] as Array<{
    options: Record<string, unknown>;
    errorEvent: { addEventListener: ReturnType<typeof vi.fn> };
    requestImage: (...args: unknown[]) => unknown;
  }>,
  requestImage: vi.fn(),
  screenHandlers: [] as Array<{
    actions: Map<number, (event: any) => void>;
    setInputAction: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }>,
  picked: null as unknown,
  ionImageryProvider: vi.fn(),
  ionTerrainProvider: vi.fn(),
  cesiumCredit: undefined as unknown,
}));

vi.mock('cesium', () => {
  class MockColor {
    static BLACK = new MockColor();
    static WHITE = new MockColor();
    static CYAN = new MockColor();
    static fromCssColorString = vi.fn(() => new MockColor());
    withAlpha() {
      return this;
    }
  }

  class MockCartesian3 {
    static fromDegrees = vi.fn((...coordinates: number[]) => ({ coordinates }));
    static fromDegreesArray = vi.fn((coordinates: number[]) => ({ coordinates }));
    constructor(...coordinates: number[]) {
      return { coordinates } as MockCartesian3;
    }
  }

  class MockScreenSpaceEventHandler {
    actions = new Map<number, (event: any) => void>();
    setInputAction = vi.fn((action: (event: any) => void, type: number) => this.actions.set(type, action));
    destroy = vi.fn();
    constructor(_canvas: unknown) {
      mocks.screenHandlers.push(this);
    }
  }

  class MockImageryProvider {
    errorEvent = {
      addEventListener: vi.fn(() => vi.fn()),
    };
    options: Record<string, unknown>;
    requestImage = (...args: unknown[]) => mocks.requestImage(...args);
    constructor(options: Record<string, unknown>) {
      this.options = options;
      mocks.imageryProviders.push(this);
    }
  }

  class MockViewer {
    options: Record<string, unknown>;
    entities: {
      items: Array<Record<string, unknown>>;
      values: Array<Record<string, unknown>>;
      add: ReturnType<typeof vi.fn>;
      removeAll: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    };
    imageryLayers: { added: unknown[]; addImageryProvider: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
    scene: {
      canvas: Record<string, unknown>;
      globe: { ellipsoid: Record<string, unknown>; pick: ReturnType<typeof vi.fn> };
      pick: ReturnType<typeof vi.fn>;
      requestRender: ReturnType<typeof vi.fn>;
      renderError: { addEventListener: ReturnType<typeof vi.fn> };
    };
    camera = {
      flyTo: vi.fn(),
      getPickRay: vi.fn((position: unknown) => position),
      pickEllipsoid: vi.fn((position: unknown) => position),
    };
    renderErrorHandler?: (scene: unknown, error: unknown) => void;
    useDefaultRenderLoop = true;
    destroyed = false;
    terrainProvider: unknown;
    destroy = vi.fn(() => {
      this.destroyed = true;
    });
    resize = vi.fn();

    constructor(_container: HTMLElement, options: Record<string, unknown>) {
      this.options = options;
      this.terrainProvider = options.terrainProvider;
      this.scene = {
        requestRender: vi.fn(),
        canvas: {},
        globe: {
          ellipsoid: {},
          pick: vi.fn((ray: unknown) =>
            ray && typeof ray === 'object' && 'latitude' in ray && 'longitude' in ray ? ray : null
          ),
        },
        pick: vi.fn(() => mocks.picked),
        renderError: {
          addEventListener: vi.fn((handler: (scene: unknown, error: unknown) => void) => {
            this.renderErrorHandler = handler;
            return vi.fn();
          }),
        },
      };
      const items: Array<Record<string, unknown>> = [];
      this.entities = {
        items,
        values: items,
        add: vi.fn((entity: Record<string, unknown>) => {
          items.push(entity);
          return entity;
        }),
        removeAll: vi.fn(() => {
          items.splice(0, items.length);
        }),
        remove: vi.fn((entity: Record<string, unknown>) => {
          const index = items.indexOf(entity);
          if (index >= 0) items.splice(index, 1);
        }),
      };
      const added: unknown[] = [];
      this.imageryLayers = {
        added,
        addImageryProvider: vi.fn((provider: unknown) => {
          added.push(provider);
          return { provider };
        }),
        remove: vi.fn(),
      };
      mocks.viewers.push(this);
    }

    isDestroyed() {
      return this.destroyed;
    }
  }

  return {
    Viewer: MockViewer,
    EllipsoidTerrainProvider: class MockEllipsoidTerrainProvider {
      errorEvent = {
        addEventListener: vi.fn(() => vi.fn()),
      };
    },
    Ion: { defaultAccessToken: '' },
    CreditDisplay: {
      get cesiumCredit() {
        return mocks.cesiumCredit;
      },
      set cesiumCredit(credit: unknown) {
        mocks.cesiumCredit = credit;
      },
    },
    CesiumTerrainProvider: { fromIonAssetId: mocks.ionTerrainProvider },
    IonImageryProvider: { fromAssetId: mocks.ionImageryProvider },
    UrlTemplateImageryProvider: MockImageryProvider,
    Credit: class {
      html: string;
      showOnScreen: boolean;
      constructor(html: string, showOnScreen = false) {
        this.html = html;
        this.showOnScreen = showOnScreen;
      }
    },
    Cartesian2: class {
      constructor(_x: number, _y: number) {}
    },
    Cartesian3: MockCartesian3,
    Cartographic: { fromCartesian: (value: { latitude: number; longitude: number }) => value },
    Math: { toDegrees: (value: number) => value },
    HeightReference: {
      CLAMP_TO_GROUND: 'clamp-to-ground',
      RELATIVE_TO_GROUND: 'relative-to-ground',
    },
    PolygonHierarchy: class {
      positions: unknown[];
      holes: unknown[];
      constructor(positions: unknown[], holes: unknown[] = []) {
        this.positions = positions;
        this.holes = holes;
      }
    },
    ScreenSpaceEventHandler: MockScreenSpaceEventHandler,
    ScreenSpaceEventType: { LEFT_CLICK: 1, MOUSE_MOVE: 2 },
    Color: MockColor,
    DistanceDisplayCondition: class {
      constructor(_near: number, _far: number) {}
    },
  };
});

const city = (id: string, city_type: City['city_type'] = 'virtual') =>
  ({ id, city_type, name: id } as City);

const infrastructure = (buildingId: string): CityInfrastructureData => ({
  buildings: [{
    id: buildingId,
    name: `Building ${buildingId}`,
    lat: 28.61,
    lng: 77.2,
    height_meters: 20,
    height_is_estimated: false,
  }],
  roads: [{
    id: `road-${buildingId}`,
    name: `Road ${buildingId}`,
    status: 'open',
    geom: { type: 'LineString', coordinates: [[77.2, 28.61], [77.21, 28.62]] },
  }],
  intersections: [{ id: `intersection-${buildingId}`, name: 'Junction', lat: 28.61, lng: 77.2 }],
  facilities: [{ id: `facility-${buildingId}`, name: 'Hospital', facility_type: 'hospital', lat: 28.62, lng: 77.21 }],
  utilities: [{ id: `utility-${buildingId}`, name: 'Substation', asset_type: 'electricity_substation', lat: 28.63, lng: 77.22 }],
  signals: [{ id: `signal-${buildingId}`, intersection_id: `intersection-${buildingId}` }],
});

let containerWidth = 800;

describe('Cesium city viewer', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', '');
    vi.stubEnv('VITE_MAP_TILE_URL', '');
    containerWidth = 800;
    mocks.viewers.splice(0);
    mocks.imageryProviders.splice(0);
    mocks.screenHandlers.splice(0);
    mocks.picked = null;
    mocks.requestImage.mockReset().mockResolvedValue({ decoded: true });
    mocks.ionImageryProvider.mockReset();
    mocks.ionTerrainProvider.mockReset();
    mocks.cesiumCredit = undefined;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ width: containerWidth, height: 520, top: 0, left: 0, right: containerWidth, bottom: 520, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('initializes one viewer, loads city-scoped persisted layers, and uses imagery fallback without an Ion token', async () => {
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={infrastructure('a')} />);

    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    expect(mocks.viewers).toHaveLength(1);
    expect(mocks.viewers[0].options.baseLayer).toBe(false);
    expect(mocks.ionImageryProvider).not.toHaveBeenCalled();
    expect(mocks.cesiumCredit).toMatchObject({
      html: '<a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noopener noreferrer">CesiumJS</a>',
      showOnScreen: true,
    });
    expect(mocks.imageryProviders[0].options.credit).toMatchObject({
      html: expect.stringContaining('https://www.openstreetmap.org/copyright'),
      showOnScreen: true,
    });
    expect(mocks.viewers[0].entities.items.map((entity) => entity.name)).toEqual([
      'Building a',
      'Road a',
      'Junction',
      'Hospital (hospital)',
      'Substation (electricity_substation)',
      'Traffic signal (active)',
    ]);
    expect(screen.getByText('Data source: Virtual city')).toBeInTheDocument();
  });

  it('falls back to Esri imagery if the configured tile source cannot decode its probe tile', async () => {
    mocks.requestImage.mockRejectedValueOnce(new Error('InvalidStateError: image could not be decoded'));
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={null} />);

    expect(await screen.findByText(/OpenStreetMap imagery failed/)).toBeInTheDocument();
    expect(mocks.imageryProviders[0].options.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(mocks.imageryProviders[1].options.url).toMatch(/services\.arcgisonline\.com/);
    expect(mocks.imageryProviders[1].options.credit).toMatchObject({
      html: expect.stringContaining('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer'),
      showOnScreen: true,
    });
    expect(mocks.viewers[0].destroyed).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Retry imagery' }));
    await waitFor(() => expect(mocks.viewers[0].imageryLayers.addImageryProvider).toHaveBeenCalledTimes(2));
    expect(mocks.viewers[0].destroyed).toBe(false);
  });

  it('recovers the render loop and switches providers after an imagery decode error', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-ion-token');
    mocks.ionImageryProvider.mockImplementation(async () => new Cesium.UrlTemplateImageryProvider({ url: 'ion' }));
    mocks.ionTerrainProvider.mockResolvedValue(new Cesium.EllipsoidTerrainProvider());
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={infrastructure('a')} />);

    await screen.findByText('Data source: Virtual city');
    await waitFor(() => expect(mocks.viewers[0].imageryLayers.addImageryProvider).toHaveBeenCalledTimes(1));
    expect(mocks.viewers[0].options.showRenderLoopErrors).toBe(false);

    mocks.viewers[0].useDefaultRenderLoop = false;
    act(() => {
      mocks.viewers[0].renderErrorHandler?.(
        mocks.viewers[0].scene,
        new DOMException('The source image could not be decoded', 'InvalidStateError')
      );
    });

    await waitFor(() => expect(mocks.viewers[0].imageryLayers.addImageryProvider).toHaveBeenCalledTimes(2));
    expect(mocks.imageryProviders.at(-1)?.options.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(mocks.viewers[0].useDefaultRenderLoop).toBe(true);
    expect(screen.getByText(/OpenStreetMap tiles are being used/)).toBeInTheDocument();
    expect(mocks.viewers[0].entities.items).toHaveLength(6);
  });

  it('falls back to ellipsoid terrain when Ion terrain fails and allows retry', async () => {
    vi.stubEnv('VITE_CESIUM_ION_TOKEN', 'test-ion-token');
    mocks.ionImageryProvider.mockImplementation(async () => new Cesium.UrlTemplateImageryProvider({ url: 'ion' }));
    mocks.ionTerrainProvider
      .mockRejectedValueOnce(new Error('Terrain service unavailable'))
      .mockResolvedValueOnce(new Cesium.EllipsoidTerrainProvider());
    render(<CesiumCityViewer city={city('real-a', 'real_osm')} infrastructure={infrastructure('a')} />);

    expect(await screen.findByText(/using ellipsoid terrain/)).toBeInTheDocument();
    expect(mocks.viewers[0].terrainProvider).toBeInstanceOf(Cesium.EllipsoidTerrainProvider);
    fireEvent.click(screen.getByRole('button', { name: 'Retry terrain' }));
    await waitFor(() => expect(mocks.ionTerrainProvider).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Data source: Imported OpenStreetMap')).toBeInTheDocument();
  });

  it('clears the previous city data when switching between real and virtual cities without recreating the viewer', async () => {
    const first = city('real-a', 'real_osm');
    const { rerender } = render(<CesiumCityViewer city={first} infrastructure={infrastructure('real')} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);

    rerender(<CesiumCityViewer city={city('virtual-b')} infrastructure={infrastructure('virtual')} />);

    expect(mocks.viewers).toHaveLength(1);
    expect(mocks.viewers[0].entities.removeAll).toHaveBeenCalled();
    expect(mocks.viewers[0].entities.items.map((entity) => entity.name)).not.toContain('Building real');
    expect(mocks.viewers[0].entities.items.map((entity) => entity.name)).toContain('Building virtual');
    expect(screen.getByText('Data source: Virtual city')).toBeInTheDocument();
  });

  it('waits for a non-zero container size and destroys the viewer on unmount', async () => {
    containerWidth = 0;
    const { unmount } = render(<CesiumCityViewer city={city('virtual-a')} infrastructure={null} />);
    expect(screen.getByRole('status')).toHaveTextContent('Initializing 3D viewer');
    expect(mocks.viewers).toHaveLength(0);

    containerWidth = 800;
    fireEvent(window, new Event('resize'));
    await waitFor(() => expect(mocks.viewers).toHaveLength(1));
    unmount();
    expect(mocks.viewers[0].destroyed).toBe(true);
  });

  it('renders imported footprints with their distinct heights and category marker art', async () => {
    const data: CityInfrastructureData = {
      buildings: [
        {
          id: 'short',
          name: 'Short',
          lat: 28.61,
          lng: 77.2,
          height_meters: 8,
          height_is_estimated: false,
          footprint_is_estimated: false,
          category: 'residential',
          footprint: { type: 'Polygon', coordinates: [[[77.2, 28.61], [77.201, 28.61], [77.201, 28.611], [77.2, 28.611], [77.2, 28.61]]] },
        },
        {
          id: 'tall',
          name: 'Tall',
          lat: 28.62,
          lng: 77.21,
          height_meters: 35,
          height_is_estimated: false,
          footprint_is_estimated: false,
          category: 'commercial',
          footprint: { type: 'Polygon', coordinates: [[[77.21, 28.62], [77.212, 28.62], [77.212, 28.622], [77.21, 28.622], [77.21, 28.62]]] },
        },
      ],
      facilities: [{ id: 'hospital', name: 'Hospital', facility_type: 'hospital', lat: 28.6, lng: 77.2 }],
      utilities: [{ id: 'substation', name: 'Substation', asset_type: 'electricity_substation', lat: 28.6, lng: 77.21 }],
    };
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={data} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);

    const entities = mocks.viewers[0].entities.items;
    const short = entities.find((entity) => entity.id === 'building:short:0');
    const tall = entities.find((entity) => entity.id === 'building:tall:0');
    expect(short?.polygon).toMatchObject({
      height: 0,
      heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
      extrudedHeight: 8,
      extrudedHeightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
    });
    expect(tall?.polygon).toMatchObject({
      height: 0,
      heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
      extrudedHeight: 35,
      extrudedHeightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
    });
    expect((short?.polygon as { hierarchy: { positions: unknown[] } }).hierarchy.positions).toHaveLength(5);
    expect((tall?.polygon as { hierarchy: { positions: unknown[] } }).hierarchy.positions).toHaveLength(5);
    const hospital = entities.find((entity) => entity.id === 'facility:hospital');
    const substation = entities.find((entity) => entity.id === 'utility:substation');
    expect((hospital?.billboard as { image: string }).image).not.toBe((substation?.billboard as { image: string }).image);
    expect(hospital?.billboard).toMatchObject({
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
    });
    expect(substation?.billboard).toMatchObject({
      heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
    });
  });

  it('uses longitude-latitude GeoJSON coordinates and clamps roads to terrain', async () => {
    const data = infrastructure('a');
    data.buildings![0].footprint = {
      type: 'Polygon',
      coordinates: [[[77.2, 28.61], [77.201, 28.61], [77.201, 28.611], [77.2, 28.611], [77.2, 28.61]]],
    };
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={data} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);

    const entities = mocks.viewers[0].entities.items;
    const building = entities.find((entity) => entity.id === 'building:a:0');
    const road = entities.find((entity) => entity.id === 'road:road-a:0');
    expect((building?.polygon as { hierarchy: { positions: Array<{ coordinates: number[] }> } })
      .hierarchy.positions[0].coordinates).toEqual([77.2, 28.61]);
    expect(road?.polyline).toMatchObject({
      positions: { coordinates: [77.2, 28.61, 77.21, 28.62] },
      clampToGround: true,
    });
  });

  it('changes layer visibility without rebuilding geographically anchored entities', async () => {
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={infrastructure('a')} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    const viewer = mocks.viewers[0];
    const road = viewer.entities.items.find((entity) => entity.id === 'road:road-a:0');
    expect(road).toBeDefined();
    const addCalls = viewer.entities.add.mock.calls.length;
    const removeCalls = viewer.entities.removeAll.mock.calls.length;

    fireEvent.click(screen.getByRole('checkbox', { name: 'Roads' }));

    expect(viewer.entities.items.find((entity) => entity.id === 'road:road-a:0')).toBe(road);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Roads' })).not.toBeChecked());
    await waitFor(() => expect(road?.show).toBe(false));
    expect(viewer.entities.add).toHaveBeenCalledTimes(addCalls);
    expect(viewer.entities.removeAll).toHaveBeenCalledTimes(removeCalls);
  });

  it('uses rendered terrain for placement coordinates when available', async () => {
    const onCreate = vi.fn(async (_payload: CreateInfrastructurePayload) => {});
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={null} canEdit onCreate={onCreate} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    fireEvent.click(screen.getByRole('button', { name: 'Add object' }));
    const handler = mocks.screenHandlers.at(-1)!;
    act(() => handler.actions.get(1)?.({ position: { latitude: 28.61, longitude: 77.2 } }));
    act(() => handler.actions.get(1)?.({ position: { latitude: 28.611, longitude: 77.2 } }));
    act(() => handler.actions.get(1)?.({ position: { latitude: 28.611, longitude: 77.201 } }));
    const previewBuilding = mocks.viewers[0].entities.items.find((entity) => entity.polygon);
    expect(previewBuilding?.polygon).toMatchObject({
      height: 0,
      heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
      extrudedHeight: 13.6,
      extrudedHeightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save placement' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(mocks.viewers[0].camera.getPickRay).toHaveBeenCalled();
    expect(mocks.viewers[0].scene.globe.pick).toHaveBeenCalled();
  });

  it('estimates missing building heights from floors and then category', async () => {
    const data: CityInfrastructureData = {
      buildings: [
        { id: 'floors', name: 'Floors', lat: 28.61, lng: 77.2, floors: 3, category: 'residential' },
        { id: 'category', name: 'Category', lat: 28.62, lng: 77.2, category: 'commercial' },
      ],
    };
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={data} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    const entities = mocks.viewers[0].entities.items;
    expect((entities.find((entity) => entity.id === 'building:floors:0')?.polygon as { extrudedHeight: number }).extrudedHeight).toBe(10.2);
    expect((entities.find((entity) => entity.id === 'building:category:0')?.polygon as { extrudedHeight: number }).extrudedHeight).toBe(16);
  });

  it('requires user-selected coordinates instead of assigning an automatic placement', async () => {
    const onCreate = vi.fn(async (_payload: CreateInfrastructurePayload) => {});
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={null} canEdit onCreate={onCreate} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    fireEvent.click(screen.getByRole('button', { name: 'Add object' }));
    expect(screen.getByRole('button', { name: 'Save placement' })).toBeDisabled();
    expect(onCreate).not.toHaveBeenCalled();

    const handler = mocks.screenHandlers.at(-1)!;
    act(() => handler.actions.get(1)?.({ position: { latitude: 28.61, longitude: 77.2 } }));
    act(() => handler.actions.get(1)?.({ position: { latitude: 28.611, longitude: 77.2 } }));
    act(() => handler.actions.get(1)?.({ position: { latitude: 28.611, longitude: 77.201 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Save placement' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const payload = onCreate.mock.calls[0][0];
    expect(payload.kind).toBe('building');
    if (payload.kind === 'building') {
      expect(payload.lat).toBeCloseTo(28.6106667, 5);
      expect(payload.lng).toBeCloseTo(77.2003333, 5);
      expect(payload.footprint.coordinates).toEqual([[
        [77.2, 28.61],
        [77.2, 28.611],
        [77.201, 28.611],
        [77.2, 28.61],
      ]]);
    }
  });

  it('moves a point asset to the selected coordinates through the update callback', async () => {
    const onUpdate = vi.fn(async (_payload: UpdateInfrastructurePayload) => {});
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={infrastructure('a')} canEdit onUpdate={onUpdate} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    const entity = mocks.viewers[0].entities.items.find((item) => item.id === 'facility:facility-a');
    mocks.picked = { id: entity };
    act(() => mocks.screenHandlers.at(-1)!.actions.get(1)?.({ position: { latitude: 28.6, longitude: 77.2 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    act(() => mocks.screenHandlers.at(-1)!.actions.get(1)?.({ position: { latitude: 28.7, longitude: 77.3 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Save move' }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(onUpdate.mock.calls[0][0]).toMatchObject({
      kind: 'facility',
      id: 'facility-a',
      changes: { lat: 28.7, lng: 77.3 },
    });
  });

  it('repositions a building footprint without changing its shape', async () => {
    const onUpdate = vi.fn(async (_payload: UpdateInfrastructurePayload) => {});
    const footprint = {
      type: 'Polygon' as const,
      coordinates: [[[77.2, 28.61], [77.201, 28.61], [77.201, 28.611], [77.2, 28.611], [77.2, 28.61]]],
    };
    const data: CityInfrastructureData = {
      buildings: [{
        id: 'b1', name: 'Block', lat: 28.61, lng: 77.2, floors: 4, category: 'residential',
        footprint, footprint_is_estimated: false,
      }],
    };
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={data} canEdit onUpdate={onUpdate} />);
    await screen.findByText(/VITE_CESIUM_ION_TOKEN is not configured/);
    const entity = mocks.viewers[0].entities.items.find((item) => item.id === 'building:b1:0');
    mocks.picked = { id: entity };
    act(() => mocks.screenHandlers.at(-1)!.actions.get(1)?.({ position: { latitude: 28.61, longitude: 77.2 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    act(() => mocks.screenHandlers.at(-1)!.actions.get(1)?.({ position: { latitude: 28.7, longitude: 77.3 } }));
    fireEvent.click(screen.getByRole('button', { name: 'Save move' }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    const payload = onUpdate.mock.calls[0][0];
    expect(payload.kind).toBe('building');
    if (payload.kind === 'building') {
      expect(payload.changes).toMatchObject({ lat: 28.7, lng: 77.3, footprintIsEstimated: false });
      expect(payload.changes.footprint).toEqual({
        type: 'Polygon',
        coordinates: [[[77.3, 28.7], [77.301, 28.7], [77.301, 28.701], [77.3, 28.701], [77.3, 28.7]]],
      });
    }
  });
});

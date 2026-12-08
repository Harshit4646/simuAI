import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Cesium from 'cesium';
import { CesiumCityViewer, type CityInfrastructureData } from '../components/CesiumCityViewer';
import type { City } from '../types/city';

const mocks = vi.hoisted(() => ({
  viewers: [] as Array<{
    options: Record<string, unknown>;
    entities: { items: Array<Record<string, unknown>>; removeAll: ReturnType<typeof vi.fn> };
    imageryLayers: {
      added: Array<unknown>;
      addImageryProvider: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    };
    scene: {
      requestRender: ReturnType<typeof vi.fn>;
      renderError: { addEventListener: ReturnType<typeof vi.fn> };
    };
    camera: { flyTo: ReturnType<typeof vi.fn> };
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
  ionImageryProvider: vi.fn(),
  ionTerrainProvider: vi.fn(),
}));

vi.mock('cesium', () => {
  class MockColor {
    static BLACK = new MockColor();
    static WHITE = new MockColor();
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
    entities: { items: Array<Record<string, unknown>>; add: ReturnType<typeof vi.fn>; removeAll: ReturnType<typeof vi.fn> };
    imageryLayers: { added: unknown[]; addImageryProvider: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
    scene: {
      requestRender: ReturnType<typeof vi.fn>;
      renderError: { addEventListener: ReturnType<typeof vi.fn> };
    };
    camera = { flyTo: vi.fn() };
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
        add: vi.fn((entity: Record<string, unknown>) => {
          items.push(entity);
          return entity;
        }),
        removeAll: vi.fn(() => {
          items.splice(0, items.length);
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
    CesiumTerrainProvider: { fromIonAssetId: mocks.ionTerrainProvider },
    IonImageryProvider: { fromAssetId: mocks.ionImageryProvider },
    UrlTemplateImageryProvider: MockImageryProvider,
    Credit: class {
      constructor(_text: string) {}
    },
    Cartesian2: class {
      constructor(_x: number, _y: number) {}
    },
    Cartesian3: MockCartesian3,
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
  utilities: [{ id: `utility-${buildingId}`, name: 'Substation', asset_type: 'electricity', lat: 28.63, lng: 77.22 }],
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
    mocks.requestImage.mockReset().mockResolvedValue({ decoded: true });
    mocks.ionImageryProvider.mockReset();
    mocks.ionTerrainProvider.mockReset();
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
    expect(mocks.viewers[0].entities.items.map((entity) => entity.name)).toEqual([
      'Building a',
      'Road a',
      'Junction',
      'Hospital (hospital)',
      'Substation (electricity)',
      'Traffic signal',
    ]);
    expect(screen.getByText('Data source: Virtual city')).toBeInTheDocument();
  });

  it('falls back to Esri imagery if the configured tile source cannot decode its probe tile', async () => {
    mocks.requestImage.mockRejectedValueOnce(new Error('InvalidStateError: image could not be decoded'));
    render(<CesiumCityViewer city={city('virtual-a')} infrastructure={null} />);

    expect(await screen.findByText(/OpenStreetMap imagery failed/)).toBeInTheDocument();
    expect(mocks.imageryProviders[0].options.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(mocks.imageryProviders[1].options.url).toMatch(/services\.arcgisonline\.com/);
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
});

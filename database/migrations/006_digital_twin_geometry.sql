ALTER TABLE buildings
    ALTER COLUMN floors DROP NOT NULL,
    ALTER COLUMN floors DROP DEFAULT,
    ALTER COLUMN height_meters DROP NOT NULL,
    ALTER COLUMN height_meters DROP DEFAULT,
    ALTER COLUMN footprint TYPE geometry(Geometry, 4326)
        USING footprint::geometry(Geometry, 4326);

ALTER TABLE buildings
    ADD COLUMN footprint_is_estimated BOOLEAN NOT NULL DEFAULT TRUE;

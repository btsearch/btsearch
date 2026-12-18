ALTER TABLE "observations"."cell_shapes" ADD COLUMN "origin" geometry(point,4326);--> statement-breakpoint
ALTER TABLE "observations"."trail_squares" DROP CONSTRAINT "trail_squares_pyramid_zoom", ADD CONSTRAINT "trail_squares_pyramid_zoom" CHECK ("zoom" BETWEEN 12 AND 20);--> statement-breakpoint
CREATE OR REPLACE FUNCTION "official"."is_on_register"("spot" geometry) RETURNS boolean
	LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public
	AS $$
		SELECT EXISTS (
			SELECT 1 FROM official.sites s
			JOIN official.locations l ON l.id = s.location_id
			JOIN official.sources src ON src.id = s.source_id AND src.is_visible
			WHERE l.point && ST_Expand(spot, 100 / (111319 * cos(radians(ST_Y(spot)))), 100 / 110574.0)
				AND ST_DWithin(l.point::geography, spot::geography, 100)
		)
	$$;

-- Publishing a trip never publishes its wishlist or packing list.
CREATE TABLE public.travel_spots (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
    name text NOT NULL CHECK (char_length(name) <= 200 AND name ~ '[^[:space:]]'),
    city text NOT NULL DEFAULT '' CHECK (char_length(city) <= 200),
    category text NOT NULL DEFAULT 'place' CHECK (category IN ('place', 'food', 'stay', 'sight', 'guide')),
    link_url text CHECK (char_length(link_url) <= 2048 AND link_url ~* '^https://[a-z0-9][a-z0-9.-]*(:[0-9]+)?([/?#]|$)' AND link_url !~ '[\\[:space:][:cntrl:]]'),
    lat double precision CHECK (lat BETWEEN -90 AND 90),
    lon double precision CHECK (lon BETWEEN -180 AND 180),
    trip_id uuid,
    planned_date date CHECK (planned_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
    visited boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (trip_id, owner_id) REFERENCES public.travel_trips(id, owner_id) ON DELETE RESTRICT,
    CHECK ((lat IS NULL) = (lon IS NULL)),
    CHECK (planned_date IS NULL OR trip_id IS NOT NULL)
);
CREATE INDEX travel_spots_owner_trip_idx ON public.travel_spots(owner_id, trip_id);
CREATE TRIGGER travel_spots_updated BEFORE UPDATE ON public.travel_spots FOR EACH ROW EXECUTE FUNCTION public.travel_touch_updated_at();

-- Keep the label if an item is removed from Inventory.
CREATE TABLE public.travel_packing (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
    trip_id uuid NOT NULL,
    label text NOT NULL CHECK (char_length(label) <= 200 AND label ~ '[^[:space:]]'),
    inventory_id uuid REFERENCES public.inventory_items(id) ON DELETE SET NULL,
    packed boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (trip_id, owner_id) REFERENCES public.travel_trips(id, owner_id) ON DELETE CASCADE,
    UNIQUE (trip_id, inventory_id)
);
CREATE INDEX travel_packing_owner_trip_idx ON public.travel_packing(owner_id, trip_id);
CREATE INDEX travel_packing_inventory_idx ON public.travel_packing(inventory_id);
CREATE TRIGGER travel_packing_updated BEFORE UPDATE ON public.travel_packing FOR EACH ROW EXECUTE FUNCTION public.travel_touch_updated_at();

ALTER TABLE public.travel_spots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_packing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.travel_spots, public.travel_packing FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.travel_spots, public.travel_packing TO authenticated;

CREATE POLICY "Owner manages saved places" ON public.travel_spots FOR ALL TO authenticated
    USING ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()))
    WITH CHECK ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()));
CREATE POLICY "Owner manages packing" ON public.travel_packing FOR ALL TO authenticated
    USING ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()))
    WITH CHECK ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()));

-- Saffron & Ember: Combined One-Click Supabase Setup (schema + policies + seed)
-- Paste into Supabase SQL Editor and click Run ONCE.

-- =============================================================================
-- Saffron & Ember — Food Ordering Application
-- PostgreSQL / Supabase Database Schema (database/schema.sql)
-- =============================================================================
-- Run this FIRST in Supabase Dashboard -> SQL Editor.
-- Then run database/policies.sql, and optionally database/seed.sql.
-- Safe to run on a fresh Supabase project.
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- =============================================================================
-- 1. Helper Functions & Sequences
-- =============================================================================

-- Automatically maintain updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = timezone('utc', now());
    RETURN NEW;
END;
$$;

-- Sequence for human-readable unique order numbers (e.g., SE-2026-000101)
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq
    START WITH 1001
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE OR REPLACE FUNCTION public.generate_order_number()
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
    seq_val BIGINT;
    yr TEXT;
BEGIN
    seq_val := nextval('public.order_number_seq');
    yr := to_char(timezone('utc', now()), 'YYYY');
    RETURN 'SE-' || yr || '-' || lpad(seq_val::TEXT, 6, '0');
END;
$$;

-- =============================================================================
-- 2. PROFILES Table (mirrors auth.users with role & contact metadata)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email           TEXT NOT NULL UNIQUE,
    full_name       TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    phone           TEXT CHECK (phone IS NULL OR char_length(trim(phone)) BETWEEN 7 AND 20),
    role            TEXT NOT NULL DEFAULT 'customer'
                    CHECK (role IN ('customer', 'admin')),
    avatar_url      TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent privilege escalation: non-service_role sessions cannot alter role/is_active
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_setting('role', true) = 'authenticated' THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'Forbidden: cannot modify account role.';
        END IF;
        IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'Forbidden: cannot modify account active status.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- Auto-create profile row when a new user registers via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, phone, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(
            NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
            split_part(NEW.email, '@', 1)
        ),
        NULLIF(trim(NEW.raw_user_meta_data ->> 'phone'), ''),
        'customer'
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =============================================================================
-- 3. CATEGORIES Table
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.categories (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
    slug            TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    description     TEXT,
    image_url       TEXT,
    display_order   INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_categories_active_order
    ON public.categories(is_active, display_order);

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
    BEFORE UPDATE ON public.categories
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 4. PRODUCTS Table
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.products (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id       UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    name              TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
    slug              TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    description       TEXT NOT NULL CHECK (char_length(trim(description)) >= 10),
    price             NUMERIC(10, 2) NOT NULL CHECK (price > 0),
    compare_at_price  NUMERIC(10, 2) CHECK (compare_at_price IS NULL OR compare_at_price >= price),
    image_url         TEXT,
    is_vegetarian     BOOLEAN NOT NULL DEFAULT FALSE,
    is_spicy          BOOLEAN NOT NULL DEFAULT FALSE,
    spice_level       SMALLINT NOT NULL DEFAULT 0 CHECK (spice_level BETWEEN 0 AND 3),
    prep_time_minutes INTEGER NOT NULL DEFAULT 20 CHECK (prep_time_minutes BETWEEN 1 AND 180),
    calories          INTEGER CHECK (calories IS NULL OR calories >= 0),
    is_featured       BOOLEAN NOT NULL DEFAULT FALSE,
    is_available      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_available_featured
    ON public.products(is_available, is_featured);
CREATE INDEX IF NOT EXISTS idx_products_price ON public.products(price);
CREATE INDEX IF NOT EXISTS idx_products_name_trgm
    ON public.products USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_desc_trgm
    ON public.products USING gin (description gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
    BEFORE UPDATE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 5. ADDRESSES Table (Saved customer delivery addresses)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.addresses (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    label           TEXT NOT NULL DEFAULT 'Home' CHECK (char_length(trim(label)) BETWEEN 1 AND 40),
    recipient_name  TEXT NOT NULL CHECK (char_length(trim(recipient_name)) >= 2),
    phone           TEXT NOT NULL CHECK (char_length(trim(phone)) BETWEEN 7 AND 20),
    street_line1    TEXT NOT NULL CHECK (char_length(trim(street_line1)) >= 4),
    street_line2    TEXT,
    city            TEXT NOT NULL CHECK (char_length(trim(city)) >= 2),
    state           TEXT NOT NULL CHECK (char_length(trim(state)) >= 2),
    postal_code     TEXT NOT NULL CHECK (char_length(trim(postal_code)) BETWEEN 3 AND 15),
    landmark        TEXT,
    is_default      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON public.addresses(user_id);

DROP TRIGGER IF EXISTS trg_addresses_updated_at ON public.addresses;
CREATE TRIGGER trg_addresses_updated_at
    BEFORE UPDATE ON public.addresses
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Ensure only one default address per user
CREATE OR REPLACE FUNCTION public.ensure_single_default_address()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.is_default THEN
        UPDATE public.addresses
        SET is_default = FALSE
        WHERE user_id = NEW.user_id AND id <> NEW.id AND is_default = TRUE;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_single_default_address ON public.addresses;
CREATE TRIGGER trg_single_default_address
    AFTER INSERT OR UPDATE OF is_default ON public.addresses
    FOR EACH ROW
    WHEN (NEW.is_default = TRUE)
    EXECUTE FUNCTION public.ensure_single_default_address();

-- =============================================================================
-- 6. ORDERS Table
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.orders (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number            TEXT NOT NULL UNIQUE DEFAULT public.generate_order_number(),
    user_id                 UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    status                  TEXT NOT NULL DEFAULT 'Pending'
                            CHECK (status IN (
                                'Pending',
                                'Confirmed',
                                'Preparing',
                                'Out for Delivery',
                                'Delivered',
                                'Cancelled'
                            )),
    payment_method          TEXT NOT NULL DEFAULT 'COD'
                            CHECK (payment_method IN ('COD', 'Online')),
    payment_status          TEXT NOT NULL DEFAULT 'Pending'
                            CHECK (payment_status IN ('Pending', 'Paid', 'Failed', 'Refunded')),
    payment_reference       TEXT,
    currency_code           TEXT NOT NULL DEFAULT 'INR',
    subtotal                NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0),
    tax_rate                NUMERIC(5, 4) NOT NULL DEFAULT 0.0500 CHECK (tax_rate >= 0 AND tax_rate <= 1),
    tax_amount              NUMERIC(10, 2) NOT NULL CHECK (tax_amount >= 0),
    delivery_fee            NUMERIC(10, 2) NOT NULL CHECK (delivery_fee >= 0),
    discount_amount         NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    total_amount            NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    customer_name           TEXT NOT NULL CHECK (char_length(trim(customer_name)) >= 2),
    customer_email          TEXT NOT NULL,
    customer_phone          TEXT NOT NULL CHECK (char_length(trim(customer_phone)) BETWEEN 7 AND 20),
    delivery_address_json   JSONB NOT NULL,
    delivery_address_text   TEXT NOT NULL,
    special_instructions    TEXT CHECK (special_instructions IS NULL OR char_length(special_instructions) <= 500),
    cancellation_reason     TEXT,
    placed_at               TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    confirmed_at            TIMESTAMPTZ,
    delivered_at            TIMESTAMPTZ,
    cancelled_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT chk_orders_total_math CHECK (
        abs(total_amount - (subtotal + tax_amount + delivery_fee - discount_amount)) < 0.02
    )
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_order_number ON public.orders(order_number);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
    BEFORE UPDATE ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 7. ORDER_ITEMS Table (Immutable snapshot of purchased items)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.order_items (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    product_id          UUID REFERENCES public.products(id) ON DELETE SET NULL,
    product_name        TEXT NOT NULL,
    product_image_url   TEXT,
    unit_price          NUMERIC(10, 2) NOT NULL CHECK (unit_price > 0),
    quantity            INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 50),
    line_total          NUMERIC(10, 2) NOT NULL CHECK (line_total > 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    CONSTRAINT chk_order_items_line_math CHECK (
        abs(line_total - (unit_price * quantity)) < 0.02
    )
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items(product_id);


-- =============================================================================
-- Saffron & Ember — Row Level Security (RLS) & Storage Policies
-- (database/policies.sql)
-- =============================================================================
-- Run this SECOND in Supabase Dashboard -> SQL Editor (after schema.sql).
-- Ensures least-privilege data access across customers, anonymous visitors,
-- and administrators.
-- =============================================================================

-- Helper function to check whether the current authenticated user is an active admin.
-- SECURITY DEFINER prevents infinite recursion when evaluating RLS policies on profiles.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
          AND is_active = TRUE
    );
$$;

-- Enable RLS on all application tables
ALTER TABLE public.profiles    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- 1. PROFILES Policies
-- =============================================================================
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (
        auth.uid() = id
        AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
        AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
    );

DROP POLICY IF EXISTS "profiles_admin_update_all" ON public.profiles;
CREATE POLICY "profiles_admin_update_all"
    ON public.profiles FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- =============================================================================
-- 2. CATEGORIES Policies
-- =============================================================================
DROP POLICY IF EXISTS "categories_public_read_active" ON public.categories;
CREATE POLICY "categories_public_read_active"
    ON public.categories FOR SELECT
    USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "categories_admin_insert" ON public.categories;
CREATE POLICY "categories_admin_insert"
    ON public.categories FOR INSERT
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "categories_admin_update" ON public.categories;
CREATE POLICY "categories_admin_update"
    ON public.categories FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "categories_admin_delete" ON public.categories;
CREATE POLICY "categories_admin_delete"
    ON public.categories FOR DELETE
    USING (public.is_admin());

-- =============================================================================
-- 3. PRODUCTS Policies
-- =============================================================================
DROP POLICY IF EXISTS "products_public_read_available" ON public.products;
CREATE POLICY "products_public_read_available"
    ON public.products FOR SELECT
    USING (is_available = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "products_admin_insert" ON public.products;
CREATE POLICY "products_admin_insert"
    ON public.products FOR INSERT
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "products_admin_update" ON public.products;
CREATE POLICY "products_admin_update"
    ON public.products FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "products_admin_delete" ON public.products;
CREATE POLICY "products_admin_delete"
    ON public.products FOR DELETE
    USING (public.is_admin());

-- =============================================================================
-- 4. ADDRESSES Policies
-- =============================================================================
DROP POLICY IF EXISTS "addresses_own_select" ON public.addresses;
CREATE POLICY "addresses_own_select"
    ON public.addresses FOR SELECT
    USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "addresses_own_insert" ON public.addresses;
CREATE POLICY "addresses_own_insert"
    ON public.addresses FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "addresses_own_update" ON public.addresses;
CREATE POLICY "addresses_own_update"
    ON public.addresses FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "addresses_own_delete" ON public.addresses;
CREATE POLICY "addresses_own_delete"
    ON public.addresses FOR DELETE
    USING (auth.uid() = user_id);

-- =============================================================================
-- 5. ORDERS Policies
-- Note: Order creation and status updates are executed by the FastAPI backend
-- using service_role AFTER authoritative server-side price calculation and
-- role/ownership checks. Direct client inserts/updates are intentionally
-- blocked so nobody can forge totals, payment status, or delivery status.
-- =============================================================================
DROP POLICY IF EXISTS "orders_select_own_or_admin" ON public.orders;
CREATE POLICY "orders_select_own_or_admin"
    ON public.orders FOR SELECT
    USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "orders_admin_update" ON public.orders;
CREATE POLICY "orders_admin_update"
    ON public.orders FOR UPDATE
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- =============================================================================
-- 6. ORDER_ITEMS Policies
-- =============================================================================
DROP POLICY IF EXISTS "order_items_select_own_or_admin" ON public.order_items;
CREATE POLICY "order_items_select_own_or_admin"
    ON public.order_items FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_items.order_id
              AND (o.user_id = auth.uid() OR public.is_admin())
        )
    );

-- =============================================================================
-- 7. SUPABASE STORAGE Bucket & Policies for Food Product Images
-- =============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'product-images',
    'product-images',
    TRUE,
    5242880, -- 5 MB max upload size
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
CREATE POLICY "product_images_public_read"
    ON storage.objects FOR SELECT
    USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "product_images_admin_insert" ON storage.objects;
CREATE POLICY "product_images_admin_insert"
    ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "product_images_admin_update" ON storage.objects;
CREATE POLICY "product_images_admin_update"
    ON storage.objects FOR UPDATE
    USING (bucket_id = 'product-images' AND public.is_admin())
    WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "product_images_admin_delete" ON storage.objects;
CREATE POLICY "product_images_admin_delete"
    ON storage.objects FOR DELETE
    USING (bucket_id = 'product-images' AND public.is_admin());

-- =============================================================================
-- 8. How to Promote Your First Admin Account
-- =============================================================================
-- 1. Register a normal account via the app's Register page or Supabase Auth UI.
-- 2. Run the SQL below (replace the email with yours):
--
--    UPDATE public.profiles
--    SET role = 'admin'
--    WHERE email = 'admin@yourdomain.com';
-- =============================================================================


-- =============================================================================
-- Saffron & Ember — Sample Restaurant Seed Data (database/seed.sql)
-- =============================================================================
-- Optional: Run THIRD in Supabase Dashboard -> SQL Editor (after policies.sql).
-- Safe to re-run; uses ON CONFLICT DO UPDATE on unique slugs.
-- =============================================================================

-- 1. Categories
INSERT INTO public.categories (name, slug, description, image_url, display_order, is_active)
VALUES
    (
        'Charcoal Starters',
        'charcoal-starters',
        'Small plates kissed by white-oak embers, perfect for sharing before the main course.',
        'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=900&q=80',
        1,
        TRUE
    ),
    (
        'Signature Curries',
        'signature-curries',
        'Slow-simmered gravies layered with roasted whole spices, cultured butter, and saffron.',
        'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80',
        2,
        TRUE
    ),
    (
        'Wood-Fired Flatbreads',
        'wood-fired-flatbreads',
        '48-hour fermented dough blistered in our stone oven and brushed with herb ghee.',
        'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=80',
        3,
        TRUE
    ),
    (
        'Artisan Rice & Bowls',
        'artisan-rice-bowls',
        'Fragrant aged basmati biryanis and balanced grain bowls layered with crisp herbs.',
        'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=900&q=80',
        4,
        TRUE
    ),
    (
        'Desserts',
        'desserts',
        'Modern interpretations of classic warm sweets finished with pistachio and cardamom.',
        'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80',
        5,
        TRUE
    ),
    (
        'Craft Beverages',
        'craft-beverages',
        'House-pressed coolers, spiced chai elixirs, and chilled botanical infusions.',
        'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=900&q=80',
        6,
        TRUE
    )
ON CONFLICT (slug) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    display_order = EXCLUDED.display_order,
    is_active = EXCLUDED.is_active;

-- 2. Products
INSERT INTO public.products (
    category_id, name, slug, description, price, compare_at_price,
    image_url, is_vegetarian, is_spicy, spice_level, prep_time_minutes,
    calories, is_featured, is_available
)
VALUES
    -- Charcoal Starters
    (
        (SELECT id FROM public.categories WHERE slug = 'charcoal-starters'),
        'Smoked Tandoori Chicken Skewers',
        'smoked-tandoori-chicken-skewers',
        'Free-range chicken thighs marinated overnight in hung yogurt, Kashmiri chili, and roasted cumin, charred over glowing coals and served with mint-coriander chutney.',
        349.00, 399.00,
        'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=900&q=80',
        FALSE, TRUE, 2, 18, 420, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'charcoal-starters'),
        'Charred Paneer Tikka',
        'charred-paneer-tikka',
        'Hand-pressed cottage cheese glazed with saffron mustard marinade, roasted alongside sweet bell peppers and caramelized shallots.',
        299.00, NULL,
        'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=900&q=80',
        TRUE, TRUE, 1, 16, 380, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'charcoal-starters'),
        'Crispy Lotus Stem Honey Chili',
        'crispy-lotus-stem-honey-chili',
        'Flash-fried thin lotus stem ribbons tossed in toasted sesame, wild forest honey, and cracked Tellicherry black pepper.',
        279.00, NULL,
        'https://images.unsplash.com/photo-1626777552726-4a6b54c97e46?auto=format&fit=crop&w=900&q=80',
        TRUE, TRUE, 2, 14, 310, FALSE, TRUE
    ),

    -- Signature Curries
    (
        (SELECT id FROM public.categories WHERE slug = 'signature-curries'),
        'Saffron Butter Chicken',
        'saffron-butter-chicken',
        'Fire-roasted chicken simmered gently in a velvety heirloom tomato makhani gravy finished with Kashmiri saffron, fenugreek leaves, and cultured butter.',
        429.00, 479.00,
        'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=80',
        FALSE, FALSE, 1, 22, 640, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'signature-curries'),
        'Slow-Simmered Dal Ember',
        'slow-simmered-dal-ember',
        'Black urad lentils cooked for 24 hours over low hearth heat with vine tomatoes, smoked paprika, ginger juliennes, and a swirl of cream.',
        319.00, NULL,
        'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 1, 20, 490, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'signature-curries'),
        'Malabar Coastal Prawn Curry',
        'malabar-coastal-prawn-curry',
        'Wild-caught tiger prawns folded into silky coconut milk infused with curry leaves, kokum, turmeric, and toasted green chilies.',
        499.00, NULL,
        'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80',
        FALSE, TRUE, 2, 24, 520, FALSE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'signature-curries'),
        'Paneer Lababdar Royale',
        'paneer-lababdar-royale',
        'Soft paneer cubes nestled in a rich roasted onion, cashew, and char-tomato emulsion scented with green cardamom.',
        359.00, NULL,
        'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 1, 20, 560, FALSE, TRUE
    ),

    -- Wood-Fired Flatbreads
    (
        (SELECT id FROM public.categories WHERE slug = 'wood-fired-flatbreads'),
        'Truffle Garlic Butter Naan',
        'truffle-garlic-butter-naan',
        'Blistered sourdough naan brushed with roasted garlic confit butter, flaky sea salt, fresh parsley, and a hint of white truffle oil.',
        129.00, NULL,
        'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 0, 10, 290, FALSE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'wood-fired-flatbreads'),
        'Fire-Roasted Margherita Flatbread',
        'fire-roasted-margherita-flatbread',
        'San Marzano tomato crush, torn buffalo mozzarella, charred sweet basil, and cold-pressed olive oil on a crisp wood-fired crust.',
        389.00, 429.00,
        'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 0, 15, 620, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'wood-fired-flatbreads'),
        'Harissa Lamb & Caramelized Onion Flatbread',
        'harissa-lamb-flatbread',
        'Spiced minced lamb, slow-cooked sweet onions, labneh drizzle, pickled red chilies, and fresh mint straight from the stone hearth.',
        459.00, NULL,
        'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80',
        FALSE, TRUE, 3, 18, 710, FALSE, TRUE
    ),

    -- Artisan Rice & Bowls
    (
        (SELECT id FROM public.categories WHERE slug = 'artisan-rice-bowls'),
        'Royal Hyderabadi Chicken Biryani',
        'royal-hyderabadi-chicken-biryani',
        'Long-grain aged basmati dum-cooked under pastry seal with marinated chicken, saffron milk, rosewater, crispy fried onions, and cool burhani raita.',
        399.00, 449.00,
        'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=900&q=80',
        FALSE, TRUE, 2, 25, 690, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'artisan-rice-bowls'),
        'Subz Zafrani Dum Biryani',
        'subz-zafrani-dum-biryani',
        'Seasonal root vegetables, baby potatoes, and toasted cashews layered with fragrant saffron basmati, fresh mint, and cardamom.',
        339.00, NULL,
        'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=80',
        TRUE, TRUE, 1, 22, 540, FALSE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'artisan-rice-bowls'),
        'Chargrilled Herb Chicken Grain Bowl',
        'chargrilled-herb-chicken-bowl',
        'Lemon-oregano grilled chicken over warm jeera quinoa, charred broccoli, avocado slices, pickled cabbage, and tahini yogurt dressing.',
        379.00, NULL,
        'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80',
        FALSE, FALSE, 0, 15, 480, FALSE, TRUE
    ),

    -- Desserts
    (
        (SELECT id FROM public.categories WHERE slug = 'desserts'),
        'Warm Cardamom Gulab Jamun Cheesecake',
        'cardamom-gulab-jamun-cheesecake',
        'Silky baked vanilla-cardamom cheesecake crowned with saffron syrup-soaked gulab jamun pearls and crushed Iranian pistachios.',
        249.00, NULL,
        'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 0, 8, 430, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'desserts'),
        'Dark Chocolate Hazelnut Tart',
        'dark-chocolate-hazelnut-tart',
        'Single-origin 70% dark chocolate ganache set in a cocoa sablé shell, finished with toasted hazelnuts and smoked Maldon salt.',
        269.00, NULL,
        'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 0, 8, 460, FALSE, TRUE
    ),

    -- Craft Beverages
    (
        (SELECT id FROM public.categories WHERE slug = 'craft-beverages'),
        'Alphonso Mango & Saffron Lassi',
        'alphonso-mango-saffron-lassi',
        'Velvety churned probiotic yogurt blended with ripe Ratnagiri Alphonso mangoes, a whisper of green cardamom, and saffron strands.',
        169.00, NULL,
        'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 0, 5, 220, TRUE, TRUE
    ),
    (
        (SELECT id FROM public.categories WHERE slug = 'craft-beverages'),
        'Blood Orange & Rosemary Cooler',
        'blood-orange-rosemary-cooler',
        'Sparkling cold-pressed blood orange citrus brightened with charred rosemary syrup, crushed ice, and lime zest.',
        149.00, NULL,
        'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=80',
        TRUE, FALSE, 0, 5, 110, FALSE, TRUE
    )
ON CONFLICT (slug) DO UPDATE SET
    category_id = EXCLUDED.category_id,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    price = EXCLUDED.price,
    compare_at_price = EXCLUDED.compare_at_price,
    image_url = EXCLUDED.image_url,
    is_vegetarian = EXCLUDED.is_vegetarian,
    is_spicy = EXCLUDED.is_spicy,
    spice_level = EXCLUDED.spice_level,
    prep_time_minutes = EXCLUDED.prep_time_minutes,
    calories = EXCLUDED.calories,
    is_featured = EXCLUDED.is_featured,
    is_available = EXCLUDED.is_available;


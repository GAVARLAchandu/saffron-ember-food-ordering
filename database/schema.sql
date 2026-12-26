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

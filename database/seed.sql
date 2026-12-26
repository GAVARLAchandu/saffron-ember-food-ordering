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

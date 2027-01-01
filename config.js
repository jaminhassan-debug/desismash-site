// Edit this file only. Everything on the site reads from here.
window.DESI = {
  brand: "DesiSmash by Chef Hass",
  tagline: "Original & Spiced Smash Burgers",
  city: "Leicester",

  // Orders arrive here. Use your WhatsApp Business number, country code first, digits only.
  // Example: "447123456789". Leave empty until you have it: customers then get a copy-order button.
  whatsapp: "447786801291",
  phoneDisplay: "07786 801291",

  // Public links. Empty strings show "Coming soon".
  social: {
    instagram: "https://www.instagram.com/desismashburgers/",
    tiktok: "",      // e.g. "https://tiktok.com/@desismash.hass"
    facebook: "https://www.facebook.com/people/Desi-Smash-By-Chef-Hass/61595411094099/"
  },
  apps: {
    uberEats: "",    // paste your store link once approved
    deliveroo: "",
    justEat: ""
  },

  // Trading hours, UK time. 0 = Sunday ... 6 = Saturday.
  hours: { 5: ["17:00", "22:30"], 6: ["17:00", "22:30"], 0: ["17:00", "22:30"] },
  lastOrderTime: "22:00",
  slotMinutes: 30,
  minLeadMinutes: 45,       // earliest slot today = now + this

  // Delivery is priced by distance from your kitchen. Collection is always free.
  // This file is PUBLIC: anyone can read it. Use a postcode near the kitchen (for example a neighbouring street), never your exact address.
  kitchenPostcode: "LE3 8RH",
  kitchenOutcode: "LE3",
  // Distance is a straight line from your postcode to theirs, multiplied by roadFactor to approximate
  // the drive. Use 1.2 for typical Leicester streets, or 1 for pure straight-line miles.
  roadFactor: 1.2,
  // Delivery is limited to 1 mile for now and is free. To open up further, add bands here, for example
  // { maxMiles: 2, fee: 2.5 }, { maxMiles: 3, fee: 5 }, and update deliveryArea below.
  deliveryBands: [
    { maxMiles: 1, fee: 0 }
  ],
  deliveryArea: "Delivery is free within 1 mile of our Leicester kitchen for now. Anywhere else, please collect. Collection is always free.",

  // Turn items off for the weekend: list menu ids or side ids, e.g. ["truffle", "paneer"].
  soldOut: [],

  // Burgers that are shown on the menu but not on sale yet: they say "Coming soon" and cannot be added.
  // Launch menu is the other 7. Remove an id from this list to put it on sale (weekend 3 plan).
  comingSoon: ["garlic", "stampede", "bombay", "truffle"],

  // Biggest basket the site accepts. Bigger orders must message you first (stops joke orders, protects slots). 0 = no limit.
  maxItems: 12,
  maxTotal: 60,

  // Orders each 30-minute slot can take. This is shown to customers. While the order database is off the site cannot count orders,
  // so YOU mark a slot full by adding it to fullSlots below.
  slotCap: 5,
  // Full slots, UK time, 24-hour clock, as "YYYY-MM-DD HH:MM". They show as "(full)" and cannot be picked. Example: ["2026-12-04 18:30", "2026-12-05 19:00"]
  fullSlots: [],

  // Closed weekend switch. Set on: true to stop orders and show the message everywhere. Change back to false to reopen.
  closed: { on: false, message: "We are closed this weekend. Back next Friday at 5 pm." },

  // Close single days without closing the whole site. Put dates here as "YYYY-MM-DD" (UK dates). On those days no slots are
  // offered and the page says the kitchen is closed today, but pre-orders for the other days still work. A date in the past
  // does nothing, so there is nothing to switch back on.
  closedDates: ["2026-12-25", "2026-12-26"],   // Christmas weekend: Friday and Saturday closed
  // One-off extra opening days (normally closed days), "YYYY-MM-DD": [open, close]. Past dates do nothing.
  extraOpenDates: { "2026-12-28": ["17:00", "22:30"] },   // Monday 28 Dec opens as well
  // A notice shown in the top bar and the "This weekend" block until the date in `until` has passed.
  // Menu changes for single days ("YYYY-MM-DD", UK date). They apply on that date only and then stop by themselves:
  // collectionOnly (no delivery), hideBurgers / hideSides (ids), hidePatties (patty ids), noMeals (burger only, no meal deals).
  // The order database needs the matching rules in site_settings special_pricing, or orders can still arrive from old pages.
  dayOverrides: [
    {
      date: "2027-01-01",
      collectionOnly: true,
      noMeals: true,
      hideSides: ["fries", "naga-f", "loaded"],
      hideBurgers: ["paneer"],
      hidePatties: ["chicken-original", "chicken-desi"],
      deliveryNote: "We are not delivering today. Collection is always free.",
      note: "Today only: collection only, beef burgers only (no chicken or paneer) and no fries or meal deals."
    }
  ],

  // Special prices for one period. Between `from` and `until` (UTC times) burger, meal and side prices are multiplied, the `hide`
  // sides are removed, and only the `days` can be ordered. It ends by itself. The order database holds the same window in
  // site_settings key special_pricing (it sets the real order prices), so change both together.
  specialPricing: {
    from: "2026-12-24T00:00:00Z",
    until: "2026-12-28T23:59:59Z",
    multiplier: 2,
    days: ["2026-12-27", "2026-12-28"],
    hide: ["dip"],
    note: "Christmas weekend prices: menu prices are double for Sunday 27 and Monday 28 December only."
  },

  holidayNotice: {
    until: "2026-12-28",
    title: "Christmas weekend hours",
    text: "Christmas weekend: closed Fri 25 and Sat 26 Dec. Open Sun 27 and Mon 28 Dec, 5 pm to 10:30 pm.",
    // The four days shown in the hero and the This weekend block. open: false = closed, or [open, close] hours.
    days: [
      { label: "Fri 25 Dec", open: false },
      { label: "Sat 26 Dec", open: false },
      { label: "Sun 27 Dec", open: ["17:00", "22:30"] },
      { label: "Mon 28 Dec", open: ["17:00", "22:30"] }
    ]
  },
  closedDateMessage: "The kitchen is closed today. You can still pre-order for another day.",

  // Delivery switch. on: false means COLLECTION ONLY: the delivery option, address form and fee calculator are hidden
  // and the site says delivery through the delivery apps is coming soon. Set on: true to offer our own delivery again
  // (see README, "Collection only mode"). This overrides the delivery switch on the kitchen screen.
  delivery: {
    on: true,   // true = our own delivery is offered (within the bands above, currently 1 mile only); false = collection only
    note: "Collection only for now. Delivery through the delivery apps is coming soon."
  },

  // Coming-soon mode. While `on` is true and the date has not passed, ordering is switched off everywhere,
  // the home page shows a countdown, and the menu is for browsing only. It opens by itself at `at`.
  // `at` is UK time (GMT in winter, e.g. +00:00; BST in summer is +01:00). Set `on: false` to open straight away.
  launch: {
    on: true,
    at: "2026-12-04T17:00:00+00:00",
    preorder: true,   // true = people can pre-order launch-weekend slots now; false = ordering stays locked until the launch time
    label: "Friday 4 December at 5 pm"
  },

  // Bump this number whenever you replace a photo in images/ with a new one of the same name, so visitors' browsers fetch the new picture.
  imageVersion: "20261103",

  // Banner above the header. Empty string hides it.
  announcement: "",   // optional one-line notice in the top bar. Empty = no bar.

  // Burgers that get the "Chef Hass recommends" badge (menu ids).
  recommended: ["og", "naga"],

  // This week's headline burger (menu id). Used on the home banner and the post kit.
  special: "",   // a "this week's special" card in the hero. Empty = none (the hero is kept short). Set a burger id to show one.

  // Round "story" shortcuts above the menu. Ids are burger ids, icon is one of: burger, flame, leaf, stack, onion.
  // Swap these for your real top sellers once you have a few weekends of orders.
  favourites: [
    { id: "og",       icon: "burger" },
    { id: "naga",     icon: "flame" },
    { id: "tikka",    icon: "burger" },
    { id: "triple",   icon: "stack" },
    { id: "paneer",   icon: "leaf" },
    { id: "oklahoma", icon: "onion" },
    { id: "bbq",      icon: "burger" }
  ],

  // Prices in pounds.
  tiers: {
    1: { name: "Classics",     burger: 4.99, meal: 6.99 },
    2: { name: "Gourmet",      burger: 5.99, meal: 7.99 },
    3: { name: "Heavyweight",  burger: 6.99, meal: 8.99 }
  },

  patties: [
    { id: "beef-original",    label: "Beef Original",    note: "2 x 2 oz, salt and pepper" },
    { id: "beef-desi",        label: "Beef Desi",        note: "2 x 2.5 oz, chilli, coriander, garam masala" },
    { id: "chicken-original", label: "Chicken Original", note: "2 x 2 oz thigh" },
    { id: "chicken-desi",     label: "Chicken Desi",     note: "2 x 2.5 oz, mint, chaat, cumin" }
  ],

  burgers: [
    { id: "og",       tier: 1, name: "The OG Smash",            heat: 0, sauces: ["OG house sauce"], remove: ["American cheese", "Pickles", "Diced white onion"], desc: "American cheese, OG house sauce, pickles, diced white onion." },
    { id: "oklahoma", tier: 1, name: "The Oklahoma Onion",      heat: 0, sauces: ["Mustard mayo"], remove: ["Smashed onions", "Extra cheese slice"], desc: "Onions smashed into the patty, double American cheese, mustard mayo." },
    { id: "naga",     tier: 1, name: "The Naga Firecracker",    heat: 3, sauces: ["Naga chilli mayo"], remove: ["Pepper jack", "Pickled jalapeños", "Crispy shallots"], desc: "Pepper jack, naga chilli mayo, pickled jalapeños, crispy shallots." },
    { id: "garlic",   tier: 1, name: "The Garlic Chilli Crisp", heat: 2, sauces: ["Roasted garlic aioli", "Chilli crisp oil"], remove: ["Chilli-jack cheese", "Iceberg lettuce"], desc: "Chilli-jack, roasted garlic aioli, chilli crisp oil, iceberg." },
    { id: "bbq",      tier: 1, name: "Smoked BBQ Pitmaster",    heat: 0, sauces: ["Smoky BBQ glaze"], remove: ["Aged cheddar", "Pickles", "Onion ring"], desc: "Aged cheddar, smoky BBQ glaze, pickles, crispy onion ring." },
    { id: "tikka",    tier: 2, name: "The Tikka Butter Melt",   heat: 1, sauces: ["Mint-coriander chutney mayo", "Makhani butter glaze"], remove: ["Spiced cheese", "Red onion"], desc: "Spiced cheese, makhani butter glaze, mint-coriander chutney mayo, red onion." },
    { id: "stampede", tier: 2, name: "Caramelized Stampede",    heat: 0, sauces: ["Smoky BBQ mayo"], remove: ["Smoked cheddar", "Caramelised onions", "Turkey bacon"], desc: "Smoked cheddar, slow-cooked caramelised onions, BBQ mayo, turkey bacon." },
    { id: "bombay",   tier: 2, name: "Tamarind & Bombay Street",heat: 1, sauces: ["Coriander lime sauce", "Tamarind chutney"], remove: ["Aged cheddar", "Papri crisp"], desc: "Aged cheddar, tamarind chutney, coriander lime sauce, crushed papri crisp." },
    { id: "truffle",  tier: 2, name: "Truffle & Wild Mushroom", heat: 0, sauces: ["Truffle mayo"], remove: ["Swiss cheese", "Garlic and thyme mushrooms", "Spinach"], desc: "Swiss cheese, garlic and thyme mushrooms, truffle mayo, spinach." },
    { id: "paneer",   tier: 2, name: "Paneer Tikka Melt",       heat: 1, veg: true, sauces: ["Mint chutney mayo", "Tamarind glaze"], remove: ["Pepper jack", "Pickled red onion"], desc: "Tawa-seared paneer in tikka marinade, pepper jack, mint chutney mayo, pickled red onion." },
    { id: "triple",   tier: 3, name: "The Triple Threat",       heat: 0, sauces: ["OG house sauce"], remove: ["American cheese", "Pickles", "Diced white onion"], desc: "Three 2.5 oz smashed patties, three cheese slices, double pickles, extra OG sauce." }
  ],

  // Free changes a customer can ask for. Each burger lists its "sauces" and its other "remove" items (toppings, cheese).
  customise: { noteMax: 80 },

  fries: ["Peri-peri", "Sea salt"],
  sauces: ["OG House", "Fiery Naga Mayo", "Mint-Coriander Chutney", "Roasted Garlic Aioli", "Smoky BBQ Glaze"],
  cans: ["Coke Zero", "Rubicon Mango"],

  sides: [
    { id: "fries",   name: "Seasoned skin-on fries",  price: 2.50, desc: "200g, your choice of seasoning.", choose: "fries" },
    { id: "naga-f",  name: "Naga Cheese Fries",       price: 3.99, desc: "Warm cheese sauce, naga mayo, jalapeños, crispy onions." },
    { id: "loaded",  name: "Desi Loaded Smash Fries", price: 4.99, desc: "Chopped Desi smash patty, cheese sauce, mint chutney mayo, red onion." },
    { id: "dip",     name: "Dip pot (2 oz)",          price: 0.80, desc: "Pick any of the five house sauces.", choose: "sauces" },
    { id: "can",     name: "Can (330ml)",             price: 1.50, desc: "Cold from the fridge.", choose: "cans" }
  ],

  // Private order database (Supabase). The key is a public "publishable" key: it can only place orders.
  orders: {
    url: "https://agtkkcyaudirqvodxqjd.supabase.co",
    key: "sb_publishable_GQDorFgoz6UzOBPsd7UQUw_9eZusbCo"
  },

  // Order-received email. Paste the Cloudflare Worker URL (see worker/README.md). Empty means no email is sent.
  emailEndpoint: "",

  // Email capture. Paste a form endpoint (Formspree, Web3Forms, or a Google Apps Script URL) so sign-ups reach you.
  // See README, "Collecting emails". Leave empty and the recipe still downloads, but no emails are saved.
  leads: {
    endpoint: "",
    extra: {},                       // e.g. { access_key: "..." } for Web3Forms
    freePdf: "downloads/Desi-Smash-Starter-Recipe.pdf",
    privacyUrl: "privacy.html",
    contactEmail: "chefhass@desismash.co.uk"   // shown on the privacy page and terms
  },

  // Things people can buy for home. Prices here are placeholders: set your own.
  shop: [
    { id: "spice", name: "Chef Hass Desi Smash Spice Blend", size: "100g jar", price: 6.99, type: "order",
      desc: "The blend behind the Desi patties. Add a jar to your weekend order and collect it with your burgers." },
    { id: "book", name: "Desi Smash At Home Recipe Book", size: "PDF, 7 pages", price: 4.99, type: "link", url: "",
      desc: "All 10 burgers, 5 sauces, fries and a cook-along plan, scaled for four at home. Paste your Payhip, Gumroad or Stripe link in url to start selling." }
  ],

  allergenNote: "All burgers contain gluten, milk and egg. Sesame and mustard are in buns and sauces. Naga mayo, aioli and chutney mayo contain egg. Paneer burger contains milk. Cooked on shared equipment, so we cannot guarantee any item is free from an allergen. Tell us about any allergy when you order and ask for the full allergen matrix."
};

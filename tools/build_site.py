"""Generate the static pages and browser/Worker booking catalog from shared content."""
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.enhancevisualstudio.com"
EMAIL = "hello@enhancevisualstudio.com"
SLOGAN = "Pose. Click. Enhance"
COPYRIGHT = "©2026 Enhance Visual Studio - All Rights Reserved."
SOCIALS = [
    ("Instagram", "https://instagram.com/enhancevisualstudio"),
    ("TikTok", "https://tiktok.com/@enhancevisualstudio"),
    ("YouTube", "https://youtube.com/@enhancevisualstudio"),
    ("Facebook", "https://www.facebook.com/enhancevisualstudios"),
]
CONTACT_ONLY = {"studio-rental": "Rent Photo Studio"}
SERVICES = {
    "Portraits & studio": [
        ("portraits", "Portrait Photography", "Individual portraits with guided posing and lighting that suits the mood."),
        ("studio", "Studio Photography", "A studio session with backdrops and lighting tailored to the look you want."),
        ("maternity", "Maternity Photography", "Studio or outdoor portraits to mark this chapter of your family’s story."),
        ("family", "Family & Children", "Relaxed group portraits and candid moments, with space for kids to be themselves."),
        ("graduation", "Graduation Photography", "Celebrate your milestone with cap-and-gown portraits and a location that means something to you."),
        ("editorial", "Beauty & Editorial Photography", "Portraits built around styling, expressive poses, and considered light."),
        ("couples", "Couples Photography", "Guided portraits for two, from an easy outdoor session to a studio setting."),
    ],
    "Weddings & celebrations": [
        ("birthdays", "Birthday Photography", "Birthday portraits or candid coverage of the people and details that make the day yours."),
        ("weddings", "Weddings & Engagements", "Guided portraits and candid coverage of your engagement or wedding day."),
        ("events", "Event Photography", "Coverage of the setting, guests, and key moments of your event."),
    ],
    "Business & commercial": [
        ("headshots", "Professional Headshots", "Polished, approachable portraits for professional profiles, teams, and websites."),
        ("branding", "Personal Branding Photography", "A coordinated set of portraits and lifestyle images for your business and campaigns."),
        ("food", "Food & Restaurant Photography", "Photographs of dishes, ingredients, and spaces for menus and restaurant marketing."),
        ("real-estate", "Real Estate & Interior Photography", "Interior, exterior, and detail photographs that show how a property looks and feels."),
        ("product", "Commercial & Product Photography", "Product details and styled scenes for websites, catalogs, and campaigns."),
    ],
}
SERVICE_ANCHORS = {
    "Portraits & studio": "portraits",
    "Weddings & celebrations": "celebrations",
    "Business & commercial": "commercial",
}
PACKAGES = {
    "essential": ("Essential", 200, "Portrait / Studio", [
        "45 minutes", "1 person", "1 outfit, 1 location",
        "5 professionally retouched images", "Studio or on-location",
    ]),
    "signature": ("Signature", 350, "Portrait / Studio", [
        "Up to 90 minutes", "1 person", "Up to 2 outfits, 2 locations",
        "12 professionally retouched images", "Studio or on-location",
    ]),
    "creative-campaign": ("Creative Campaign", 550, "Branding / Editorial", [
        "2–3 hour session", "Up to 3 people", "1–5 outfit changes, up to 3 locations",
        "20 professionally retouched images", "Studio or on-location",
    ]),
}
PACKAGE_SERVICES = {
    "portraits": ["essential", "signature", "creative-campaign"],
    "studio": ["essential", "signature", "creative-campaign"],
    "headshots": ["essential", "signature"],
    "branding": ["creative-campaign"],
    "editorial": ["creative-campaign"],
}
POLICIES = [
    ("Retainers", "A non-refundable retainer is required to secure a photography session."),
    ("Late Arrivals", "Clients arriving more than 15 minutes late may receive a shortened session. Arrivals exceeding 30 minutes will be cancelled and your retainer will be forfeited."),
    ("Rescheduling", "Sessions may be rescheduled once with at least 48 hours notice."),
    ("Image Delivery", "We deliver final edited session images through a password-protected gallery. Its cover, name, date and photo count appear in Client Galleries. Public collections open directly."),
    ("Turnaround Time", "Final edited galleries are typically delivered within 7–14 business days depending on session type. Express delivery options are also available for a fee."),
    ("RAW Files", "RAW/unedited files are not included or delivered."),
    ("Creative Direction", "Enhance Visual Studio maintains all ownership rights and creative discretion regarding posing, editing style, lighting, and final image selection to preserve brand quality and artistic consistency."),
]
DISPLAY_WIDTHS = (480, 960, 1440, 1920)
PHOTOS = {
    1: (1080, 1364, "Studio portrait of a woman with silver hair in a black sequined gown", "Studio", "Portraits"),
    2: (1080, 1364, "Full-length studio portrait in a black gown and silver heels", "Studio", "Portraits"),
    3: (1080, 1920, "Close-up in white cat-eye sunglasses and a vivid pink jacket", "Editorial"),
    4: (677, 1016, "Portrait with a rainbow lollipop held over one eye", "Editorial"),
    5: (1080, 1363, "Kneeling studio portrait in a black outfit against a white backdrop", "Studio"),
    6: (803, 1427, "Portrait in a bright pink top against a green backdrop", "Portraits"),
    7: (1080, 1363, "Studio portrait in a black leather jacket and heeled boots", "Studio", "Editorial"),
    8: (8145, 5433, "Reclining studio portrait in a black leopard-print outfit and platform heels", "Editorial"),
    9: (2732, 4096, "Smiling woman in a red ruffled dress against a charcoal backdrop", "Studio", "Portraits"),
}
NAV = [
    ("index.html", "Home"), ("services.html", "Photography Services"), ("packages.html", "Packages"), ("portfolio.html", "Portfolio"), ("events.html", "Client Galleries"),
    ("studio-rental.html", "Rent the Studio"),
    ("about.html", "About"), ("collective.html", "Creative Collective"), ("contact.html", "Contact"),
]


def photo(number, sizes, *, eager=False, high=False):
    width, height, alt, *_ = PHOTOS[number]
    variants = [candidate for candidate in DISPLAY_WIDTHS if candidate < width]
    srcset = ", ".join(f"images/display/{number}-{variant}.jpg {variant}w" for variant in variants)
    if not srcset:
        srcset = f"images/{number}.jpg {width}w"
    src = f"images/display/{number}-{variants[0]}.jpg" if variants else f"images/{number}.jpg"
    priority = ' fetchpriority="high"' if high else ""
    return (
        f'<img src="{src}" srcset="{srcset}" sizes="{sizes}" width="{width}" height="{height}" '
        f'alt="{escape(alt)}" loading="{"eager" if eager else "lazy"}" decoding="async"'
        f'{priority}>'
    )


FOOTER_ICONS = {
    "Instagram": '<rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.8" cy="6.3" r="1.3"/>',
    "TikTok": '<path d="M13 2h3.6a5.4 5.4 0 0 0 5.2 5.3V11a9.3 9.3 0 0 1-5.2-1.6v6A6.9 6.9 0 1 1 9.7 8.5l1 .1v3.8a3.2 3.2 0 1 0 2.3 3z"/>',
    "YouTube": '<path fill-rule="evenodd" d="M12 4C2 4 1 4.4 1 12s1 8 11 8 11-.4 11-8-1-8-11-8Zm-2.3 4.4v7.2L16 12Z"/>',
    "Facebook": '<path d="M22.6 12A10.6 10.6 0 1 0 10.3 22.5V15H7.6v-3h2.7V9.7c0-2.7 1.6-4.2 4-4.2 1.2 0 2.4.2 2.4.2v2.7h-1.4c-1.3 0-1.7.8-1.7 1.7V12h3l-.5 3h-2.5v7.5a10.6 10.6 0 0 0 9-10.5Z"/>',
    "location": '<path fill-rule="evenodd" d="M12 1a8 8 0 0 0-8 8c0 5.2 8 14 8 14s8-8.8 8-14a8 8 0 0 0-8-8Zm0 5a3 3 0 1 1 0 6 3 3 0 1 1 0-6Z"/>',
    "mail": '<g fill="none" stroke="currentColor" stroke-width="1.7"><rect x="1.5" y="4" width="21" height="16" rx="2"/><path d="m2 5 10 8 10-8"/></g>',
}


def footer_icon(name):
    return f'<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">{FOOTER_ICONS[name]}</svg>'


def page(path, title, description, content, *, noindex=False):
    rental_assets = ('<link rel="stylesheet" href="assets/studio-rental.css">\n'
                     '  <script type="module" src="assets/studio-booking.mjs"></script>') if path == "studio-rental.html" else ""
    if path in ("events.html","admin.html"):
        rental_assets = '<meta name="referrer" content="no-referrer"><link rel="stylesheet" href="assets/gallery/gallery.css"><script type="module" src="assets/gallery/app.mjs"></script>'
    link_prefix = "/" if path == "404.html" else ""
    robots = '\n  <meta name="robots" content="noindex, follow">' if noindex else ""
    verification = ('\n  <meta name="google-site-verification" content="OF48yqxvot5W5G765oMD7GqsyiKhLm75cBm5gceSJRI" />'
                    if path == "index.html" else "")
    canonical = SITE + ("/" if path == "index.html" else "/" + Path(path).stem)
    current = ' aria-current="page"'
    links = "".join(
        f'<a href="{link_prefix}{url}"{current if path == url else ""}>{label}</a>'
        for url, label in NAV
    )
    submenu = "".join(f'<a href="{link_prefix}services.html#{anchor}">{escape(group)}</a>' for group, anchor in SERVICE_ANCHORS.items())
    links = links.replace('>Photography Services</a>', f'>Photography Services</a><details class="dropdown"><summary aria-label="Browse categories">⌄</summary><div>{submenu}<a href="{link_prefix}seasonal.html">Seasonal collections</a></div></details>')
    booking_current = ' aria-current="page"' if path == "book.html" else ""
    socials = "".join(f'<a href="{url}" aria-label="{name}">{footer_icon(name)}</a>' for name, url in SOCIALS)
    schema = json.dumps({
        "@context": "https://schema.org",
        "@type": "Organization",
        "@id": SITE + "/#studio",
        "name": "Enhance Visual Studio",
        "url": SITE + "/",
        "email": EMAIL,
        "logo": SITE + "/assets/enhance-visual-studio-logo.webp",
        "image": SITE + "/images/display/9-960.jpg",
        "slogan": SLOGAN,
        "description": "Photography studio in Oakland, California for portraits, celebrations, and commercial work.",
        "areaServed": {"@type": "Place", "name": "Oakland, California"},
        "sameAs": [url for _, url in SOCIALS],
    })
    document = f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">{verification}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0a0a0a">
  <title>{escape(title)} | Enhance Visual Studio</title>
  <meta name="description" content="{escape(description, quote=True)}">{robots}
  <link rel="canonical" href="{canonical}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Enhance Visual Studio">
  <meta property="og:title" content="{escape(title, quote=True)} | Enhance Visual Studio">
  <meta property="og:description" content="{escape(description, quote=True)}">
  <meta property="og:url" content="{canonical}">
  <meta property="og:image" content="{SITE}/images/display/9-960.jpg">
  <meta property="og:image:alt" content="{escape(PHOTOS[9][2], quote=True)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="{link_prefix}assets/evs-icon.png" type="image/png">
  <link rel="preload" href="{link_prefix}assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="{link_prefix}style.css">
  <script type="application/ld+json">{schema}</script>
  <script type="module" src="{link_prefix}script.js"></script>
  {rental_assets}
</head>
<body>
  <div class="site-scroll">
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap header-row">
      <a class="brand" href="{link_prefix}index.html" aria-label="Enhance Visual Studio home">
        <img src="{link_prefix}assets/enhance-visual-studio-logo.webp" width="560" height="315" alt="">
      </a>
      <button class="menu-button" type="button" aria-controls="site-nav" aria-expanded="false" hidden>Menu <span aria-hidden="true">☰</span></button>
      <nav class="site-nav" id="site-nav" aria-label="Primary">
        {links}
        <a class="button button-small" href="{link_prefix}book.html"{booking_current}>Book a session <span aria-hidden="true">↗</span></a>
      </nav>
    </div>
  </header>
  <main id="main" tabindex="-1">
{content}
  </main>
  <footer class="site-footer">
    <div class="wrap">
      <div class="footer-line footer-brand"><p class="footer-name">Enhance Visual Studio</p><p>{SLOGAN}</p></div>
      <div class="footer-line footer-contact">
        <p>{footer_icon("location")}Oakland, California</p>
        <a href="mailto:{EMAIL}">{footer_icon("mail")}{EMAIL}</a>
      </div>
      <nav class="footer-social" aria-label="Social media">{socials}</nav>
      <nav class="footer-links" aria-label="Footer"><a href="{link_prefix}studio-rental.html">Rent the Studio</a><a href="{link_prefix}events.html">Client Galleries</a><a href="{link_prefix}faq.html">FAQs</a><a href="{link_prefix}privacy.html">Privacy Policy</a><a href="{link_prefix}cookies.html">Cookie Policy</a><a href="{link_prefix}policies.html">Terms of Booking</a></nav>
      <p class="copyright"><span>{COPYRIGHT.split(" - ")[0]}</span> - {COPYRIGHT.split(" - ")[1]}</p>
    </div>
  </footer>
  </div>
</body>
</html>
'''
    (ROOT / path).write_text("\n".join(line.rstrip() for line in document.splitlines()) + "\n", encoding="utf-8")


def intro(label, title, description, *, compact=False):
    modifier = " page-heading-compact" if compact else ""
    label_class = "eyebrow slogan" if label == SLOGAN else "eyebrow"
    return f'''
    <section class="page-heading{modifier}"><div class="wrap">
      <p class="{label_class}">{label}</p>
      <h1>{title}</h1>
      <p class="lede">{description}</p>
    </div></section>'''


def cta(title, copy, url="book.html", label="Book a session"):
    return f'''
    <section class="section"><div class="wrap cta-panel">
      <div><h2>{title}</h2><p>{copy}</p></div>
      <a class="button" href="{url}">{label} <span aria-hidden="true">↗</span></a>
    </div></section>'''


ALBUMS = {"silver": ("Silver & sequins", [1,2])}
# Only add approved campaigns. Each row contains title, image ID, description,
# approved price text, dates, inclusions and the associated service slug.
COLLECTIONS = []


def seasonal():
    cards = "".join(f'<article class="service-card">{photo(image,"40vw")}<h3>{escape(title)}</h3><p>{escape(description)}</p><p>{escape(price)} · {escape(dates)}</p><p>{escape(inclusions)}</p><a class="text-link" href="book.html?service={slug}&amp;collection={i}">Request this collection</a></article>'
                    for i,(title,image,description,price,dates,inclusions,slug) in enumerate(COLLECTIONS))
    return '<section class="section"><div class="wrap"><p class="eyebrow">Studio calendar</p><h2>Seasonal collections</h2>' + (cards or '<p>No limited sessions are open right now.</p><a class="text-link" href="contact.html">Ask about upcoming dates ↗</a>') + '</div></section>'


LIFESTYLE_IMAGE = "images/display/oakland-lifestyle-photography-enhance-visual-studio"


def lifestyle_photo(sizes):
    return (
        f'<img src="{LIFESTYLE_IMAGE}.webp" '
        f'srcset="{LIFESTYLE_IMAGE}-480.webp 480w, {LIFESTYLE_IMAGE}-960.webp 960w, {LIFESTYLE_IMAGE}.webp 1707w" '
        f'sizes="{sizes}" width="1707" height="2560" '
        'title="Oakland Lifestyle Photography | Enhance Visual Studio" '
        'alt="Woman wearing a black blouse and light denim jeans posing during an indoor lifestyle photography session in Oakland, California." '
        'loading="lazy" decoding="async">'
    )


def home():
    white_text, gold_text = SLOGAN.rsplit(" ", 1)
    return f'''
    <section class="hero" aria-labelledby="home-title">
      <div class="hero-media">{photo(9, '(max-width: 700px) 100vw, 65vw', eager=True, high=True)}</div>
      <div class="hero-shade"></div>
      <div class="wrap hero-inner">
        <p class="eyebrow"><span class="gold-rule"></span>Oakland, California</p>
        <h1 id="home-title">{white_text} <span>{gold_text}</span></h1>
        <p class="hero-description">Professional photography and private studio rentals in the heart of Oakland. Serving individuals, couples, brands and creatives throughout the Bay Area.</p>
        <div class="actions">
          <a class="button" href="book.html">Book a session <span aria-hidden="true">↗</span></a>
          <a class="button button-ghost" href="studio-rental.html">Rent the Studio</a>
          <a class="button button-ghost" href="portfolio.html">Explore Portfolio</a>
        </div>
      </div>
    </section>
    <section class="section work-section"><div class="wrap">
      <div class="section-heading">
        <div><h2>Photography <em>experiences.</em></h2></div>
        <a class="text-link" href="portfolio.html">View full portfolio <span aria-hidden="true">↗</span></a>
      </div>
      <div class="work-grid">
        <a class="work-tile" href="portfolio.html?category=studio">{photo(1, '(max-width: 700px) 45vw, 28vw')}<span>Studio Portraits <b aria-hidden="true">↗</b></span></a>
        <a class="work-tile" href="portfolio.html?category=editorial">{photo(3, '(max-width: 700px) 45vw, 28vw')}<span>Editorial <b aria-hidden="true">↗</b></span></a>
        <a class="work-tile lifestyle-tile" href="portfolio.html?category=lifestyle">{lifestyle_photo('(max-width: 700px) 92vw, (max-width: 1440px) 32vw, 434px')}<span>Lifestyle Photography <b aria-hidden="true">↗</b></span></a>
      </div>
    </div></section>
    <section class="section"><div class="wrap">
      <p class="eyebrow">Why Enhance Visual Studio</p><h2>Behind the <em>camera.</em></h2>
      <p class="lead">Our Oakland photographer starts with how you want to feel in the frame. From the first pose to the final edit, we shape the light and guide your movement in the studio or on location.</p>
      <a class="text-link" href="about.html">Meet Raheim Dunkley ↗</a>
      <div class="sequence">
        <article><p class="eyebrow">01 / Choose Your Enhancement</p><p>Compare looks, shooting time and finished photographs.</p></article>
        <article><p class="eyebrow">02 / Plan Your Session</p><p>Share your dates, wardrobe ideas and setting.</p></article>
        <article><p class="eyebrow">03 / {SLOGAN}</p><p>Follow our posing cues, then revisit your edited images in Client Galleries.</p></article>
      </div>
      <div class="section-heading"><h2>Selected <em>work.</em></h2><a class="text-link" href="portfolio.html">Full portfolio ↗</a></div>
      <div class="spread"><a href="portfolio.html?category=editorial">{photo(8,"60vw")}</a><a href="portfolio.html?category=portraits">{photo(6,"30vw")}</a></div>
    </div></section>
    <section class="section"><div class="wrap cta-panel rental-callout">
      <div><p class="eyebrow">For photographers &amp; creators · Oakland, California</p><h2>Your vision.<br><em>Your studio time.</em></h2><p>Rent Enhance Visual Studio for your next shoot. $50 per hour · 2-hour minimum.</p></div>
      <a class="button" href="studio-rental.html">Book studio time <span aria-hidden="true">↗</span></a>
    </div></section>
    {seasonal()}
    <section class="section event-feature"><div class="wrap">
      <div class="event-copy">
        <p class="eyebrow">Events &amp; celebrations</p>
        <h2>Find your <em>photographs.</em></h2>
        <p>Search Client Galleries by event name. Open a public gallery directly or enter your password to view a private collection.</p>
        <div class="actions">
          <a class="button" href="events.html">Client Galleries</a>
          <a class="text-link" href="book.html?service=events&amp;package=custom">Book a photographer</a>
        </div>
      </div>
    </div></section>
    <section class="section session-section"><div class="wrap cta-panel">
      <div><h2>Find your session.</h2><p>Compare portrait packages or explore photography for an event, business, or special occasion.</p></div>
      <div class="actions">
        <a class="button" href="packages.html">View packages <span aria-hidden="true">↗</span></a>
        <a class="button button-ghost" href="book.html">Book a Session</a>
      </div>
    </div></section>'''


def gallery_page(admin=False):
    mode = "admin" if admin else "events"
    return f"""
    <section class="wrap evg" id="evg" data-mode="{mode}">
      <p class="eyebrow">Enhance Visual Studio</p>
      <h1>{"Gallery manager" if admin else "Client galleries"}</h1>
      <div id="evg-body"><p role="status" class="loading">Opening galleries…</p></div>
      <p id="evg-note" role="status" aria-live="polite"></p>
      <noscript>Please enable JavaScript or email {EMAIL} for gallery access.</noscript>
    </section>"""


SESSION_GUIDE = {
    "portraits": ("A portrait that feels like you", "Tell us where the photograph will live. A wall print leaves room for movement and setting, while a profile portrait brings the expression forward.", 9),
    "studio": ("Start with the light", "Bring an outfit idea or a color you love. We can use the backdrop to echo that shade or create contrast around your silhouette.", 2),
    "maternity": ("Comfort comes first", "Would you prefer a quiet studio setting or an outdoor portrait? Tell us who will join you and any posing preferences."),
    "family": ("Room to play", "Share the ages of the children and the combinations of relatives you want together. Include a familiar place or activity that puts everyone at ease."),
    "graduation": ("Beyond the cap and gown", "Choose a meaningful campus spot and tell us about your regalia, guests and announcement deadline."),
    "editorial": ("Build a visual story", "Share your palette, styling references and intended crops. A close beauty frame and a full-length look each call for a different approach to light.", 3),
    "couples": ("Choose a place with a story", "Think of a walk, a picnic or the spot where you met. Tell us if you want quiet portraits together or a celebration with friends."),
    "birthdays": ("Portrait or party?", "For a styled portrait, share your wardrobe and color ideas. For a gathering, include the venue, guest count and moments to catch."),
    "weddings": ("A first look at the timeline", "For an engagement session, share your preferred setting. For wedding coverage, include the ceremony and reception locations, key traditions and approximate hours."),
    "events": ("Map the moments", "Send a run of show with arrivals, speeches and group portraits. It helps us plan where to be when the room comes together."),
    "headshots": ("Frame your profile", "Tell us about the role, background requirements and where your portrait will appear. For teams, include the number of people and any existing style guide."),
    "branding": ("Plan for real placements", "List the places your portraits will appear, from a homepage banner to a square social profile. Bring examples of the colors and textures associated with your work."),
    "food": ("From kitchen to menu", "Share the dish list, plating schedule and where the images will appear. Include any interior or ingredient details you want alongside the finished dishes."),
    "real-estate": ("Walk us through the space", "Include approximate square footage, access times, room count and the details that distinguish the property."),
    "product": ("Show texture and scale", "Send a product count, intended uses and preferred angles. Tell us which finishes, packaging details or styling elements matter most."),
}


def service_story(slug):
    heading, copy, *images = SESSION_GUIDE[slug]
    if images:
        caption = "Studio selection"
        return f'<section class="wrap section about-grid"><figure>{photo(images[0],"45vw")}<figcaption>{caption}</figcaption></figure><div><h2>{heading}</h2><p>{copy}</p><a class="text-link" href="portfolio.html">Explore Portfolio ↗</a></div></section>'
    return f'<section class="wrap section"><h2>{heading}</h2><p class="lead">{copy}</p></section>'


def services():
    group_links = "".join(
        f'<a href="#{SERVICE_ANCHORS[name]}">{escape(name)}</a>' for name in SERVICES
    )
    sections = []
    for name, entries in SERVICES.items():
        cards = []
        for slug, service, copy in entries:
            fixed_price = slug in PACKAGE_SERVICES
            query = "" if fixed_price else "&amp;package=custom"
            label = "Book a session" if fixed_price else "Request a Custom Quote"
            cards.append(f"""
            <article class="service-card">
              <h3><a href="{slug}-photography.html">{escape(service)}</a></h3><p>{escape(copy)}</p>
              <a class="text-link" href="book.html?service={slug}{query}">{label} <span aria-hidden="true">↗</span></a>
            </article>""")
        sections.append(f"""
        <section class="section catalog-group" id="{SERVICE_ANCHORS[name]}"><div class="wrap">
          <div class="section-heading"><h2>{escape(name)}</h2></div>
          <div class="card-grid">{"".join(cards)}</div>
        </div></section>""")
    return (intro("Oakland, California", "Photography services.", "Choose a session or request a quote for specialty coverage.")
            + f'<nav class="wrap filter-bar" id="photography" aria-label="Photography categories">{group_links}</nav>'
            + "".join(sections))


def portfolio():
    labels = {
        "Portraits": "Portraits",
        "Studio": "Studio Photography",
        "Editorial": "Fashion & Editorial",
        "Lifestyle": "Lifestyle Photography",
    }
    available = {"Lifestyle"} | {tag for photo_data in PHOTOS.values() for tag in photo_data[3:]}
    categories = ["All", *(name for name in labels if name in available)]
    filters = "".join(
        f'<button type="button" data-filter="{name.lower()}" aria-pressed="{str(name == "All").lower()}">{escape(labels.get(name, name))}</button>'
        for name in categories
    )
    albums = "".join(f'<option value="{key}">{escape(title)}</option>' for key,(title,_) in ALBUMS.items())
    figures = []
    for number in dict.fromkeys([9, 3, 1, 7, 4, 8, 2, 6, 5, *PHOTOS]):
        tags = PHOTOS[number][3:]
        membership = " ".join(k for k,(_,photos) in ALBUMS.items() if number in photos)
        tag_keys = " ".join(tag.lower() for tag in tags)
        img = photo(number, "(max-width: 560px) 100vw, (max-width: 900px) 50vw, 33vw", eager=number in [9, 3, 1])
        figures.append(f'''
        <figure data-albums="{membership}" data-categories="{tag_keys}">
          <a class="gallery-image" href="images/{number}.jpg">{img}</a>
          <figcaption>{escape(" / ".join(labels.get(tag, tag) for tag in tags))}</figcaption>
        </figure>''')
    figures.append(f'''
        <figure data-albums="" data-categories="lifestyle">
          <a class="gallery-image" href="{LIFESTYLE_IMAGE}.webp">{lifestyle_photo("(max-width: 560px) 100vw, (max-width: 900px) 50vw, 33vw")}</a>
          <figcaption>Lifestyle Photography</figcaption>
        </figure>''')
    return intro("Selected work", "Photography portfolio.", "Studio portraits and editorial photography by Enhance Visual Studio.") + f'''
    <section class="wrap" aria-label="Photographs">
      <div class="portfolio-gateway"><p>Looking for a complete event gallery?</p><a class="text-link" href="events.html">Find your event</a></div>
      <div class="filter-bar" id="gallery-filters" role="group" aria-label="Filter photographs" hidden>{filters}</div>
      <label>Photoshoot <select id="album"><option value="">All shoots</option>{albums}</select></label>
      <p id="gallery-count" class="gallery-count" role="status" hidden></p>
      <div class="gallery" id="gallery">{"".join(figures)}</div>
    </section>
    <dialog class="lightbox" aria-label="Full-size photograph">
      <div class="lightbox-tools">
        <p class="lightbox-count" role="status"></p>
        <button type="button" class="lightbox-close" autofocus>Close <span aria-hidden="true">×</span></button>
      </div>
      <div class="lightbox-image"><img alt=""></div>
      <div class="lightbox-controls">
        <button type="button" data-advance="-1" aria-label="Previous photograph">←</button>
        <button type="button" data-advance="1" aria-label="Next photograph">→</button>
      </div>
    </dialog>
    {cta("Plan your own session.", "Explore photography packages or tell us about a custom project.", "packages.html", "View packages")}'''


def packages():
    cards = []
    package_images = {"essential": 1, "signature": 7, "creative-campaign": 3}
    for slug, (name, price, label, inclusions) in PACKAGES.items():
        items = "".join(f"<li>{escape(item)}</li>" for item in inclusions)
        featured = ' class="package featured"' if slug == "signature" else ' class="package"'
        cards.append(f'''
        <article{featured}>
          <div class="package-photo">{photo(package_images[slug], "(max-width: 560px) 90vw, (max-width: 900px) 45vw, 30vw")}</div>
          <div class="package-body">
          <p class="eyebrow">{label}</p><h2>{name}</h2><p class="price">${price}</p><ul>{items}</ul>
          <a class="button{" button-ghost" if slug != "signature" else ""}" href="book.html?package={slug}">Request {name} <span aria-hidden="true">↗</span></a>
          </div>
        </article>''')
    return intro("Photography pricing", "Packages.", "Compare session time, locations and retouched images to find the right fit.", compact=True) + f'''
    <section class="section package-section"><div class="wrap card-grid">{"".join(cards)}</div></section>
    <p class="wrap lead">Photography fees cover the listed session and edits. We guide posing and discuss your concept before shooting. Allow 7–14 business days for typical delivery. Ask for a separate estimate for studio rental, travel, production or express editing where applicable.</p>
    <div class="wrap package-links">
      <a class="text-link" href="policies.html">Booking policies <span aria-hidden="true">↗</span></a>
      <a class="text-link" href="services.html">All photography services <span aria-hidden="true">↗</span></a>
    </div>
    {cta("Specialty photography.", "Request a tailored quote for events, weddings, commercial photography, and other specialty sessions.", "book.html?package=custom", "Request a Custom Quote")}'''


def request_form(booking, collective=False):
    kind = "booking" if booking else "collective" if collective else "contact"
    identity = """
      <div class="form-grid"><label>Your phone (optional)<input type="tel" name="phone" maxlength="30" autocomplete="tel"></label>
      <label>Instagram (optional)<input name="instagram" maxlength="60"></label></div>
      <label>Preferred contact<select name="contactMethod"><option>Email</option><option>Email, then phone</option></select></label>
    """
    collaboration = """
      <label>Creative profession<input name="profession" required maxlength="90"></label>
      <label>Location<input name="city" required maxlength="100"></label>
      <label>Instagram or portfolio link<input name="portfolio" required maxlength="250"></label>
      <label>Experience<input name="experience" maxlength="240" required></label>
      <label>Additional information (optional)<input name="notes" maxlength="200"></label>
    """
    inspiration = '<label>Optional photo previews (up to two, 8 MB each)<input type="file" id="photos" multiple accept="image/jpeg,image/png,image/webp"></label><p class="field-note">JPEG, PNG or WebP. We send reduced previews to the studio by email.</p><label>Optional private image link (HTTPS)<input type="url" pattern="https://.+" name="inspiration" maxlength="350"></label><p class="field-note">Or send images by email with your request reference.</p>'
    steps = """
      </section><section hidden data-step><h2>Personalize</h2>
      <p>Tell us what to include in your quote. We’ll confirm availability and pricing by email.</p>
      <label>Requests for additional edits, time, looks, people, studio rental, travel or express delivery (optional)<textarea name="extras" maxlength="300"></textarea></label>
      </section><section hidden data-step><h2>Review your request</h2>
      <div id="review"></div>
      <p>This request does not reserve a date. No payment is taken here. A non-refundable retainer is required to book.</p>
      <label><input type="checkbox" name="agreement" required> I agree to the <a href="policies.html" target="_blank" rel="noopener">Terms of Booking</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</label></section>
      <button class="button button-ghost" type="button" id="back">Back</button>
      <button class="button" type="button" id="next">Continue →</button>
    """
    options = "".join(
        f'<optgroup label="{escape(group, quote=True)}">' + "".join(
            f'<option value="{slug}">{escape(name)}</option>' for slug, name, _ in entries
        ) + "</optgroup>"
        for group, entries in SERVICES.items()
    )
    if not booking and not collective:
        options = "".join(f'<option value="{slug}">{escape(name)}</option>' for slug, name in CONTACT_ONLY.items()) + options
    pack_options = "".join(f'<option value="{slug}">{name} · ${price}</option>'
                           for slug, (name, price, _, _) in PACKAGES.items())
    lengths = "".join(f'<option value="{minutes}"{" selected" if minutes == 60 else ""}>{minutes // 60} hr {minutes % 60:02d} min</option>' for minutes in range(30,721,30))
    date_fields = "".join(f"""
      <div class="session-date">
        <label for="{key}Date">{label} date <small>(optional)</small></label>
        <input type="date" name="{key}Date" id="{key}Date" aria-describedby="{key}-availability">
        <div hidden><label for="{time}">{label} time</label><select id="{time}" name="{time}"></select></div>
        <p id="{key}-availability" class="field-note" role="status"></p>
        <div class="session-slots" role="group" aria-label="{label} start times, Pacific"></div>
        <button type="button" class="retry-times" hidden>Refresh times</button>
      </div>""" for key,label,time in [("preferred","Preferred","time"),("alternate","Alternate","alternateTime")])
    booking_fields = f'''
      <label for="package">Package or quote</label>
      <select name="package" id="package" aria-describedby="package-note" required><option value="custom">Custom quote</option>{pack_options}</select>
      <p class="field-note" id="package-note">Photography package availability depends on the service. <a href="packages.html">Compare packages</a>.</p>
      <div class="photo-calendar">
        <h3>Session availability</h3>
        <p>8 a.m.–8 p.m. Pacific · Daily</p>
        <p class="field-note">Busy times include the 30-minute buffer. Choose a date to see available starts, or leave dates blank for a flexible inquiry. Your request does not hold a time.</p>
        <label>Estimated session length<select name="sessionMinutes">{lengths}</select></label>
        <p class="field-note" id="length-note"></p>
        {date_fields}
      </div>
      <label>Setting<select name="setting"><option>Undecided</option><option>Studio</option><option>On location</option></select></label>
      <div class="form-grid"><label>Participants<input type="number" min="1" max="9999" name="people"></label><label>Outfits<input type="number" min="0" max="999" name="looks"></label></div>
      <label for="location">Project location</label>
      <input id="location" name="location" maxlength="200" placeholder="City, venue, or to be determined" required>
''' if booking else ""
    return f'''
    <form class="request-form" data-kind="{kind}" hidden>
      {'<p class="eyebrow" id="progress" tabindex="-1"></p><section data-step>' if booking else ''}
      <h2>{"Your details" if booking else "Apply" if collective else "Send an inquiry"}</h2>
      <div class="form-grid">
        <div><label for="name">Full name</label><input id="name" name="name" autocomplete="name" maxlength="120" required></div>
        <div><label for="email">Email address</label><input type="email" id="email" name="email" autocomplete="email" maxlength="254" required></div>
      </div>
      {identity if booking else collaboration if collective else ""}
      {'</section><section hidden data-step><h2>Your session</h2>' if booking else ''}
      <div {"hidden" if collective else ""}><label for="service">Service</label>
      <select name="service" id="service" {"required" if booking else ""}><option value="">{"Choose a service" if booking else "General inquiry"}</option>{options}</select></div>
      {booking_fields}
      <label for="message">{"Your creative vision" if booking else "Collaboration interests" if collective else "Your message"}</label>
      <textarea id="message" name="message" rows="5" minlength="10" maxlength="1400" required></textarea>
      {inspiration if booking or collective else ""}
      {steps if booking else ""}
      <div class="request-trap" aria-hidden="true"><label for="website">Leave this field empty</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
      <button type="submit" class="button">{"Send booking request" if booking else "Send application" if collective else "Send inquiry"} <span aria-hidden="true">↗</span></button>
      <p class="form-status" role="status" aria-live="polite"></p>
    </form>
    <noscript><p>To send a request with JavaScript disabled, email <a href="mailto:{EMAIL}">{EMAIL}</a>.</p></noscript>'''


def studio_rental():
    return f'''
    <section class="rental-hero"><div class="wrap rental-hero-grid">
      <div><p class="eyebrow"><span class="gold-rule"></span>Oakland, California · For photographers &amp; creators</p>
        <h1>Your vision.<br><em>Your studio time.</em></h1>
        <p class="lede">A space to shape the light, build your concept, and make something that feels like you.</p>
        <div class="actions"><a class="button" href="#reserve">Find your time <span aria-hidden="true">↘</span></a><a class="text-link" href="book.html">Need a photographer?</a></div>
      </div>
      <aside class="rental-rate"><p class="eyebrow">Enhance Visual Studio</p><p class="rental-price">$50<span> / hour</span></p>
        <p>2-hour minimum · from $100</p><div class="rental-rate-rule"></div>
        <dl><div><dt>Location</dt><dd>Oakland, California</dd></div><div><dt>Studio hours</dt><dd>8 a.m.–8 p.m. daily</dd></div><div><dt>Between rentals</dt><dd>30-minute cleanup buffer</dd></div></dl>
        <p class="field-note">Studio space rental. Photography services are booked separately.</p>
      </aside>
    </div></section>
    <section class="section wrap" id="reserve" aria-labelledby="rental-title">
      <div class="section-heading"><div><p class="eyebrow">Make room for your next idea</p><h2 id="rental-title">Book the <em>space.</em></h2></div><p class="rental-timezone">All times are Pacific.</p></div>
      <div class="rental-layout">
        <form id="rental-form" class="rental-form">
          <fieldset><legend><span>01</span> Choose your date &amp; duration</legend>
            <div class="form-grid"><label for="rental-date">Rental date<input type="date" id="rental-date" name="date" required></label>
            <label for="rental-duration">How long?<select id="rental-duration" name="duration" required><option value="120">2 hours · $100</option></select></label></div>
            <p class="field-note">Rentals start in 30-minute increments, up to 90 days ahead. Include setup and pack-down in your rental time.</p>
          </fieldset>
          <fieldset><legend><span>02</span> Pick an available start time</legend>
            <p id="availability-status" class="field-note" role="status" aria-live="polite">Choose a date to check availability.</p>
            <div id="rental-times" class="rental-times" role="group" aria-label="Available starting times"></div>
            <button id="refresh-times" class="text-button" type="button" hidden>Check availability again ↻</button>
          </fieldset>
          <fieldset><legend><span>03</span> Your shoot &amp; payment</legend>
            <div class="form-grid"><label for="rental-name">Full name<input id="rental-name" name="name" maxlength="120" autocomplete="name" required></label>
              <label for="rental-email">Email address<input id="rental-email" type="email" name="email" maxlength="254" autocomplete="email" required></label></div>
            <div class="form-grid"><label for="rental-phone">Phone <small>(optional)</small><input id="rental-phone" type="tel" name="phone" maxlength="30" autocomplete="tel"></label>
              <label for="rental-people">Total people on set<input id="rental-people" type="number" name="people" min="1" max="9999" required></label></div>
            <label for="rental-message">Tell us about your shoot<textarea id="rental-message" name="message" minlength="10" maxlength="1400" rows="4" placeholder="What are you creating? Mention any lighting, backdrop, or equipment requests." required></textarea></label>
            <input type="hidden" name="paymentMethod" value="majority">
            <p class="field-note">Full payment is due upfront through MAJORITY. You’ll see your exact total, recipient and reference before opening the payment page.</p>
            <label class="rental-consent"><input type="checkbox" name="agreement" required><span>I understand full payment is due upfront and my time is held pending payment verification and the studio will confirm my reservation by email. I have read the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
            <div class="request-trap" aria-hidden="true"><label for="rental-website">Leave empty<input id="rental-website" name="website" tabindex="-1" autocomplete="off"></label></div>
            <button class="button rental-submit" type="submit" disabled>Reserve &amp; see payment details <span aria-hidden="true">↗</span></button>
            <p id="rental-status" class="form-status" role="status" aria-live="polite"></p>
          </fieldset>
        </form>
        <aside class="rental-summary" aria-labelledby="rental-summary-title"><p class="eyebrow">Your studio time</p><h3 id="rental-summary-title">Make it yours.</h3>
          <dl><div><dt>Date</dt><dd id="summary-date">Select a date</dd></div><div><dt>Time</dt><dd id="summary-time">Choose a start time</dd></div><div><dt>Duration</dt><dd id="summary-duration">2 hours</dd></div><div><dt>Hourly rate</dt><dd>$50</dd></div></dl>
          <div class="rental-total"><span>Rental total</span><strong id="summary-total">$100</strong></div>
          <p class="field-note">The 30-minute buffer is outside your rental and is not charged. Equipment requests are confirmed separately.</p>
          <p class="rental-note">Reserve your time, pay in full through MAJORITY, then look for the studio’s confirmation email.</p>
          <a class="text-link" href="mailto:{EMAIL}">Questions? Email the studio ↗</a>
        </aside>
      </div>
      <section class="rental-result" id="rental-result" hidden tabindex="-1" aria-labelledby="result-title">
        <p class="eyebrow">Reservation received · payment pending</p><h2 id="result-title">Your next <em>step.</em></h2>
        <p id="reservation-message"></p><dl id="reservation-details"></dl>
        <div class="payment-instructions"><h3 id="payment-title">Payment instructions</h3><p id="payment-instructions"></p><p id="payment-recipient"></p>
          <a class="button" id="payment-link" target="_blank" rel="noopener noreferrer" hidden>Open MAJORITY ↗</a></div>
        <p class="field-note">Include your reservation reference with your payment. A transfer screenshot does not confirm a booking. Contact the studio for changes, cancellations, or refund questions.</p>
        <div class="actions"><a class="text-link" id="email-reference">Email the studio about this reservation ↗</a><a class="text-link" href="studio-rental.html">Start another reservation</a></div>
      </section>
      <noscript><p>To reserve studio time, email <a href="mailto:{EMAIL}">{EMAIL}</a> with your date, time and duration.</p></noscript>
    </section>
    <section class="wrap section rental-faq"><p class="eyebrow">Before your shoot</p><h2>A few <em>details.</em></h2>
      <details class="answer"><summary>Is this a photography session?</summary><p>This booking is for studio space. Bring your photographer or book a photography session separately through <a href="book.html">Book a session</a>.</p></details>
      <details class="answer"><summary>Can I request lighting and backdrops?</summary><p>Include your equipment needs in the reservation notes. We’ll confirm availability and any equipment charges before you use the equipment.</p></details>
      <details class="answer"><summary>When is my booking confirmed?</summary><p>Your selected time is held when your reservation is accepted. Full payment is required upfront through MAJORITY. Opening the payment link or returning here does not confirm receipt. Your booking is confirmed when the studio emails you after verifying payment.</p></details>
      <details class="answer"><summary>Where do I go?</summary><p>The studio is in Oakland, California. Arrival and access instructions are shared directly with confirmed renters.</p></details>
    </section>'''


def inquiry(booking):
    title = "Book a session." if booking else "Contact the studio."
    description = ("Choose a photography service, share your preferred dates, and ask about availability."
                   if booking else "Ask about photography sessions, coverage or studio rentals.")
    extra = f'''<p>Dates remain tentative until the studio confirms availability and receives the required retainer.</p>
      <p><a class="text-link" href="policies.html">Booking policies <span aria-hidden="true">↗</span></a></p>''' if booking else '''
      <p>Based in Oakland, California.</p>
      <p>A rental inquiry does not hold a time. To reserve the space, <a href="studio-rental.html">check studio availability</a>.</p>
      <p><a class="text-link" href="book.html">Start a booking request <span aria-hidden="true">↗</span></a></p>'''
    return intro("Project requests" if booking else "Get in touch", title, description) + f'''
    <section class="section"><div class="wrap inquiry-grid">
      <aside class="contact-card"><h2>{"Before you request" if booking else "Studio inquiries"}</h2>{extra}
      <p>{"If online submission is unavailable, email us your session type, dates, and location." if booking else "If online submission is unavailable, you can email the studio directly."}</p>
      <p><a class="text-link" href="mailto:{EMAIL}">{"Email a booking request" if booking else "Email the studio"}</a></p>
      <p><a href="mailto:{EMAIL}">{EMAIL}</a></p></aside>
      <div>{request_form(booking)}</div>
    </div></section>'''


def build():
    page("404.html", "Page Not Found", "Find your way back to Enhance Visual Studio photography.",
         intro("404", "Page not found.", "The page you’re looking for is unavailable. Explore our photography or contact the studio.") +
         cta("Find your next session.", "Browse our work or tell us what you’d like photographed.", "/index.html", "Return home"),
         noindex=True)
    page("index.html", "Photography Studio in Oakland, California",
         f"Oakland, California portraits, studio sessions, weddings, events, headshots, and commercial photography by Enhance Visual Studio. {SLOGAN}", home())
    page("events.html", "Client Galleries", "Search published Enhance Visual Studio galleries by name. Browse public photographs or unlock a private collection with its password.", gallery_page())
    page("admin.html", "Gallery manager", "Private gallery administration.", gallery_page(True), noindex=True)
    page("services.html", "Photography Services", "Explore Oakland, California portrait, wedding, event, headshot, branding, and commercial photography.", services())
    page("portfolio.html", "Photography Portfolio", "Browse studio portraits and editorial photography by Enhance Visual Studio.", portfolio())
    page("about.html", "Raheim Dunkley", "Meet Raheim Dunkley, founder and photographer behind Enhance Visual Studio in Oakland, California.", f'''
    <section class="founder wrap" aria-labelledby="founder-name">
      <img src="images/display/raheim-dunkley-960.webp"
           srcset="images/display/raheim-dunkley-640.webp 640w, images/display/raheim-dunkley-960.webp 960w, images/display/raheim-dunkley-1254.webp 1254w"
           sizes="(max-width: 800px) min(112vw, 560px), min(55vw, 650px)"
           width="1254" height="1254" fetchpriority="high"
           alt="Raheim Dunkley, founder and photographer of Enhance Visual Studio, holding a Canon EOS camera in a black embellished suit">
      <div class="founder-copy">
        <p class="eyebrow"><span class="gold-rule"></span>Meet the Photographer</p>
        <h1 id="founder-name">Raheim Dunkley</h1>
        <p class="founder-role">Founder &amp; Photographer</p>
        <p>I’m Raheim Dunkley, founder and photographer behind Enhance Visual Studio. I started the brand in Kingston, Jamaica, bringing together my passion for photography and a keen eye for detail. Today, based in Oakland and serving the San Francisco Bay Area, I bring that same dedication to every portrait, event, and creative project.</p>
        <p>From lighting and composition to the final edit, I approach every shoot with care and intention. My goal is to help you feel comfortable and confident in front of the camera while creating photographs that capture your personality and tell your story. Every session is an opportunity to create something personal—images you’re proud to share and revisit.</p>
        <p class="founder-signature">{SLOGAN}</p>
        <a class="button" href="book.html">Book a Photography Session <span aria-hidden="true">↗</span></a>
      </div>
    </section>''')
    page("packages.html", "Photography Packages & Pricing", "Compare Essential, Signature and Creative Campaign photography packages from Enhance Visual Studio.", packages())
    page("book.html", "Book a Photography Session", "Request a photography session in Oakland, California or a custom quote from Enhance Visual Studio.", inquiry(True))
    page("studio-rental.html", "Photo Studio Rental in Oakland, California", "Rent Enhance Visual Studio in Oakland, California for $50 per hour with a two-hour minimum. Choose studio time and pay in full through MAJORITY.", studio_rental())
    page("contact.html", "Contact", "Contact Enhance Visual Studio for photography and studio rental inquiries in Oakland, California.", inquiry(False))
    policy_cards = "".join(f'<article class="service-card"><h2>{name}</h2><p>{copy}</p></article>' for name, copy in POLICIES)
    page("policies.html", "Booking Policies", "Read Enhance Visual Studio’s photography booking and delivery policies.",
         intro("Photography sessions", "Terms of Booking.", "Review retainers, scheduling, delivery and creative direction before reserving your session.") +
         f'<section class="section"><div class="wrap card-grid policy-grid">{policy_cards}</div></section>' +
         cta("Planning a photography session?", "Compare packages and select a session that fits your project.", "packages.html", "View packages"))

    catalog = {
        "contactOnly": CONTACT_ONLY,
        "services": {slug: name for entries in SERVICES.values() for slug, name, _ in entries},
        "packages": {"custom": "Custom quote", **{slug: f"{name} · ${price}" for slug, (name, price, _, _) in PACKAGES.items()}},
        "collections": [row[0] for row in COLLECTIONS],
        "prices": {key: values[1] for key,values in PACKAGES.items()},
        "packageServices": PACKAGE_SERVICES,
    }
    (ROOT / "assets" / "booking-catalog.mjs").write_text(
        "// Generated by tools/build_site.py.\nexport const catalog = " + json.dumps(catalog, indent=2, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    extra = ["collective", "seasonal", "privacy", "cookies", "faq", "studio-rental"]
    page("seasonal.html","Seasonal Photography","Check our Oakland studio calendar for limited sessions.",intro("Oakland, California","Studio calendar.","Explore limited photography sessions as dates become available.") + seasonal())
    page("cookies.html", "Cookie Policy", "How Enhance Visual Studio uses access cookies, saved favorites and cookieless analytics.",
        intro("Cookie Policy", "Cookies and site data.", "You can browse our portfolio and public galleries without signing in. We use essential cookies for protected access and save your gallery favorites in this browser.") + """
    <section class="section"><div class="wrap card-grid policy-grid">
      <article class="service-card"><h2>Private galleries</h2><p>After you enter a valid password, a cookie named evs followed by the album ID keeps that gallery unlocked for up to four hours. It contains a signed access token, not your password. Clearing it means you’ll need the password again.</p></article>
      <article class="service-card"><h2>Studio access</h2><p>The evsa cookie keeps a studio administrator signed in for up to eight hours. Signing out ends the session. Both kinds of access cookie use HTTPS and are restricted to our gallery API. Blocking cookies prevents protected access.</p></article>
      <article class="service-card"><h2>Your favorites</h2><p>Hearts save photo identifiers in local storage on this browser, without an automatic expiry. Tap a heart again to remove a selection or clear all favorites here. This does not delete photographs or sign you out.</p>
      <button type="button" id="clear-favorites" class="text-link">Clear gallery favorites</button><p role="status" id="clear-status"></p></article>
      <article class="service-card"><h2>Browser controls</h2><p>On a shared device, clear site data for www.enhancevisualstudio.com in your browser’s privacy settings and close open tabs after viewing. Clearing all site data removes access cookies and saved favorites. Downloaded files remain on the device.</p></article>
      <article class="service-card"><h2>Analytics and security</h2><p>We use Cloudflare Web Analytics for page views and performance without cookies or local storage. We do not use advertising cookies. Cloudflare may use additional essential cookies to protect the site against automated traffic.</p></article>
      <article class="service-card"><h2>Privacy questions</h2><p>Read our <a class="text-link" href="privacy.html">Privacy Policy</a> for details about bookings, image delivery and service providers.</p><a class="text-link" href="contact.html">Contact the studio</a></article>
    </div></section><script type="module" src="assets/cookies.mjs"></script>""")
    page("privacy.html","Privacy Policy","How we handle inquiries, reservations and client galleries.",intro("Privacy Policy","Your inquiry.","The studio receives your form details and optional image previews by email through Cloudflare to respond to your request. For photography bookings, the private studio dashboard stores your name, email, session preferences, location and scheduling status in Cloudflare. We use Gmail for inquiry receipts, photography booking updates, rental payment instructions and confirmations. We use Google Calendar to check availability and manage session times by reference number. Studio rental reservations also store your contact details, shoot notes, selected time, amount and reservation status in the studio’s Cloudflare booking database. Studio rental payments are made through MAJORITY. Do not enter card or bank account details in our forms. The site uses network information to limit spam. We serve fonts directly from our website. Cloudflare Web Analytics measures page visits and performance without analytics cookies. Only share links you have permission to share.") + """
    <section class="section"><div class="wrap">
      <p>See the <a class="text-link" href="cookies.html">Cookie Policy</a> for session lengths and controls for saved favorites. External services such as MAJORITY apply their own privacy practices when you follow their links.</p>
      <p>For studio account security we store session records, recent successful administrator sign-ins and registered passkey public credentials in Cloudflare. Device biometrics stay on your device.</p>
      <h2>Client galleries</h2>
      <p>Enhance Visual Studio stores original photographs, previews and thumbnails in a private Google Drive folder. Only the studio connects a Google account. The gallery uses Google Drive access to store, organize, display, deliver and delete files created with or explicitly opened in the app. Clients do not need a Google account.</p>
      <p>Cloudflare processes requests and stores album details, file references, password hashes, and visit and download counts. We use cookies to manage access, network information to limit repeated attempts and browser storage to remember your favorites on this device.</p>
      <p>Every published, unexpired gallery displays its name, event date, photo count, access status and cover photograph in the directory. Public galleries open directly. Private galleries require a password to view photographs beyond the cover. Downloads are available only when enabled by the studio. Keep links and passwords private. Original downloads may include location metadata. Expiration ends online access without deleting stored files or copies already downloaded.</p>
      <p>We do not sell Google user data or use it for advertising. Our use and transfer of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including its Limited Use requirements. The studio can revoke access through Google Account permissions. Revoking access does not delete stored photographs.</p>
    </div></section>""" + cta("Your information","Contact the studio to request access, corrections or deletion, or for help accessing your client gallery.","contact.html","Contact the studio"))
    questions = [
        ("Does a photography request reserve my date?", "No. The studio must confirm availability and receive your non-refundable retainer."),
        ("How do I reserve the studio without a photographer?", 'Choose a time on <a href="studio-rental.html">Rent the Studio</a>. Space rental is $50 per hour with a two-hour minimum. Pay the full amount upfront through MAJORITY using your reservation reference. Your time is held pending payment verification. Opening the payment link does not confirm your reservation.'),
        ("What if my photography plans change?", POLICIES[2][1]),
        ("When will I see my photographs?", POLICIES[4][1]),
        ("Can I request RAW files?", POLICIES[5][1]),
        ("Where is my gallery?", 'Search <a href="events.html">Client Galleries</a> by name. All published galleries appear until they expire or are unpublished. Public galleries open directly. For private galleries, enter the password from your photographer.'),
        ("Can I download photographs?", "When downloads are enabled, you can save individual photographs, a selection or the entire gallery. Large collections may download in several ZIP files."),
    ]
    page("faq.html","Photography FAQs","Booking, scheduling and gallery questions.",intro("Studio guide","Frequently asked questions.","From your first inquiry to viewing your photographs.") + '<section class="wrap section">' + "".join(f'<details class="answer"><summary>{q}</summary><p>{a}</p></details>' for q,a in questions) + '</section>' + cta("Review the details","Read our scheduling, creative direction and delivery terms.","policies.html","Terms of Booking"))
    page("collective.html","Enhance Creative Collective","Apply to collaborate on photography projects in Oakland, California.",intro("Oakland, California","Enhance Creative Collective","Models, makeup artists, hair and fashion stylists, designers, creative directors, photographers and content creators are welcome to share a concept.") + '<section class="section wrap inquiry-grid"><aside><h2>Pitch a shoot.</h2><p>Tell us what you bring to the set and who you’d like to work with. Applying does not guarantee a collaboration, compensation or representation.</p></aside><div>' + request_form(False, True) + '</div></section>')
    for entries in SERVICES.values():
        for slug,name,copy in entries:
            route = slug+"-photography"
            extra.append(route)
            choices = "".join(f'<a class="text-link" href="book.html?service={slug}&amp;package={key}">{PACKAGES[key][0]} · ${PACKAGES[key][1]}</a>' for key in PACKAGE_SERVICES.get(slug,[]))
            page(route+".html", name+" in Oakland, California", copy+" Oakland, California.", intro("Oakland, California",name,copy) + service_story(slug) + '<div class="wrap actions">'+choices+'</div>' + cta("Plan your session","Share your preferred setting, dates and the photographs you have in mind.","book.html?service="+slug,"Request a Quote") + '<div class="wrap section"><a class="text-link" href="services.html">All photography services</a></div>')
    urls = extra + ["", "events.html", "services.html", "portfolio.html", "about.html",
            "packages.html", "book.html", "contact.html", "policies.html"]
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{SITE}/{Path(url).stem}</loc></url>\n" for url in urls)
        + "</urlset>\n", encoding="utf-8"
    )


if __name__ == "__main__":
    build()

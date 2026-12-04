"""Erzeugt die Icon-Familie der Website (docs/icons/...).

Design-Sprache: kantig, abgeschnittene Ecken (wie die Karten der Seite), flache
Farben ohne Verlaeufe, Neon (#a6ff00) als Leitfarbe. Alle Icons sind reine
Geometrie (keine Fonts), damit sie auch als <img> korrekt rendern.

Aufruf:  python src/utils/generate_icons.py
Erzeugt: docs/icons/ranks, archetypes, badges/prestige, badges/tournament,
         badges/season/season-tier-*.svg und ui (alle *.svg)
"""

import math
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "..", "docs", "icons")

VOID = "#050807"
NEON = "#a6ff00"

# Schild-Platte (Rang- und Saison-Abzeichen): rechte obere Ecke abgeschnitten.
PLATE = "M10 4H46L54 12V44L32 60L10 44Z"
PLATE_INNER = "M14 8H44.5L50 13.5V42.5L32 55L14 42.5Z"


def write(rel, content):
    path = os.path.normpath(os.path.join(ROOT, rel))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(content.strip() + "\n")


def svg64(label, body):
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" '
        'role="img" aria-label="%s">\n%s\n</svg>' % (label, body)
    )


def plate(color):
    return (
        '<path d="%s" fill="%s"/>\n'
        '<path d="%s" fill="none" stroke="%s" stroke-opacity="0.35" stroke-width="1.5"/>'
        % (PLATE, color, PLATE_INNER, VOID)
    )


def star4(cx, cy, r_out, r_in):
    pts = []
    for i in range(8):
        ang = math.pi / 4 * i - math.pi / 2
        rad = r_out if i % 2 == 0 else r_in
        pts.append("%.1f %.1f" % (cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
    return "M" + "L".join(pts) + "Z"


# --------------------------------------------------------------------------
# Rang-Schilde
# --------------------------------------------------------------------------
RANKS = [
    # Datei, Name, Plattenfarbe, Glyph (void gefuellt/gestrichen)
    ("the-grounds", "The Grounds", "#5f7168",
     '<path d="M21 30H43" stroke="%s" stroke-width="6"/>' % VOID),
    ("prospect", "Prospect", "#c98a5a",
     '<path d="M20 37L32 25L44 37" fill="none" stroke="%s" stroke-width="6"/>' % VOID),
    ("challenger", "Challenger", "#b9c6bf",
     '<path d="M20 30L32 18L44 30M20 42L32 30L44 42" fill="none" stroke="%s" stroke-width="5"/>' % VOID),
    ("rising-star", "Rising Star", "#34d6c4",
     '<path d="%s" fill="%s"/>' % (star4(32, 30, 17, 5.5), VOID)),
    ("shooting-star", "Shooting Star", "#ffc83d",
     '<path d="%s" fill="%s"/><path d="M13 45L26 35M11 34L21 29" stroke="%s" stroke-width="3.5"/>'
     % (star4(38, 25, 14, 4.5), VOID, VOID)),
    ("champion", "Champion", "#ff8a3d",
     '<path d="M16 42V19L25 29L32 15L39 29L48 19V42Z" fill="%s"/>' % VOID),
    ("grand-x", "Grand X", NEON,
     '<path d="M20 16L44 44M44 16L20 44" stroke="%s" stroke-width="8"/>' % VOID),
]


def build_ranks():
    for slug, name, color, glyph in RANKS:
        write("ranks/%s.svg" % slug,
              svg64(name + " tier", plate(color) + "\n" + glyph))
    # Unranked: nur Kontur, gestrichelt
    write("ranks/unranked.svg", svg64(
        "Unranked",
        '<path d="%s" fill="none" stroke="#5f7168" stroke-width="3" '
        'stroke-dasharray="6 4"/>\n<circle cx="32" cy="29" r="4" fill="#5f7168"/>' % PLATE))


# --------------------------------------------------------------------------
# Turnier- und Saisonabzeichen
# --------------------------------------------------------------------------
def numeral(roman, y=31, h=14, w=4, scale=1.0, cx=32):
    """Roman numeral I-IV als reine Rechtecke/Polygone, mittig auf cx."""
    def rects(xs):
        return "".join(
            '<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f"/>' % (x, y, w, h) for x in xs)

    if roman == "I":
        body = rects([cx - w / 2])
    elif roman == "II":
        body = rects([cx - w - 1.5, cx + 1.5])
    elif roman == "III":
        body = rects([cx - w * 1.5 - 3, cx - w / 2, cx + w / 2 + 3])
    else:  # IV: Balken + V (ein Polygon)
        left = cx - 11.7
        vx = left + w + 4
        body = rects([left]) + (
            '<path d="M{x0:.1f} {y:.1f}H{x1:.1f}L{x2:.1f} {y3:.1f}L{x3:.1f} {y:.1f}H{x4:.1f}'
            'L{x5:.1f} {y2:.1f}H{x6:.1f}Z"/>'.format(
                x0=vx, y=y, x1=vx + w, x2=vx + 8, y3=y + h * 0.68, x3=vx + 16 - w,
                x4=vx + 16, x5=vx + 10, y2=y + h, x6=vx + 6)
        )
    return '<g fill="%s" transform="translate(%.1f %.1f) scale(%.2f) translate(%.1f %.1f)">%s</g>' % (
        VOID, cx, y + h / 2, scale, -cx, -(y + h / 2), body)


CROWN = '<path d="M19 28L22 15L28 21L32 13L36 21L42 15L45 28Z" fill="%s"/>' % VOID
TROPHY_SMALL = (
    '<path d="M24 11H40V21C40 27 36 30 32 30C28 30 24 27 24 21Z" fill="%s"/>'
    '<path d="M24 13H19V17C19 21 21 23 24 23V20.5C22.5 20.5 21.5 19.5 21.5 17V15.5H24Z" fill="%s"/>'
    '<path d="M40 13H45V17C45 21 43 23 40 23V20.5C41.5 20.5 42.5 19.5 42.5 17V15.5H40Z" fill="%s"/>'
    '<rect x="30" y="30" width="4" height="5" fill="%s"/>'
    '<path d="M25 35H39V38H25Z" fill="%s"/>' % ((VOID,) * 5)
)

SEASON_TIER_COLORS = {1: "#ffc83d", 2: "#b9c6bf", 3: "#c98a5a", 4: "#6f8a7c"}
TIER_NAMES = {1: "Tier I", 2: "Tier II", 3: "Tier III", 4: "Tier IV"}


def build_season_badges():
    for tier, color in SEASON_TIER_COLORS.items():
        base = plate(color) + "\n" + CROWN
        write("badges/season/season-tier-%d.svg" % tier,
              svg64("%s champion" % TIER_NAMES[tier], base))
        for roman in ("I", "II", "III", "IV"):
            write("badges/season/season-tier-%d-%s.svg" % (tier, roman),
                  svg64("Season %s %s champion" % (roman, TIER_NAMES[tier]),
                        base + "\n" + numeral(roman, y=34, h=11, w=3.4, scale=1.0)))
    for roman in ("I", "II", "III", "IV"):
        write("badges/tournament/season-cup-%s.svg" % roman,
              svg64("Season %s cup winner" % roman,
                    plate(NEON) + "\n" + TROPHY_SMALL + "\n"
                    + numeral(roman, y=40, h=9, w=3, scale=1.0)))


def trophy(color, label):
    body = (
        '<path d="M18 8H46V26C46 36 40 42 32 42C24 42 18 36 18 26Z" fill="{c}"/>'
        '<path d="M18 12H8V19C8 25 12 29 19 29V25C16 25 13.5 23 13.5 19V16.5H18Z" fill="{c}"/>'
        '<path d="M46 12H56V19C56 25 52 29 45 29V25C48 25 50.5 23 50.5 19V16.5H46Z" fill="{c}"/>'
        '<rect x="29" y="42" width="6" height="8" fill="{c}"/>'
        '<path d="M20 50H44L47 57H17Z" fill="{c}"/>'
        '<path d="M27 16L37 32M37 16L27 32" stroke="{v}" stroke-width="3.5"/>'
    ).format(c=color, v=VOID)
    return svg64(label, body)


def build_trophies():
    write("badges/tournament/trophy-gold.svg", trophy("#ffc83d", "Tournament winner"))
    write("badges/tournament/trophy-silver.svg", trophy("#b9c6bf", "Tournament runner-up"))
    write("badges/tournament/trophy-bronze.svg", trophy("#c98a5a", "Tournament third place"))


# --------------------------------------------------------------------------
# UI-Icons (24er Raster, Linien-Stil, als CSS-mask nutzbar)
# --------------------------------------------------------------------------
def burst_path():
    pts = []
    for i in range(16):
        ang = math.pi / 8 * i - math.pi / 2
        rad = 10 if i % 2 == 0 else 5
        pts.append("%.1f %.1f" % (12 + rad * math.cos(ang), 12 + rad * math.sin(ang)))
    return "M" + "L".join(pts) + "Z"


UI = {
    "spin": '<path d="M12 12h.01M12 8a4 4 0 1 1-4 4M12 3.5a8.5 8.5 0 1 1-8.5 8.5"/>',
    "burst": '<path d="%s"/>' % burst_path(),
    "pocket": '<path d="M3 13h4.5a4.5 4.5 0 0 0 9 0H21"/><circle cx="12" cy="6" r="2.2"/>',
    "stadium-exit": '<path d="M13 4H4v16h9M9 12h12M17 8l4 4-4 4"/>',
    "extreme": '<path d="M13.5 2L4 14h7l-1.5 8L20 10h-7z"/>',
    "fullscreen": '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    "delete": '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
    "close": '<path d="M5 5l14 14M19 5L5 19"/>',
    "plus": '<path d="M12 4v16M4 12h16"/>',
    "reset": '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5"/>',
    "eraser": '<path d="M4 16l9-11 7 6-8 9H8zM12 20h8"/>',
    "generate": '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7"/>',
    "export": '<path d="M12 15V3M7 8l5-5 5 5M4 15v6h16v-6"/>',
    "import": '<path d="M12 3v12M7 10l5 5 5-5M4 15v6h16v-6"/>',
    "rounds": '<path d="M4 6h16M4 12h16M4 18h10"/>',
    "check": '<path d="M4 12.5l5 5L20 6.5"/>',
    "save": '<path d="M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-6h8v6"/>',
    "shuffle": '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    "skill-attack": '<path d="M5 19L17 7M13 4h7v7M4 15l5 5"/>',
    "skill-defense": '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    "skill-stamina": '<path d="M7 3h10M7 21h10M8 3c0 6 8 6 8 18M16 3c0 6-8 6-8 18"/>',
    "skill-control": '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    "skill-meta": '<path d="M12 3l9 9-9 9-9-9zM12 8l4 4-4 4-4-4z"/>',
    "info": '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    "chevron-left": '<path d="M15 4l-8 8 8 8"/>',
    "panel": '<path d="M4 4h16v16H4zM14 4v16"/>',
    "recommend": '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
    "search": '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
    "n-leaderboard": '<path d="M3 20h18M5 20v-7h4v7M10 20V5h4v15M15 20v-10h4v10"/>',
    "n-glicko": '<path d="M3 17l5-6 4 3 5-8 4 5"/><path d="M3 21h18"/>',
    "n-wiki": '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>',
    "n-matches": '<path d="M4 4l9 9M4 8V4h4M20 4l-9 9M20 8V4h-4M7 20l5-5M17 20l-5-5"/>',
    "n-seasons": '<path d="M4 6h16v14H4zM4 11h16M8 3v6M16 3v6"/>',
    "n-milestones": '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>',
    "n-stats": '<path d="M4 5h16v14H4zM4 10h16M4 15h16M10 5v14"/>',
    "n-levels": '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/>',
    "n-tournaments": '<path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3M12 14v4M8 21h8"/>',
    "n-news": '<path d="M4 9v6h3l8 4V5L7 9zM18 9a4 4 0 010 6"/>',
    "n-quick": '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
    "n-draw": '<path d="M4 4h16v16H4z"/><path d="M8 8h.01M12 12h.01M16 16h.01M16 8h.01M8 16h.01"/>',
    "n-compare": '<path d="M4 5h6v14H4zM14 5h6v14h-6z"/>',
    "n-h2h": '<path d="M3 6l6 12M9 6L3 18M15 6h6M15 12h6M15 18h6"/>',
    "n-plots": '<path d="M4 4v16h16"/><path d="M8 15l3-4 3 2 4-6"/>',
    "n-upsets": '<path d="M12 20V6M6 12l6-6 6 6"/>',
    "n-counters": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',  # noqa: E501
    "n-matrix": '<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>',
    "n-archetype": '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 8v8M8 10l8 4M16 10l-8 4"/>',
    "n-type": '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>',
    "n-stadium": '<ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="3.5" ry="2"/>',
    "n-network": '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7 6h10M6 8l5 8M18 8l-5 8"/>',  # noqa: E501
    "n-elo": '<path d="M5 5h14M5 5l8 7-8 7h14"/>',
    "n-sim": '<path d="M7 4l13 8-13 8z"/>',
    "n-predict": '<path d="M12 3l2 6 6 .5-4.6 4 1.6 6.2L12 16.6 7 19.7l1.6-6.2L4 9.5 10 9z"/>',
    "n-meta": '<path d="M12 4v16M5 20h14M4 9l-1 6h6l-1-6zM20 9l1 6h-6l1-6zM4 9h16"/>',
    "n-changelog": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
    "n-menu-group": '<path d="M4 7h16M4 12h16M4 17h16"/>',
}


def build_ui():
    for name, body in UI.items():
        write("ui/%s.svg" % name, (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" '
            'stroke="#000" stroke-width="2" stroke-linejoin="miter" stroke-linecap="butt">'
            '%s</svg>' % body))


# --------------------------------------------------------------------------
# Archetypen (Farben wie ARCHETYPE_DEFINITIONS in src/analytics/rpg_stats.py)
# --------------------------------------------------------------------------
def _stroke(path, width=4.5, extra=""):
    return '<path d="%s" fill="none" stroke="%s" stroke-width="%s"%s/>' % (path, VOID, width, extra)


ARCHETYPES = [
    # Datei = Name in Kleinbuchstaben, Leerzeichen -> '-' (wie das Frontend sie ableitet)
    ("glass-cannon", "Glass Cannon", "#ef4444", lambda c: (
        '<path d="M32 13L47 30L32 47L17 30Z" fill="%s"/>'
        '<path d="M32 13L27.5 25L35 30.5L29.5 47" fill="none" stroke="%s" stroke-width="2.6"/>' % (VOID, c))),
    ("berserker", "Berserker", "#dc2626", lambda c: "".join(
        '<path d="M%d 15H%d L%d 45H%d Z" fill="%s"/>' % (x, x + 6, x + 8, x + 2, VOID)
        for x in (14, 23, 32))),
    ("chaser", "Chaser", "#f97316", lambda c: _stroke("M17 17L31 30L17 43M31 17L45 30L31 43", 5.5)),
    ("iron-wall", "Iron Wall", "#3b82f6", lambda c: (
        '<rect x="15" y="15" width="34" height="30" fill="%s"/>'
        '<path d="M15 25H49M15 35H49M32 15V25M23.5 25V35M40.5 25V35M32 35V45" '
        'fill="none" stroke="%s" stroke-width="2.4"/>' % (VOID, c))),
    ("counter-shield", "Counter Shield", "#6366f1", lambda c: (
        _stroke("M32 13L46 18.5V31C46 39 40 44 32 47C24 44 18 39 18 31V18.5Z", 4.2)
        + _stroke("M25 34L32 26.5L39 34", 4.5))),
    ("endurance-core", "Endurance Core", "#10b981", lambda c: (
        _stroke("M32 13L46.5 21.5V38.5L32 47L17.5 38.5V21.5Z", 4.5)
        + '<rect x="27" y="25" width="10" height="10" fill="%s"/>' % VOID)),
    ("spin-tank", "Spin Tank", "#14b8a6", lambda c: (
        _stroke("M44 30A12 12 0 1 1 39.5 20.6", 5)
        + '<path d="M33 17L47 17L41 26Z" fill="%s"/>' % VOID
        + '<rect x="28" y="26" width="8" height="8" fill="%s"/>' % VOID)),
    ("tempo-controller", "Tempo Controller", "#f59e0b", lambda c: (
        _stroke("M15 41A17 17 0 0 1 49 41", 4.5)
        + _stroke("M32 41L41 25", 4.5)
        + '<rect x="14" y="43" width="36" height="4" fill="%s"/>' % VOID)),
    ("adaptive-fighter", "Adaptive Fighter", "#8b5cf6", lambda c: (
        _stroke("M24 18L36 30L24 42L12 30Z", 4) + _stroke("M40 18L52 30L40 42L28 30Z", 4))),
    ("meta-anchor", "Meta Anchor", "#eab308", lambda c: (
        _stroke("M32 11.5A4.5 4.5 0 1 1 31.9 11.5Z", 4)
        + _stroke("M32 20V46M24 27H40", 4.5)
        + _stroke("M18.5 35C19.5 43 26 47 32 47C38 47 44.5 43 45.5 35", 4.5))),
]


def build_archetypes():
    for slug, name, color, glyph in ARCHETYPES:
        write("archetypes/%s.svg" % slug, svg64(name, plate(color) + "\n" + glyph(color)))
    write("archetypes/unknown.svg", svg64(
        "Unknown archetype",
        '<path d="%s" fill="none" stroke="#5f7168" stroke-width="3" stroke-dasharray="6 4"/>\n'
        '<path d="M25 23C25 15 39 15 39 23C39 29 32 29 32 36" fill="none" stroke="#5f7168" stroke-width="4.5"/>'
        '<rect x="29.5" y="40" width="5" height="5" fill="#5f7168"/>' % PLATE))


# --------------------------------------------------------------------------
# Prestige (Level-System, Stufe 1 bis 5): Stern + Rauten entsprechend der Stufe
# --------------------------------------------------------------------------
PRESTIGE_COLORS = {1: "#c98a5a", 2: "#b9c6bf", 3: "#ffc83d", 4: "#38bdf8", 5: NEON}


def build_prestige():
    for level, color in PRESTIGE_COLORS.items():
        pips = ""
        step = 7.0 if level < 4 else 6.4
        start = 32 - step * (level - 1) / 2
        for i in range(level):
            x = start + i * step
            pips += '<path d="M%.1f 39.5L%.1f 43.5L%.1f 47.5L%.1f 43.5Z" fill="%s"/>' % (x, x + 3.2, x, x - 3.2, VOID)
        glyph = '<path d="%s" fill="%s"/>' % (star4(32, 21.5, 14, 4.6), VOID) + pips
        write("badges/prestige/prestige%d.svg" % level, svg64("Prestige %d" % level, plate(color) + "\n" + glyph))


def main():
    build_ranks()
    build_season_badges()
    build_trophies()
    build_archetypes()
    build_prestige()
    build_ui()
    print("Icons geschrieben nach", os.path.normpath(ROOT))


if __name__ == "__main__":
    main()

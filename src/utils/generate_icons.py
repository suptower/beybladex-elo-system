"""Erzeugt die Icon-Familie der Website (docs/icons/...).

Design-Sprache: kantig, abgeschnittene Ecken (wie die Karten der Seite), flache
Farben ohne Verlaeufe, Neon (#a6ff00) als Leitfarbe. Alle Icons sind reine
Geometrie (keine Fonts), damit sie auch als <img> korrekt rendern.

Aufruf:  python src/utils/generate_icons.py
Erzeugt: docs/icons/ranks/*.svg, docs/icons/badges/tournament/*.svg,
         docs/icons/badges/season/season-tier-*.svg, docs/icons/ui/*.svg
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
}


def build_ui():
    for name, body in UI.items():
        write("ui/%s.svg" % name, (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" '
            'stroke="#000" stroke-width="2" stroke-linejoin="miter" stroke-linecap="butt">'
            '%s</svg>' % body))


def main():
    build_ranks()
    build_season_badges()
    build_trophies()
    build_ui()
    print("Icons geschrieben nach", os.path.normpath(ROOT))


if __name__ == "__main__":
    main()

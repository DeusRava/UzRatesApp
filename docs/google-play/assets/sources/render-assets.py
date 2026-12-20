"""Render refined Google Play graphical assets for UzRates v2.0.0 using headless Chrome.

Outputs under docs/google-play/assets/:
- icon-512.png (512x512, opaque 24-bit PNG)
- feature-graphic-{ru,uz,en}-1024x500.png (1024x500, opaque 24-bit PNG)
- screenshots/{ru,uz,en}/01-rates.png .. 06-widgets.png (1080x1920, 9:16, 24-bit PNG)
- preview.html & store-listing-preview.png (complete visual review sheet)
"""

from __future__ import annotations

import html
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ASSETS_DIR = Path(__file__).resolve().parent.parent
SOURCES_DIR = Path(__file__).resolve().parent
RAW_DIR = SOURCES_DIR / "raw"

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]

ICON_SVG_INNER = """
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="100%" height="100%">
  <rect width="108" height="108" fill="#101216" />
  <g fill="none" stroke="#76D7BA" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M31,42 L77,42 M66,31 L77,42 L66,53" />
    <path d="M77,66 L31,66 M42,55 L31,66 L42,77" />
  </g>
</svg>
"""

FEATURE_HEADLINES = {
    "ru": "Курсы ЦБ и банков Узбекистана в одном месте",
    "uz": "O‘zbekiston MB va bank kurslari bir joyda",
    "en": "Uzbekistan CBU & bank rates in one place",
}

SLIDES = {
    "ru": [
        ("01-rates", "Актуальные курсы валют", "Официальные котировки ЦБ Узбекистана и избранное"),
        ("02-history", "Следите за изменением курса", "Наглядная история курса за неделю, месяц и год"),
        ("03-banks", "Найдите выгодный курс банка", "Сравнение Hamkorbank, SQB и Xalq Banki по каналам"),
        ("04-converter", "Конвертируйте за секунды", "Точный пересчёт в сумы, светлая и тёмная темы"),
        ("05-alerts", "Настройте оповещения о курсе", "Правила по порогу и проценту для выбранных валют"),
        ("06-calculator", "Считайте обмен с комиссией", "Сумма на руки, комиссии и эффективный курс"),
    ],
    "uz": [
        ("01-rates", "Dolzarb valyuta kurslari", "O‘zbekiston Markaziy banki kurslari va saralanganlar"),
        ("02-history", "Kurs o‘zgarishini kuzating", "Hafta, oy va yil bo‘yicha aniq kurs tarixi"),
        ("03-banks", "Foydali bank kursini toping", "Hamkorbank, SQB va Xalq Banki taqqoslovi"),
        ("04-converter", "Soniyalar ichida hisoblang", "So‘mga aniq konvertatsiya, kunduzgi va tungi mavzu"),
        ("05-alerts", "Kurs bildirishnomalarini sozlang", "Tanlangan valyutalar uchun chegara va foiz qoidalari"),
        ("06-calculator", "Komissiya bilan aniq hisob", "Yakuniy summa, komissiya va samarali kurs"),
    ],
    "en": [
        ("01-rates", "Up-to-date exchange rates", "Official Central Bank rates and pinned favorites"),
        ("02-history", "Track rate changes over time", "Clear history charts for week, month and year"),
        ("03-banks", "Compare commercial bank rates", "Hamkorbank, SQB and Xalq Banki by exchange channel"),
        ("04-converter", "Convert currencies in seconds", "Accurate UZS conversion in light and dark themes"),
        ("05-alerts", "Configure rate alert rules", "Set threshold and percentage rules for any currency"),
        ("06-calculator", "Calculate exchange with fees", "Net amount, fees and effective bank rate"),
    ],
}


def find_browser() -> str:
    for path in CHROME_CANDIDATES:
        if os.path.isfile(path):
            return path
    raise RuntimeError("No Chrome or Edge executable found for headless rendering.")


def render_html_to_png(browser: str, html_path: Path, out_png: Path, width: int, height: int) -> None:
    out_png.parent.mkdir(parents=True, exist_ok=True)
    url = html_path.resolve().as_uri()
    cmd = [
        browser,
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        f"--window-size={width},{height}",
        f"--screenshot={out_png.resolve()}",
        url,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if res.returncode != 0 or not out_png.is_file():
        raise RuntimeError(f"Render failed for {out_png}: {res.stderr}")


def read_png_meta(png_path: Path) -> tuple[int, int, int, int, int]:
    data = png_path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Not a PNG file: {png_path}")
    width, height, bit_depth, color_type = struct.unpack(">IIBB", data[16:26])
    return width, height, bit_depth, color_type, len(data)


def build_icon_html() -> str:
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><style>
* {{ margin: 0; padding: 0; box-sizing: border-box; }}
html, body {{ width: 512px; height: 512px; overflow: hidden; background: #101216; }}
</style></head>
<body>{ICON_SVG_INNER}</body></html>"""


def build_feature_graphic_html(headline: str, rates_rel: str, banks_rel: str) -> str:
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><style>
* {{ margin: 0; padding: 0; box-sizing: border-box; }}
html, body {{
  width: 1024px;
  height: 500px;
  overflow: hidden;
  background: #181B1A;
  color: #F0F4F2;
  font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
  font-variant-numeric: tabular-nums;
}}
.frame {{
  width: 1024px;
  height: 500px;
  padding: 48px 52px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #181B1A;
}}
.left {{
  width: 472px;
  display: flex;
  flex-direction: column;
  gap: 28px;
}}
.brand {{
  display: flex;
  align-items: center;
  gap: 22px;
}}
.icon-box {{
  width: 88px;
  height: 88px;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid #363E3A;
  background: #101216;
  flex-shrink: 0;
}}
.brand-name {{
  font-size: 64px;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1;
  color: #F0F4F2;
}}
.accent-bar {{
  width: 56px;
  height: 4px;
  border-radius: 2px;
  background: #76D7BA;
}}
.headline {{
  font-size: 36px;
  font-weight: 500;
  line-height: 1.22;
  letter-spacing: -0.015em;
  color: #F0F4F2;
}}
.right {{
  position: relative;
  width: 432px;
  height: 460px;
}}
.phone {{
  position: absolute;
  border-radius: 26px;
  padding: 6px;
  background: #101216;
  border: 1px solid #363E3A;
  box-shadow: 0 22px 48px rgba(0, 0, 0, 0.52);
}}
.phone img {{
  display: block;
  width: 100%;
  height: auto;
  border-radius: 20px;
}}
.phone-back {{
  width: 228px;
  right: 0;
  top: 48px;
  opacity: 0.9;
}}
.phone-front {{
  width: 248px;
  left: 0;
  top: 10px;
  border-color: #71857C;
}}
</style></head>
<body>
  <div class="frame">
    <div class="left">
      <div class="brand">
        <div class="icon-box">{ICON_SVG_INNER}</div>
        <div class="brand-name">UzRates</div>
      </div>
      <div class="accent-bar"></div>
      <div class="headline">{html.escape(headline)}</div>
    </div>
    <div class="right">
      <div class="phone phone-back"><img src="{banks_rel}" alt="Banks"></div>
      <div class="phone phone-front"><img src="{rates_rel}" alt="Rates"></div>
    </div>
  </div>
</body></html>"""


def build_screenshot_html(title: str, subtitle: str, raw_img: Path) -> str:
    img_uri = raw_img.resolve().as_uri()
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><style>
* {{ margin: 0; padding: 0; box-sizing: border-box; }}
html, body {{
  width: 1080px;
  height: 1920px;
  overflow: hidden;
  background: #181B1A;
  color: #F0F4F2;
  font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
  font-variant-numeric: tabular-nums;
}}
.canvas {{
  width: 1080px;
  height: 1920px;
  padding: 44px 56px 0 56px;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #181B1A;
}}
.header {{
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 24px;
}}
.title {{
  font-size: 72px;
  font-weight: 600;
  color: #F0F4F2;
  line-height: 1.06;
  letter-spacing: -0.025em;
}}
.subtitle {{
  font-size: 28px;
  font-weight: 400;
  color: #B8C5BF;
  line-height: 1.28;
}}
.device-wrap {{
  width: 904px;
  padding: 10px;
  border-radius: 48px 48px 0 0;
  background: #101216;
  border: 1px solid #363E3A;
  border-bottom: none;
  box-shadow: 0 24px 56px rgba(0, 0, 0, 0.48);
  overflow: hidden;
  flex: 1;
}}
.screen {{
  width: 100%;
  height: 100%;
  border-radius: 38px 38px 0 0;
  overflow: hidden;
  background: #181B1A;
}}
.screen img {{
  display: block;
  width: 100%;
  height: auto;
}}
</style></head>
<body>
  <div class="canvas">
    <div class="header">
      <div class="title">{html.escape(title)}</div>
      <div class="subtitle">{html.escape(subtitle)}</div>
    </div>
    <div class="device-wrap">
      <div class="screen">
        <img src="{img_uri}" alt="{html.escape(title)}">
      </div>
    </div>
  </div>
</body></html>"""


def build_preview_html() -> str:
    fg_cards = []
    for lang, label in (("ru", "RU · 1024×500"), ("uz", "UZ · 1024×500"), ("en", "EN · 1024×500")):
        fg_cards.append(
            f'<div class="card"><img class="fg-preview" src="feature-graphic-{lang}-1024x500.png" alt="{label}">'
            f'<div class="cap">feature-graphic-{lang}-1024x500.png · {label}</div></div>'
        )
    sections = []
    labels = {
        "ru": "Русский (RU) · 6 скриншотов · 1080×1920",
        "uz": "O‘zbekcha (lotin, UZ) · 6 skrinshot · 1080×1920",
        "en": "English (EN) · 6 screenshots · 1080×1920",
    }
    for lang in ("ru", "uz", "en"):
        cards = []
        for slug, title, _ in SLIDES[lang]:
            rel = f"screenshots/{lang}/{slug}.png"
            cards.append(
                f'<div class="shot"><img src="{rel}" alt="{html.escape(title)}">'
                f'<div class="cap">{html.escape(slug)}.png</div></div>'
            )
        sections.append(
            f'<section><h2>{html.escape(labels[lang])}</h2>'
            f'<div class="grid">{"".join(cards)}</div></section>'
        )
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><title>UzRates v2.0.0 — Google Play Assets Preview (Refined)</title><style>
* {{ margin: 0; padding: 0; box-sizing: border-box; }}
body {{
  background: #101216;
  color: #F0F4F2;
  font-family: "Segoe UI", system-ui, sans-serif;
  padding: 40px;
  width: 1680px;
}}
header {{
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding-bottom: 20px;
  margin-bottom: 28px;
  border-bottom: 1px solid #363E3A;
}}
h1 {{ font-size: 32px; font-weight: 600; }}
.meta {{ font-size: 16px; color: #9EAEA7; }}
h2 {{ font-size: 20px; font-weight: 500; color: #76D7BA; margin: 28px 0 14px 0; }}
.hero-row {{
  display: grid;
  grid-template-columns: 240px 1fr 1fr 1fr;
  gap: 20px;
  align-items: start;
}}
.card {{
  background: #181B1A;
  border: 1px solid #363E3A;
  border-radius: 14px;
  padding: 14px;
}}
.icon-preview {{ width: 210px; height: 210px; border-radius: 42px; display: block; border: 1px solid #363E3A; }}
.fg-preview {{ width: 100%; height: auto; border-radius: 10px; display: block; border: 1px solid #363E3A; }}
.cap {{ font-size: 13px; color: #9EAEA7; margin-top: 8px; }}
.grid {{
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 16px;
}}
.shot {{
  background: #181B1A;
  border: 1px solid #363E3A;
  border-radius: 12px;
  padding: 10px;
}}
.shot img {{ width: 100%; height: auto; border-radius: 8px; display: block; }}
</style></head>
<body>
  <header>
    <h1>UzRates v2.0.0 — Google Play Store Listing Visual Preview (Refined)</h1>
    <div class="meta">io.github.deusrava.uzrates · Graphite #181B1A / #101216 · Mint #76D7BA</div>
  </header>
  <div class="hero-row">
    <div class="card">
      <img class="icon-preview" src="icon-512.png" alt="App icon 512x512">
      <div class="cap">icon-512.png · 512×512 PNG</div>
    </div>
    {"".join(fg_cards)}
  </div>
  {"".join(sections)}
</body></html>"""


def main() -> int:
    browser = find_browser()
    print(f"Using browser: {browser}")

    # 1. App icon 512x512
    icon_html = SOURCES_DIR / "icon-512.html"
    icon_html.write_text(build_icon_html(), encoding="utf-8")
    icon_png = ASSETS_DIR / "icon-512.png"
    render_html_to_png(browser, icon_html, icon_png, 512, 512)

    # 2. Localized feature graphics 1024x500 (RU, UZ, EN)
    fg_paths = []
    for lang in ("ru", "uz", "en"):
        fg_html = SOURCES_DIR / f"feature-graphic-{lang}.html"
        fg_html.write_text(
            build_feature_graphic_html(
                FEATURE_HEADLINES[lang],
                f"raw/{lang}/01-rates.png",
                f"raw/{lang}/03-banks.png",
            ),
            encoding="utf-8",
        )
        fg_png = ASSETS_DIR / f"feature-graphic-{lang}-1024x500.png"
        render_html_to_png(browser, fg_html, fg_png, 1024, 500)
        fg_paths.append(fg_png)

    # Remove legacy single feature graphic if present
    legacy_fg = ASSETS_DIR / "feature-graphic-1024x500.png"
    if legacy_fg.exists():
        legacy_fg.unlink()

    # 3. 18 localized phone screenshots (6 x 3 languages)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for lang, items in SLIDES.items():
            for slug, title, subtitle in items:
                raw_img = RAW_DIR / lang / f"{slug}.png"
                if not raw_img.is_file():
                    raise FileNotFoundError(f"Missing raw screenshot: {raw_img}")
                slide_html = tmp_dir / f"{lang}-{slug}.html"
                slide_html.write_text(build_screenshot_html(title, subtitle, raw_img), encoding="utf-8")
                out_png = ASSETS_DIR / "screenshots" / lang / f"{slug}.png"
                render_html_to_png(browser, slide_html, out_png, 1080, 1920)

    # 4. Complete visual preview sheet
    preview_html = ASSETS_DIR / "preview.html"
    preview_html.write_text(build_preview_html(), encoding="utf-8")
    preview_png = ASSETS_DIR / "store-listing-preview.png"
    render_html_to_png(browser, preview_html, preview_png, 1680, 2120)

    # 5. Verify all generated PNG assets
    all_checks = [(icon_png, 512, 512, 1024 * 1024)]
    for fg_png in fg_paths:
        all_checks.append((fg_png, 1024, 500, 15 * 1024 * 1024))
    for lang, items in SLIDES.items():
        for slug, *_ in items:
            all_checks.append((ASSETS_DIR / "screenshots" / lang / f"{slug}.png", 1080, 1920, 8 * 1024 * 1024))

    for path, exp_w, exp_h, max_bytes in all_checks:
        w, h, depth, ctype, size = read_png_meta(path)
        assert (w, h) == (exp_w, exp_h), f"{path}: expected {exp_w}x{exp_h}, got {w}x{h}"
        assert size <= max_bytes, f"{path}: size {size} exceeds limit {max_bytes}"
        print(f"OK {path.relative_to(ASSETS_DIR)} | {w}x{h} | {size / 1024:.1f} KB | bit={depth} color={ctype}")

    pw, ph, _, _, psize = read_png_meta(preview_png)
    print(f"OK {preview_png.relative_to(ASSETS_DIR)} | {pw}x{ph} | {psize / 1024:.1f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())

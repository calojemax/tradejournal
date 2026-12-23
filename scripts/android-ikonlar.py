#!/usr/bin/env python3
"""TradeLog Android ikon ve açılış (splash) görsellerini üretir (Aşama 3, Kart 3.1).

Kaynak: icons/icon-512.png (purpose "any") ve icons/icon-maskable-512.png (purpose "maskable").
Çıktı: android/app/src/main/res/ altındaki mipmap-* ve drawable*/splash.png dosyaları.
Çıktılar depoya commit edilir; CI bu betiği ÇALIŞTIRMAZ. İkon değişirse yerelde yeniden çalıştırın:

    python3 scripts/android-ikonlar.py

Gereksinim: Pillow (pip install pillow). Çıktı belirlenimcidir (aynı girdi → aynı PNG).

Uyarlanabilir ikon (Android 8+, minSdk 26 olduğu için her cihazda kullanılan biçim):
  - Arka plan katmanı: @color/ic_launcher_background = #0a0a0f (tema rengi).
  - Ön plan katmanı: maskable ikonun dışındaki siyah zemin şeffaf yapılır; ikon 108 dp tuvalin
    82,5 dp'lik ortasına ölçeklenir. Böylece maskable'ın %80'lik güvenli dairesi (W3C) Android'in
    66 dp'lik güvenli dairesine denk gelir; launcher maskesi (daire, yuvarlatılmış kare…) logoyu kesmez.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android/app/src/main/res'
BG = (0x0a, 0x0a, 0x0f, 255)

# yoğunluk → ölçek (mdpi = 1)
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
SPLASH = {  # Capacitor şablonundaki boyutlar
    'port-mdpi': (320, 480), 'port-hdpi': (480, 800), 'port-xhdpi': (720, 1280),
    'port-xxhdpi': (960, 1600), 'port-xxxhdpi': (1280, 1920),
    'land-mdpi': (480, 320), 'land-hdpi': (800, 480), 'land-xhdpi': (1280, 720),
    'land-xxhdpi': (1600, 960), 'land-xxxhdpi': (1920, 1280),
}


def outer_black_to_transparent(img, tol=24):
    """Görselin kenarına bağlı (neredeyse) siyah zemini şeffaf yapar; logodaki koyu alanlara dokunmaz."""
    img = img.convert('RGBA')
    w, h = img.size
    sentinel = (255, 0, 255, 0)
    for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if img.getpixel(xy)[:3] != sentinel[:3]:
            ImageDraw.floodfill(img, xy, sentinel, thresh=tol)
    px = img.load()
    for y in range(h):
        for x in range(w):
            if px[x, y] == sentinel:
                px[x, y] = (0, 0, 0, 0)
    return img


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    print(path.relative_to(ROOT), img.size)


def main():
    icon = outer_black_to_transparent(Image.open(ROOT / 'icons/icon-512.png'))
    mask = outer_black_to_transparent(Image.open(ROOT / 'icons/icon-maskable-512.png'))

    for d, s in DENSITIES.items():
        # Ön plan: 108 dp tuval, maskable 82,5 dp
        canvas = round(108 * s)
        fg = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
        inner = round(canvas * 82.5 / 108)
        m = mask.resize((inner, inner), Image.LANCZOS)
        fg.alpha_composite(m, ((canvas - inner) // 2, (canvas - inner) // 2))
        save(fg, RES / f'mipmap-{d}/ic_launcher_foreground.png')

        # Eski tip (uyarlanabilir ikonu desteklemeyen launcher'lar için yedek): 48 dp
        size = round(48 * s)
        save(icon.resize((size, size), Image.LANCZOS), RES / f'mipmap-{d}/ic_launcher.png')

        # Yuvarlak yedek: tema zemini + maskable, daire maske
        rnd = Image.new('RGBA', (size, size), BG)
        rnd.alpha_composite(mask.resize((size, size), Image.LANCZOS))
        circle = Image.new('L', (size * 4, size * 4), 0)
        ImageDraw.Draw(circle).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
        rnd.putalpha(circle.resize((size, size), Image.LANCZOS))
        save(rnd, RES / f'mipmap-{d}/ic_launcher_round.png')

    # Açılış görselleri: #0a0a0f zemin, ortada logo (kısa kenarın %40'ı)
    def splash(w, h):
        img = Image.new('RGBA', (w, h), BG)
        side = round(min(w, h) * 0.4)
        img.alpha_composite(icon.resize((side, side), Image.LANCZOS), ((w - side) // 2, (h - side) // 2))
        return img.convert('RGB')

    for q, (w, h) in SPLASH.items():
        save(splash(w, h), RES / f'drawable-{q}/splash.png')
    save(splash(480, 320), RES / 'drawable/splash.png')


if __name__ == '__main__':
    main()

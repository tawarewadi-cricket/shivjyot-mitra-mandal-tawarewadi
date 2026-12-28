"""Regenerate the app icons with Pillow. The generated PNGs are included in public/."""
from pathlib import Path
from PIL import Image, ImageDraw

target = Path(__file__).resolve().parent.parent / 'public' / 'icons'
target.mkdir(parents=True, exist_ok=True)
for size in (180, 192, 512):
    scale = 4
    image = Image.new('RGB', (size * scale, size * scale), '#132b42')
    draw = ImageDraw.Draw(image)
    unit = size * scale / 100
    def point(x, y):
        return (round(x * unit), round(y * unit))
    shield = [point(x, y) for x, y in [(50, 19), (74, 28), (74, 48), (70, 61), (62, 70), (50, 79), (38, 70), (30, 61), (26, 48), (26, 28), (50, 19)]]
    draw.line(shield, fill='#f0b64e', width=round(2.5 * unit), joint='curve')
    for y, right in [(37, 62), (44, 62), (51, 57), (58, 52)]:
        draw.line([point(38, y), point(right, y)], fill='#f0b64e', width=round(2.5 * unit))
    image.resize((size, size), Image.Resampling.LANCZOS).save(target / f'shivjyot-{size}.png', optimize=True)

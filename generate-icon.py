#!/usr/bin/env python3
"""Generate a Winamp-style app icon (.icns) for macOS"""
import subprocess, os, struct, zlib

SIZES = [16, 32, 64, 128, 256, 512, 1024]
ICONSET_DIR = os.path.join(os.path.dirname(__file__), 'assets', 'icon.iconset')
ICNS_PATH = os.path.join(os.path.dirname(__file__), 'assets', 'icon.icns')
PNG_PATH = os.path.join(os.path.dirname(__file__), 'assets', 'icon.png')

os.makedirs(ICONSET_DIR, exist_ok=True)

def create_png(width, height, pixels):
    """Create a PNG file from raw RGBA pixel data."""
    def chunk(chunk_type, data):
        c = chunk_type + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xffffffff)

    raw = b''
    for y in range(height):
        raw += b'\x00'  # filter: none
        for x in range(width):
            idx = (y * width + x) * 4
            raw += bytes(pixels[idx:idx+4])

    signature = b'\x89PNG\r\n\x1a\n'
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    return signature + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')

def lerp(a, b, t):
    return int(a + (b - a) * t)

def draw_icon(size):
    pixels = [0] * (size * size * 4)

    def set_pixel(x, y, r, g, b, a=255):
        if 0 <= x < size and 0 <= y < size:
            idx = (y * size + x) * 4
            # Alpha blend
            old_a = pixels[idx + 3]
            if old_a == 0:
                pixels[idx] = r
                pixels[idx+1] = g
                pixels[idx+2] = b
                pixels[idx+3] = a
            else:
                fa = a / 255.0
                pixels[idx] = min(255, int(pixels[idx] * (1-fa) + r * fa))
                pixels[idx+1] = min(255, int(pixels[idx+1] * (1-fa) + g * fa))
                pixels[idx+2] = min(255, int(pixels[idx+2] * (1-fa) + b * fa))
                pixels[idx+3] = min(255, old_a + a)

    def fill_rect(x1, y1, x2, y2, r, g, b, a=255):
        for y in range(int(y1), int(y2)):
            for x in range(int(x1), int(x2)):
                set_pixel(x, y, r, g, b, a)

    def fill_circle(cx, cy, radius, r, g, b, a=255):
        for y in range(int(cy - radius - 1), int(cy + radius + 2)):
            for x in range(int(cx - radius - 1), int(cx + radius + 2)):
                dx = x - cx
                dy = y - cy
                dist = (dx*dx + dy*dy) ** 0.5
                if dist <= radius:
                    aa = a
                    if dist > radius - 1:
                        aa = int(a * (radius - dist))
                    set_pixel(x, y, r, g, b, max(0, aa))

    s = size
    margin = s * 0.08

    # Background: rounded dark rectangle (Winamp dark metallic)
    corner_r = s * 0.15
    for y in range(s):
        for x in range(s):
            # Check if inside rounded rect
            inside = False
            mx, my = margin, margin
            mw, mh = s - 2*margin, s - 2*margin

            if mx + corner_r <= x <= mx + mw - corner_r and my <= y <= my + mh:
                inside = True
            elif mx <= x <= mx + mw and my + corner_r <= y <= my + mh - corner_r:
                inside = True
            else:
                # Check corners
                corners = [
                    (mx + corner_r, my + corner_r),
                    (mx + mw - corner_r, my + corner_r),
                    (mx + corner_r, my + mh - corner_r),
                    (mx + mw - corner_r, my + mh - corner_r),
                ]
                for cx, cy in corners:
                    if ((x - cx)**2 + (y - cy)**2) <= corner_r**2:
                        inside = True
                        break

            if inside:
                # Gradient: dark metallic
                t = (y - my) / max(mh, 1)
                r_c = lerp(60, 25, t)
                g_c = lerp(60, 25, t)
                b_c = lerp(65, 30, t)

                # Subtle border highlight
                dist_from_edge = min(x - mx, mx + mw - x, y - my, my + mh - y)
                if dist_from_edge < 2:
                    r_c = min(255, r_c + 40)
                    g_c = min(255, g_c + 40)
                    b_c = min(255, b_c + 40)

                set_pixel(x, y, r_c, g_c, b_c, 255)

    # Lightning bolt (Winamp's iconic symbol)
    cx = s * 0.5
    cy = s * 0.5
    bolt_w = s * 0.35
    bolt_h = s * 0.55

    # Define bolt shape as polygon points (classic lightning bolt)
    bolt_points = [
        (cx - bolt_w*0.1, cy - bolt_h*0.5),   # top
        (cx + bolt_w*0.4, cy - bolt_h*0.5),    # top right
        (cx + bolt_w*0.05, cy - bolt_h*0.05),  # middle right  
        (cx + bolt_w*0.35, cy - bolt_h*0.05),  # middle far right
        (cx - bolt_w*0.15, cy + bolt_h*0.5),   # bottom
        (cx - bolt_w*0.35, cy + bolt_h*0.5),   # bottom left
        (cx + bolt_w*0.0, cy + bolt_h*0.05),   # middle left
        (cx - bolt_w*0.3, cy + bolt_h*0.05),   # middle far left
    ]

    # Fill the lightning bolt
    def point_in_polygon(px, py, polygon):
        n = len(polygon)
        inside = False
        j = n - 1
        for i in range(n):
            xi, yi = polygon[i]
            xj, yj = polygon[j]
            if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi) + xi):
                inside = not inside
            j = i
        return inside

    for y in range(s):
        for x in range(s):
            if point_in_polygon(x, y, bolt_points):
                # Yellow-orange gradient like Winamp
                t = (y - (cy - bolt_h*0.5)) / (bolt_h)
                r_c = lerp(255, 255, t)
                g_c = lerp(220, 140, t)
                b_c = lerp(0, 0, t)
                set_pixel(x, y, r_c, g_c, b_c, 255)

    # Small green "play" triangle indicator at bottom
    tri_cx = s * 0.5
    tri_cy = s * 0.82
    tri_r = s * 0.06
    for y in range(int(tri_cy - tri_r), int(tri_cy + tri_r + 1)):
        for x in range(int(tri_cx - tri_r), int(tri_cx + tri_r + 1)):
            # Simple right-pointing triangle
            rel_x = (x - (tri_cx - tri_r)) / (2 * tri_r)
            rel_y = abs(y - tri_cy) / tri_r
            if rel_x > 0 and rel_y < rel_x and rel_x < 1:
                set_pixel(x, y, 0, 220, 0, 255)

    return create_png(size, size, pixels)

# Generate all icon sizes
for size in SIZES:
    png_data = draw_icon(size)

    if size == 1024:
        # Save as icon_512x512@2x.png
        path = os.path.join(ICONSET_DIR, 'icon_512x512@2x.png')
        with open(path, 'wb') as f:
            f.write(png_data)
    else:
        path = os.path.join(ICONSET_DIR, f'icon_{size}x{size}.png')
        with open(path, 'wb') as f:
            f.write(png_data)

        # Also save @2x version for the size below
        half = size // 2
        if half in [16, 32, 64, 128, 256]:
            path2x = os.path.join(ICONSET_DIR, f'icon_{half}x{half}@2x.png')
            with open(path2x, 'wb') as f:
                f.write(png_data)

# Save a standalone PNG for use as window icon
png_256 = draw_icon(256)
with open(PNG_PATH, 'wb') as f:
    f.write(png_256)

# Convert to .icns using macOS iconutil
result = subprocess.run(['iconutil', '-c', 'icns', ICONSET_DIR, '-o', ICNS_PATH],
                       capture_output=True, text=True)
if result.returncode == 0:
    print(f'✓ Created {ICNS_PATH}')
    print(f'✓ Created {PNG_PATH}')
else:
    print(f'iconutil error: {result.stderr}')
    # Fallback: just use the PNG
    print(f'✓ Created {PNG_PATH} (icns conversion failed, PNG will be used)')

# Cleanup iconset folder
import shutil
shutil.rmtree(ICONSET_DIR, ignore_errors=True)

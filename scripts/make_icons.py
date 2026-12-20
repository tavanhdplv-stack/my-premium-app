import math
from PIL import Image, ImageDraw, ImageFilter

def create_modern_icon(size=1024):
    # Create base RGBA image
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 1. Background Rounded Squircle with Gradient
    # Create a gradient image
    grad = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    grad_draw = ImageDraw.Draw(grad)

    c_top_left = (15, 118, 110)    # Deep Teal (#0f766e)
    c_mid = (13, 148, 136)         # Vibrant Teal (#0d9488)
    c_bottom_right = (5, 46, 38)   # Luxury Deep Forest/Emerald (#052e26)

    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size)
            if t < 0.5:
                sub_t = t * 2
                r = int(c_top_left[0] * (1 - sub_t) + c_mid[0] * sub_t)
                g = int(c_top_left[1] * (1 - sub_t) + c_mid[1] * sub_t)
                b = int(c_top_left[2] * (1 - sub_t) + c_mid[2] * sub_t)
            else:
                sub_t = (t - 0.5) * 2
                r = int(c_mid[0] * (1 - sub_t) + c_bottom_right[0] * sub_t)
                g = int(c_mid[1] * (1 - sub_t) + c_bottom_right[1] * sub_t)
                b = int(c_mid[2] * (1 - sub_t) + c_bottom_right[2] * sub_t)
            grad.putpixel((x, y), (r, g, b, 255))

    # Mask with rounded rectangle
    mask = Image.new('L', (size, size), 0)
    mask_draw = ImageDraw.Draw(mask)
    corner_radius = int(size * 0.22) # Apple-style smooth corner
    mask_draw.rounded_rectangle([0, 0, size - 1, size - 1], radius=corner_radius, fill=255)

    # Apply mask to gradient
    bg = Image.composite(grad, Image.new('RGBA', (size, size), (0, 0, 0, 0)), mask)

    # 2. Add Ambient Radial Glow at top-left
    glow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    cx, cy = int(size * 0.25), int(size * 0.2)
    max_r = int(size * 0.6)
    for r_i in range(max_r, 0, -4):
        alpha = int(45 * (1 - (r_i / max_r) ** 1.5))
        glow_draw.ellipse([cx - r_i, cy - r_i, cx + r_i, cy + r_i], fill=(45, 212, 191, alpha))
    bg = Image.alpha_composite(bg, Image.composite(glow, Image.new('RGBA', (size, size), (0, 0, 0, 0)), mask))

    # 3. Add inner border highlight (Luxury glass rim)
    border_overlay = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    border_draw = ImageDraw.Draw(border_overlay)
    border_draw.rounded_rectangle([3, 3, size - 4, size - 4], radius=corner_radius - 2, outline=(255, 255, 255, 60), width=4)
    bg = Image.alpha_composite(bg, border_overlay)

    # 4. Shopping Bag / Gift Emblem (Clean Modern Vector in Pillow)
    overlay = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    o_draw = ImageDraw.Draw(overlay)

    # Bag dimensions (centered)
    bag_w = int(size * 0.52)
    bag_h = int(size * 0.44)
    bag_left = (size - bag_w) // 2
    bag_top = int(size * 0.40)
    bag_right = bag_left + bag_w
    bag_bottom = bag_top + bag_h

    # Shadow layer under bag
    shadow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow)
    s_draw.rounded_rectangle(
        [bag_left - 6, bag_top + 16, bag_right + 6, bag_bottom + 22],
        radius=int(size * 0.08),
        fill=(0, 20, 20, 110)
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=20))
    bg = Image.alpha_composite(bg, shadow)

    # Bag Handle (Smooth thick curve arch)
    handle_w = int(bag_w * 0.48)
    handle_h = int(size * 0.22)
    h_left = (size - handle_w) // 2
    h_top = bag_top - int(handle_h * 0.72)
    h_right = h_left + handle_w
    h_bottom = bag_top + int(handle_h * 0.35)

    # Draw handle shadow
    h_shadow = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    hs_draw = ImageDraw.Draw(h_shadow)
    hs_draw.arc([h_left, h_top + 8, h_right, h_bottom + 8], start=180, end=0, fill=(0, 20, 20, 90), width=int(size * 0.038))
    h_shadow = h_shadow.filter(ImageFilter.GaussianBlur(radius=10))
    bg = Image.alpha_composite(bg, h_shadow)

    # Draw handle golden gradient
    handle_layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    hl_draw = ImageDraw.Draw(handle_layer)
    hl_draw.arc([h_left, h_top, h_right, h_bottom], start=180, end=0, fill=(251, 191, 36, 255), width=int(size * 0.038))
    # Handle inner highlight
    hl_draw.arc([h_left + 3, h_top + 2, h_right - 3, h_bottom], start=180, end=0, fill=(254, 243, 199, 180), width=int(size * 0.012))
    bg = Image.alpha_composite(bg, handle_layer)

    # Bag Body (Crisp pure white with subtle mint-teal gradient & rounded corners)
    bag_layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    b_draw = ImageDraw.Draw(bag_layer)
    bag_radius = int(size * 0.075)

    # Draw bag body polygon/rounded rectangle
    b_draw.rounded_rectangle([bag_left, bag_top, bag_right, bag_bottom], radius=bag_radius, fill=(255, 255, 255, 255))
    
    # Soft gradient overlay on bag bottom (very clean Apple-like shading)
    for row in range(bag_top + int(bag_h * 0.5), bag_bottom):
        frac = (row - (bag_top + bag_h * 0.5)) / (bag_h * 0.5)
        alpha = int(35 * frac)
        b_draw.line([(bag_left + bag_radius, row), (bag_right - bag_radius, row)], fill=(13, 148, 136, alpha), width=1)

    # Fold lines / luxury bag crease
    crease_y = bag_top + int(bag_h * 0.22)
    b_draw.line([(bag_left + 18, crease_y), (bag_right - 18, crease_y)], fill=(204, 251, 241, 150), width=3)

    # 5. Center Emblem: Radiant Diamond Star / VIP PreOrder Sparkle
    emblem_cx = size // 2
    emblem_cy = bag_top + int(bag_h * 0.55)
    star_r_outer = int(size * 0.10)
    star_r_inner = int(size * 0.03)

    # Center circle badge
    badge_r = int(size * 0.11)
    b_draw.ellipse(
        [emblem_cx - badge_r, emblem_cy - badge_r, emblem_cx + badge_r, emblem_cy + badge_r],
        fill=(240, 253, 250, 255),
        outline=(204, 251, 241, 255),
        width=3
    )

    # Draw 4-point gold star
    points = []
    for i in range(8):
        angle = i * (math.pi / 4)
        r_curr = star_r_outer if i % 2 == 0 else star_r_inner
        px = emblem_cx + r_curr * math.sin(angle)
        py = emblem_cy - r_curr * math.cos(angle)
        points.append((px, py))
    
    b_draw.polygon(points, fill=(245, 158, 11, 255)) # Warm Gold

    # Center small diamond
    inner_diamond = [
        (emblem_cx, emblem_cy - star_r_inner * 0.8),
        (emblem_cx + star_r_inner * 0.8, emblem_cy),
        (emblem_cx, emblem_cy + star_r_inner * 0.8),
        (emblem_cx - star_r_inner * 0.8, emblem_cy),
    ]
    b_draw.polygon(inner_diamond, fill=(254, 243, 199, 255))

    # 6. Sparkle Accent (Top Right of Bag)
    sp_cx = bag_right - int(size * 0.04)
    sp_cy = bag_top - int(size * 0.05)
    sp_outer = int(size * 0.05)
    sp_inner = int(size * 0.015)
    sp_points = []
    for i in range(8):
        angle = i * (math.pi / 4)
        r_curr = sp_outer if i % 2 == 0 else sp_inner
        px = sp_cx + r_curr * math.sin(angle)
        py = sp_cy - r_curr * math.cos(angle)
        sp_points.append((px, py))
    b_draw.polygon(sp_points, fill=(251, 191, 36, 255))

    # Small white sparkle next to it
    sp2_cx = sp_cx + int(size * 0.05)
    sp2_cy = sp_cy + int(size * 0.04)
    sp2_outer = int(size * 0.022)
    sp2_inner = int(size * 0.007)
    sp2_points = []
    for i in range(8):
        angle = i * (math.pi / 4)
        r_curr = sp2_outer if i % 2 == 0 else sp2_inner
        px = sp2_cx + r_curr * math.sin(angle)
        py = sp2_cy - r_curr * math.cos(angle)
        sp2_points.append((px, py))
    b_draw.polygon(sp2_points, fill=(255, 255, 255, 240))

    # Combine bag with background
    final_img = Image.alpha_composite(bg, bag_layer)
    return final_img

if __name__ == '__main__':
    print("Generating ultra-modern 1024x1024 master icon...")
    master = create_modern_icon(1024)

    # 1. icon-512.png
    print("Exporting icon-512.png...")
    icon_512 = master.resize((512, 512), Image.Resampling.LANCZOS)
    icon_512.save('public/icon-512.png', 'PNG', optimize=True)
    icon_512.save('public/icon.png', 'PNG', optimize=True)
    icon_512.save('public/logo.png', 'PNG', optimize=True)
    icon_512.save('app/icon.png', 'PNG', optimize=True)

    # 2. icon-192.png
    print("Exporting icon-192.png...")
    icon_192 = master.resize((192, 192), Image.Resampling.LANCZOS)
    icon_192.save('public/icon-192.png', 'PNG', optimize=True)

    # 3. apple-icon.png (180x180)
    print("Exporting apple-icon.png...")
    apple_icon = master.resize((180, 180), Image.Resampling.LANCZOS)
    apple_icon.save('public/apple-icon.png', 'PNG', optimize=True)
    apple_icon.save('app/apple-icon.png', 'PNG', optimize=True)

    # 4. favicon.ico (multi-size: 16, 32, 48, 64, 128)
    print("Exporting favicon.ico...")
    fav_16 = master.resize((16, 16), Image.Resampling.LANCZOS)
    fav_32 = master.resize((32, 32), Image.Resampling.LANCZOS)
    fav_48 = master.resize((48, 48), Image.Resampling.LANCZOS)
    fav_64 = master.resize((64, 64), Image.Resampling.LANCZOS)
    fav_128 = master.resize((128, 128), Image.Resampling.LANCZOS)
    fav_32.save('public/favicon.ico', format='ICO', sizes=[(16,16), (32,32), (48,48), (64,64), (128,128)])
    fav_32.save('app/favicon.ico', format='ICO', sizes=[(16,16), (32,32), (48,48), (64,64), (128,128)])

    # Also update shop-icon.png
    icon_512.save('public/shop-icon.png', 'PNG', optimize=True)

    print("ALL MODERN ICONS GENERATED SUCCESSFULLY!")

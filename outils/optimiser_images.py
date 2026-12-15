"""Optimise les images pour le web (appelé par build.js) : les originaux ne sont jamais modifiés.

Usage : python outils/optimiser_images.py <source> <destination> <taille_max_px> <webp|jpeg> [qualité]
Entrée standard : JSON {"nom original": "nom de base sans extension", ...}
Sortie : JSON {"nom original": "fichier optimisé", ...}
"""
import json
import sys
from pathlib import Path

from PIL import Image

src, dst, max_px, fmt = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
quality = int(sys.argv[5]) if len(sys.argv) > 5 else (82 if fmt == 'webp' else 80)
names = json.loads(sys.stdin.read())
dst.mkdir(parents=True, exist_ok=True)

result = {}
for orig, base in names.items():
    im = Image.open(src / orig)
    im.thumbnail((max_px, max_px), Image.LANCZOS)   # réduit seulement si plus grand
    if fmt == 'webp':
        target = dst / (base + '.webp')
        im.save(target, 'WEBP', quality=quality, method=6)   # garde la transparence des icônes
    else:
        target = dst / (base + '.jpg')
        im.convert('RGB').save(target, 'JPEG', quality=quality, optimize=True, progressive=True)
    result[orig] = target.name
print(json.dumps(result))

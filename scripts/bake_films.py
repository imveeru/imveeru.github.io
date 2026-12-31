# /// script
# requires-python = "==3.13.*"
# dependencies = [
#   "numpy==2.5.5", "scipy==1.18.1", "colour-science==0.4.7",
#   "scikit-image==0.26.0", "matplotlib==3.11.2", "opt-einsum==3.4.0",
#   "numba==0.68.1", "OpenImageIO==3.1.20.0", "pyfftw==0.15.1",
#   "rawpy==0.26.1", "exiv2==0.18.1", "lensfunpy==1.18.0"
# ]
# ///
"""Build the Iris Lab 3D film tables and cross-check independent RGB samples.

git clone https://github.com/andreavolpato/spektrafilm /tmp/spektrafilm
git -C /tmp/spektrafilm checkout 3bb2c2d2801ff68b92019cf1dbcbb133d60832bc
uv run --script scripts/bake_films.py /tmp/spektrafilm

Only the resulting film color transforms and notices ship to browsers.
The external spektrafilm Python software remains under its own GPLv3 license.
Derived color data is CC BY-SA 4.0, credited in films/CHANGELOG.txt.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys

SOURCE_REV = '3bb2c2d2801ff68b92019cf1dbcbb133d60832bc'
SIZE = 33
# The order also determines the filmstrip order. ISO for push variants
# describes the exposure index applied to the 800-speed negative.
FILMS = (
    ('kodak_portra_400', 'Portra 400', 400),
    ('kodak_gold_200', 'Gold 200', 200),
    ('fujifilm_pro_400h', 'Pro 400H', 400),
    ('kodak_ektar_100', 'Ektar 100', 100),
    ('kodak_vision3_500t', 'Vision3 500T', 500),
    ('fujifilm_provia_100f', 'Provia 100F', 100),
    ('fujifilm_velvia_100', 'Velvia 100', 100),
    ('kodak_kodachrome_64', 'Kodachrome 64', 64),
    ('kodak_ektachrome_100', 'Ektachrome 100', 100),
    ('kodak_portra_160', 'Portra 160', 160),
    ('kodak_portra_800', 'Portra 800', 800),
    ('kodak_ultramax_400', 'UltraMax 400', 400),
    ('fujifilm_c200', 'C200', 200),
    ('fujifilm_xtra_400', 'X-Tra 400', 400),
    ('kodak_vision3_50d', 'Vision3 50D', 50),
    ('kodak_vision3_250d', 'Vision3 250D', 250),
    ('kodak_vision3_200t', 'Vision3 200T', 200),
    ('kodak_verita_200d', 'Verita 200D', 200),
    ('kodak_portra_800_push1', 'Portra 800 +1', 1600),
    ('kodak_portra_800_push2', 'Portra 800 +2', 3200),
)


def metadata(source):
    profiles = source / 'src/spektrafilm/data/profiles'
    for stock, name, iso in FILMS:
        info = json.loads((profiles / f'{stock}.json').read_text())['info']
        assert info['stage'] == 'filming' and info['stock'] == stock
        kind = ('reversal' if info['type'] == 'positive' else
                'cinema' if info['use'] == 'cine' else 'negative')
        paper = info['target_print']
        assert (not paper) == (kind == 'reversal')
        yield dict(name=name, id=stock, paper=paper or '', iso=iso, type=kind,
                   fullName=info['name'], antihalation=info['antihalation'])


def bake(source, output):
    output.mkdir(parents=True, exist_ok=True)
    stocks = list(metadata(source))
    shutil.copyfile(source / 'SPEKTRAFILM_LICENSE.txt', output / 'SPEKTRAFILM_LICENSE.txt')
    (output / 'stocks.json').write_text(json.dumps(stocks, indent=2) + '\n')
    (output / 'CHANGELOG.txt').write_text(f"""Derived from spektrafilm by Andrea Volpato
https://github.com/andreavolpato/spektrafilm
Licensed CC BY-SA 4.0
Modified by Iris Lab. The accompanying SPEKTRAFILM_LICENSE.txt is unchanged.
Source revision {SOURCE_REV}

Iris Lab generated stocks.bin and stocks.json from the {len(stocks)} film profiles.
Unmodified source profiles were simulated in spektrafilm LUT mode, using
Hanatos 2025, stock-specific couplers, a neutral print on the profile's target
material for negatives, and direct scans for reversal films. The model decodes
sRGB and returns sRGB. Each transform samples a {SIZE} x {SIZE} x {SIZE} RGB lattice
from 0 through 1, red varying fastest, and packs the output in little-endian
RGBA16F order with opaque alpha. The binary follows the stocks.json order.
The lookup tables model pointwise color response. Spatial and random effects
are excluded during baking. Iris Lab renders them separately at runtime.
""")
    sys.path.insert(0, str(source / 'src'))
    os.environ['OPENBLAS_NUM_THREADS'] = '1'
    os.environ.setdefault('NUMBA_NUM_THREADS', '2')
    import numpy as np
    from scipy.ndimage import map_coordinates
    from spektrafilm.runtime.api import init_params, simulate

    steps = np.linspace(0, 1, SIZE)
    b, g, r = np.meshgrid(steps, steps, steps, indexing='ij')
    rgb = np.stack((r, g, b), axis=-1).reshape(-1, 3)
    probe = np.random.default_rng(62).random((SIZE ** 2, 3))
    image = np.vstack((rgb, probe)).reshape(-1, SIZE ** 2, 3)
    tables = []
    for item in stocks:
        # init_params requires a print id even for the direct-scan path.
        params = init_params(item['id'], item['paper'] or 'kodak_portra_endura')
        params.debug.lut_mode = True
        params.io.scan_film = item['type'] == 'reversal'
        params.io.input_color_space = params.io.output_color_space = 'sRGB'
        params.io.input_cctf_decoding = params.io.output_cctf_encoding = True
        params.settings.rgb_to_raw_method = 'hanatos2025'
        result = simulate(image.copy(), params).reshape(-1, 3)
        assert np.all(np.isfinite(result))
        table = np.ones((len(rgb), 4), dtype='<f2')
        table[:, :3] = result[:len(rgb)]
        assert np.all(np.isfinite(table)) and np.all(table[-1, :3] > table[0, :3])
        assert all(not np.array_equal(table, old) for old in tables)
        tables.append(table)

        # Simulate the WebGL trilinear sampler on off-grid colors and compare
        # with full reference pipeline results computed at those exact colors.
        grid = table.reshape(SIZE, SIZE, SIZE, 4).astype('float32')
        coords = probe[:, ::-1].T * (SIZE - 1)
        sampled = np.column_stack([
            map_coordinates(grid[:, :, :, c], coords, order=1) for c in range(3)
        ])
        error = np.abs(sampled - result[len(rgb):]) * 255
        print(f"{item['id']:28s} mean channel error {error.mean():.3f}/255, "
              f"99th percentile {np.percentile(error, 99):.3f}/255", flush=True)
        assert error.mean() < 1.0 and np.percentile(error, 99) < 5.0
    (output / 'stocks.bin').write_bytes(b''.join(t.tobytes() for t in tables))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('spektrafilm', type=Path)
    parser.add_argument('--output', type=Path,
                        default=Path(__file__).resolve().parents[1] / 'public/films')
    args = parser.parse_args()
    bake(args.spektrafilm.resolve(), args.output.resolve())

"""Makes data/campus.json (outlines in metres, for js/ui/campus.js) from an OpenStreetMap Overpass export.
Usage: python tools/campus_map.py osm.json
The export: buildings, entrances, highways, water and waterways in 51.4435,5.4790,51.4525,5.5010 with `out tags geom`."""
import json, sys
LAT0, LON0, KY, KX = 51.4507, 5.4822, 111250, 69350          # top left corner; metres per degree here
W, H = 1130, 620
xy = lambda p: [round((p['lon'] - LON0) * KX), round((LAT0 - p['lat']) * KY)]
els = json.load(open(sys.argv[1], encoding='utf-8'))['elements']

def line(g):
    out = []
    for p in map(xy, g):
        if not out or abs(p[0] - out[-1][0]) + abs(p[1] - out[-1][1]) > 1: out.append(p)
    return out
near = lambda g: any(-40 < x < W + 40 and -40 < y < H + 40 for x, y in g)

doors = {(p['lat'], p['lon']) for p in els if p['type'] == 'node' and p.get('tags', {}).get('entrance') in ('main', 'yes')}
buildings, paths, water, river = [], [], [], []
for e in els:
    t = e.get('tags', {})
    for g in [e.get('geometry', [])]:  # ways only: this export has no outlines for relations
        pts = line(g)
        if len(pts) < 2 or not near(pts): continue
        if t.get('building'):
            b = {'p': pts}
            if 'name' in t: b['n'] = t['name']
            d = [xy(p) for p in g[:-1] if (p['lat'], p['lon']) in doors]
            if d: b['d'] = d
            buildings.append(b)
        elif t.get('natural') == 'water': water.append(pts)
        elif t.get('waterway') in ('river', 'stream', 'canal'): river.append(pts)
        elif t.get('highway') in ('footway', 'cycleway', 'pedestrian', 'path', 'service', 'residential', 'unclassified', 'tertiary', 'living_street') and not t.get('tunnel') and not t.get('indoor'):
            paths.append(pts)
# Not in OpenStreetMap: placed by hand from the TU/e campus map of 2023, so only roughly right.
buildings.append({'n': 'Traverse', 'approx': 1, 'p': [xy({'lat': a, 'lon': o}) for a, o in
    ((51.44932, 5.48958), (51.44935, 5.49062), (51.44917, 5.49064), (51.44914, 5.48960), (51.44932, 5.48958))]})
out = {'origin': [LAT0, LON0, KY, KX], 'size': [W, H], 'buildings': buildings, 'paths': paths, 'water': water, 'river': river}
json.dump(out, open('data/campus.json', 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
print({k: len(v) for k, v in out.items()}, [(b['n'], len(b['d'])) for b in buildings if 'd' in b and 'n' in b])

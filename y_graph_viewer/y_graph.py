"""Describe the literal Y graph in SageMath and export it for Three.js.

Run from this folder:
    sage -python y_graph.py
    python3 serve.py

Optional Sage-native drawing:
    sage -python y_graph.py --show

No configuration-space discretization is constructed here. An edge is an
entire interval, and a particle's t coordinate can be anywhere in [0, 1].
Sage installation: https://doc.sagemath.org/html/en/installation/
"""

import argparse
import json
from math import sqrt
from pathlib import Path


def build_model():
    try:
        from sage.all import Graph
        from sage.env import SAGE_VERSION
    except ModuleNotFoundError as exc:
        raise SystemExit('Run this exporter with SageMath: sage -python y_graph.py') from exc

    # The central vertex is o. Each remaining vertex is a leaf.
    graph = Graph([('o', 'a'), ('o', 'b'), ('o', 'c')], format='list_of_edges')
    positions = {'o': (0, 0), 'a': (-sqrt(3) / 2, 0.5),
                 'b': (sqrt(3) / 2, 0.5), 'c': (0, -1)}
    graph.set_pos(positions)
    assert graph.order() == 4 and graph.size() == 3
    assert graph.is_tree() and sorted(graph.degree()) == [1, 1, 1, 3]

    model = {
        'name': 'Y graph',
        'description': 'The continuous three-arm star K_1,3 with two labeled point particles.',
        'provenance': f'Exported and checked by y_graph.py using SageMath {SAGE_VERSION}',
        'vertices': [{'id': vertex, 'label': vertex, 'position': [*positions[vertex], 0]}
                     for vertex in ['o', 'a', 'b', 'c']],
        'edges': [{'id': f'e{index}', 'source': 'o', 'target': leaf, 'label': f'Arm {leaf}'}
                  for index, leaf in enumerate(['a', 'b', 'c'], 1)
                  if graph.has_edge('o', leaf)],
        'particles': [
            {'id': 'A', 'color': '#d85536', 'edge': 'e1', 't': 0.82},
            {'id': 'B', 'color': '#346fbd', 'edge': 'e2', 't': 0.82},
        ],
    }
    return graph, model


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path(__file__).with_name('graph.json'))
    parser.add_argument('--show', action='store_true', help='Also open a Sage-native 3D picture')
    args = parser.parse_args()
    graph, model = build_model()
    args.output.write_text(json.dumps(model, indent=2) + '\n')
    print(f'Checked in Sage: {graph.order()} vertices, {graph.size()} edges, connected tree.')
    print(f'Exported to {args.output}')
    if args.show:
        from sage.all import line3d, point3d, text3d
        coords = {v['id']: v['position'] for v in model['vertices']}
        picture = sum(line3d([coords[e['source']], coords[e['target']]], color='#526c63', thickness=5)
                      for e in model['edges'])
        for particle in model['particles']:
            edge = next(e for e in model['edges'] if e['id'] == particle['edge'])
            position = [particle['t'] * x for x in coords[edge['target']]]
            picture += point3d(position, color=particle['color'], size=35)
            picture += text3d(particle['id'], [position[0], position[1] + 0.1, 0], color=particle['color'])
        picture.show(viewer='threejs', frame=False, aspect_ratio=1)


if __name__ == '__main__':
    main()

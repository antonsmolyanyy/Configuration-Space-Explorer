"""Exercise the same Abrams routes the browser uses."""
from collections import Counter
from io import BytesIO
from itertools import combinations
import json
import unittest

from serve import Handler


class InMemoryHandler(Handler):
    """Run the real request handler with the HTTP transport kept in memory."""

    def __init__(self, path, body):
        self.path = path
        self.headers = {'Content-Length': str(len(body))}
        self.rfile = BytesIO(body)
        self.wfile = BytesIO()

    def send_response(self, code, message=None):
        self.status = code

    def send_header(self, keyword, value):
        pass

    def end_headers(self):
        pass


class ModelEndpointTests(unittest.TestCase):
    def post(self, route, vertices, edges, n=2):
        body = json.dumps({'vertices': list(vertices), 'edges': edges, 'n': n}).encode()
        handler = InMemoryHandler('/api/abrams/' + route, body)
        handler.do_POST()
        return handler.status, json.loads(handler.wfile.getvalue())

    def check_model(self, vertices, edges, expected, n=2):
        status, counts = self.post('count', vertices, edges, n)
        self.assertEqual(status, 200)
        self.assertTrue(counts['model_available'])
        self.assertEqual([int(row['count']) for row in counts['rows']], expected)

        status, model = self.post('model', vertices, edges, n)
        self.assertEqual(status, 200)
        cells = model['cells']
        dimensions = Counter(cell['dimension'] for cell in cells)
        self.assertEqual([dimensions[k] for k in range(n + 1)], expected)
        by_id = {cell['id']: cell for cell in cells}
        self.assertEqual(len(by_id), len(cells))
        for cell in cells:
            k = cell['dimension']
            self.assertEqual(len(set(cell['faces'])), 2 * k)
            for face in cell['faces']:
                self.assertEqual(by_id[face]['dimension'], k - 1)
        return cells

    def test_presets_generate_cells(self):
        fixtures = [
            ('ab', [('a', 'b')], [2, 0, 0]),
            ('abc', [('a', 'b'), ('b', 'c'), ('c', 'a')], [6, 6, 0]),
            ('1234', [('1', '2'), ('2', '3'), ('1', '3'), ('3', '4')], [12, 16, 2]),
        ]
        for leaves, counts in [('abc', [12, 12, 0]), ('abcd', [20, 24, 0]),
                               ('abcde', [30, 40, 0])]:
            fixtures.append(('o' + leaves, [('o', leaf) for leaf in leaves], counts))
        for vertices, edges, counts in fixtures:
            with self.subTest(vertices=vertices, edges=edges):
                self.check_model(vertices, edges, counts)

    def test_three_squares_share_one_edge_on_the_two_hub_tree(self):
        edges = [('a', v) for v in 'bcde'] + [('b', v) for v in 'fgh']
        cells = self.check_model('abcdefgh', edges, [56, 84, 18])
        incident_to_edge = Counter(face for cell in cells if cell['dimension'] == 2
                                   for face in cell['faces'])
        self.assertEqual(max(incident_to_edge.values()), 3)

    def test_k5_has_two_squares_on_each_edge(self):
        cells = self.check_model('abcde', list(combinations('abcde', 2)), [20, 60, 30])
        incident_to_edge = Counter(face for cell in cells if cell['dimension'] == 2
                                   for face in cell['faces'])
        self.assertEqual(set(incident_to_edge), {cell['id'] for cell in cells if cell['dimension'] == 1})
        self.assertEqual(set(incident_to_edge.values()), {2})

    def test_one_particle_and_empty_models(self):
        self.check_model('abc', [('a', 'b')], [3, 1], n=1)
        self.check_model('a', [], [0, 0, 0])

    def test_count_still_works_when_model_is_unavailable(self):
        large_vertices = [str(index) for index in range(24)]
        cases = [
            ('abcd', list(combinations('abcd', 2)), 3, 'one or two'),
            (large_vertices, list(zip(large_vertices, large_vertices[1:])), 2, '1,000'),
        ]
        for vertices, edges, n, explanation in cases:
            with self.subTest(n=n, explanation=explanation):
                status, counts = self.post('count', vertices, edges, n)
                self.assertEqual(status, 200)
                self.assertFalse(counts['model_available'])
                self.assertIn(explanation, counts['model_unavailable_reason'])
                status, model = self.post('model', vertices, edges, n)
                self.assertEqual(status, 400)
                self.assertEqual(model['error'], counts['model_unavailable_reason'])

    def test_invalid_graph_is_rejected_by_both_routes(self):
        for route in ['count', 'model']:
            status, result = self.post(route, 'ab', [('a', 'missing')])
            self.assertEqual(status, 400)
            self.assertIn('existing vertex IDs', result['error'])


if __name__ == '__main__':
    unittest.main()

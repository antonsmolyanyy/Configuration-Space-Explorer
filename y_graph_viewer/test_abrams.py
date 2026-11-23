import unittest
from collections import Counter
from abrams import build_model, count_cells, iter_cells

class AbramsTests(unittest.TestCase):
    def check(self,vertices,edges,expected):
        result=count_cells(vertices,edges)
        self.assertEqual([int(r['count']) for r in result['rows']],expected)
        explicit=Counter(sum(f[0]=='e' for f in c) for c in iter_cells(vertices,edges))
        self.assertEqual([explicit[k] for k in range(3)],expected)
    def test_interval(self): self.check(['0','1'],[['0','1']],[2,0,0])
    def test_stars(self):
        for m,expected in [(3,[12,12,0]),(4,[20,24,0]),(5,[30,40,0])]:
            self.check(['o']+[str(i) for i in range(m)],[['o',str(i)] for i in range(m)],expected)
    def test_lollipop(self): self.check(list('1234'),[['1','2'],['2','3'],['1','3'],['3','4']],[12,16,2])
    def test_double_hub(self): self.check(list('abcdefgh'),[['a',x] for x in 'bcde']+[['b',x] for x in 'fgh'],[56,84,18])
    def test_circle(self): self.check(list('abc'),[['a','b'],['b','c'],['c','a']],[6,6,0])
    def test_three_particles(self):
        vertices=list('abcde');edges=[['a','b'],['b','c'],['c','d'],['d','e']]
        result=count_cells(vertices,edges,3)
        explicit=Counter(sum(f[0]=='e' for f in c) for c in iter_cells(vertices,edges,3))
        self.assertEqual([int(r['count']) for r in result['rows']],[explicit[k] for k in range(4)])
    def test_circle_subdivision(self):
        result=count_cells(list('abc'),[['a','b'],['b','c'],['c','a']],3)
        self.assertFalse(result['subdivision']['passed'])
        refined=count_cells(list('abcd'),[['a','b'],['b','c'],['c','d'],['d','a']],3)
        self.assertTrue(refined['subdivision']['passed'])
    def test_invalid_graphs(self):
        for edges in [[['a','a']],[['a','b'],['b','a']],[['a','z']]]:
            with self.assertRaises(ValueError):count_cells(['a','b'],edges)
    def test_isolated_vertices_and_too_many_particles(self):
        self.assertEqual([int(r['count']) for r in count_cells(['a','b'],[],3)['rows']],[0,0,0,0])

    def test_y_model_is_a_single_cycle(self):
        graph = list('oabc'), [('o', 'a'), ('o', 'b'), ('o', 'c')]
        cells = build_model(*graph)
        vertices = {cell['id'] for cell in cells if cell['dimension'] == 0}
        self.assertEqual(len(cells), 24)
        self.assertEqual(len(vertices), 12)

        adjacency = {vertex: set() for vertex in vertices}
        for cell in cells:
            if cell['dimension'] == 0:
                self.assertEqual(cell['faces'], [])
                continue
            self.assertEqual(cell['dimension'], 1)
            start, end = cell['faces']
            adjacency[start].add(end)
            adjacency[end].add(start)
        self.assertTrue(all(len(neighbors) == 2 for neighbors in adjacency.values()))
        visited = set()
        pending = [next(iter(vertices))]
        while pending:
            vertex = pending.pop()
            if vertex not in visited:
                visited.add(vertex)
                pending.extend(adjacency[vertex] - visited)
        self.assertEqual(visited, vertices)

    def test_square_faces_preserve_particle_order(self):
        cells = build_model(list('1234'), [('1', '2'), ('2', '3'), ('1', '3'), ('3', '4')])
        by_id = {cell['id']: cell for cell in cells}
        by_factors = {cell['factors']: cell for cell in cells}
        square = by_factors[(('e', 0), ('e', 3))]
        self.assertEqual(square['dimension'], 2)
        self.assertEqual([by_id[face]['factors'] for face in square['faces']], [
            (('v', '1'), ('e', 3)), (('v', '2'), ('e', 3)),
            (('e', 0), ('v', '3')), (('e', 0), ('v', '4')),
        ])
        self.assertIn((('e', 3), ('e', 0)), by_factors)

if __name__=='__main__':unittest.main()

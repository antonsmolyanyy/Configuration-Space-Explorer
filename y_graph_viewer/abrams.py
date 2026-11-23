"""Labeled Abrams cells and cell counts for finite simple graphs.

Works in ordinary Python and SageMath. `from_sage_graph(G, n)` accepts a Sage
Graph. Cell factors use ('v', vertex_id) or ('e', edge_index), in label order.
No screen coordinates or marker radii enter the construction.
"""
from collections import deque
from functools import lru_cache
from math import comb, factorial


def validate(vertices, edges, n):
    if type(n) is not int or not 1 <= n <= 8:
        raise ValueError('Choose 1 to 8 labeled particles.')
    if not isinstance(vertices, list) or not 1 <= len(vertices) <= 24:
        raise ValueError('Supply 1 to 24 vertices.')
    if any(not isinstance(v, str) or not v.strip() or len(v)>40 for v in vertices) or len(set(vertices))!=len(vertices):
        raise ValueError('Vertex IDs must be distinct nonempty strings (up to 40 characters).')
    if not isinstance(edges,list) or len(edges)>100:
        raise ValueError('Supply at most 100 edges.')
    seen=set()
    for e in edges:
        if not isinstance(e,(list,tuple)) or len(e)!=2 or any(v not in vertices for v in e):
            raise ValueError('Each edge needs two existing vertex IDs.')
        if e[0]==e[1]:
            raise ValueError('Loops require subdivision; use a finite simple graph.')
        key=frozenset(e)
        if key in seen:
            raise ValueError('Duplicate/parallel edges are not supported; subdivide them first.')
        seen.add(key)


def length_checks(vertices, edges, n):
    adjacency={v:set() for v in vertices}
    for a,b in edges: adjacency[a].add(b);adjacency[b].add(a)
    essential={v for v in vertices if len(adjacency[v])!=2}
    shortest=None;girth=None
    for start in vertices:
        distances={start:0};parent={start:None};queue=deque([start])
        while queue:
            u=queue.popleft()
            if start in essential and u in essential and u!=start:
                shortest=distances[u] if shortest is None else min(shortest,distances[u])
            for v in adjacency[u]:
                if v not in distances:
                    distances[v]=distances[u]+1;parent[v]=u;queue.append(v)
                elif parent[u]!=v:
                    length=distances[u]+distances[v]+1
                    girth=length if girth is None else min(girth,length)
    issues=[]
    if len(vertices)<n: issues.append(f'At least {n} graph vertices are required by the length criteria.')
    if shortest is not None and shortest<n-1:
        issues.append(f'Shortest path between distinct vertices of degree other than 2 has {shortest} edges; need at least {n-1}.')
    if girth is not None and girth<n+1:
        issues.append(f'Shortest cycle has {girth} edges; need at least {n+1}.')
    return {'passed':not issues,'issues':issues,'shortest_essential_path':shortest,'girth':girth}


def count_cells(vertices, edges, n=2):
    validate(vertices,edges,n)
    v=len(vertices);index={x:i for i,x in enumerate(vertices)}
    adjacency=[0]*v
    for a,b in edges:
        i,j=index[a],index[b];adjacency[i]|=1<<j;adjacency[j]|=1<<i
    # Matchings satisfy P(G)=P(G-u)+x*sum_{w adjacent to u} P(G-u-w).
    # Cache induced subgraphs; stop before a dense input consumes unbounded work.
    work=0
    @lru_cache(None)
    def polynomial(mask):
        nonlocal work
        work+=1
        if work>150000: raise ValueError('This graph is too large for the current exact counter; try a smaller graph.')
        if not mask:return (1,)+(0,)*n
        bit=mask & -mask;i=bit.bit_length()-1;rest=mask^bit
        answer=list(polynomial(rest))
        neighbors=adjacency[i]&rest
        while neighbors:
            neighbor=neighbors & -neighbors;neighbors^=neighbor
            term=polynomial(rest^neighbor)
            for k in range(1,n+1):answer[k]+=term[k-1]
        return tuple(answer)
    matches=polynomial((1<<v)-1);rows=[]
    for k in range(n+1):
        remaining=v-2*k;stationary=n-k
        choices=comb(remaining,stationary) if 0<=stationary<=remaining else 0
        count=factorial(n)*matches[k]*choices
        rows.append({'dimension':k,'matching_count':str(matches[k]),'available_vertices':remaining,
                     'stationary_particles':stationary,'vertex_choices':str(choices),
                     'labelings':str(factorial(n)),'count':str(count)})
    return {'vertices':v,'edges':len(edges),'particles':n,'labeled':True,'rows':rows,
            'euler_characteristic':str(sum((-1)**r['dimension']*int(r['count']) for r in rows)),
            'subdivision':length_checks(vertices,edges,n)}


def iter_cells(vertices,edges,n=2):
    """Enumerate semantic ordered factor tuples; intended for small examples.

    Incrementally reserve closed supports, so shared endpoints are forbidden.
    This is a separate construction/check of the matching-based count formula.
    """
    validate(vertices,edges,n)
    factors=[(('v',v),{v}) for v in vertices]+[(('e',i),set(e)) for i,e in enumerate(edges)]
    def visit(prefix,occupied):
        if len(prefix)==n:
            yield tuple(prefix);return
        for factor,support in factors:
            if not occupied & support:
                yield from visit(prefix+[factor],occupied|support)
    yield from visit([],set())


def build_model(vertices, edges, n=2):
    """Return the cells and their immediate face IDs for a small input graph."""
    # Each ordered tuple names one cell. Use the same ID wherever it appears
    # as a face, so cells sharing that tuple are glued along the same face.
    cell_ids = {factors: i for i, factors in enumerate(iter_cells(vertices, edges, n))}
    cells = []
    for factors, cell_id in cell_ids.items():
        faces = []
        dimension = 0
        for particle, (kind, index) in enumerate(factors):
            if kind != 'e':
                continue
            dimension += 1
            # Fix this particle at either endpoint. All other factors stay in
            # place, so particle labels and disjoint closed supports are preserved.
            for vertex in edges[index]:
                face = factors[:particle] + (('v', vertex),) + factors[particle + 1:]
                faces.append(cell_ids[face])
        cells.append({'id': cell_id, 'factors': factors, 'dimension': dimension, 'faces': faces})
    return cells


def from_sage_graph(graph,n=2):
    """Adapter for a Sage Graph; relabel internally to stable integer strings."""
    nodes=list(graph.vertices(sort=False));ids={v:str(i) for i,v in enumerate(nodes)}
    return count_cells(list(ids.values()),[[ids[a],ids[b]] for a,b in graph.edges(labels=False,sort=False)],int(n))

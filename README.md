# Configuration Space Explorer

**An interactive companion to my undergraduate mathematics honors thesis.**

Can two particles swap places on a track without touching? On a straight track, they have to stay in the same order. Give the track a third arm and one particle can wait there while the other passes through the junction. I built this browser app so anyone can explore that question, change the track, and reproduce the calculations.

[What the math reveals](#what-the-math-reveals) · [Why digitize the research?](#why-digitize-the-research) · [Try it locally](#try-it-locally) · [Technical details](#the-graph-and-the-two-configuration-spaces)

![The browser viewer after a successful exchange. Blue particle B is on the left arm, red particle A is on the right, and the third arm is empty.](docs/images/particle-exchange.webp)

*After the exchange, A and B have swapped arms. The third arm gave one particle a place to wait.*

## What the math reveals

A **configuration** records where both particles are at the same time. The **configuration space** collects all the collision-free arrangements and describes how one arrangement can change into another. Even a small track has infinitely many arrangements because particles can stop anywhere along it.

To study that space on a computer, I implemented an established method called the **Abrams discretization**. It builds a finite model from the track's junctions and segments. For the Y-shaped track with two labeled particles, the model has **12 dots and 12 connecting segments, all forming one loop**. Each dot records one arrangement with both particles at junctions or endpoints. Each connecting segment records a move one particle can make while the other stays put. When the track meets the [subdivision conditions](#subdivision-checks), the finite model preserves which parts of the full space are connected and how its loops behave.

![The generated configuration model forms a loop of 12 dots. A selected move highlights two neighboring dots and the corresponding arm of the Y-shaped track.](docs/images/configuration-loop.webp)

*The loop maps the possible arrangements and moves. The highlighted segment shows A moving along the left arm while B stays at the right endpoint.*

## Why digitize the research?

- **Make an abstract object visible.** The app links the map of possible moves to the original track. Select a move in the map and see exactly which particle moves and where.
- **Run new experiments.** Change the track or the number of particles and recompute the finite model's building blocks. For example, the **Interval** preset gives two endpoint arrangements with no move joining them. The **Y graph** gives a whole loop of moves. That gives a concrete way to investigate how branching changes what's possible.
- **Make results reproducible.** The Python calculator computes exact counts. The tests check the counting formula against a separate enumeration of individual arrangements and moves on small examples. Anyone can rerun those checks or supply a new track.

## Try it locally

You’ll need Python 3.12 or newer and a browser with WebGL. The app bundles Three.js and uses Python’s standard library.

```sh
git clone https://github.com/antonsmolyanyy/Configuration-Space-Explorer.git
cd Configuration-Space-Explorer/y_graph_viewer
python3 serve.py
```

Open [the local viewer](http://127.0.0.1:8765/) if it doesn’t open automatically.

1. In the **Particle viewer**, choose a graph and move two, three, or four labeled particles by dragging them or using the position controls. Open **Build a custom graph** to place vertices and drag edges between them, or switch to **Enter text** to paste a vertex and edge list. **Reset graph** restores the camera and the particles' starting positions. On the Y graph with two particles, **Watch an exchange** shows how the spare arm lets A and B swap places.
2. Choose **Count the cells** under the interactive graph, or **Count cells** in the graph builder. The calculator loads your vertices, edges, and particle count and calculates automatically. The Y-shaped track with two particles gives **12 vertices, 12 edges, and 0 squares**. You can also edit the graph or choose a preset on the count page.
3. Choose **Create Abrams model** under the interactive graph or **Generate configuration model** on the count page. Select a dot or segment to see its particle configuration and highlight its boundary. Try **Four-arm star** with two particles to see the subdivided cube in 2D and 3D. For models with square cells, pick a square to see its four boundary edges. For a single cycle, **Drag** moves the marker around the loop with the pointer or arrow keys.

Keep the server running while you explore. Stop it with Ctrl+C. Use `--no-open` to skip opening a browser or `--port 8766` to choose a different port.

## The graph and the two configuration spaces

A finite graph is a topological space in which each edge is an interval. An ordered configuration of `n` particles is an `n`-tuple of distinct points on that space. Slot one belongs to particle A, slot two to B, and so on. Swapping two slots gives a different configuration.

The particle viewer illustrates motion in the continuous space `Confₙ(G)`. A particle may be anywhere along an edge, and two particles may be arbitrarily close while their positions remain distinct.

The Abrams complex `Dₙ(G)` is a cubical subcomplex of the product graph. Each slot of a cell holds a vertex or an edge. The closures of those factors must be pairwise disjoint. A vertex claims itself, and an edge claims both endpoints. Thus two Y arms cannot appear together in a cell because both claim the central vertex. A cell has dimension `k` when `k` particles have edge factors and can move independently.

With suitable graph subdivision, the inclusion of the discretized space into the continuous one is a homotopy equivalence. The two-particle Y example satisfies the length conditions. Its discretization is a cycle even though its continuous configuration space has two-dimensional regions. [Williams, §5.1](https://scholar.rose-hulman.edu/rhumj/vol21/iss1/8/), [Kurlin, Example 2.1](https://www.intlpress.com/site/pub/files/_fulltext/journals/hha/2012/0014/0001/HHA-2012-14-1-a008.pdf)

## Continuous graph viewer

[graph-presets.mjs](y_graph_viewer/graph-presets.mjs) provides seven examples for both the particle viewer and the cell counter. The [visual builder](y_graph_viewer/graph-builder.mjs) keeps the drawing and edge list in one draft. Drop an edge on empty space to create its endpoint, then choose **View graph** to use the drawn layout in the particle viewer. In **Enter text**, put one pair of vertex IDs per line in the edge list. Use the optional vertex list to include isolated vertices.

[app.mjs](y_graph_viewer/app.mjs) draws the input graph with Three.js and maps pointer positions back to its edges. Each particle keeps its label and stores a position as an edge with a coordinate `t` between 0 and 1, or as an isolated vertex. Different edges that meet at a vertex share the same point there. [visual-clearance.mjs](y_graph_viewer/visual-clearance.mjs) adjusts overlapping markers on screen while preserving their graph coordinates.

[viewer-graph.mjs](y_graph_viewer/viewer-graph.mjs) uses unit edge lengths for graph distances and moves one particle at a time. It looks for a route around stationary particles when possible. If every route is blocked, the moving particle stops at the nearest representable coordinate before the first obstacle. The coordinate controls accept precise decimal inputs, including positions closer together than the slider can express.

[y_graph.py](y_graph_viewer/y_graph.py) verifies the original Y graph in SageMath and exports its drawing coordinates and starting positions to [graph.json](y_graph_viewer/graph.json).

## Counting Abrams cells

[counts.mjs](y_graph_viewer/counts.mjs) sends the vertex list, edge list, and particle count to [serve.py](y_graph_viewer/serve.py). Links from the particle viewer carry these inputs and the source drawing in the URL fragment. Model generation uses the same graph and particle count as the displayed counts, and the model's input graph preview uses the carried drawing coordinates. The server calls `count_cells` in [abrams.py](y_graph_viewer/abrams.py). The counter accepts 1–24 vertices, up to 100 edges, and 1–8 labeled particles on finite simple graphs. It has a work limit for dense inputs.

Let `v` be the number of vertices, `n` the number of particles, and `mₖ` the number of size-`k` matchings. A matching is a set of edges with disjoint endpoints. To build a `k`-cell, choose the matching, choose `n − k` stationary vertices from the `v − 2k` vertices left over, and assign all `n` factors to the labeled slots. The result is

```text
cₖ = n! × mₖ × binomial(v − 2k, n − k)
```

The matching count uses a cached recurrence on induced subgraphs. At a chosen vertex, a matching either leaves it unmatched or matches it to exactly one neighbor. The first case removes one vertex. Each case in the second removes two vertices and contributes one edge to the matching. The counter uses Python integers and sends large integer results as decimal strings so JavaScript can display them exactly. The UI also shows the alternating sum of the cell counts, the Euler characteristic.

For the built-in Y graph, `m₀ = 1`, `m₁ = 3`, and `m₂ = 0`. There are `4 × 3 = 12` ordered choices of two distinct vertices. For a 1-cell, there are three choices of moving arm, two remaining leaves for the stationary particle, and two assignments of the particle labels. This gives `3 × 2 × 2 = 12` edges.

### Subdivision checks

`length_checks` uses breadth-first searches to check the shortest path between distinct vertices of degree other than 2 and the shortest cycle. The reported thresholds are at least `n − 1` edges for such a path and `n + 1` for a cycle, with at least `n` graph vertices. A failing check produces a warning while still reporting exact counts for the submitted graph. Subdivision is currently manual. [Williams, Theorem 5.4](https://scholar.rose-hulman.edu/rhumj/vol21/iss1/8/)

## Building and drawing the glued complex

`iter_cells` and `build_model` in [abrams.py](y_graph_viewer/abrams.py) construct the explicit model for small inputs. The code works in three steps.

1. **Enumerate ordered factor tuples.** A factor is `('v', vertex_id)` or `('e', edge_index)`. Recursion fills one particle slot at a time and keeps track of the vertices already claimed by closed supports. A branch stops as soon as the next factor would reuse a claimed vertex.
2. **Index the cells.** Each complete tuple receives an integer ID. The dimension is the number of edge factors. IDs are local to a generated model, and edge indices refer to the order of edges in the input.
3. **Find immediate faces.** For each edge factor, replace it with either endpoint and leave every other slot fixed. Look up both resulting tuples in the ID table. Any cells that produce the same face tuple refer to the same cell ID. Repeating the rule on the faces yields lower-dimensional faces.

For example, `(oa, b)` describes A moving along `oa` while B stays at `b`. Substituting the endpoints of `oa` gives `(o, b)` and `(a, b)`. Those are the two 0-cells to which the configuration edge attaches. A square has four immediate faces, obtained by choosing one of its two moving particles and fixing it at either endpoint.

[model.mjs](y_graph_viewer/model.mjs) draws each configuration edge between its two recorded faces. [model-layout.mjs](y_graph_viewer/model-layout.mjs) recognizes paths, cycles, stars, rectangular grids, and cube graphs from their connections. Other components use a force-directed layout. A junction dot marks a configuration vertex. An edge that passes near an unrelated vertex leaves a gap to show that it continues past the vertex.

For two labeled particles on the four-arm star, the model has 20 vertices and 24 edges. Eight vertices are cube corners, and the other 12 subdivide the cube edges. Both pieces of each subdivided edge remain individually selectable. [Williams, Figure 16](https://arxiv.org/pdf/1911.11186#page=16)

Choose **3D** in a generated model to rotate the vertex-and-edge diagram. It opens at the same angle as the 2D drawing, using the cube's geometry for cube graphs. Drag across the canvas to turn it, or around the rim to roll it. Scroll or use the zoom buttons to change scale. Click a vertex or edge to inspect its configuration. Selecting a square also shows its filled face in the 3D view. **Reset view** restores the front view.

A selected square is drawn separately, and its four boundary edges are highlighted in the main diagram by ID. An edge's list of attached squares comes from reversing the recorded face references. The input graph preview shows the factors of the selected configuration cell.

For a single cycle, [model-motion.mjs](y_graph_viewer/model-motion.mjs) projects a drag onto the nearest configuration edge. The edge's two face tuples identify the coordinate that changes. That particle moves by the same fraction along the corresponding input edge while any other particle stays fixed. Adjacent configuration edges give the same particle placement at their common vertex.

The browser generates models with one or two labeled particles and up to 1,000 total cells. The Python constructor also records immediate face IDs in higher dimensions.

## Local API

Both routes accept a JSON object with a list of string vertex IDs, a list of undirected endpoint pairs, and an optional particle count `n` (default 2).

```json
{"vertices":["o","a","b","c"],"edges":[["o","a"],["o","b"],["o","c"]],"n":2}
```

| Endpoint | Response |
| --- | --- |
| `POST /api/abrams/count` | Counts and matching terms by dimension, graph size, Euler characteristic, subdivision checks, `model_available`, and `model_unavailable_reason` when the model exceeds the viewer's limits |
| `POST /api/abrams/model` | A `cells` array with each cell's `id`, `factors`, `dimension`, and immediate `faces` by ID for graphs within the viewer's limits |

Using the input above, the cell `(oa, b)` is encoded as

```json
{"id":18,"factors":[["e",0],["v","b"]],"dimension":1,"faces":[1,4]}
```

Here the first input edge is `["o","a"]`, and IDs 1 and 4 name the tuples `(o, b)` and `(a, b)`. The count route can return its result independently of building or drawing the cells.

## Tests and SageMath examples

From `y_graph_viewer/`, run

```sh
python3 -m unittest -v
node --test
```

The Python tests compare the matching formula with direct enumeration and check the model endpoint on the presets, a custom nonplanar graph, and inputs beyond the viewer's limits. The JavaScript tests cover component layout, cycle order, collision-free particle motion, marker display, and interpolation along configuration edges.

With [SageMath installed](https://doc.sagemath.org/html/en/installation/), run these commands from the repository root.

```sh
sage -python sage_examples.py
sage -python y_graph_viewer/y_graph.py
```

[sage_examples.py](sage_examples.py) constructs a filled square, a square outline, two squares glued along an edge, and the two-point discretization of an interval. It prints counts, Euler characteristics, Betti numbers, and integral homology for those examples. The graph exporter accepts `--show` for a SageMath-native drawing of the Y graph. To count cells of a SageMath `Graph`, run SageMath from `y_graph_viewer/` and use `from abrams import from_sage_graph` followed by `from_sage_graph(G, 2)`.

## References

- Aaron Abrams, *Configuration Spaces and Braid Groups of Graphs* (2000). [UC Berkeley dissertation record](https://math.berkeley.edu/publications/configuration-spaces-and-braid-groups-graphs)
- Lucas Williams, *Configuration Spaces for the Working Undergraduate* (2020), especially §5. [Journal article](https://scholar.rose-hulman.edu/rhumj/vol21/iss1/8/)
- Vitaliy Kurlin, *Braid Groups of Graphs and Motion Planning* (2012), especially §2.1 on the tripod. [Journal article](https://www.intlpress.com/site/pub/files/_fulltext/journals/hha/2012/0014/0001/HHA-2012-14-1-a008.pdf)
- The viewer bundles Three.js 0.180.0, including OrbitControls. [Third-party MIT license](y_graph_viewer/vendor/THREE-LICENSE.txt)

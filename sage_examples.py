"""Small cubical-complex experiments using SageMath.

Run from the project root, with SageMath installed:
    sage -python sage_examples.py

SageMath supplies its own Python environment; these imports will not work in
ordinary Python unless that environment includes SageMath. Installation help:
https://doc.sagemath.org/html/en/installation/

These are introductory examples, not a general configuration-space solver.
Documentation for the representation used below:
https://doc.sagemath.org/html/en/reference/topology/sage/topology/cubical_complex.html
"""

try:
    from sage.all import CubicalComplex
except ModuleNotFoundError as exc:
    if exc.name != "sage":
        raise
    raise SystemExit(
        "This script needs SageMath. Run it with:\n"
        "  sage -python sage_examples.py\n"
        "Installation: https://doc.sagemath.org/html/en/installation/"
    ) from exc


def describe(name, maximal_cells):
    """Build a complex from its maximal cells and print its basic invariants."""
    space = CubicalComplex(maximal_cells)
    counts = [len(space.n_cells(k)) for k in range(space.dimension() + 1)]
    print(f"\n{name}")
    print("  Cells by dimension [vertices, edges, squares, ...]:", counts)
    print("  Euler characteristic:", space.euler_characteristic())
    print("  Betti numbers:", space.betti())
    # reduced=False makes H_0 count components in the usual way: a connected
    # nonempty space has H_0 = Z. Sage's homology() otherwise defaults to reduced
    # homology, where a connected space has reduced H_0 = 0.
    print("  Integral homology:", space.homology(reduced=False))
    return space


def main():
    # Each cell is a product of intervals, one per ambient coordinate.
    # (a, a) means a fixed coordinate; (a, a+1) means an interval.
    # Count the intervals of length 1 to get the dimension of the cell.
    # Only maximal cells need listing: Sage generates and deduplicates faces.

    # 1. A FILLED SQUARE: [0,1] x [0,1].
    # Expected: 4 vertices, 4 edges, 1 square; beta_0=1, beta_1=0, beta_2=0.
    # A filled square is contractible, so its boundary loop is not a hole.
    square = describe("1. Filled square", [((0, 1), (0, 1))])
    print("  The four boundary edges:", square.n_cells(1))

    # 2. THE OUTLINE ONLY: four edges, with no filled square included.
    # Expected: 4 vertices, 4 edges; beta_0=1 and beta_1=1.
    # The outline is a circle topologically. Its loop survives in H_1.
    describe("2. Square outline (one loop)", [
        ((0, 1), (0, 0)),  # bottom: x varies, y=0
        ((1, 1), (0, 1)),  # right:  x=1, y varies
        ((0, 1), (1, 1)),  # top:    x varies, y=1
        ((0, 0), (0, 1)),  # left:   x=0, y varies
    ])

    # 3. TWO SQUARES GLUED ALONG ONE EDGE.
    # Their common edge is {1} x [0,1]. It has exactly the same interval tuple
    # in both squares, so Sage treats it as ONE edge, not two separate edges.
    # Expected: 6 vertices, 7 edges, 2 squares; one component and no holes.
    describe("3. Two adjacent filled squares", [
        ((0, 1), (0, 1)),
        ((1, 2), (0, 1)),
    ])

    # 4. A TINY CONFIGURATION-SPACE EXAMPLE: TWO LABELED PARTICLES ON AN INTERVAL.
    # Take the graph with vertices 0,1 and one edge between them. Its Abrams
    # D_2 model has only (0,1) and (1,0): the two assignments of particle labels
    # to endpoints. No edge factor is allowed because it would overlap the
    # other particle's closed support. The continuous configuration space has
    # two contractible components: the particles cannot pass one another.
    # Expected: 2 vertices, beta_0=2, and no higher homology.
    describe("4. D_2(interval): two isolated configurations", [
        ((0, 0), (1, 1)),  # particle 1 at 0; particle 2 at 1
        ((1, 1), (0, 0)),  # particle 1 at 1; particle 2 at 0
    ])


if __name__ == "__main__":
    main()

// Keep the continuous viewer and the Abrams cell counter on the same examples.
export const graphPresets = {
  y: { name: 'Y graph', vertices: 'o a b c', edges: 'o a\no b\no c' },
  interval: { name: 'Interval', vertices: 'a b', edges: 'a b' },
  circle: { name: 'Triangle cycle', vertices: 'a b c', edges: 'a b\nb c\nc a' },
  lollipop: { name: 'Lollipop', vertices: '1 2 3 4', edges: '1 2\n2 3\n1 3\n3 4' },
  star4: { name: 'Four-arm star', vertices: 'o a b c d', edges: 'o a\no b\no c\no d' },
  star5: { name: 'Five-arm star', vertices: 'o a b c d e', edges: 'o a\no b\no c\no d\no e' },
  double: { name: 'Two branching hubs', vertices: 'a b c d e f g h', edges: 'a b\na c\na d\na e\nb f\nb g\nb h' },
};

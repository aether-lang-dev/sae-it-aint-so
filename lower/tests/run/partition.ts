"partition ../..";
"seeks local-filesystem, reduced functionality without";
// A partition line among the seeks: the seek after it is still read, so the
// page may name fs. The line stays a harmless string statement.
print(typeof fs);
// expect: undefined

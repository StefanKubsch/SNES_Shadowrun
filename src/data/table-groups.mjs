// Plain table views share validated arrays and survive worker cloning.
export function prepareTableGroup(records, names, frontier) {
  return Object.fromEntries(
    Object.entries(names).map(([key, name]) => [
      key,
      { name, values: records.get(name), frontier },
    ]),
  );
}

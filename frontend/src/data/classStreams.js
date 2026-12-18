export const classStreams = [
  "L3 Elect A",
  "L3 Elect B",
  "L3 SOD A",
  "L3 SOD B",
  "L3 SOD C",
  "L4 Elect",
  "L4 SOD A",
  "L4 SOD B",
  "L5 Elect",
  "L5 SOD A",
  "L5 SOD B",
];

export function streamsForLevel(level) {
  return classStreams.filter((stream) => stream.startsWith(`${level} `));
}

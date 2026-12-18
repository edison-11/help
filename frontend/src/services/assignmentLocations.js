const LOCATION_OPTION_PREFIX = "location:";
export const NO_LOCATION_OPTION_ID = "special:no-location";

export function buildAssignmentLocationOptions(areas) {
  const locations = [...new Map(areas
    .map((area) => area.location?.trim())
    .filter(Boolean)
    .map((location) => [location.toLowerCase(), location]))
    .values()]
    .sort((left, right) => left.localeCompare(right));
  const options = locations.map((location) => ({
    id: `${LOCATION_OPTION_PREFIX}${encodeURIComponent(location)}`,
    name: location,
  }));
  if (areas.some((area) => !area.location?.trim())) {
    options.push({ id: NO_LOCATION_OPTION_ID, name: "No location set" });
  }
  return options;
}

export function areaMatchesLocationOption(area, optionId) {
  const areaLocation = area.location?.trim() || "";
  if (optionId === NO_LOCATION_OPTION_ID) return !areaLocation;
  const location = optionId.startsWith(LOCATION_OPTION_PREFIX)
    ? decodeURIComponent(optionId.slice(LOCATION_OPTION_PREFIX.length))
    : optionId;
  return areaLocation.toLowerCase() === location.trim().toLowerCase();
}

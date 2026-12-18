import assert from "node:assert/strict";
import { test } from "node:test";
import {
  areaMatchesLocationOption,
  buildAssignmentLocationOptions,
  NO_LOCATION_OPTION_ID,
} from "./assignmentLocations.js";

test("location options include unlabelled areas and select every area exactly once", () => {
  const areas = [
    { id: "unlabelled", location: "" },
    { id: "other", location: "OTHER" },
    { id: "building", location: "Main building" },
  ];
  const options = buildAssignmentLocationOptions(areas);

  assert.ok(options.some((option) => option.id === NO_LOCATION_OPTION_ID));
  const matchedAreaIds = options.flatMap((option) =>
    areas.filter((area) => areaMatchesLocationOption(area, option.id)).map((area) => area.id));
  assert.deepEqual(matchedAreaIds.sort(), areas.map((area) => area.id).sort());
});

test("an actual location named like the missing-location label remains distinct", () => {
  const areas = [
    { id: "unlabelled", location: "" },
    { id: "named", location: "No location set" },
  ];
  const options = buildAssignmentLocationOptions(areas);
  const namedOption = options.find((option) => option.id !== NO_LOCATION_OPTION_ID);

  assert.equal(areaMatchesLocationOption(areas[0], NO_LOCATION_OPTION_ID), true);
  assert.equal(areaMatchesLocationOption(areas[1], NO_LOCATION_OPTION_ID), false);
  assert.equal(areaMatchesLocationOption(areas[1], namedOption.id), true);
});

test("location names differing only by case are grouped into one selectable location", () => {
  const areas = [
    { id: "upper", location: "OTHER" },
    { id: "lower", location: "other" },
  ];
  const options = buildAssignmentLocationOptions(areas);

  assert.equal(options.length, 1);
  assert.deepEqual(
    areas.filter((area) => areaMatchesLocationOption(area, options[0].id)).map((area) => area.id),
    ["upper", "lower"],
  );
});

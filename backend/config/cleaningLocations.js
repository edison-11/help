const { randomUUID } = require("node:crypto");
const { classStreams } = require("./classStreams");
const { DEFAULT_SCHOOL_ID } = require("./db");

const cleaningLocations = [
  ...Array.from({ length: 7 }, (_, index) => ({
    name: `Dom ${index + 1}`,
    capacity: 4,
    genderRule: "Male",
  })),
  { name: "Igisima (Dorms)", capacity: 8, genderRule: "Male" },
  { name: "Agasima ki mbere", capacity: 3, genderRule: "Male" },
  { name: "Ligori zimbere", capacity: 6, genderRule: "Male" },
  { name: "Ligori inyuma", capacity: 3, genderRule: "Male" },
  { name: "Toilete (Dorms)", capacity: 5, genderRule: "Male" },
  { name: "Douche", capacity: 4, genderRule: "Male" },
  { name: "Garden yimbere ya dom", capacity: 4, genderRule: "Male" },
  { name: "Garden yi nyuma hafi ya geti", capacity: 6, genderRule: "Male" },
  { name: "Garden yi nyuma hejuru", capacity: 6, genderRule: "Male" },
  { name: "Inzira (dom-lef)", capacity: 8, genderRule: "Male" },
  { name: "Rigori yimbere ya ref", capacity: 6, genderRule: "Male" },
  { name: "Rigori yo kuri transfer", capacity: 6, genderRule: "Male" },
  { name: "Escarie (ref to class)", capacity: 6, genderRule: "Female" },
  {
    name: "Class all - Team 1",
    capacity: 4,
    genderRule: "Mixed",
    teamRule: "FEMALE_1_MALE_3",
    classStreams,
  },
  { name: "Agasima hasi", capacity: 10, genderRule: "Any" },
  { name: "Agasima hejuru", capacity: 10, genderRule: "Any" },
  { name: "Rigori inyuma", capacity: 6, genderRule: "Any" },
  { name: "Toilete on classboys", capacity: 6, genderRule: "Male" },
  { name: "Toilete on class girls", capacity: 6, genderRule: "Female" },
  { name: "Ikibuga (essemble)", capacity: 6, genderRule: "Female" },
  { name: "Ikibuga (basketball)", capacity: 6, genderRule: "Female" },
  { name: "Igisima (Girls)", capacity: 8, genderRule: "Female" },
  ...Array.from({ length: 6 }, (_, index) => ({
    name: `Dom Girls ${index + 1}`,
    capacity: 2,
    genderRule: "Female",
  })),
  { name: "Agasima imbere (Girls)", capacity: 3, genderRule: "Female" },
  { name: "Ligori imbere (Girls)", capacity: 6, genderRule: "Female" },
  { name: "Garden (Girls)", capacity: 4, genderRule: "Female" },
];

function createClassAllTeam(state) {
  const teamNumber = state.areas.filter((area) => area.teamRule === "FEMALE_1_MALE_3").length + 1;
  const area = {
    id: randomUUID(),
    name: `Class all - Team ${teamNumber}`,
    capacity: 4,
    schoolId: DEFAULT_SCHOOL_ID,
    genderRule: "Mixed",
    teamRule: "FEMALE_1_MALE_3",
    classStreams,
    createdAt: new Date().toISOString(),
  };
  state.areas.push(area);
  return area;
}

function ensureCleaningLocations(state) {
  for (const area of state.areas) {
    area.genderRule = area.genderRule || "Any";
    area.teamRule = area.teamRule || "";
    area.classStreams = area.classStreams || [];
    area.schoolId = area.schoolId || DEFAULT_SCHOOL_ID;
  }
  for (const student of state.students) {
    student.classStream = student.classStream || null;
  }
  const existingNames = new Set(state.areas.map((area) => area.name.toLowerCase()));
  let added = 0;
  for (const definition of cleaningLocations) {
    if (existingNames.has(definition.name.toLowerCase())) continue;
    state.areas.push({
      id: randomUUID(),
      ...definition,
      classStreams: definition.classStreams ? [...definition.classStreams] : [],
      schoolId: DEFAULT_SCHOOL_ID,
      createdAt: new Date().toISOString(),
    });
    existingNames.add(definition.name.toLowerCase());
    added += 1;
  }
  return added;
}

module.exports = { createClassAllTeam, ensureCleaningLocations };

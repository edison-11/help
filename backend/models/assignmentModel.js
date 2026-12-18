const { createHttpError } = require("../middleware/validationMiddleware");
const areaModel = require("./areaModel");
const { createClassAllTeam } = require("../config/cleaningLocations");

function studentCounts(state) {
  return state.areas.reduce((counts, area) => {
    counts[area.id] = state.students.filter((student) => student.areaId === area.id).length;
    return counts;
  }, {});
}

function areaAcceptsStudent(state, area, student) {
  if (area.classStreams?.length && !area.classStreams.includes(student.classStream)) return false;
  const count = state.students.filter((item) => item.areaId === area.id);
  if ((area.genderRule || "Any") === "Male" && student.gender !== "Male") return false;
  if ((area.genderRule || "Any") === "Female" && student.gender !== "Female") return false;
  if (area.teamRule === "FEMALE_1_MALE_3") {
    const studentClass = student.classStream || student.classLevel;
    const sameGenderCount = count.filter((item) =>
      item.gender === student.gender
      && (item.classStream || item.classLevel) === studentClass,
    ).length;
    if (!((student.gender === "Male" && sameGenderCount < 3)
      || (student.gender === "Female" && sameGenderCount < 1))) return false;
  }
  if (Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired)) {
    if (student.gender === "Male"
      && count.filter((item) => item.gender === "Male").length >= area.boysRequired) return false;
    if (student.gender === "Female"
      && count.filter((item) => item.gender === "Female").length >= area.girlsRequired) return false;
    if (!["Male", "Female"].includes(student.gender)) return false;
  }
  return true;
}

function candidatesForStudent(state, student) {
  return state.areas
    .map((area) => ({
      area,
      count: state.students.filter((item) => item.areaId === area.id).length,
    }))
    .filter(({ area, count }) =>
      area.status !== "Inactive" && count < area.capacity && areaAcceptsStudent(state, area, student),
    );
}

function candidatePriority(state, area, student) {
  if (area.teamRule === "FEMALE_1_MALE_3" && area.classStreams?.includes(student.classStream)) return 0;
  if (Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired)) {
    const assigned = state.students.filter((item) => item.areaId === area.id);
    if (student.gender === "Male" && assigned.filter((item) => item.gender === "Male").length < area.boysRequired) return 0;
    if (student.gender === "Female" && assigned.filter((item) => item.gender === "Female").length < area.girlsRequired) return 0;
  }
  if (area.genderRule && area.genderRule === student.gender) return 1;
  return 2;
}

function assignStudent(state, student, options = {}) {
  const matchingTeams = state.areas.filter((area) =>
    area.teamRule === "FEMALE_1_MALE_3" && area.classStreams?.includes(student.classStream),
  );
  let candidates = candidatesForStudent(state, student);
  if (matchingTeams.length
    && ["Male", "Female"].includes(student.gender)
    && !candidates.some(({ area }) => area.teamRule === "FEMALE_1_MALE_3")
    && state.settings.autoCreateAreas) {
    createClassAllTeam(state);
    candidates = candidatesForStudent(state, student);
  }

  if (candidates.length === 0 && state.settings.autoCreateAreas) {
    candidates = [{
      area: areaModel.createArea(state, `Area ${state.areas.length + 1}`),
      count: 0,
    }];
  }
  if (candidates.length === 0) {
    throw createHttpError(
      409,
      "No eligible area has space for this student's gender and class stream. Add a matching area or enable automatic area creation.",
    );
  }

  const excludedAreaIds = new Set(options.excludeAreaIds || []);
  if (excludedAreaIds.size > 0) {
    const alternatives = candidates.filter(({ area }) => !excludedAreaIds.has(area.id));
    if (alternatives.length > 0) candidates = alternatives;
  }

  candidates.sort((left, right) => {
    const priority = candidatePriority(state, left.area, student) - candidatePriority(state, right.area, student);
    if (priority !== 0) return priority;
    return right.count - left.count
      || state.areas.indexOf(left.area) - state.areas.indexOf(right.area);
  });
  student.areaId = candidates[0].area.id;
  student.areaName = candidates[0].area.name;
  state.students.push(student);
  areaModel.ensureAreaChief(state, student.areaId);
  return student;
}

function balanceAreaAssignments(state) {
  const movableStudents = state.students.filter((student) =>
    student.status !== "Inactive" && !student.cleaningBlocked,
  );
  const movableStudentIds = new Set(movableStudents.map((student) => student.id));
  movableStudents.forEach((student) => {
    student.areaId = null;
    student.areaName = "";
  });

  const compatibleAreasFor = (student) => state.areas.filter((area) =>
    area.status !== "Inactive" && areaAcceptsStudent(state, area, student),
  );
  const orderedStudents = [...movableStudents].sort((left, right) =>
    compatibleAreasFor(left).length - compatibleAreasFor(right).length);

  function tryPlace(student, visitedStudentIds, blockedAreaId = null) {
    if (visitedStudentIds.has(student.id)) return false;
    visitedStudentIds.add(student.id);
    const candidates = compatibleAreasFor(student)
      .filter((area) => area.id !== blockedAreaId)
      .sort((left, right) => {
        const priority = candidatePriority(state, left, student) - candidatePriority(state, right, student);
        if (priority !== 0) return priority;
        const leftCount = state.students.filter((item) => item.areaId === left.id).length;
        const rightCount = state.students.filter((item) => item.areaId === right.id).length;
        return rightCount / right.capacity - leftCount / left.capacity
          || state.areas.indexOf(left) - state.areas.indexOf(right);
      });

    for (const area of candidates) {
      const occupants = state.students.filter((item) => item.areaId === area.id);
      if (occupants.length < area.capacity) {
        student.areaId = area.id;
        student.areaName = area.name;
        return true;
      }

      for (const displaced of occupants.filter((item) => movableStudentIds.has(item.id))) {
        const displacedAreaId = displaced.areaId;
        const displacedAreaName = displaced.areaName;
        displaced.areaId = null;
        displaced.areaName = "";
        if (areaAcceptsStudent(state, area, student)) {
          student.areaId = area.id;
          student.areaName = area.name;
          if (tryPlace(displaced, new Set(visitedStudentIds), area.id)) return true;
          student.areaId = null;
          student.areaName = "";
        }
        displaced.areaId = displacedAreaId;
        displaced.areaName = displacedAreaName;
      }
    }
    return false;
  }

  for (const student of orderedStudents) tryPlace(student, new Set());
  for (const area of state.areas) areaModel.ensureAreaChief(state, area.id);

  const unassigned = movableStudents.filter((student) => !student.areaId).map((student) => {
    const compatibleAreas = compatibleAreasFor(student);
    const hasOpenCapacity = compatibleAreas.some((area) =>
      state.students.filter((item) => item.areaId === area.id).length < area.capacity);
    return {
      id: student.id,
      name: student.name,
      gender: student.gender,
      classStream: student.classStream || student.classLevel || "",
      reason: !compatibleAreas.length
        ? "No active area has a remaining place matching this student's gender, class stream, and quota rules."
        : hasOpenCapacity
          ? "Overlapping area restrictions prevented a compatible placement."
          : "All compatible areas are full.",
    };
  });
  const areas = state.areas.filter((area) => area.status !== "Inactive").map((area) => {
    const assigned = state.students.filter((student) => student.areaId === area.id).length;
    const openPlaces = Math.max(0, area.capacity - assigned);
    const compatibleUnassigned = unassigned.filter((student) => {
      const sourceStudent = state.students.find((item) => item.id === student.id);
      return sourceStudent && areaAcceptsStudent(state, area, sourceStudent);
    }).length;
    return {
      id: area.id,
      name: area.name,
      assigned,
      capacity: area.capacity,
      openPlaces,
      reason: openPlaces > 0 && compatibleUnassigned === 0
        ? "No unassigned student matches this area's remaining rules."
        : "",
    };
  });

  return {
    eligible: movableStudents.length,
    assigned: movableStudents.length - unassigned.length,
    unassigned,
    areas,
  };
}

function moveStudentToArea(state, studentId, areaId) {
  if (typeof areaId !== "string" || !areaId) {
    throw createHttpError(400, "Choose a cleaning location.");
  }
  const student = state.students.find((item) => item.id === studentId);
  if (!student) throw createHttpError(404, "Student not found.");
  if (student.status === "Inactive") {
    throw createHttpError(409, "Only active students can be assigned to a cleaning location.");
  }
  if (student.cleaningBlocked) {
    throw createHttpError(409, "This student is blocked from cleaning area assignment.");
  }
  const area = state.areas.find((item) => item.id === areaId && item.status !== "Inactive");
  if (!area) throw createHttpError(404, "Cleaning location not found.");
  if (student.areaId === area.id) {
    student.areaName = area.name;
    return student;
  }
  if (state.students.filter((item) => item.areaId === area.id).length >= area.capacity) {
    throw createHttpError(409, `${area.name} is at capacity.`);
  }
  if (!areaAcceptsStudent(state, area, student)) {
    throw createHttpError(409, `${student.name} does not meet this location's class or gender rules.`);
  }
  const previousAreaId = student.areaId;
  student.areaId = area.id;
  student.areaName = area.name;
  areaModel.ensureAreaChief(state, previousAreaId);
  areaModel.ensureAreaChief(state, area.id);
  return student;
}

function buildSnapshot(state) {
  const counts = studentCounts(state);
  const activeAreas = state.areas.filter((area) => area.status !== "Inactive");
  const activeAreaIds = new Set(activeAreas.map((area) => area.id));
  const capacity = activeAreas.reduce((sum, area) => sum + area.capacity, 0);
  const assigned = state.students.filter((student) => activeAreaIds.has(student.areaId)).length;
  return {
    settings: state.settings,
    academicYear: state.academicYear || "",
    academicYearId: state.academicYearId || null,
    studentTables: state.studentTables || [],
    studentTableSettings: state.studentTableSettings || { boysPerTable: 15, girlsPerTable: 15 },
    studentForms: state.studentForms || [],
    studentFormResponses: state.studentFormResponses || [],
    areas: state.areas.map((area) => ({
      ...area,
      chiefStudentId: area.chiefStudentId
        || state.students.find((student) => student.areaId === area.id)?.id
        || null,
      studentCount: counts[area.id],
      students: state.students.filter((student) => student.areaId === area.id),
    })),
    students: state.students,
    totals: {
      students: state.students.length,
      areas: state.areas.length,
      activeAreas: activeAreas.length,
      assigned,
      capacity,
      available: activeAreas.reduce((sum, area) =>
        sum + Math.max(0, area.capacity - counts[area.id]), 0),
    },
  };
}

module.exports = {
  areaAcceptsStudent,
  assignStudent,
  balanceAreaAssignments,
  buildSnapshot,
  moveStudentToArea,
  studentCounts,
};

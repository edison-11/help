const { randomInt, randomUUID } = require("node:crypto");
const {
  DEFAULT_ACADEMIC_YEAR_ID,
  DEFAULT_CLASS_IDS,
  DEFAULT_SCHOOL_ID,
  getPool,
} = require("../config/db");
const { createHttpError } = require("../middleware/validationMiddleware");
const { ensureAreaChief } = require("../models/areaModel");
const { validateWeekStart } = require("./dateValidation");

const genderRules = new Set(["BOTH", "GIRLS_ONLY", "BOYS_ONLY"]);
const assignmentModes = new Set(["WEEKLY_ROTATION", "FIXED"]);
const testSchedules = new Map();

function classOptionsForTests() {
  return [...DEFAULT_CLASS_IDS.entries()].map(([name, id]) => ({
    id,
    name,
    classLevel: name.slice(0, 2),
  }));
}

async function getClasses(state) {
  if (state?.classes?.length) {
    return state.classes.map((item) => ({
      id: item.id,
      name: item.name,
      classLevel: item.name.slice(0, 2),
    }));
  }
  if (process.env.NODE_ENV === "test") return classOptionsForTests();

  const [rows] = await getPool().execute(
    `SELECT id, class_name, class_level
     FROM classes
     WHERE school_id = ? AND academic_year_id = ? AND status = 'Active'
     ORDER BY class_level, class_name`,
    [DEFAULT_SCHOOL_ID, DEFAULT_ACADEMIC_YEAR_ID],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.class_name,
    classLevel: row.class_level || row.class_name.slice(0, 2),
  }));
}

async function getOptions(state) {
  const classes = await getClasses(state);
  return {
    classes,
    areas: state.areas
      .filter((area) => area.status !== "Inactive" && (area.schoolId || DEFAULT_SCHOOL_ID) === DEFAULT_SCHOOL_ID)
      .map((area) => ({
        id: area.id,
        name: area.name,
        location: area.location || "",
        schoolId: area.schoolId || DEFAULT_SCHOOL_ID,
        genderRestriction: area.genderRule || "Any",
        boysRequired: area.boysRequired,
        girlsRequired: area.girlsRequired,
        capacity: area.capacity,
        status: area.status || "Active",
        teamRule: area.teamRule || "",
        classStreams: area.classStreams || [],
      })),
  };
}

function requireInteger(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw createHttpError(400, `${label} must be a whole number between ${min} and ${max}.`);
  }
  return value;
}

function validateInput(input, state, classes) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw createHttpError(400, "Provide automatic assignment settings.");
  }
  const weekStart = validateWeekStart(input.weekStart);
  const classIds = input.classIds;
  const areas = input.areas;
  if (!Array.isArray(classIds) || classIds.length === 0 || classIds.some((id) => typeof id !== "string")) {
    throw createHttpError(400, "Select at least one class.");
  }
  if (new Set(classIds).size !== classIds.length) {
    throw createHttpError(400, "A class cannot be selected more than once.");
  }
  const availableClasses = new Set(classes.map((item) => item.id));
  if (classIds.some((id) => !availableClasses.has(id))) {
    throw createHttpError(400, "One or more selected classes are not available for this school.");
  }
  if (!Array.isArray(areas) || areas.length === 0) {
    throw createHttpError(400, "Select at least one cleaning area.");
  }
  const rawSettings = input.settings;
  if (!rawSettings || typeof rawSettings !== "object" || Array.isArray(rawSettings)) {
    throw createHttpError(400, "Provide valid additional assignment settings.");
  }
  const maxStudentsPerArea = requireInteger(
    rawSettings.maxStudentsPerArea,
    "Maximum students per area",
    1,
    10000,
  );
  const autoBalance = rawSettings.autoBalance === undefined ? true : rawSettings.autoBalance;
  const preventDuplicate = rawSettings.preventDuplicate === undefined ? true : rawSettings.preventDuplicate;
  const autoSelectStudents = rawSettings.autoSelectStudents === undefined
    ? false
    : rawSettings.autoSelectStudents;
  const replaceExisting = rawSettings.replaceExisting === undefined
    ? false
    : rawSettings.replaceExisting;
  const assignmentMode = rawSettings.assignmentMode === undefined
    ? "WEEKLY_ROTATION"
    : rawSettings.assignmentMode;
  if (typeof autoBalance !== "boolean"
    || typeof preventDuplicate !== "boolean"
    || typeof autoSelectStudents !== "boolean"
    || typeof replaceExisting !== "boolean") {
    throw createHttpError(400, "Choose valid automatic balancing and duplicate-assignment settings.");
  }
  if (replaceExisting && !autoSelectStudents) {
    throw createHttpError(400, "Replacing existing assignments requires automatic student selection.");
  }
  if (!assignmentModes.has(assignmentMode)) {
    throw createHttpError(400, "Choose Weekly Rotation or Fixed Areas as the assignment mode.");
  }

  const selectedAreas = new Set();
  const manualSelection = !autoSelectStudents && areas.every((config) =>
    config && Object.prototype.hasOwnProperty.call(config, "studentIds"),
  );
  const selectedClassLevels = classes
    .filter((item) => classIds.includes(item.id) && item.name === item.classLevel)
    .map((item) => item.classLevel);
  const studentsToReassignIds = new Set(manualSelection
    ? areas.flatMap((config) => Array.isArray(config?.studentIds) ? config.studentIds : [])
    : state.students
      .filter((student) => student.status !== "Inactive"
        && !student.cleaningBlocked
        && (!autoSelectStudents || replaceExisting || !student.areaId)
        && (classIds.includes(classIdForStudent(student)) || selectedClassLevels.includes(student.classLevel)))
      .map((student) => student.id));
  const manuallyAssignedStudentIds = new Set();
  const areaConfigs = areas.map((config) => {
    if (!config || typeof config.areaId !== "string" || selectedAreas.has(config.areaId)) {
      throw createHttpError(400, "Each cleaning area can be added only once.");
    }
    selectedAreas.add(config.areaId);
    const area = state.areas.find((item) =>
      item.id === config.areaId
      && item.status !== "Inactive"
      && (item.schoolId || DEFAULT_SCHOOL_ID) === DEFAULT_SCHOOL_ID,
    );
    if (!area) throw createHttpError(400, "One or more selected cleaning areas are unavailable.");
    const areaClassIds = config.classIds === undefined ? classIds : config.classIds;
    if (!Array.isArray(areaClassIds) || areaClassIds.length === 0
      || areaClassIds.some((id) => typeof id !== "string" || !classIds.includes(id))) {
      throw createHttpError(400, `Select at least one valid class for ${area.name}.`);
    }
    if (new Set(areaClassIds).size !== areaClassIds.length) {
      throw createHttpError(400, `A class can only be selected once for ${area.name}.`);
    }
    const areaClassLevels = classes
      .filter((item) => areaClassIds.includes(item.id) && item.name === item.classLevel)
      .map((item) => item.classLevel);

    const retainedStudents = state.students.filter((student) =>
      student.areaId === area.id && !studentsToReassignIds.has(student.id),
    );
    const retainedStudentCount = retainedStudents.length;
    const availableCapacity = Math.max(0, area.capacity - retainedStudentCount);
    const configuredMaximum = autoSelectStudents
      ? area.capacity
      : config.maxStudents === undefined
        ? Math.min(maxStudentsPerArea, area.capacity)
        : requireInteger(config.maxStudents, `${area.name} maximum students`, 1, area.capacity);
    const areaMaximum = Math.min(configuredMaximum, availableCapacity);

    const genderRule = autoSelectStudents
      ? area.genderRule === "Female"
        ? "GIRLS_ONLY"
        : area.genderRule === "Male"
          ? "BOYS_ONLY"
          : "BOTH"
      : config.genderRule;
    if (!genderRules.has(genderRule)) {
      throw createHttpError(400, `Choose a valid gender rule for ${area.name}.`);
    }
    if (autoSelectStudents) {
      const maxStudents = areaMaximum;
      if (Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired)) {
        const alreadyAssignedBoys = retainedStudents.filter((student) => student.gender === "Male").length;
        const alreadyAssignedGirls = retainedStudents.filter((student) => student.gender === "Female").length;
        const boys = Math.max(0, area.boysRequired - alreadyAssignedBoys);
        const girls = Math.max(0, area.girlsRequired - alreadyAssignedGirls);
        const totalStudents = boys + girls;
        if (totalStudents > maxStudents) {
          throw createHttpError(400, `${area.name} has ${maxStudents} open places, which cannot fit its ${totalStudents} remaining boy and girl places.`);
        }
        if ((genderRule === "GIRLS_ONLY" && boys > 0)
          || (genderRule === "BOYS_ONLY" && girls > 0)
          || (area.genderRule === "Male" && girls > 0)
          || (area.genderRule === "Female" && boys > 0)) {
          throw createHttpError(400, `${area.name} gender rules conflict with its configured boy and girl places.`);
        }
        return { area, areaId: area.id, classIds: areaClassIds, classLevels: areaClassLevels, genderRule, maxStudents, totalStudents, girls, boys, quotaConfigured: true, retainedStudents };
      }
      return {
        area,
        areaId: area.id,
        classIds: areaClassIds,
        classLevels: areaClassLevels,
        genderRule,
        maxStudents,
        totalStudents: 0,
        girls: 0,
        boys: 0,
        quotaConfigured: false,
        retainedStudents,
      };
    }
    if (manualSelection) {
      const studentIds = config.studentIds;
      if (!Array.isArray(studentIds) || studentIds.some((id) => typeof id !== "string")) {
        throw createHttpError(400, `Provide valid selected students for ${area.name}.`);
      }
      if (new Set(studentIds).size !== studentIds.length) {
        throw createHttpError(400, `A student can only be selected once for ${area.name}.`);
      }
      if (studentIds.length > areaMaximum) {
        throw createHttpError(400, `${area.name} has capacity for only ${areaMaximum} selected students after keeping existing assignments.`);
      }
      const studentsForArea = studentIds.map((studentId) => {
        if (manuallyAssignedStudentIds.has(studentId)) {
          throw createHttpError(400, "A student cannot be assigned to more than one cleaning area.");
        }
        manuallyAssignedStudentIds.add(studentId);
        const student = state.students.find((item) => item.id === studentId);
        if (!student
          || student.status === "Inactive"
          || student.cleaningBlocked
          || (student.schoolId || DEFAULT_SCHOOL_ID) !== DEFAULT_SCHOOL_ID
          || (!areaClassIds.includes(classIdForStudent(student)) && !areaClassLevels.includes(student.classLevel))
          || (!classIds.includes(classIdForStudent(student))
            && !selectedClassLevels.includes(student.classLevel))) {
          throw createHttpError(400, `A selected student for ${area.name} is not active in the selected classes.`);
        }
        if ((genderRule === "GIRLS_ONLY" && student.gender !== "Female")
          || (genderRule === "BOYS_ONLY" && student.gender !== "Male")
          || (area.genderRule === "Female" && student.gender !== "Female")
          || (area.genderRule === "Male" && student.gender !== "Male")) {
          throw createHttpError(400, `${student.name} does not meet the gender rule for ${area.name}.`);
        }
        if (area.classStreams?.length && !area.classStreams.includes(student.classStream)) {
          throw createHttpError(400, `${student.name} is not eligible for ${area.name}.`);
        }
        return student;
      });
      if (area.teamRule === "FEMALE_1_MALE_3") {
        const countsByClass = new Map();
        for (const student of studentsForArea) {
          const classId = classIdForStudent(student);
          const counts = countsByClass.get(classId) || { Female: 0, Male: 0 };
          counts[student.gender] = (counts[student.gender] || 0) + 1;
          if (counts.Female > 1 || counts.Male > 3) {
            throw createHttpError(400, `${area.name} allows at most one girl and three boys from each class.`);
          }
          countsByClass.set(classId, counts);
        }
      }
      return {
        area,
        areaId: area.id,
        classIds: areaClassIds,
        classLevels: areaClassLevels,
        genderRule,
        studentIds,
        students: studentsForArea,
        totalStudents: studentIds.length,
        girls: studentsForArea.filter((student) => student.gender === "Female").length,
        boys: studentsForArea.filter((student) => student.gender === "Male").length,
        retainedStudents,
      };
    }
    const totalStudents = requireInteger(config.totalStudents, `${area.name} student count`, 1, 10000);
    if (totalStudents > areaMaximum) {
      throw createHttpError(400, `${area.name} has capacity for only ${areaMaximum} students after keeping existing assignments.`);
    }
    const girls = requireInteger(config.girls, `${area.name} girls`, 0, totalStudents);
    const boys = requireInteger(config.boys, `${area.name} boys`, 0, totalStudents);
    if (girls + boys !== totalStudents) {
      throw createHttpError(400, `Girls and boys for ${area.name} must add up to ${totalStudents}.`);
    }
    const areaHasQuotas = Number.isInteger(area.boysRequired) && Number.isInteger(area.girlsRequired);
    if (areaHasQuotas && (boys !== area.boysRequired || girls !== area.girlsRequired)) {
      throw createHttpError(400, `${area.name} must use its configured quota: ${area.girlsRequired} girls and ${area.boysRequired} boys.`);
    }
    if (genderRule === "GIRLS_ONLY" && (girls !== totalStudents || boys !== 0)) {
      throw createHttpError(400, `${area.name} is Girls Only; all assigned students must be girls.`);
    }
    if (genderRule === "BOYS_ONLY" && (boys !== totalStudents || girls !== 0)) {
      throw createHttpError(400, `${area.name} is Boys Only; all assigned students must be boys.`);
    }
    if (area.genderRule === "Male" && girls > 0) {
      throw createHttpError(400, `${area.name} is configured for boys only.`);
    }
    if (area.genderRule === "Female" && boys > 0) {
      throw createHttpError(400, `${area.name} is configured for girls only.`);
    }
    return { area, areaId: area.id, classIds: areaClassIds, classLevels: areaClassLevels, genderRule, maxStudents: areaMaximum, totalStudents, girls, boys, quotaConfigured: areaHasQuotas, retainedStudents };
  });
  if (manualSelection && !areaConfigs.some((area) => area.studentIds.length > 0)) {
    throw createHttpError(400, "Select at least one student for the cleaning assignments.");
  }
  if (autoSelectStudents) {
    const requiredPlaces = areaConfigs.reduce((total, area) =>
      total + (area.quotaConfigured ? area.totalStudents : 0), 0);
    const availableStudents = state.students.filter((student) =>
      student.status !== "Inactive"
      && !student.cleaningBlocked
      && (student.schoolId || DEFAULT_SCHOOL_ID) === DEFAULT_SCHOOL_ID
      && (replaceExisting || !student.areaId)
      && (classIds.includes(classIdForStudent(student)) || selectedClassLevels.includes(student.classLevel)),
    ).length;
    if (requiredPlaces > availableStudents) {
      const difference = requiredPlaces - availableStudents;
      const studentLabel = availableStudents === 1 ? "eligible student is" : "eligible students are";
      const differenceLabel = difference === 1 ? "student" : "students";
      throw createHttpError(409, `Selected areas require ${requiredPlaces} quota places, but only ${availableStudents} ${studentLabel} available. Add exactly ${difference} eligible ${differenceLabel}, or reduce total quota places by exactly ${difference}.`);
    }
  }

  return {
    weekStart,
    classIds,
    classLevels: selectedClassLevels,
    areaConfigs,
    quotaAssignment: areaConfigs.some((area) => area.quotaConfigured),
    manualSelection,
    settings: {
      autoBalance,
      preventDuplicate,
      autoSelectStudents,
      replaceExisting,
      assignmentMode,
      maxStudentsPerArea,
    },
  };
}

function classIdForStudent(student) {
  return student.classId || DEFAULT_CLASS_IDS.get(student.classStream || student.classLevel);
}

function matchesSelectedClasses(student, configuration) {
  return configuration.classIds.includes(classIdForStudent(student))
    || configuration.classLevels.includes(student.classLevel);
}

function matchesAreaClasses(student, areaConfig, configuration) {
  const allowedIds = areaConfig.classIds || configuration.classIds;
  const allowedLevels = areaConfig.classLevels || configuration.classLevels;
  return allowedIds.includes(classIdForStudent(student))
    || allowedLevels.includes(student.classLevel);
}

function matchesQuotaSlot(student, slot, areaConfig, configuration) {
  return student.gender === slot.gender
    && matchesAreaClasses(student, areaConfig, configuration)
    && (!areaConfig.area.classStreams?.length || areaConfig.area.classStreams.includes(student.classStream))
    && (areaConfig.genderRule === "BOTH"
      || (areaConfig.genderRule === "GIRLS_ONLY" && slot.gender === "Female")
      || (areaConfig.genderRule === "BOYS_ONLY" && slot.gender === "Male"))
    && (areaConfig.area.genderRule !== "Female" || slot.gender === "Female")
    && (areaConfig.area.genderRule !== "Male" || slot.gender === "Male");
}

function studentIdsToReassign(state, configuration, plan) {
  if (configuration.manualSelection) return [...new Set(plan.map(({ student }) => student.id))];
  return state.students
    .filter((student) => student.status !== "Inactive"
      && !student.cleaningBlocked
      && matchesSelectedClasses(student, configuration))
    .filter((student) => !configuration.settings.autoSelectStudents
      || configuration.settings.replaceExisting
      || !student.areaId)
    .map((student) => student.id);
}

function updateStudentAreaRoster(state, configuration, plan) {
  const selectedStudentIds = new Set(studentIdsToReassign(state, configuration, plan));
  for (const student of state.students) {
    if (selectedStudentIds.has(student.id)) {
      student.areaId = null;
      student.areaName = "";
    }
  }
  for (const { student, areaId } of plan) {
    student.areaId = areaId;
    student.areaName = state.areas.find((area) => area.id === areaId)?.name || "";
  }
  for (const area of state.areas) ensureAreaChief(state, area.id);
}

function seededStudentOrder(student, weekStart) {
  const value = `${weekStart}:${student.id}`;
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildSlots(areaConfigs, autoBalance) {
  const slots = [];
  if (!autoBalance) {
    for (const config of areaConfigs) {
      for (let index = 0; index < config.girls; index += 1) slots.push({ areaId: config.areaId, gender: "Female" });
      for (let index = 0; index < config.boys; index += 1) slots.push({ areaId: config.areaId, gender: "Male" });
    }
    return slots;
  }

  const maximumCount = Math.max(...areaConfigs.map((config) => config.totalStudents));
  for (let index = 0; index < maximumCount; index += 1) {
    for (const config of areaConfigs) {
      if (index < config.girls) slots.push({ areaId: config.areaId, gender: "Female" });
      else if (index < config.totalStudents) slots.push({ areaId: config.areaId, gender: "Male" });
    }
  }
  return slots;
}

function shuffle(items) {
  const shuffledItems = [...items];
  for (let index = shuffledItems.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [shuffledItems[index], shuffledItems[swapIndex]] = [shuffledItems[swapIndex], shuffledItems[index]];
  }
  return shuffledItems;
}

function unassignedPlanItem(student, reason) {
  return {
    id: randomUUID(),
    student,
    classId: classIdForStudent(student) || null,
    areaId: null,
    status: "Unassigned",
    reason,
  };
}

function buildRandomPlan(eligibleStudents, configuration, previousAreaByStudent) {
  const capacities = new Map(configuration.areaConfigs.map((area) => [
    area.areaId,
    area.maxStudents,
  ]));

  const candidatesForStudent = (student) => configuration.areaConfigs.filter((areaConfig) =>
    matchesAreaClasses(student, areaConfig, configuration)
    && (!configuration.settings.replaceExisting || !student.areaId || areaConfig.areaId !== student.areaId)
    && (areaConfig.genderRule === "BOTH"
      || (areaConfig.genderRule === "GIRLS_ONLY" && student.gender === "Female")
      || (areaConfig.genderRule === "BOYS_ONLY" && student.gender === "Male"))
    && (areaConfig.area.genderRule !== "Female" || student.gender === "Female")
    && (areaConfig.area.genderRule !== "Male" || student.gender === "Male")
    && (!areaConfig.area.classStreams?.length || areaConfig.area.classStreams.includes(student.classStream)),
  );
  const studentsToAssign = shuffle(eligibleStudents)
    .sort((left, right) => candidatesForStudent(left).length - candidatesForStudent(right).length);
  const placements = new Map();
  const occupantsByArea = new Map(configuration.areaConfigs.map((areaConfig) => [areaConfig.areaId, []]));
  const assignedByAreaAndClass = new Map(configuration.areaConfigs.map((areaConfig) => {
    const classCounts = new Map();
    for (const student of areaConfig.retainedStudents || []) {
      const classId = classIdForStudent(student);
      const counts = classCounts.get(classId) || { Female: 0, Male: 0 };
      if (student.gender === "Female" || student.gender === "Male") counts[student.gender] += 1;
      classCounts.set(classId, counts);
    }
    return [areaConfig.areaId, classCounts];
  }));
  function canPlaceInArea(student, areaConfig) {
    if (areaConfig.area.teamRule !== "FEMALE_1_MALE_3") return true;
    const classId = classIdForStudent(student);
    const retained = assignedByAreaAndClass.get(areaConfig.areaId)?.get(classId) || { Female: 0, Male: 0 };
    const planned = occupantsByArea.get(areaConfig.areaId)
      .filter((occupant) => classIdForStudent(occupant) === classId);
    const girls = retained.Female + planned.filter((occupant) => occupant.gender === "Female").length;
    const boys = retained.Male + planned.filter((occupant) => occupant.gender === "Male").length;
    if (student.gender === "Female") return girls < 1;
    if (student.gender === "Male") return boys < 3;
    return false;
  }

  function tryPlace(student, visited, blockedAreaId = null) {
    if (visited.has(student.id)) return false;
    visited.add(student.id);
    let candidateAreas = candidatesForStudent(student);
    candidateAreas = shuffle(candidateAreas).sort((left, right) => {
      const leftLoad = occupantsByArea.get(left.areaId).length / capacities.get(left.areaId);
      const rightLoad = occupantsByArea.get(right.areaId).length / capacities.get(right.areaId);
      if (leftLoad !== rightLoad) return leftLoad - rightLoad;
      if (configuration.settings.preventDuplicate && configuration.settings.assignmentMode === "WEEKLY_ROTATION") {
        const previousAreaId = previousAreaByStudent.get(student.id) || student.areaId;
        return Number(left.areaId === previousAreaId) - Number(right.areaId === previousAreaId);
      }
      return 0;
    });

    for (const areaConfig of candidateAreas) {
      if (areaConfig.areaId === blockedAreaId) continue;
      const occupants = occupantsByArea.get(areaConfig.areaId);
      if (occupants.length < capacities.get(areaConfig.areaId) && canPlaceInArea(student, areaConfig)) {
        occupants.push(student);
        placements.set(student.id, areaConfig.areaId);
        return true;
      }
      for (const displaced of [...occupants]) {
        const previousIndex = occupants.indexOf(displaced);
        occupants.splice(previousIndex, 1);
        placements.delete(displaced.id);
        if (canPlaceInArea(student, areaConfig) && tryPlace(displaced, new Set(visited), areaConfig.areaId)) {
          occupants.push(student);
          placements.set(student.id, areaConfig.areaId);
          return true;
        }
        occupants.splice(previousIndex, 0, displaced);
        placements.set(displaced.id, areaConfig.areaId);
      }
    }
    return false;
  }

  const unassigned = [];
  for (const student of studentsToAssign) {
    if (tryPlace(student, new Set())) continue;
    const candidates = candidatesForStudent(student);
    unassigned.push(unassignedPlanItem(student, candidates.length
      ? "The selected areas have no remaining capacity or eligible places."
      : configuration.settings.replaceExisting
        ? "No other selected area accepts this student's gender or class."
        : "No selected area accepts this student's gender or class."));
  }

  const assignments = [...placements].map(([studentId, areaId]) => {
    const student = eligibleStudents.find((item) => item.id === studentId);
    const areaConfig = configuration.areaConfigs.find((item) => item.areaId === areaId);
    areaConfig.totalStudents += 1;
    if (student.gender === "Female") areaConfig.girls += 1;
    if (student.gender === "Male") areaConfig.boys += 1;
    return { id: randomUUID(), student, classId: classIdForStudent(student) || null, areaId, status: "Assigned", reason: null };
  });
  return [...assignments, ...unassigned];
}

async function getPreviousAreas(weekStart) {
  if (process.env.NODE_ENV === "test") {
    const previous = new Map();
    for (const schedule of [...testSchedules.values()].sort((left, right) =>
      right.weekStart.localeCompare(left.weekStart),
    )) {
      if (schedule.weekStart >= weekStart) continue;
      for (const assignment of schedule.assignments) {
        if (assignment.areaId && !previous.has(assignment.studentId)) {
          previous.set(assignment.studentId, assignment.areaId);
        }
      }
    }
    return previous;
  }

  const [rows] = await getPool().execute(
    `SELECT assignment.student_id, assignment.area_id
     FROM weekly_assignments AS assignment
     JOIN weekly_schedules AS schedule ON schedule.id = assignment.schedule_id
     WHERE schedule.school_id = ? AND schedule.week_start < ? AND assignment.area_id IS NOT NULL
     ORDER BY schedule.week_start DESC`,
    [DEFAULT_SCHOOL_ID, weekStart],
  );
  const previous = new Map();
  for (const row of rows) {
    if (!previous.has(row.student_id)) previous.set(row.student_id, row.area_id);
  }
  return previous;
}

function buildPlan(state, configuration, previousAreaByStudent) {
  const selectedClassIds = new Set(configuration.classIds);
  const selectedClassLevels = new Set(configuration.classLevels);
  const eligibleStudents = state.students.filter((student) =>
    student.status !== "Inactive"
    && !student.cleaningBlocked
    && (student.schoolId || DEFAULT_SCHOOL_ID) === DEFAULT_SCHOOL_ID
    && (!configuration.settings.autoSelectStudents
      || configuration.settings.replaceExisting
      || !student.areaId)
    && (selectedClassIds.has(classIdForStudent(student))
      || selectedClassLevels.has(student.classLevel)),
  );
  if (configuration.manualSelection) {
    return configuration.areaConfigs.flatMap((area) => area.students.map((student) => ({
      id: randomUUID(),
      student,
      classId: classIdForStudent(student) || null,
      areaId: area.areaId,
      status: "Assigned",
      reason: null,
    })));
  }
  if (configuration.settings.autoSelectStudents && eligibleStudents.length === 0) {
    throw createHttpError(409, configuration.settings.replaceExisting
      ? "The selected classes have no active eligible students to assign."
      : "The selected classes have no unassigned active students to assign.");
  }
  if (configuration.settings.autoSelectStudents && !configuration.quotaAssignment) {
    return buildRandomPlan(eligibleStudents, configuration, previousAreaByStudent);
  }
  if (!configuration.settings.autoSelectStudents) {
    const demand = configuration.areaConfigs.reduce((counts, area) => ({
      Female: counts.Female + area.girls,
      Male: counts.Male + area.boys,
    }), { Female: 0, Male: 0 });
    for (const gender of ["Female", "Male"]) {
      const available = eligibleStudents.filter((student) => student.gender === gender).length;
      if (demand[gender] > available) {
        const label = gender === "Female" ? "girls" : "boys";
        throw createHttpError(409, `The selected classes have ${available} ${label}, but the area configuration needs ${demand[gender]}.`);
      }
    }

    for (const area of configuration.areaConfigs) {
      const streamEligible = (student) =>
        !area.area.classStreams?.length || area.area.classStreams.includes(student.classStream);
      for (const [gender, requestedCount] of [["Female", area.girls], ["Male", area.boys]]) {
        const available = eligibleStudents.filter((student) =>
          student.gender === gender
          && matchesAreaClasses(student, area, configuration)
          && streamEligible(student),
        ).length;
        if (requestedCount > available) {
          const label = gender === "Female" ? "girls" : "boys";
          throw createHttpError(409, `${area.area.name} has ${available} eligible ${label} from the selected classes, but needs ${requestedCount}.`);
        }
      }
    }
  }

  const plan = [];
  const assignedStudents = new Set();
  const assignedByAreaAndClass = new Map(configuration.areaConfigs.map((areaConfig) => {
    const classCounts = new Map();
    for (const student of areaConfig.retainedStudents || []) {
      const classId = classIdForStudent(student);
      const counts = classCounts.get(classId) || { Female: 0, Male: 0 };
      if (student.gender === "Female" || student.gender === "Male") counts[student.gender] += 1;
      classCounts.set(classId, counts);
    }
    return [areaConfig.areaId, classCounts];
  }));
  const rotationSeed = configuration.settings.assignmentMode === "FIXED"
    ? "FIXED"
    : configuration.weekStart;
  const studentOrder = new Map(eligibleStudents.map((student) => [
    student.id,
    seededStudentOrder(student, rotationSeed),
  ]));
  const areaConfigsById = new Map(configuration.areaConfigs.map((item) => [item.areaId, item]));
  const slotAvailability = new Map(configuration.areaConfigs.map((areaConfig) => {
    const availableByGender = {};
    for (const gender of ["Female", "Male"]) {
      availableByGender[gender] = eligibleStudents.filter((student) =>
        matchesQuotaSlot(student, { gender }, areaConfig, configuration)
        && (!configuration.settings.replaceExisting || !student.areaId || student.areaId !== areaConfig.areaId),
      ).length;
    }
    return [areaConfig.areaId, availableByGender];
  }));
  const slots = buildSlots(configuration.areaConfigs, configuration.settings.autoBalance)
    .map((slot, index) => ({
      slot,
      index,
      available: slotAvailability.get(slot.areaId)?.[slot.gender] || 0,
    }))
    .sort((left, right) => left.available - right.available || left.index - right.index)
    .map(({ slot }) => slot);
  const unfilledQuotaSlots = [];

  for (const slot of slots) {
    const areaConfig = areaConfigsById.get(slot.areaId);
    const existingAreaClassCounts = assignedByAreaAndClass.get(slot.areaId) || new Map();
    let candidates = eligibleStudents.filter((student) =>
      !assignedStudents.has(student.id)
      && matchesQuotaSlot(student, slot, areaConfig, configuration)
      && (!configuration.settings.replaceExisting || !student.areaId || student.areaId !== slot.areaId)
      && (areaConfig.area.teamRule !== "FEMALE_1_MALE_3"
        || (slot.gender === "Female" && (existingAreaClassCounts.get(classIdForStudent(student))?.Female || 0) < 1)
        || (slot.gender === "Male" && (existingAreaClassCounts.get(classIdForStudent(student))?.Male || 0) < 3)),
    );
    if (!configuration.settings.replaceExisting
      && configuration.settings.preventDuplicate
      && configuration.settings.assignmentMode === "WEEKLY_ROTATION") {
      const alternatives = candidates.filter((student) => {
        const previousAreaId = previousAreaByStudent.get(student.id) || student.areaId;
        return previousAreaId !== slot.areaId;
      });
      if (alternatives.length > 0) candidates = alternatives;
    }
    if (configuration.settings.autoBalance) {
      candidates.sort((left, right) => {
        if (configuration.settings.replaceExisting) {
          const leftAlreadyHere = left.areaId === slot.areaId;
          const rightAlreadyHere = right.areaId === slot.areaId;
          if (leftAlreadyHere !== rightAlreadyHere) return leftAlreadyHere ? -1 : 1;
        }
        const classId = classIdForStudent(left);
        const areaCounts = assignedByAreaAndClass.get(slot.areaId) || new Map();
        const leftClassCounts = areaCounts.get(classId) || { Female: 0, Male: 0 };
        const rightClassCounts = areaCounts.get(classIdForStudent(right)) || { Female: 0, Male: 0 };
        return (leftClassCounts.Female + leftClassCounts.Male) - (rightClassCounts.Female + rightClassCounts.Male)
          || studentOrder.get(left.id) - studentOrder.get(right.id);
      });
    } else {
      candidates.sort((left, right) => {
        if (configuration.settings.replaceExisting) {
          const leftAlreadyHere = left.areaId === slot.areaId;
          const rightAlreadyHere = right.areaId === slot.areaId;
          if (leftAlreadyHere !== rightAlreadyHere) return leftAlreadyHere ? -1 : 1;
        }
        return studentOrder.get(left.id) - studentOrder.get(right.id);
      });
    }
    const student = candidates[0];
    if (!student) {
      unfilledQuotaSlots.push(slot);
      continue;
    }
    assignedStudents.add(student.id);
    const classId = classIdForStudent(student) || null;
    const areaCounts = assignedByAreaAndClass.get(slot.areaId) || new Map();
    const classCounts = areaCounts.get(classId) || { Female: 0, Male: 0 };
    classCounts[slot.gender] += 1;
    areaCounts.set(classId, classCounts);
    assignedByAreaAndClass.set(slot.areaId, areaCounts);
    plan.push({
      id: randomUUID(),
      student,
      classId,
      areaId: slot.areaId,
      status: "Assigned",
      reason: null,
    });
  }
  if (unfilledQuotaSlots.length) {
    const unfilledByArea = new Map();
    for (const slot of unfilledQuotaSlots) {
      const areaConfig = areaConfigsById.get(slot.areaId);
      const counts = unfilledByArea.get(slot.areaId) || { name: areaConfig.area.name, girls: 0, boys: 0 };
      if (slot.gender === "Female") counts.girls += 1;
      else counts.boys += 1;
      unfilledByArea.set(slot.areaId, counts);
    }
    const areaSummary = [...unfilledByArea.values()].map(({ name, girls, boys }) =>
      `${name}: ${girls} girls, ${boys} boys`).join("; ");
    const placeLabel = unfilledQuotaSlots.length === 1 ? "place remains" : "places remain";
    const studentLabel = unfilledQuotaSlots.length === 1 ? "student" : "students";
    throw createHttpError(409, `${unfilledQuotaSlots.length} configured ${placeLabel} unmatched (${areaSummary}). Adjust the listed area/class rules, reduce required counts by ${unfilledQuotaSlots.length}, or select ${unfilledQuotaSlots.length} more eligible ${studentLabel}.`);
  }
  const flexibleAreas = configuration.areaConfigs.filter((area) => !area.quotaConfigured);
  if (configuration.settings.autoSelectStudents) {
    const quotaAssignedIds = new Set(plan.map((assignment) => assignment.student.id));
    const remainingStudents = eligibleStudents.filter((student) => !quotaAssignedIds.has(student.id));
    const flexibleConfiguration = { ...configuration, areaConfigs: flexibleAreas };
    const flexiblePlan = flexibleConfiguration.areaConfigs.length
      ? buildRandomPlan(remainingStudents, flexibleConfiguration, previousAreaByStudent)
      : [];
    const combinedPlan = [...plan, ...flexiblePlan];
    const assignedIds = new Set(combinedPlan
      .filter((assignment) => assignment.status === "Assigned")
      .map((assignment) => assignment.student.id));
    const unassignedByStudent = new Map(combinedPlan
      .filter((assignment) => assignment.status === "Unassigned")
      .map((assignment) => [assignment.student.id, assignment]));
    const unassignedStudents = eligibleStudents
      .filter((student) => !assignedIds.has(student.id))
      .map((student) => unassignedByStudent.get(student.id)
        || unassignedPlanItem(student, "The selected areas have no matching configured places left."));
    return [
      ...combinedPlan.filter((assignment) => assignment.status === "Assigned"),
      ...unassignedStudents,
    ];
  }
  return plan;
}

function toScheduleResult(scheduleId, weekStart, plan, configuration) {
  return {
    id: scheduleId,
    weekStart,
    createdAt: new Date().toISOString(),
    assignments: plan.map(({ id, student, areaId, status, reason }) => ({
      id,
      studentId: student.id,
      studentNumber: student.studentNumber,
      studentName: student.name,
      classLevel: student.classLevel,
      classStream: student.classStream,
      gender: student.gender,
      areaId,
      areaName: configuration.areaConfigs.find((item) => item.areaId === areaId)?.area.name || "",
      status,
      reason,
    })),
    totals: {
      students: plan.length,
      assigned: plan.filter((item) => item.status === "Assigned").length,
      unassigned: plan.filter((item) => item.status === "Unassigned").length,
    },
    configuration: {
      classes: configuration.classIds.length,
      areas: configuration.areaConfigs.map((item) => ({
        areaId: item.areaId,
        areaName: item.area.name,
        genderRule: item.genderRule,
        totalStudents: item.totalStudents,
        girls: item.girls,
        boys: item.boys,
      })),
      settings: configuration.settings,
    },
  };
}

async function generateAssignments(state, input) {
  const configuration = validateInput(input, state, await getClasses(state));
  const pool = process.env.NODE_ENV === "test" ? null : getPool();
  const previousAreas = await getPreviousAreas(configuration.weekStart);
  const plan = buildPlan(state, configuration, previousAreas);
  const scheduleId = randomUUID();

  if (!pool) {
    const result = toScheduleResult(scheduleId, configuration.weekStart, plan, configuration);
    testSchedules.set(configuration.weekStart, result);
    updateStudentAreaRoster(state, configuration, plan);
    return result;
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO weekly_schedules (id, school_id, academic_year_id, week_start, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE created_at = VALUES(created_at)`,
      [scheduleId, DEFAULT_SCHOOL_ID, state.academicYearId || DEFAULT_ACADEMIC_YEAR_ID, configuration.weekStart, new Date()],
    );
    const [schedules] = await connection.execute(
      "SELECT id FROM weekly_schedules WHERE school_id = ? AND week_start = ? FOR UPDATE",
      [DEFAULT_SCHOOL_ID, configuration.weekStart],
    );
    const activeScheduleId = schedules[0].id;
    await connection.execute(
      "DELETE FROM weekly_assignments WHERE schedule_id = ?",
      [activeScheduleId],
    );
    const rows = plan.map(({ id, student, classId, areaId, status, reason }) => [
      id,
      activeScheduleId,
      DEFAULT_SCHOOL_ID,
      student.id,
      classId,
      areaId,
      status,
      reason,
      new Date(),
    ]);
    await connection.query(
      `INSERT INTO weekly_assignments
       (id, schedule_id, school_id, student_id, class_id, area_id, status, unassigned_reason, created_at)
       VALUES ?`,
      [rows],
    );
    const selectedStudentIds = studentIdsToReassign(state, configuration, plan);
    if (selectedStudentIds.length) {
      await connection.query(
        "UPDATE students SET area_id = NULL WHERE school_id = ? AND id IN (?)",
        [DEFAULT_SCHOOL_ID, selectedStudentIds],
      );
    }
    for (const { student, areaId } of plan) {
      await connection.execute(
        "UPDATE students SET area_id = ? WHERE school_id = ? AND id = ?",
        [areaId, DEFAULT_SCHOOL_ID, student.id],
      );
    }
    await connection.commit();
    updateStudentAreaRoster(state, configuration, plan);
    return toScheduleResult(activeScheduleId, configuration.weekStart, plan, configuration);
  } catch (error) {
    if (connection) await connection.rollback();
    throw error;
  } finally {
    connection?.release();
  }
}

module.exports = { generateAssignments, getOptions };

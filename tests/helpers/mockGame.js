"use strict";

/**
 * Builds a minimal game mock suitable for testing smartAssign / autoAssign.
 * Pass overrides to customise resources or job counts for a specific scenario.
 *
 * @param {object} opts
 * @param {object} opts.jobValues      - map of jobName -> initial value (default all 0)
 * @param {object} opts.resources      - map of resourceName -> {value, maxValue, perTickCached}
 * @param {number} opts.freeKittens    - number of unassigned kittens (default 0)
 * @param {boolean} opts.villageVisible
 * @param {number}  opts.calendarDay
 * @param {boolean} opts.timeAccelerated
 * @param {boolean} opts.autoHunt
 */
function buildMockGame(opts = {}) {
  const {
    jobValues = {},
    resources = {},
    freeKittens = 0,
    villageVisible = true,
    calendarDay = 0,
    timeAccelerated = false,
  } = opts;

  const defaultJobs = [
    { name: "farmer",     modifiers: { catnip: 1 }, unlocked: true },
    { name: "woodcutter", modifiers: {},             unlocked: true },
    { name: "miner",      modifiers: {},             unlocked: true },
    { name: "geologist",  modifiers: {},             unlocked: true },
    { name: "hunter",     modifiers: {},             unlocked: true },
    { name: "scholar",    modifiers: {},             unlocked: true },
    { name: "priest",     modifiers: {},             unlocked: true },
  ].map((j) => ({ ...j, value: jobValues[j.name] ?? 0 }));

  // Total kittens is conserved: fired kittens become free kittens.
  const totalKittens = freeKittens + defaultJobs.reduce((sum, j) => sum + j.value, 0);

  const defaultResources = {
    catnip:   { value: 500,  maxValue: 1000, perTickCached: 5 },
    wood:     { value: 500,  maxValue: 1000, perTickCached: 4 },
    minerals: { value: 500,  maxValue: 1000, perTickCached: 4 },
    coal:     { value: 200,  maxValue: 500,  perTickCached: 2 },
    iron:     { value: 200,  maxValue: 500,  perTickCached: 3 },
    manpower: { value: 100,  maxValue: 1000, perTickCached: 2 },
    science:  { value: 0,    maxValue: 5000, perTickCached: 1 },
  };

  const resMap = {};
  for (const [name, defaults] of Object.entries(defaultResources)) {
    resMap[name] = { name, ...defaults, ...(resources[name] ?? {}) };
  }

  const game = {
    villageTab: { visible: villageVisible },
    calendar:   { day: calendarDay },
    time: {
      isAccelerated: timeAccelerated,
      chronoforgeUpgrades: [],
      voidspaceUpgrades: [],
    },
    bld: {
      get: jest.fn(() => ({ val: 0, on: 0, label: "", stages: undefined, effects: {} })),
      buildingGroups: [],
    },
    space:    { planets: [] },
    religion: { zigguratUpgrades: [], transcendenceUpgrades: [] },
    getEffect:  jest.fn().mockReturnValue(0),
    msg:        jest.fn(),
    timer:      { ticksTotal: 0 },

    resPool: {
      get: jest.fn((name) => resMap[name] ?? { name, value: 0, maxValue: 0, perTickCached: 0 }),
    },

    village: {
      jobs: defaultJobs,
      getFreeKittens: jest.fn(() => totalKittens - defaultJobs.reduce((s, j) => s + j.value, 0)),
      getJob: jest.fn((name) => defaultJobs.find((j) => j.name === name)),
      hasFreeKittens: jest.fn(() => (totalKittens - defaultJobs.reduce((s, j) => s + j.value, 0)) > 0),
      assignJob: jest.fn((job, count) => {
        job.value += count;
      }),
      sim: {
        removeJob: jest.fn((name, count) => {
          const job = defaultJobs.find((j) => j.name === name);
          if (job) job.value = Math.max(0, job.value - count);
        }),
      },
    },
  };

  return game;
}

module.exports = { buildMockGame };

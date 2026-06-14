"use strict";

const { buildMockGame } = require("./helpers/mockGame");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

afterEach(() => {
  if (global.sk?.tasks) global.sk.tasks.halt();
  jest.useRealTimers();
});

function makeTasks(gameOpts = {}, modelOpts = {}) {
  global.game = buildMockGame(gameOpts);
  jest.useFakeTimers();
  const model = new SK.Model();
  const scripts = new SK.Scripts(model);
  const tasks = new SK.Tasks(model, scripts);
  Object.assign(model.auto,   modelOpts.auto   ?? {});
  Object.assign(model.option, modelOpts.option ?? {});
  // smartAssign references the global `sk`
  global.sk = { model, tasks, gui: { autoSwitch: jest.fn(), refresh: jest.fn() } };
  return { model, tasks };
}

const jobCount    = (name) => global.game.village.jobs.find((j) => j.name === name).value;
const farmerCount = ()     => jobCount("farmer");
const assignCalls = ()     => global.game.village.assignJob.mock.calls;
const removeCalls = ()     => global.game.village.sim.removeJob.mock.calls;

// ---------------------------------------------------------------------------
// autoAssign — outer dispatcher
// ---------------------------------------------------------------------------

describe("autoAssign", () => {
  it("returns false and assigns nothing when auto.assign is false", () => {
    const { tasks } = makeTasks(
      { freeKittens: 5 },
      { auto: { assign: false }, option: { assign: "woodcutter" } }
    );
    expect(tasks.autoAssign(20)).toBe(false);
    expect(assignCalls()).toHaveLength(0);
  });

  it("returns false and assigns nothing when village tab is not visible", () => {
    const { tasks } = makeTasks(
      { freeKittens: 5, villageVisible: false },
      { auto: { assign: true }, option: { assign: "woodcutter" } }
    );
    expect(tasks.autoAssign(20)).toBe(false);
    expect(assignCalls()).toHaveLength(0);
  });

  it("assigns one kitten to the named job in simple mode", () => {
    const { tasks } = makeTasks(
      { freeKittens: 3 },
      { auto: { assign: true }, option: { assign: "woodcutter" } }
    );
    expect(tasks.autoAssign(20)).toBe(true);
    const calls = assignCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0][0].name).toBe("woodcutter");
    expect(calls[0][1]).toBe(1);
  });

  it("delegates to smartAssign when mode is smart", () => {
    const { tasks } = makeTasks(
      { freeKittens: 10 },
      { auto: { assign: true }, option: { assign: "smart" } }
    );
    const spy = jest.spyOn(tasks, "smartAssign");
    tasks.autoAssign(20);
    expect(spy).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// smartAssign — existing behaviour
// ---------------------------------------------------------------------------

describe("smartAssign — existing behaviour", () => {
  it("returns false immediately on day < 0 (temporal paradox)", () => {
    const { tasks } = makeTasks({ calendarDay: -1, freeKittens: 10 });
    expect(tasks.smartAssign()).toBe(false);
    expect(assignCalls()).toHaveLength(0);
    expect(removeCalls()).toHaveLength(0);
  });

  it("distributes free kittens proportionally: woodcutter gets more than farmer", () => {
    // 20 free kittens, all jobs empty. Woodcutter target 20%, farmer target 5%.
    const { tasks } = makeTasks({ freeKittens: 20 });
    tasks.smartAssign();
    expect(jobCount("woodcutter")).toBeGreaterThan(jobCount("farmer"));
  });

  it("fires woodcutters to limit and redistributes freed workers when wood is overcapped", () => {
    // wood.value >= maxValue * 1.1 → limit set to 1, 9 woodcutters fired
    // freed kittens become available for other jobs
    const { tasks } = makeTasks({
      freeKittens: 0,
      jobValues: { woodcutter: 10 },
      resources: {
        wood:     { value: 1100, maxValue: 1000, perTickCached: 4 },
        minerals: { value: 200,  maxValue: 1000, perTickCached: 4 },
      },
    });
    tasks.smartAssign();

    expect(jobCount("woodcutter")).toBe(1);
    const fired = removeCalls().find(([name]) => name === "woodcutter");
    expect(fired).toBeDefined();
    expect(fired[1]).toBe(9);
    // freed kittens should have gone to under-minimum jobs
    expect(jobCount("miner")).toBeGreaterThan(0);
  });

  it("fires scholars to 1 when science is at capacity", () => {
    const { tasks } = makeTasks({
      jobValues: { scholar: 8 },
      resources: { science: { value: 5000, maxValue: 5000, perTickCached: 0.1 } },
    });
    tasks.smartAssign();
    expect(jobCount("scholar")).toBe(1);
  });

  it("adds a farmer via the starvation guard when catnip is negative", () => {
    // 1 free kitten, 0 farmers, catnip already negative
    const { tasks } = makeTasks({
      freeKittens: 1,
      jobValues: { woodcutter: 3 },
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: -0.5 } },
    });
    tasks.smartAssign();
    expect(farmerCount()).toBe(1);
  });

  it("does not assign extra kittens to farmers in the fill-remaining phase", () => {
    // 30 free kittens, all jobs at 0. Farmers are excluded from fill-remaining
    // so they should only receive kittens if they are below their minimum.
    // With 30 kittens, farmer minimum = floor(0.05 * 30 / 2) = 0 (floor of 0.75).
    const { tasks } = makeTasks({ freeKittens: 30 });
    tasks.smartAssign();
    expect(farmerCount()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// smartAssign — catnip positivity guard (TDD: tests 1 & 2 fail until guard is implemented)
// ---------------------------------------------------------------------------

describe("smartAssign — catnip positivity guard", () => {
  it("does not fire any farmers when removing even one would make catnip negative", () => {
    // farmer=20, perTickCached=0.1  →  nonFarmerCatnip = 0.1 - 20*1 = -19.9
    //   → farmerFloor = ceil(19.9) = 20  (can fire 0)
    // All other jobs at 0 need filling; untilNeed would normally steal from
    // farmers (highest cpe). The guard must block every steal.
    const { tasks } = makeTasks({
      freeKittens: 0,
      jobValues: { farmer: 20 },
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: 0.1 } },
    });
    tasks.smartAssign();

    expect(farmerCount()).toBe(20);
  });

  it("fires farmers only down to floor+1 to maintain a positive catnip buffer", () => {
    // farmer=10, perTickCached=2  →  nonFarmerCatnip = 2 - 10*1 = -8
    //   → rawFloor = ceil(8) = 8, farmerFloor = 8+1 = 9  (can fire only 1)
    // Other jobs need filling; untilNeed steals from farmers until floor reached.
    const { tasks } = makeTasks({
      freeKittens: 0,
      jobValues: { farmer: 10 },
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: 2 } },
    });
    tasks.smartAssign();

    expect(farmerCount()).toBe(9);
  });

  it("fires farmers freely when non-farmer catnip is sufficient to stay positive", () => {
    // farmer=10, perTickCached=15  →  nonFarmerCatnip = 15 - 10*1 = 5  (positive)
    //   → farmerFloor = 0  (guard places no restriction)
    // Other jobs need filling; farmers should be reduced normally.
    const { tasks } = makeTasks({
      freeKittens: 0,
      jobValues: { farmer: 10 },
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: 15 } },
    });
    tasks.smartAssign();

    expect(farmerCount()).toBeLessThan(10);
  });

  it("does not fire farmers when catnip is already negative", () => {
    // Bug: guard was gated on perTickCached > 0, so it never fired when already starving.
    // farmer=20, perTickCached=-0.1  →  nonFarmerCatnip = -0.1 - 20*1 = -20.1
    //   → farmerFloor = ceil(20.1) = 21  (current 20 ≤ 21, atFloor=true, nothing can be stolen)
    // Without the fix, untilNeed has no floor and steals farmers to fill other jobs.
    const { tasks } = makeTasks({
      freeKittens: 0,
      jobValues: { farmer: 20 },
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: -0.1 } },
    });
    tasks.smartAssign();

    expect(farmerCount()).toBe(20);
  });

  it("with 0 farmers and enough free kittens, assigns deficit+1 farmers immediately", () => {
    // farmer=0, perTickCached=-3  →  nonFarmerCatnip = -3 - 0*1 = -3
    //   → rawFloor = ceil(3) = 3, farmerFloor = 4
    // With 10 free kittens available, should assign 4 in one run.
    // Old code: guard gated on farmer.value > 0, so floor never computed;
    //           starvation backup only added 1 → farmerCount stayed at 1.
    const { tasks } = makeTasks({
      freeKittens: 10,
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: -3 } },
    });
    tasks.smartAssign();

    expect(farmerCount()).toBe(4);
  });

  it("adds farmers up to floor+1 when free kittens are available", () => {
    // farmer=1, perTickCached=-2  →  nonFarmerCatnip = -2 - 1*1 = -3
    //   → rawFloor = ceil(3) = 3, farmerFloor = 3+1 = 4  (need 3 more; 10 free kittens)
    // Without the +1: floor=3 → needs 2 more → total = 3.
    // With the +1:    floor=4 → needs 3 more → total = 4.
    const { tasks } = makeTasks({
      freeKittens: 10,
      jobValues: { farmer: 1 },
      resources: { catnip: { value: 100, maxValue: 1000, perTickCached: -2 } },
    });
    tasks.smartAssign();

    expect(farmerCount()).toBe(4);
  });
});

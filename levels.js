// Level definitions for Cobalt Bolometer (logical canvas: 1280 x 720)
// Gantry rail center: y = 600, emitter dish pivot: y = 578, rail x: [135, 1145].

(function () {
  const WORLD = {
    width: 1280,
    height: 720,
    chamber: {
      left: 72,
      right: 1208,
      top: 82,
      bottom: 632
    },
    rail: {
      y: 600,
      emitterY: 578,
      minX: 135,
      maxX: 1145
    }
  };

  const LEVELS = [
    {
      id: 1,
      code: "SECTOR 07-A",
      name: "Cobalt Vault Intro",
      subtitle: "Two-node bolometer calibration • No active magnetic tremors",
      moveBudget: 5,
      rigStartX: 640,
      ambientDarkness: 0.72,
      bolometers: [
        { id: "B1", label: "NODE A", x: 330, y: 152, r: 28, color: "#49c6ff" },
        { id: "B2", label: "NODE B", x: 950, y: 152, r: 28, color: "#58d6b8" }
      ],
      heatSources: [
        { id: "H1", x: 285, y: 345, r: 24, haloR: 72, tempC: 438, code: "VENT-01" },
        { id: "H2", x: 476, y: 378, r: 24, haloR: 72, tempC: 486, code: "VENT-02" },
        { id: "H3", x: 980, y: 355, r: 24, haloR: 72, tempC: 519, code: "VENT-03" }
      ],
      pillars: [
        { x: 604, y: 268, w: 72, h: 118 },
        { x: 104, y: 256, w: 68, h: 92 },
        { x: 1108, y: 256, w: 68, h: 92 }
      ],
      tremors: [],
      tips: [
        "Slide the rig with A/D & aim at NODE A or NODE B.",
        "Higher bolometer FLUX means your beam nears a hidden heat source.",
        "Exact match (heat source → node) refunds +1 MOVE."
      ]
    },
    {
      id: 2,
      code: "SECTOR 07-B",
      name: "Magnetic Fault Core",
      subtitle: "Four-node array • Active magnetic ore tremors • Strict move budget",
      moveBudget: 4,
      rigStartX: 640,
      ambientDarkness: 0.78,
      bolometers: [
        { id: "B1", label: "NODE A", x: 185, y: 222, r: 26, color: "#49c6ff" },
        { id: "B2", label: "NODE B", x: 475, y: 146, r: 26, color: "#58d6b8" },
        { id: "B3", label: "NODE C", x: 805, y: 146, r: 26, color: "#68b5ff" },
        { id: "B4", label: "NODE D", x: 1095, y: 222, r: 26, color: "#80e0ff" }
      ],
      heatSources: [
        { id: "H1", x: 258, y: 376, r: 23, haloR: 68, tempC: 564, code: "CORE-01" },
        { id: "H2", x: 470, y: 310, r: 23, haloR: 68, tempC: 612, code: "CORE-02" },
        { id: "H3", x: 640, y: 258, r: 23, haloR: 68, tempC: 688, code: "CORE-03" },
        { id: "H4", x: 805, y: 326, r: 23, haloR: 68, tempC: 597, code: "CORE-04" },
        { id: "H5", x: 1015, y: 384, r: 23, haloR: 68, tempC: 641, code: "CORE-05" }
      ],
      pillars: [
        { x: 328, y: 266, w: 56, h: 112 },
        { x: 896, y: 266, w: 56, h: 112 },
        { x: 612, y: 404, w: 56, h: 72 }
      ],
      tremors: [
        {
          id: "T1",
          kind: "shear",
          label: "SHEAR",
          x1: 215,
          y1: 225,
          x2: 1065,
          y2: 225,
          r: 22,
          speed: 0.42,
          phase: 0.15
        },
        {
          id: "T2",
          kind: "pendulum",
          label: "FAULT",
          cx: 640,
          cy: 392,
          rx: 380,
          ry: 92,
          r: 23,
          speed: 0.62,
          phase: 1.9
        },
        {
          id: "T3",
          kind: "sweeper",
          label: "SURGE",
          x1: 195,
          y1: 486,
          x2: 1085,
          y2: 486,
          dipY: 576,
          r: 21,
          speed: 0.36,
          dipPeriod: 5.4,
          phase: 0.7
        }
      ],
      tips: [
        "Time pulses between patrolling magnetic ore tremors.",
        "Slide away when the floor SURGE locks onto your rail lane.",
        "Calibrate all 4 nodes & map all 5 cores — exact matches refund +1 MOVE."
      ]
    }
  ];

  window.COBALT_WORLD = WORLD;
  window.COBALT_LEVELS = LEVELS;
})();

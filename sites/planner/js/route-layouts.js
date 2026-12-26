// Where things stand in the route picture next to the plan.
const TASHKENT_SAMARKAND = "Samarkand|Tashkent";
const SAMARKAND_BUKHARA = "Bukhara|Samarkand";
const BUKHARA_TASHKENT = "Bukhara|Tashkent";

export const LAYOUT = {
  view: [440, 640],
  sun: [86, 70, 26],
  hills: [
    "M-300 260V96L-160 70L-40 104L60 66L180 102L300 60L420 98L560 66L740 100V260Z",
    "M-300 640V166Q-60 128 140 160T440 140T740 156V1000Z",
    "M-300 640V346Q-40 306 150 336T450 312T740 330V1000Z",
    "M-300 640V530Q0 494 170 524T470 506T740 520V1000Z",
  ],
  cities: { Tashkent: { x: 312, y: 158 }, Samarkand: { x: 196, y: 338 }, Bukhara: { x: 124, y: 524 } },
  start: [312, 222],
  roads: { [TASHKENT_SAMARKAND]: "C430 276 350 388 196 412", [SAMARKAND_BUKHARA]: "C350 456 330 580 124 588" },
  back: { [BUKHARA_TASHKENT]: "M150 612C330 624 436 520 420 370S418 214 372 188" },
  plane: "M24 150C70 66 150 40 236 58",
  train: "M150 612C330 624 436 520 420 370S418 214 372 188",
  guide: "M262 470Q290 486 296 512",
  captions: { airlink: [112, 150], staylocal: [330, 330], movearound: [350, 606], experiences: [334, 496] },
  lanterns: [[176, 190], [328, 372], [252, 552]],
  caravanScale: 0.82, flip: -1,
};
/** The order along the one long road, for the caravan. */
export const ROAD_CITIES = ["Tashkent", "Samarkand", "Bukhara"];
export const ROAD_KEYS = [TASHKENT_SAMARKAND, SAMARKAND_BUKHARA];

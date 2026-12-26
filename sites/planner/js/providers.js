// The independent sites the planner may ask. Addresses match config/sites.json, and
// tests/planner.test.mjs checks that. Showing this list contacts none of them.
// js/brief.js writes the request that each one gets.
export const PROVIDERS = [
  {
    id: "airlink",
    name: "AirLink",
    cities: ["Tashkent", "Bukhara"],
    offers: "Flights between Tashkent and Bukhara",
    link: "http://localhost:8082/",
    tool: "caravanmesh_airlink",
  },
  {
    id: "staylocal",
    name: "StayLocal",
    cities: ["Tashkent", "Samarkand", "Bukhara"],
    offers: "Hotels in Tashkent, Samarkand and Bukhara",
    link: "http://localhost:8081/",
    tool: "caravanmesh_staylocal",
  },
  {
    id: "movearound",
    name: "MoveAround",
    cities: ["Tashkent", "Samarkand", "Bukhara"],
    offers: "Trains, private cars and transfers",
    link: "http://localhost:8083/",
    tool: "caravanmesh_movearound",
  },
  {
    id: "experiences",
    name: "Local Experiences",
    cities: ["Tashkent", "Samarkand", "Bukhara"],
    offers: "Tours, guides, food and workshops",
    link: "http://localhost:8084/",
    tool: "caravanmesh_experiences",
  },
];

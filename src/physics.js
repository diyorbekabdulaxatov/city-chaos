// Collision groups: (membership << 16) | filter
export const G = { STATIC: 1, CAR: 2, PLAYER: 4, PED: 8, DEBRIS: 16 };
export const ALL = 0xffff;
export const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);

export const GROUPS = {
  static: groups(G.STATIC, ALL),
  car: groups(G.CAR, G.STATIC | G.CAR | G.PLAYER | G.DEBRIS),
  player: groups(G.PLAYER, G.STATIC | G.CAR),
  ped: groups(G.PED, ALL),
  debris: groups(G.DEBRIS, G.STATIC | G.CAR),
  // query filters
  qStatic: groups(ALL, G.STATIC),
  qPlayerMove: groups(G.PLAYER, G.STATIC | G.CAR),
  qWheels: groups(G.CAR, G.STATIC | G.CAR | G.DEBRIS),
  qShots: groups(ALL, G.STATIC | G.CAR | G.PED | G.DEBRIS),
  qSolid: groups(ALL, G.STATIC | G.CAR),
};

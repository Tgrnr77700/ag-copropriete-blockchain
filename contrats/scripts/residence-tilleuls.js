// Résidence d'exemple utilisée dans la présentation : « Les Tilleuls », 10 lots, 500 m², 1 000 tantièmes.
// Tantièmes = surface / surface totale x 1 000 (barème 100 % pour tous les logements, coefficient de situation 100).
// Chaque lot appartient à un wallet différent (comptes Hardhat #1 à #10 ; #0 = syndic).
const TYPES = { T1: 0, T2: 1, T3: 2, T4: 3, T5: 4, Commerce: 5, Parking: 6, Cave: 7, Autre: 8 };

const LOTS = [
  ...Array(2).fill({ type: "T4", surface: 80 }), // 160 tantièmes chacun
  ...Array(2).fill({ type: "T3", surface: 64 }), // 128
  ...Array(2).fill({ type: "T2", surface: 48 }), //  96
  ...Array(4).fill({ type: "T1", surface: 29 }), //  58
];

// Vote d'exemple (article 24) : Pour = 2 T4 + 2 T3 (576), Contre = 4 T1 (232), Abstention = 2 T2 (192).
const VOTE_EXEMPLE = [
  0, 0, // T4
  0, 0, // T3
  2, 2, // T2
  1, 1, 1, 1, // T1
];

module.exports = { TYPES, LOTS, VOTE_EXEMPLE, BASE: 1000, NOM: "Résidence Les Tilleuls" };

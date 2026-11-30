// Résidence d'exemple utilisée dans la présentation : « Les Tilleuls », 16 lots, 800 m², 1 000 tantièmes.
// Tantièmes = surface / surface totale x 1 000 (barème 100 % pour tous les logements, coefficient de situation 100).
// Chaque lot appartient à un wallet différent (comptes Hardhat #1 à #16 ; #0 = syndic).
const TYPES = { T1: 0, T2: 1, T3: 2, T4: 3, T5: 4, Commerce: 5, Parking: 6, Cave: 7, Autre: 8 };

const LOTS = [
  ...Array(2).fill({ type: "T4", surface: 80 }), // 100 tantièmes chacun
  ...Array(4).fill({ type: "T3", surface: 64 }), //  80
  ...Array(4).fill({ type: "T2", surface: 48 }), //  60
  ...Array(6).fill({ type: "T1", surface: 32 }), //  40
];

// Vote d'exemple (article 24) : Pour = 2 T4 + 4 T3 (520), Contre = 6 T1 + 2 T2 (360), Abstention = 2 T2 (120).
const VOTE_EXEMPLE = [
  0, 0, // T4
  0, 0, 0, 0, // T3
  1, 1, 2, 2, // T2 : 2 Contre, 2 Abstention
  1, 1, 1, 1, 1, 1, // T1
];

module.exports = { TYPES, LOTS, VOTE_EXEMPLE, BASE: 1000, NOM: "Résidence Les Tilleuls" };

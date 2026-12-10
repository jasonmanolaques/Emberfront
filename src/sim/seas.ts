/* ---------- the seas: a few big named waters on each map (since v173) ----------
   The water of a real map is shared out among its seas, each grown from a few points of its own (latitude, longitude): every water
   tile belongs to the sea of the point nearest it over the water, so the seas meet in their straits and open water as the points
   are placed. Water no point reaches (a lake) is a sea of its own, named after the province with most shore on it.
   A sea is only for crossing: two hostile armies on one, close together, fight there (sim/war.ts). On a generated map (and the
   tutorial's) the seas are grown from a grid of points named by where they lie (the Northern Sea, the Western Sea...). */

type Seed = [number, number];
type SeaSpec = [string, ...Seed[]];

/** Europe: drawn at two sizes, one set of seas. */
const EUROPE: SeaSpec[] = [
  ['Atlantic Ocean', [45,-18], [55,-20], [62,-18], [36,-16], [30,-14], [48,-8], [67,-12], [36.6,-8], [37.5,-10], [40,-10.5], [43.8,-9.5], [45.5,-3.5],
    [50,-9], [52.5,-11.5], [55.5,-10.5], [58.5,-9.5], [60.5,-6], [62,-8], [64.5,-14]],
  ['North Sea', [56,3], [54,5], [58.5,2], [51,1.8], [50.3,-1.5], [57.8,8.5]],
  ['Norwegian Sea', [67,5], [70.5,15], [64,2]],
  ['Barents Sea', [71,36], [70,46], [69.8,30]],
  ['White Sea', [65.5,37.5], [66.5,41]],
  ['Baltic Sea', [56,18.5], [55,14], [58.5,20], [60,20], [62.5,20], [64.5,23], [59.8,26], [57.5,23], [55.5,11.5]],
  ['Mediterranean Sea', [37.5,3], [39.5,12], [35,19], [33.8,28], [34.5,33], [36,-3], [42,6], [40.5,5], [37.5,16], [35,24]],
  ['Adriatic Sea', [43.5,14.5], [42,17], [44.8,12.8], [41.6,18.6]],
  ['Aegean Sea', [39,24.5], [37,25], [40.5,24.5], [40.7,28]],
  ['Black Sea', [43,34], [42.5,30], [43.5,38.5], [45.5,36.5], [41.8,40]],
  ['Caspian Sea', [42,50], [45,49.5], [40,51], [38,50.8]],
];

export const SEAS: Record<string, SeaSpec[]> = {
  europe: EUROPE, 'europe-s': EUROPE,
  balkans: [
    ['Mediterranean Sea', [34.5,20], [33.5,30], [34,25], [33.5,14], [36,32], [36,14.5]],
    ['Adriatic Sea', [43.5,14.8], [42,17], [44.8,12.8], [41,19]],
    ['Ionian Sea', [38,19], [36.5,20], [39.3,19.5]],
    ['Aegean Sea', [39,24.5], [37,25], [40.5,24.5], [40.7,28]],
    ['Black Sea', [43,34], [42.5,30], [43.5,38.5], [45.5,36.5], [41.8,40]],
    ['Caspian Sea', [42,49.5]],
  ],
  world: [
    ['Atlantic Ocean', [30,-40], [0,-20], [-30,-15], [50,-30], [10,-40], [-45,-30], [62,-30], [40,-60]],
    ['Pacific Ocean', [0,-140], [30,-150], [-30,-120], [20,160], [-20,170], [45,-150], [-45,-150], [40,165], [0,170], [-10,-100], [10,-100]],
    ['Indian Ocean', [-20,80], [0,70], [-40,80], [-10,100], [-30,55], [10,62]],
    ['Arctic Ocean', [76,-150], [76,60], [76,150], [74,-80], [75,0], [72,110]],
    ['Mediterranean Sea', [36,18], [34,28], [39,5]],
    ['Black Sea', [43,34]],
    ['Caspian Sea', [42,50]],
    ['Baltic Sea', [57,19], [61,20]],
    ['North Sea', [56,3]],
    ['Red Sea', [20,38.5]],
    ['Persian Gulf', [27,51]],
    ['Gulf of Mexico', [25,-90]],
    ['Caribbean Sea', [15,-75]],
    ['Hudson Bay', [60,-85]],
    ['Sea of Japan', [40,135]],
    ['South China Sea', [12,113]],
    ['Bay of Bengal', [15,88]],
  ],
  britain: [
    ['Atlantic Ocean', [53,-10.3], [57.5,-9.5], [50.5,-9], [55.5,-8.8], [59,-7], [51.5,-7]],
    ['North Sea', [56,0.5], [58.5,-1], [53.5,1.5], [55,-1], [59.3,-1.5], [52.5,1.8]],
    ['English Channel', [50.3,-2.5], [50.6,0.5], [50.1,-4.5], [50.9,1.5]],
    ['Irish Sea', [53.8,-5.2], [52.4,-5.4], [54.5,-4.2], [53.4,-3.6]],
  ],
  france: [
    ['Atlantic Ocean', [46,-4], [44,-2.5], [47.8,-5.1], [43.5,-1.8], [45,-4.8]],
    ['English Channel', [49.9,-3], [50.3,0], [49.6,-1.2], [48.9,-4.9]],
    ['North Sea', [51,2.2], [51.1,4]],
    ['Mediterranean Sea', [42.7,4.5], [43.3,7], [42.5,3.6], [43.1,5.9]],
  ],
  balkan: [
    ['Adriatic Sea', [43.5,15], [41.8,17.5], [45,13.5], [42.5,16.5]],
    ['Ionian Sea', [38,19], [36.5,20.5], [39.3,19.5], [37,17]],
    ['Aegean Sea', [39,24.5], [37,25], [40.5,24.5], [40.7,28], [38.5,26.5]],
    ['Mediterranean Sea', [35,25], [35,28], [35.2,22]],
    ['Black Sea', [43,29], [42,29], [44.5,29.2]],
  ],
  italy: [
    ['Tyrrhenian Sea', [40,12], [39,13.5], [41,11], [39.5,10.5], [38.5,14.5]],
    ['Ligurian Sea', [43.5,8.8], [43.8,7.5], [42.9,9.8]],
    ['Mediterranean Sea', [39,6], [37.5,5], [38.5,8], [37.3,3.5], [40.5,5]],
    ['Adriatic Sea', [43.5,14.5], [41.8,17.5], [45,13], [42.5,16]],
    ['Ionian Sea', [38,18], [36,17], [37,19], [39.3,18.8]],
    ['Strait of Sicily', [36.5,12.5], [37.3,11.2], [35.7,13.8]],
    ['Gulf of Sidra', [33,16], [34,12.5], [32.8,18.5], [34.3,15]],
  ],
  // Russia (since v175): from the Baltic to the Bering Strait; across the date line a west longitude stands for its place east of 180
  russia: [
    ['Baltic Sea', [55.5,19.5], [57.5,20.5], [59.8,25.5], [60.3,22]],
    ['Black Sea', [43,34], [42.5,31], [43.5,38.5], [41.8,40]],
    ['Sea of Azov', [46,36.5], [46.6,35.5]],
    ['Caspian Sea', [42,50], [45,49.5], [41.2,51], [44,51.5]],
    ['White Sea', [65.5,37.5], [66.5,41], [64.5,36]],
    ['Barents Sea', [71,36], [70,46], [73,50], [76,40], [69.8,30], [74,25]],
    ['Kara Sea', [72,65], [75,70], [73.5,80], [77,85], [74,58]],
    ['Laptev Sea', [75,120], [73,130], [77,115], [76,135]],
    ['East Siberian Sea', [72,155], [74,165], [70.5,160], [73,145]],
    ['Chukchi Sea', [69,-172], [71,-175], [72,-172]],
    ['Bering Sea', [60,175], [58,-178], [62,-176], [56,170], [64.5,-172], [60,166]],
    ['Sea of Okhotsk', [55,150], [57,145], [52,148], [58.5,152], [54.5,138.5], [48,146]],
    ['Sea of Japan', [42,135], [45,137.5], [48,140], [41.5,131.5]],
    ['Pacific Ocean', [45,155], [50,162], [42,148], [44,175], [41,165], [53,165], [50,-175]],
    ['Arctic Ocean', [81,60], [81,100], [79,140], [78,170], [81,20], [79,-175], [80.5,40]],
    ['Lake Baikal', [53.5,108.2], [55,109.5], [52,105.5]],
    ['Lake Ladoga', [61,31.5]],
    ['Lake Onega', [61.7,35.5]],
    ['Lake Balkhash', [46.5,75], [46.2,78]],
  ],
  japan: [
    ['Sea of Japan', [40,135], [37.5,133], [43,138], [36,132], [38.5,137], [41.5,139], [44.5,140], [35.5,130.5]],
    ['Pacific Ocean', [34,140], [38,144], [32,135], [35,145], [41,145], [32,138], [36.5,142]],
    ['Seto Inland Sea', [34.2,133], [34.3,134.5], [33.9,132]],
    ['East China Sea', [32,129], [31.3,130], [33.3,128.8]],
    ['Sea of Okhotsk', [44.8,145], [45.3,143]],
  ],
};

/** The seas of a generated map: a grid of 3×3 points, named by where they lie. */
export const GEN_SEAS: [string, number, number][] = [
  ['North-western Sea',1/6,1/6], ['Northern Sea',1/2,1/6], ['North-eastern Sea',5/6,1/6],
  ['Western Sea',1/6,1/2], ['Inner Sea',1/2,1/2], ['Eastern Sea',5/6,1/2],
  ['South-western Sea',1/6,5/6], ['Southern Sea',1/2,5/6], ['South-eastern Sea',5/6,5/6],
];

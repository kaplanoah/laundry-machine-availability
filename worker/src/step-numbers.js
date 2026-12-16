// The step numbers in the setup progress, drawn as SVG rather than as text. Each viewBox is the
// digit's own ink box, so it sits at the exact center of its circle in every browser; text is
// placed by font metrics, which browsers round and trim differently.
//
// The shapes are Inter 4.001's digits at weight 600, the site's own font (OFL, see
// worker/public/fonts/LICENSE-inter.txt), in font units of a 2048-unit em with the ink box moved to
// 0,0. Width and height are in em of the circle's font size, so the digits keep Inter's size.

const UNITS_PER_EM = 2048;

/** @type {ReadonlyArray<{ width: number, height: number, path: string }>} */
const DIGITS = [
  {
    width: 623,
    height: 1490,
    path: "M623 0V1490H358V238H348L0 488V234L328 0Z",
  },
  {
    width: 1027,
    height: 1510,
    path: "M8 1510V1318L524 809Q597 734 647 676Q697 618 722 563Q748 509 748 445Q748 375 715 324Q683 273 627 245Q572 218 500 218Q426 218 370 248Q315 278 285 334Q255 389 255 466H0Q0 325 64 220Q129 115 242 58Q356 0 504 0Q653 0 766 56Q879 112 942 209Q1005 307 1005 432Q1005 515 974 594Q942 673 862 773Q783 872 637 1012L378 1276V1287H1027V1510Z",
  },
  {
    width: 1092,
    height: 1530,
    path: "M544 1530Q387 1530 266 1476Q144 1422 74 1327Q3 1231 0 1106H269Q273 1167 309 1212Q346 1257 407 1281Q468 1306 543 1306Q624 1306 685 1278Q747 1250 782 1199Q818 1149 818 1083Q818 1015 782 963Q746 911 679 882Q612 852 517 852H385V646H517Q594 646 654 619Q713 591 746 542Q779 493 779 428Q779 365 750 318Q721 271 669 244Q617 218 547 218Q478 218 420 243Q361 267 325 312Q289 357 287 421H31Q33 296 102 202Q171 107 288 53Q404 0 549 0Q697 0 808 56Q918 112 978 206Q1038 299 1038 412Q1038 538 964 623Q891 708 770 735V747Q874 761 946 809Q1018 856 1055 930Q1092 1004 1092 1097Q1092 1222 1021 1320Q951 1418 827 1474Q703 1530 544 1530Z",
  },
];

/**
 * The SVG for a step's number, counted from 1.
 * @param {number} number
 */
export function writeStepNumber(number) {
  const digit = DIGITS[number - 1];
  if (digit === undefined) throw new RangeError(`No drawing for step number ${number}.`);
  const width = (digit.width / UNITS_PER_EM).toFixed(4);
  const height = (digit.height / UNITS_PER_EM).toFixed(4);
  return `<svg class="step-number" data-font-glyph="inter" aria-hidden="true" focusable="false" viewBox="0 0 ${digit.width} ${digit.height}" width="${width}em" height="${height}em" fill="currentColor"><path d="${digit.path}"/></svg>`;
}

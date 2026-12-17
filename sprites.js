// Pixel art. Each string is a row and each letter is a color in COLORS. "S" is the person's own color.
(function () {
  "use strict";

  const COLORS = {
    W: "#ffffff", K: "#10163a", O: "#ff9a3c", B: "#4a6cf0", F: "#f2762e", N: "#a8683a",
    T: "#f3c89b", A: "#a9b4d0", E: "#7dff9a", P: "#ff8fb0", G: "#2fb457", R: "#f0435a",
    Y: "#ffd23f", C: "#7fa6e8", D: "#c22f45"
  };
  const PERSON_COLORS = ["#f0435a", "#ffd23f", "#3ddc84", "#59c8ff", "#c58bff", "#ff8f4a"];

  const PEOPLE = [
    ["....SSSS....", "...SSSSSS...", "....WWWW....", "...WKWWKW...", "...WWOOWW...", "....WWWW....", "...SSSSSS...", "..WWWWWSWW..", "..WWWKWSWW..", "..WWWWWWWW..", "..WWWKWWWW..", "...WWWWWW..."],
    ["....BBBB....", "...BBBBBB...", "..BBWBBWBB..", "..BWKWWKWB..", "..BWWOOWWB..", "..BBWWWWBB..", "..SSSSSSSS..", ".BBWWWWSSBB.", ".BBWWWWWWBB.", ".B.WWWWWW.B.", "..BWWWWWWB..", "...OO..OO..."],
    ["..F......F..", "..FF....FF..", "..FFFFFFFF..", "..FFFFFFFF..", "..FKFFFFKF..", "..WWFFFFWW..", "...WWKKWW...", "..SSSSSSSS..", "..FFFFSSFF..", "..FFWWWSFF..", "..FFWWWWFF..", "..FF....FF.."],
    ["..NN....NN..", "..NNNNNNNN..", "..NNNNNNNN..", "..NKNNNNKN..", "..NNTTTTNN..", "..NNTKKTNN..", "...NNTTNN...", "..SSSSSSSS..", ".NNNNNNSSNN.", ".NNNTTTTNNN.", "..NNTTTTNN..", "..NNN..NNN.."],
    ["..A......A..", "..AA....AA..", "..AAAAAAAA..", "..AAAAAAAA..", "..AKAAAAKA..", "..AAAPPAAA..", "...AAAAAA...", "..SSSSSSSS..", "..AAAASSAA.A", "..AWWWWAAA.A", "..AWWWWAAAA.", "..AA..AA...."],
    ["......SS....", "....SSSS.W..", "...SSSSSSW..", "..WWWWWWWW..", "..NTTTTTTN..", "..TKTTTTKT..", "..TTTTTTTT..", "...TTRRTT...", "..SSSSSSSS..", ".SSSSYYSSSS.", ".T.SSSSSS.T.", "...NN..NN..."]
  ];

  const ICONS = {
    tree: [".....YY.....", ".....GG.....", "....GGGG....", "...GGRGGG...", "....GGGG....", "...GGGGGG...", "..GGYGGGRG..", "...GGGGGG...", "..GGGRGGGG..", ".GGYGGGGYGG.", ".....NN.....", ".....NN....."],
    gift: ["..YY....YY..", ".Y..Y..Y..Y.", "..YYYYYYYY..", ".RRRRYYRRRR.", ".RRRRYYRRRR.", ".DDDDYYDDDD.", "..RRRYYRRR..", "..RRRYYRRR..", "..RRRYYRRR..", "..RRRYYRRR..", "..RRRYYRRR..", "..DDDYYDDD.."],
    firework: [".....Y......", ".R...Y...R..", "..R..Y..R...", "...R...R....", ".....W......", "CCC.WWW.CCC.", ".....W......", "...R...R....", "..R..Y..R...", ".R...Y...R..", ".....Y......", "............"],
    ramen: ["........NN..", "..W....NN...", "...W..NN.W..", "..W..NN.W...", "....NN...W..", "..YYNNYYYY..", ".YYWWYYGGYY.", "RRRRRRRRRRRR", ".RRWRRWRRWR.", ".RRRRRRRRRR.", "..DDDDDDDD..", "...WWWWWW..."],
    mountain: [".....WW.....", "....WWWW....", "....WCWW....", "...CWCCWC...", "...CCCCCC...", "..CCCCCCCC..", "..CCCCCCCCW.", ".CCCCCCCCWWW", ".CCCCCCCCCWC", "CCCCCCCCCCCC", "WWWWWWWWWWWW", "WWWWWWWWWWWW"],
    cigar: ["..A.........", "...A..A.....", "..A..A......", ".A....A.....", "..A..A......", "............", ".ONNNNNYYNN.", "RONNNNNRRNNN", "RONNNNNRRNNN", ".ONNNNNYYNN.", "............", "............"],
    game: [".....AA.....", "......A.....", "............", ".AAAAAAAAAA.", "AAKKAAAAYRAA", "AKKKKAAABGAA", "AAKKAAAAAAAA", "AAAAAAAAAAAA", ".AAA....AAA.", ".AA......AA.", "............", "............"],
    spring: ["...W....W...", "....W....W..", "...W....W...", "............", "..AAAAAAAA..", ".ACCCCCCCCA.", "AACWCCCCWCAA", "AACCCCCCCCAA", "AABBBBBBBBAA", ".AAAAAAAAAA.", "............", "............"],
    film: [".WKWKWKWKWK.", ".KWKWKWKWKW.", ".KKKKKKKKKK.", ".KAAAAAAAAK.", ".KAAYYYYAAK.", ".KAAAAAAAAK.", ".KAAWWWWAAK.", ".KAAAAAAAAK.", ".KKKKKKKKKK.", "............", "............", "............"],
    star: [".....YY.....", ".....YY.....", "....YYYY....", "....YYYY....", "YYYYYYYYYYYY", ".YYYKYYKYYY.", "..YYKYYKYY..", "...YYYYYY...", "...YYYYYY...", "..YYYYYYYY..", "..YYY..YYY..", ".YY......YY."]
  };

  const CABIN = ["......WWWWWWWWWW......", "....WWWWWWWWWWWWWW....", "..WWWWWWWWWWWWWWWWWW..", "WWWWWWWWWWWWWWWWWWWWWW", "..NNNNNNNNNNNNNNNNNN..", "..NNYYYNNNNNNNNYYYNN..", "..NNYYYNNDDDDNNYYYNN..", "..NNYYYNNDDDDNNYYYNN..", "..NNNNNNNDDYDNNNNNNN..", "..NNNNNNNDDDDNNNNNNN..", "..NNNNNNNDDDDNNNNNNN.."];

  const NS = "http://www.w3.org/2000/svg";

  function svg(width, height) {
    const el = document.createElementNS(NS, "svg");
    el.setAttribute("viewBox", "0 0 " + width + " " + height);
    el.setAttribute("shape-rendering", "crispEdges");
    el.setAttribute("aria-hidden", "true");
    return el;
  }

  function rect(parent, x, y, w, h, fill) {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", x);
    r.setAttribute("y", y);
    r.setAttribute("width", w);
    r.setAttribute("height", h);
    r.setAttribute("fill", fill);
    parent.appendChild(r);
  }

  function draw(parent, rows, dx, dy, own) {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const c = row[x];
        let end = x + 1;
        while (row[end] === c) end++;
        if (c !== ".") rect(parent, dx + x, dy + y, end - x, 1, c === "S" ? own : COLORS[c]);
        x = end;
      }
    });
  }

  function person(name) {
    let hash = 7;
    for (const ch of name.trim().toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    const el = svg(12, 12);
    el.classList.add("sprite");
    draw(el, PEOPLE[hash % PEOPLE.length], 0, 0, PERSON_COLORS[Math.floor(hash / 7) % PERSON_COLORS.length]);
    return el;
  }

  function icon(key) {
    const el = svg(12, 12);
    el.classList.add("sprite");
    draw(el, ICONS[key] || ICONS.star, 0, 0);
    return el;
  }

  function scene() {
    const el = svg(160, 48);
    el.classList.add("scene-art");
    [[12, 6], [31, 14], [52, 4], [70, 11], [88, 5], [104, 15], [147, 17], [40, 20], [120, 3]].forEach(([x, y]) => rect(el, x, y, 1, 1, "#ffffff"));
    rect(el, 128, 5, 8, 10, "#ffe9a3");
    rect(el, 127, 6, 10, 8, "#ffe9a3");
    rect(el, 130, 8, 2, 2, "#e8c765");
    [[30, 22, "#2a3a80"], [78, 26, "#24326f"], [118, 20, "#2a3a80"]].forEach(([cx, height, color]) => {
      for (let i = 0; i < height; i++) {
        const half = 2 + Math.floor(i * 1.3);
        rect(el, cx - half, 40 - height + i, half * 2, 1, i < 5 ? "#dfeaff" : color);
      }
    });
    rect(el, 0, 38, 160, 10, "#e9f1ff");
    rect(el, 0, 42, 160, 6, "#c3d5f7");
    draw(el, ICONS.tree, 30, 27);
    draw(el, ICONS.tree, 44, 28);
    draw(el, CABIN, 95, 28);
    draw(el, ICONS.tree, 120, 27);
    return el;
  }

  window.SPRITES = { person, icon, scene };
})();

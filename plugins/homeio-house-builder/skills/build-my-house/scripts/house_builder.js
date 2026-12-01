// Home.io house builder. Turns a house description (rooms as rectangles, doors, windows, roof) into a 3D model and a
// .homeio file Home.io can open. No dependencies: runs in a browser page and in Node (globalThis.HomeioHouse).
// Frame: metres inside, y up, x to the right seen from the street, z toward the street (the front of the house is +z).
(function () {
  'use strict';
  const T = 0.3;                 // floor thickness, and how far the 1st floor stands over the ground
  const EXT = 0.1, INT = 0.11;   // an outside wall is two layers of EXT (siding out, paint in); an inside wall is INT thick
  const UNIT = { m: 1, ft: 0.3048, in: 0.0254, cm: 0.01 };
  const FLOOR_COLORS = {
    oak_natural: '#B98A55', oak_honey: '#C9954F', white_oak: '#D8C3A0', walnut: '#5B4030', gray_wash: '#A8A49C', hex_tile: '#E9E9E6',
    white_tile: '#EEEEEA', concrete: '#B5B3AE', carpet_beige: '#CDBFA6', carpet_gray: '#A9AAAC', herringbone: '#B98A55',
    checkerboard: '#CFCFCF', vinyl_plank: '#B79B78', stone_tile: '#C9C2B4', wood_light: '#DDC9A3', concrete_light: '#CFCDC8', carpet_light: '#DDD8CC',
  };
  const WALL_TEX = ['siding', 'brick', 'stucco', 'stone'], ROOF_TEX = ['roof_shingle', 'roof_slate', 'roof_clay'];
  const ROOF_BASE = { roof_shingle: '#5E5F63', roof_slate: '#4C5560', roof_clay: '#B4532E' };
  const WALL_BASE = { siding: '#E9ECEF', brick: '#9C4F3C', stucco: '#E6D9B8', stone: '#A9A49A' };

  const id = s => String(s).replace(/[^A-Za-z0-9_]/g, '_').replace(/^([0-9])/, '_$1') || '_';
  const key = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'room';
  const hex = h => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const mul = (a, b) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v * y[i] * 255).toString(16).padStart(2, '0')).join(''); };

  function build(input) {
    const problems = [];
    const u = UNIT[input.units || 'm'];
    if (!u) throw new Error('units must be one of m, ft, in, cm');
    const L = v => v * u, R = r => [Math.min(r[0], r[2]) * u, Math.min(r[1], r[3]) * u, Math.max(r[0], r[2]) * u, Math.max(r[1], r[3]) * u];
    const ext = Object.assign({ walls: 'siding', wallColor: '#E9ECEF', roof: 'roof_shingle', roofColor: '#FFFFFF', trim: '#FFFFFF', inside: '#ECEBE4', door: '#5B3A26', garageDoor: '#F2F2F0' }, input.exterior || {});
    if (!WALL_TEX.includes(ext.walls)) { problems.push(`exterior.walls "${ext.walls}" is not one of ${WALL_TEX.join(', ')}; using siding`); ext.walls = 'siding'; }
    if (!ROOF_TEX.includes(ext.roof)) { problems.push(`exterior.roof "${ext.roof}" is not one of ${ROOF_TEX.join(', ')}; using roof_shingle`); ext.roof = 'roof_shingle'; }
    const roofSpec = Object.assign({ type: 'gable', pitch: 0.5, overhang: 0.4 / u }, input.roof || {});
    const oh = L(roofSpec.overhang);

    // ---- materials: name -> look. `texture` is one of Home.io's own textures, painted on in the app (plan.surfaces).
    const mats = {};
    const mat = (name, color, o = {}) => (mats[name] = mats[name] || Object.assign({ color, rough: 0.8, opacity: 1 }, o), name);
    mat('Siding', mul(WALL_BASE[ext.walls], ext.walls === 'siding' ? ext.wallColor : '#FFFFFF'), { texture: ext.walls, tint: ext.wallColor });
    mat('Paint', ext.inside, { rough: 0.9 });
    mat('Roof', mul(ROOF_BASE[ext.roof], ext.roofColor), { texture: ext.roof, tint: ext.roofColor });
    mat('Trim', ext.trim, { rough: 0.6 });
    mat('Glass', '#A9CBDD', { rough: 0.1, opacity: 0.35 });
    mat('Door', ext.door, { rough: 0.5 }); mat('GarageDoor', ext.garageDoor, { rough: 0.5 });
    mat('Handle', '#8A8D91', { rough: 0.3 }); mat('Groove', '#C9C9C6', { rough: 0.6 });
    mat('Concrete', '#B5B3AE', { texture: 'concrete', rough: 0.9 }); mat('Lawn', '#6F9A4A', { texture: 'grass', rough: 1 });
    mat('StairWood', '#B98A55', { texture: 'oak_natural', rough: 0.6 });
    mat('Cabinet', '#F1F0EC', { rough: 0.5 }); mat('Countertop', '#3A3A3C', { rough: 0.3 }); mat('Chimney', '#9C4F3C', { texture: 'brick' });

    // ---- geometry accumulators: one mesh per group / name / material
    const meshes = new Map();
    function acc(group, name, m) {
      const k = group + '|' + name + '|' + m;
      if (!meshes.has(k)) meshes.set(k, { group, name, mat: m, pos: [], nor: [], uv: [], idx: [] });
      return meshes.get(k);
    }
    function poly(a, pts, n) {            // a flat face of 3 or 4 points; wound to face along n
      const [p, q, r] = pts, e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const len = Math.hypot(c[0], c[1], c[2]) || 1;
      if (n === 'up') { n = c.map(v => v / len); if (n[1] < 0) n = n.map(v => -v); }
      if (!n) n = c.map(v => v / len);
      if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) pts = pts.slice().reverse();
      // texture coordinates in metres: across the face, and up it
      let ua = [n[2], 0, -n[0]]; const ul = Math.hypot(ua[0], ua[2]);
      ua = ul < 1e-4 ? [1, 0, 0] : ua.map(v => v / ul);
      const va = ul < 1e-4 ? [0, 0, 1] : [n[1] * ua[2] - n[2] * ua[1], n[2] * ua[0] - n[0] * ua[2], n[0] * ua[1] - n[1] * ua[0]];
      const base = a.pos.length / 3;
      for (const v of pts) { a.pos.push(v[0], v[1], v[2]); a.nor.push(n[0], n[1], n[2]); a.uv.push(v[0] * ua[0] + v[1] * ua[1] + v[2] * ua[2], v[0] * va[0] + v[1] * va[1] + v[2] * va[2]); }
      for (let i = 1; i + 1 < pts.length; i++) a.idx.push(base, base + i, base + i + 1);
    }
    function box(group, name, m, x0, y0, z0, x1, y1, z1) {
      if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
      if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
      const a = acc(group, name, m);
      poly(a, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
      poly(a, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
      poly(a, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
      poly(a, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
      poly(a, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
      poly(a, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    }
    // a box given along a wall: u along it, w across it (axis 'x': the wall runs along x at z = fixed)
    const wbox = (group, name, m, axis, u0, u1, w0, w1, y0, y1) =>
      axis === 'x' ? box(group, name, m, u0, y0, w0, u1, y1, w1) : box(group, name, m, w0, y0, u0, w1, y1, u1);

    // ---- floors and rooms
    const floors = (input.floors || []).map((f, i) => ({
      i, name: f.name || ['1st Floor', '2nd Floor', '3rd Floor', '4th Floor'][i] || `Floor ${i + 1}`, h: L(f.height || 2.7 / u),
      rooms: (f.rooms || []).map(r => ({ name: r.name, kind: r.kind || 'indoor', finish: r.floor, rects: (r.rects || (r.rect ? [r.rect] : [])).map(R) })),
    }));
    if (!floors.length) throw new Error('the house needs at least one floor with rooms');
    let y = 0;
    for (const f of floors) { f.y = y; y += f.h + T; f.group = 'Floor_' + (f.i + 1); }
    const KINDS = ['indoor', 'garage', 'porch', 'patio'];
    for (const f of floors) {
      const seen = new Set();
      for (const r of f.rooms) {
        if (!r.name) throw new Error(`a room on ${f.name} has no name`);
        if (seen.has(r.name)) problems.push(`${f.name} has two rooms called "${r.name}": room names must differ on a floor`);
        seen.add(r.name);
        if (!KINDS.includes(r.kind)) { problems.push(`room "${r.name}": kind "${r.kind}" is not one of ${KINDS.join(', ')}; using indoor`); r.kind = 'indoor'; }
        if (!r.rects.length) throw new Error(`room "${r.name}" has no rects`);
        if (r.finish && !FLOOR_COLORS[r.finish]) { problems.push(`room "${r.name}": floor "${r.finish}" is not a Home.io floor; left out`); r.finish = undefined; }
        r.enclosed = r.kind === 'indoor' || r.kind === 'garage';
        r.key = key(r.name) + '_' + (f.i + 1);
      }
    }
    const stairs = (input.stairs || []).map(s => ({ floor: s.floor || 0, rect: R(s.rect), up: s.up || '+z' }));

    // ---- one grid over every edge of every room, so each cell is in one room or none
    const cut = (arr) => [...new Set(arr.map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
    const all = floors.flatMap(f => f.rooms.flatMap(r => r.rects)).concat(stairs.map(s => s.rect));
    const xs = cut(all.flatMap(r => [r[0], r[2]])), zs = cut(all.flatMap(r => [r[1], r[3]]));
    const nx = xs.length - 1, nz = zs.length - 1;
    for (const f of floors) {
      f.cell = Array.from({ length: nx }, () => new Array(nz).fill(-1));
      f.rooms.forEach((r, ri) => {
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
          if (r.rects.some(q => cx > q[0] && cx < q[2] && cz > q[1] && cz < q[3])) {
            if (f.cell[i][j] >= 0 && f.cell[i][j] !== ri) problems.push(`${f.name}: "${r.name}" overlaps "${f.rooms[f.cell[i][j]].name}" near x ${(cx / u).toFixed(1)}, z ${(cz / u).toFixed(1)}`);
            else f.cell[i][j] = ri;
          }
        }
      });
      f.enc = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz || f.cell[i][j] < 0 || !f.rooms[f.cell[i][j]].enclosed) ? -1 : f.cell[i][j];
      f.cov = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && f.cell[i][j] >= 0 && f.rooms[f.cell[i][j]].kind !== 'patio';
    }
    // cells in a list of rectangles, merged along x then z
    function rectsOf(test) {
      const out = [], used = Array.from({ length: nx }, () => new Array(nz).fill(false));
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (used[i][j] || !test(i, j)) continue;
        let i1 = i; while (i1 + 1 < nx && !used[i1 + 1][j] && test(i1 + 1, j)) i1++;
        let j1 = j;
        grow: while (j1 + 1 < nz) { for (let k = i; k <= i1; k++) if (used[k][j1 + 1] || !test(k, j1 + 1)) break grow; j1++; }
        for (let a = i; a <= i1; a++) for (let b = j; b <= j1; b++) used[a][b] = true;
        out.push([xs[i], zs[j], xs[i1 + 1], zs[j1 + 1]]);
      }
      return out;
    }
    const inRect = (i, j, q) => { const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2; return cx > q[0] && cx < q[2] && cz > q[1] && cz < q[3]; };

    // ---- floor slabs, one mesh per room (FLOOR__<key>); a stair below leaves a hole
    for (const f of floors) {
      const holes = stairs.filter(s => s.floor === f.i - 1).map(s => s.rect);
      f.rooms.forEach((r, ri) => {
        const m = r.enclosed && r.kind !== 'garage' ? mat('Floor_' + (r.finish || 'oak_natural'), FLOOR_COLORS[r.finish || 'oak_natural'], { rough: 0.6 }) : 'Concrete';
        const drop = r.kind === 'patio' ? 0.12 : 0;
        for (const q of rectsOf((i, j) => f.cell[i][j] === ri && !holes.some(h => inRect(i, j, h))))
          box(f.group, 'FLOOR__' + r.key, m, q[0], f.y - T, q[1], q[2], f.y - drop, q[3]);
      });
    }

    // ---- walls: every grid edge between two different rooms, or a room and the outside
    function segments(f) {
      const segs = [];
      const push = (axis, fixed, a0, a1, a, b) => {
        if (a === b) return;
        const outside = a < 0 || b < 0, side = a < 0 ? -1 : b < 0 ? 1 : 0;       // which way is out, across the wall
        const last = segs[segs.length - 1];
        if (last && last.axis === axis && last.fixed === fixed && Math.abs(last.a1 - a0) < 1e-6 && last.outside === outside && last.side === side) last.a1 = a1;
        else segs.push({ axis, fixed, a0, a1, outside, side, cuts: [] });
      };
      for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) push('z', xs[i], zs[j], zs[j + 1], f.enc(i - 1, j), f.enc(i, j));
      for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) push('x', zs[j], xs[i], xs[i + 1], f.enc(i, j - 1), f.enc(i, j));
      return segs;
    }
    for (const f of floors) f.segs = segments(f);

    // ---- doors and windows: each lands on the nearest wall of its floor
    const DEF = { door: { w: 0.9, sill: 0, head: 2.05 }, garage: { w: 4.9, sill: 0, head: 2.15 }, window: { w: 1.2, sill: 0.9, head: 2.1 }, slider: { w: 1.8, sill: 0, head: 2.05 }, opening: { w: 0.9, sill: 0, head: 2.05 } };
    let frontDoor = null; const used = new Set();
    (input.openings || []).forEach((o, n) => {
      const f = floors[o.floor || 0], d = DEF[o.kind];
      if (!f || !d) { problems.push(`opening ${n + 1}: unknown floor or kind "${o.kind}"`); return; }
      const px = L(o.at[0]), pz = L(o.at[1]);
      let best = null;
      for (const s of f.segs) {
        const along = s.axis === 'x' ? px : pz, across = s.axis === 'x' ? pz : px;
        if (along < s.a0 - 0.05 || along > s.a1 + 0.05) continue;
        const dist = Math.abs(across - s.fixed);
        if (dist < 0.75 && (!best || dist < best.dist)) best = { s, along, dist };
      }
      if (!best) { problems.push(`${o.kind} ${o.id || n + 1} at (${o.at}) on ${f.name} is not on a wall (nearest wall is over ${(0.75 / u).toFixed(1)} ${input.units || 'm'} away)`); return; }
      const w = o.width != null ? L(o.width) : d.w, s = best.s;
      const at = Math.min(Math.max(best.along, s.a0 + w / 2 + 0.05), s.a1 - w / 2 - 0.05);
      if (s.a1 - s.a0 < w + 0.1) { problems.push(`${o.kind} ${o.id || n + 1} on ${f.name} is wider than its wall`); return; }
      let name = key(o.id || `${o.kind}_${f.i + 1}_${n + 1}`); while (used.has(name)) name += '_b'; used.add(name);
      const c = { kind: o.kind, at, w, sill: o.sill != null ? L(o.sill) : d.sill, head: Math.min(o.head != null ? L(o.head) : d.head, f.h - 0.05), name };
      s.cuts.push(c);
      if (s.outside && (o.front || (!frontDoor && o.kind === 'door' && f.i === 0))) frontDoor = { axis: s.axis, fixed: s.fixed };
    });

    for (const f of floors) {
      const top = f.y + f.h;
      for (const s of f.segs) {
        const layers = s.outside ? [['Siding', 0, EXT * s.side, EXT], ['Paint', -EXT * s.side, 0, 0]] : [['Paint', -INT / 2, INT / 2, INT / 2]];
        s.cuts.sort((a, b) => a.at - b.at);
        for (let k = 1; k < s.cuts.length; k++) if (s.cuts[k].at - s.cuts[k].w / 2 < s.cuts[k - 1].at + s.cuts[k - 1].w / 2) problems.push(`${f.name}: ${s.cuts[k].name} overlaps ${s.cuts[k - 1].name}`);
        for (const [m, w0, w1, grow] of layers) {
          const piece = (u0, u1, y0, y1) => wbox(f.group, 'Walls', m, s.axis, u0, u1, s.fixed + w0, s.fixed + w1, y0, y1);
          let at = s.a0 - grow;
          for (const c of s.cuts) {
            piece(at, c.at - c.w / 2, f.y, top);
            if (c.sill > 0) piece(c.at - c.w / 2, c.at + c.w / 2, f.y, f.y + c.sill);
            piece(c.at - c.w / 2, c.at + c.w / 2, f.y + c.head, top);
            at = c.at + c.w / 2;
          }
          piece(at, s.a1 + grow, f.y, top);
        }
        if (s.outside) {      // the band outside the floor's thickness: concrete at the ground, siding higher up
          wbox(f.group, f.i ? 'Walls' : 'Foundation', f.i ? 'Siding' : 'Concrete', s.axis, s.a0 - EXT, s.a1 + EXT, s.fixed, s.fixed + (EXT + (f.i ? 0 : 0.02)) * s.side, f.y - T, f.y);
        }
        for (const c of s.cuts) opening(f, s, c);
      }
    }
    function opening(f, s, c) {
      const g = f.group, a0 = c.at - c.w / 2, a1 = c.at + c.w / 2, y0 = f.y + c.sill, y1 = f.y + c.head;
      const th = s.outside ? EXT : INT / 2, out = s.side || 1, fr = 0.05, proud = th + 0.02;
      const W = (name, m, u0, u1, w0, w1, b0, b1) => wbox(g, name, m, s.axis, u0, u1, s.fixed + w0, s.fixed + w1, b0, b1);
      // the casing: two sides and the head, a little proud of the wall on both faces
      W('keep', 'Trim', a0 - fr, a0, -proud, proud, y0, y1 + fr); W('keep', 'Trim', a1, a1 + fr, -proud, proud, y0, y1 + fr);
      W('keep', 'Trim', a0 - fr, a1 + fr, -proud, proud, y1, y1 + fr);
      if (c.kind === 'window' || c.kind === 'slider') {
        W('WIN__' + c.name, 'Glass', a0, a1, -0.008, 0.008, y0, y1);
        if (c.kind === 'window') W('keep', 'Trim', a0 - fr - 0.03, a1 + fr + 0.03, -proud, proud + 0.05 * (s.outside ? 1 : 0), y0 - 0.04, y0);   // the sill
        const bars = c.kind === 'slider' ? 1 : c.w > 1.6 ? 2 : c.w > 0.8 ? 1 : 0;
        for (let k = 1; k <= bars; k++) { const x = a0 + (c.w * k) / (bars + 1); W('keep', 'Trim', x - 0.02, x + 0.02, -0.02, 0.02, y0, y1); }
        if (c.kind === 'window' && c.head - c.sill > 1) W('keep', 'Trim', a0, a1, -0.02, 0.02, (y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02);
        if (c.kind === 'slider') { W('keep', 'Trim', a0, a1, -0.02, 0.02, y0, y0 + 0.06); }
      } else if (c.kind === 'door' && s.outside) {
        const d = 'DOOR__' + c.name, face = 0.045 * out;
        W(d, 'Door', a0, a1, Math.min(0, face), Math.max(0, face), y0, y1);
        const pw = c.w * 0.3, far = face + 0.012 * out;                                   // four raised panels and the handle
        for (const [px, py0, py1] of [[0.28, 0.12, 0.45], [0.72, 0.12, 0.45], [0.28, 0.52, 0.9], [0.72, 0.52, 0.9]])
          W(d, 'Door', a0 + c.w * px - pw / 2, a0 + c.w * px + pw / 2, Math.min(face, far), Math.max(face, far), y0 + (y1 - y0) * py0, y0 + (y1 - y0) * py1);
        W(d, 'Handle', a1 - 0.12, a1 - 0.07, Math.min(face, face + 0.06 * out), Math.max(face, face + 0.06 * out), y0 + 0.95, y0 + 1.07);
        if (f.i === 0) wbox('Site', 'Step', 'Concrete', s.axis, a0 - 0.25, a1 + 0.25, s.fixed + (out > 0 ? EXT : -EXT - 0.7), s.fixed + (out > 0 ? EXT + 0.7 : -EXT), f.y - T, f.y - 0.03);
      } else if (c.kind === 'garage') {
        const d = 'DOOR__' + c.name, face = 0.05 * out;
        W(d, 'GarageDoor', a0, a1, Math.min(0, face), Math.max(0, face), y0, y1);
        const rows = 4;                                                                   // the panel joints
        for (let k = 1; k < rows; k++) { const yy = y0 + ((y1 - y0) * k) / rows; W(d, 'Groove', a0, a1, Math.min(face, face + 0.004 * out), Math.max(face, face + 0.004 * out), yy - 0.012, yy + 0.012); }
      }
    }

    // ---- stairs: steps up to the next floor inside their rectangle
    for (const s of stairs) {
      const f = floors[s.floor]; if (!f) { problems.push('a stair names a floor that is not there'); continue; }
      const rise = f.h + T, n = Math.ceil(rise / 0.19), [x0, z0, x1, z1] = s.rect, alongX = s.up[1] === 'x', pos = s.up[0] === '+';
      const run = (alongX ? x1 - x0 : z1 - z0) / n;
      if (run < 0.15) problems.push(`the stair on ${f.name} is steep: ${n} steps in ${(run * n / u).toFixed(1)} ${input.units || 'm'}; give it a longer rect`);
      for (let k = 0; k < n; k++) {
        const a = pos ? (alongX ? x0 : z0) + k * run : (alongX ? x1 : z1) - (k + 1) * run, h = f.y + ((k + 1) * rise) / n;
        if (alongX) box(f.group, 'Stairs', 'StairWood', a, f.y, z0, a + run, h, z1); else box(f.group, 'Stairs', 'StairWood', x0, f.y, a, x1, h, a + run);
      }
    }
    // ---- kitchen counters (the only fittings): a cabinet run with a top
    for (const c of input.counters || []) {
      const f = floors[c.floor || 0], q = R(c.rect), h = c.height != null ? L(c.height) : 0.9;
      if (!f) continue;
      box(f.group, 'keep', 'Cabinet', q[0], f.y + 0.1, q[1], q[2], f.y + h - 0.04, q[3]);
      box(f.group, 'keep', 'Handle', q[0] + 0.03, f.y, q[1] + 0.03, q[2] - 0.03, f.y + 0.1, q[3] - 0.03);
      box(f.group, 'keep', 'Countertop', q[0] - 0.02, f.y + h - 0.04, q[1] - 0.02, q[2] + 0.02, f.y + h, q[3] + 0.02);
    }
    // ---- porch posts: at the corners of a porch that stand free
    for (const f of floors) f.rooms.forEach((r, ri) => {
      if (r.kind !== 'porch') return;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
        const mine = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(([a, b]) => a >= 0 && b >= 0 && a < nx && b < nz && f.cell[a][b] === ri).length;
        const walls = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].some(([a, b]) => f.enc(a, b) >= 0);
        if (mine === 1 && !walls) {
          const [a, b] = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].find(([a, b]) => a >= 0 && b >= 0 && a < nx && b < nz && f.cell[a][b] === ri);
          const px = xs[i] + (a < i ? -0.12 : 0.12), pz = zs[j] + (b < j ? -0.12 : 0.12);
          box(f.group, 'keep', 'Trim', px - 0.07, f.y, pz - 0.07, px + 0.07, f.y + f.h, pz + 0.07);
        }
      }
    });

    // ---- roofs: over everything covered on a floor with nothing built over it
    // The fewest big rectangles that cover the cells (they may overlap: an L gets two), each with the box of what it
    // was first to cover. With every: all the biggest rectangles that fit, for a hip roof.
    function cover(test, every) {
      const ok = (i0, j0, i1, j1) => { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (i < 0 || j < 0 || i >= nx || j >= nz || !test(i, j)) return false; return true; };
      const maxi = [];
      for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < nz; j0++) for (let i1 = i0; i1 < nx; i1++) for (let j1 = j0; j1 < nz; j1++) {
        if (!ok(i0, j0, i1, j1)) break;
        if (!ok(i0 - 1, j0, i0 - 1, j1) && !ok(i1 + 1, j0, i1 + 1, j1) && !ok(i0, j0 - 1, i1, j0 - 1) && !ok(i0, j1 + 1, i1, j1 + 1)) maxi.push([i0, j0, i1, j1]);
      }
      if (every) return maxi.map(q => [xs[q[0]], zs[q[1]], xs[q[2] + 1], zs[q[3] + 1]]);
      const done = Array.from({ length: nx }, () => new Array(nz).fill(false)), out = [];
      const gain = q => { let a = 0; for (let i = q[0]; i <= q[2]; i++) for (let j = q[1]; j <= q[3]; j++) if (!done[i][j]) a += (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]); return a; };
      for (;;) {
        let best = null, g = 0.01;
        for (const q of maxi) { const a = gain(q); if (a > g) { g = a; best = q; } }
        if (!best) break;
        const nw = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = best[0]; i <= best[2]; i++) for (let j = best[1]; j <= best[3]; j++) {
          if (!done[i][j]) { nw[0] = Math.min(nw[0], xs[i]); nw[1] = Math.min(nw[1], zs[j]); nw[2] = Math.max(nw[2], xs[i + 1]); nw[3] = Math.max(nw[3], zs[j + 1]); }
          done[i][j] = true;
        }
        out.push([xs[best[0]], zs[best[1]], xs[best[2] + 1], zs[best[3] + 1], nw]);
      }
      return out;
    }
    let roofTop = 0;
    floors.forEach((f, n) => {
      const up = floors[n + 1], y0 = f.y + f.h, low = !!up;
      const open = (i, j) => f.cov(i, j) && !(up && up.cell[i][j] >= 0);
      const type = low ? 'hip' : roofSpec.type, pitch = low ? Math.min(roofSpec.pitch, 0.3) : roofSpec.pitch;
      const parts = cover(open);
      if (type === 'hip') {
        // (a hip roof over any outline is every biggest rectangle's own hip roof, laid over each other: where two
        // meet they make the valleys and hips a roofer would, and one ridge height never fights another)
        parts.forEach(q => roof(q, y0, type, pitch, { base: true }));
        cover(open, true).forEach(q => roof(q, y0, type, pitch, { skin: true }));
        return;
      }
      // a gable or flat roof: the biggest part is the main roof. A wing's ridge runs the way the wing sticks out of
      // what is already roofed (a cross gable), and never stands higher than the main ridge: a wider wing gets a
      // gentler slope instead.
      let mainHalf = 0;
      parts.forEach((q, k) => {
        const w = q[2] - q[0], d = q[3] - q[1], nw = q[4];
        let alongX = roofSpec.ridge ? roofSpec.ridge === 'x' : w >= d;
        if (k > 0) { if (nw[2] - nw[0] < w - 0.05) alongX = true; else if (nw[3] - nw[1] < d - 0.05) alongX = false; else alongX = w >= d; }
        const half = (alongX ? d : w) / 2 + oh;
        if (k === 0) mainHalf = half;
        // (a bump of a step or two is no wing: it gets a small hip of its own under the main roof, not a gable as
        // wide as the house)
        if (k > 0 && type === 'gable' && (alongX ? nw[2] - nw[0] : nw[3] - nw[1]) < 1.5) {
          const h = Math.min(w, d) / 2 + oh;
          roof(q, y0, 'hip', h > mainHalf ? pitch * mainHalf / h : pitch); return;
        }
        roof(q, y0, type, half > mainHalf ? pitch * mainHalf / half : pitch, { alongX });
      });
    });
    // (Roofs are single skins with nothing under the eaves: Home.io's corner shading still reads parts hidden above
    // the floor being looked at, and fascia boards and soffits there showed as dark lines over the yard.)
    function roof([x0, z0, x1, z1], y0, type, pitch, o = {}) {
      const g = 'Roof', a = acc(g, 'Roof', 'Roof');
      const w = x1 - x0, d = z1 - z0;
      if (!o.skin) box(g, 'Ceiling', 'Paint', x0, y0, z0, x1, y0 + 0.02, z1);
      if (type === 'flat') { box(g, 'Roof', 'Roof', x0 - 0.1, y0, z0 - 0.1, x1 + 0.1, y0 + 0.2, z1 + 0.1); roofTop = Math.max(roofTop, y0 + 0.2); return; }
      const X0 = x0 - oh, X1 = x1 + oh, Z0 = z0 - oh, Z1 = z1 + oh, ye = y0;
      // (the eaves start level with the wall's top, never under it: every roof part is over the floor it covers, so
      // Home.io hides it whole on that floor's view. The wall is carried up to the roof by a band of siding.)
      const lift = Math.max(pitch * (oh - EXT) - 0.01, 0.001);
      if (!o.skin) {
        box(g, 'Frieze', 'Siding', x0 - EXT, y0, z0 - EXT, x1 + EXT, y0 + lift, z0); box(g, 'Frieze', 'Siding', x0 - EXT, y0, z1, x1 + EXT, y0 + lift, z1 + EXT);
        box(g, 'Frieze', 'Siding', x0 - EXT, y0, z0, x0, y0 + lift, z1); box(g, 'Frieze', 'Siding', x1, y0, z0, x1 + EXT, y0 + lift, z1);
      }
      if (o.base) return;
      const alongX = o.alongX != null ? o.alongX : w >= d;
      if (type === 'hip') {
        const half = Math.min(X1 - X0, Z1 - Z0) / 2, yr = ye + pitch * half;
        const r0 = alongX ? [X0 + half, yr, (Z0 + Z1) / 2] : [(X0 + X1) / 2, yr, Z0 + half], r1 = alongX ? [X1 - half, yr, (Z0 + Z1) / 2] : [(X0 + X1) / 2, yr, Z1 - half];
        const c = [[X0, ye, Z0], [X1, ye, Z0], [X1, ye, Z1], [X0, ye, Z1]];
        if (alongX) { poly(a, [c[3], c[2], r1, r0], 'up'); poly(a, [c[1], c[0], r0, r1], 'up'); poly(a, [c[0], c[3], r0], 'up'); poly(a, [c[2], c[1], r1], 'up'); }
        else { poly(a, [c[0], c[3], r1, r0], 'up'); poly(a, [c[2], c[1], r0, r1], 'up'); poly(a, [c[1], c[0], r0], 'up'); poly(a, [c[3], c[2], r1], 'up'); }
        roofTop = Math.max(roofTop, yr); return;
      }
      // a gable: two slopes, and the wall carried up to the ridge at each end
      const rake = 0.3, half = (alongX ? d : w) / 2 + oh, yr = ye + pitch * half, wallPeak = y0 + pitch * ((alongX ? d : w) / 2 + oh);
      const side = acc(g, 'Gable', 'Siding'), inner = acc(g, 'Gable', 'Paint');
      if (alongX) {
        const zc = (z0 + z1) / 2;
        poly(a, [[x0 - rake, ye, Z1], [x1 + rake, ye, Z1], [x1 + rake, yr, zc], [x0 - rake, yr, zc]], 'up');
        poly(a, [[x1 + rake, ye, Z0], [x0 - rake, ye, Z0], [x0 - rake, yr, zc], [x1 + rake, yr, zc]], 'up');
        for (const [x, n] of [[x0 - EXT, -1], [x1 + EXT, 1]]) poly(side, [[x, y0, z0 - EXT], [x, y0, z1 + EXT], [x, wallPeak, zc]], [n, 0, 0]);
        for (const [x, n] of [[x0, 1], [x1, -1]]) poly(inner, [[x, y0, z0], [x, y0, z1], [x, wallPeak, zc]], [n, 0, 0]);
      } else {
        const xc = (x0 + x1) / 2;
        poly(a, [[X1, ye, z0 - rake], [X1, ye, z1 + rake], [xc, yr, z1 + rake], [xc, yr, z0 - rake]], 'up');
        poly(a, [[X0, ye, z1 + rake], [X0, ye, z0 - rake], [xc, yr, z0 - rake], [xc, yr, z1 + rake]], 'up');
        for (const [z, n] of [[z0 - EXT, -1], [z1 + EXT, 1]]) poly(side, [[x0 - EXT, y0, z], [x1 + EXT, y0, z], [xc, wallPeak, z]], [0, 0, n]);
        for (const [z, n] of [[z0, 1], [z1, -1]]) poly(inner, [[x0, y0, z], [x1, y0, z], [xc, wallPeak, z]], [0, 0, n]);
      }
      roofTop = Math.max(roofTop, yr);
    }
    for (const c of input.chimneys || []) { const q = R(c.rect); box('Roof', 'Chimney', 'Chimney', q[0], -T, q[1], q[2], roofTop + L(c.above != null ? c.above : 0.6 / u), q[3]); }

    // ---- the ground: a lawn round the house, the driveway and walks
    const site = input.site || {}, margin = site.margin != null ? L(site.margin) : 8;
    const paved = [site.driveway, ...(site.walks || [])].filter(Boolean).map(R);
    const gx0 = Math.min(xs[0], ...paved.map(q => q[0])) - margin, gx1 = Math.max(xs[nx], ...paved.map(q => q[2])) + margin;
    const gz0 = Math.min(zs[0], ...paved.map(q => q[1])) - margin, gz1 = Math.max(zs[nz], ...paved.map(q => q[3])) + margin;
    box('Site', 'Lawn', 'Lawn', gx0, -T - 0.2, gz0, gx1, -T, gz1);
    for (const q of paved) box('Site', 'Paving', 'Concrete', q[0], -T, q[1], q[2], -T + 0.03, q[3]);

    // ---- what Home.io needs to know about it
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const m of meshes.values()) for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.pos[i + k]); hi[k] = Math.max(hi[k], m.pos[i + k]); }
    // (Home.io centres a brought-in model by its box in x and z and stands its lowest point on y = 0)
    const dx = -(lo[0] + hi[0]) / 2, dy = -lo[1], dz = -(lo[2] + hi[2]) / 2, r4 = v => Math.round(v * 10000) / 10000;
    const fid = i => 'F' + i;
    const rooms = [], finishes = {};
    for (const f of floors) for (const r of f.rooms) {
      const bx0 = Math.min(...r.rects.map(q => q[0])), bz0 = Math.min(...r.rects.map(q => q[1])), bx1 = Math.max(...r.rects.map(q => q[2])), bz1 = Math.max(...r.rects.map(q => q[3]));
      const big = r.rects.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
      const room = { floor: fid(f.i), name: r.name, key: r.key, center: [r4((big[0] + big[2]) / 2 + dx), r4(f.y + dy), r4((big[1] + big[3]) / 2 + dz)],
        min: [r4(bx0 + dx), r4(f.y + dy), r4(bz0 + dz)], max: [r4(bx1 + dx), r4(f.y + f.h + dy), r4(bz1 + dz)] };
      if (r.rects.length > 1) room.parts = r.rects.map(q => [r4(q[0] + dx), r4(q[1] + dz), r4(q[2] + dx), r4(q[3] + dz)]);
      rooms.push(room);
      const fin = r.kind === 'garage' ? null : r.enclosed ? (r.finish || 'oak_natural') : 'concrete';
      if (fin) finishes[fid(f.i) + '/' + r.name] = { floor: fin };
    }
    const surfaces = {};
    for (const [name, m] of Object.entries(mats)) if (m.texture) surfaces[name] = Object.assign({ texture: m.texture }, m.tint && m.tint.toUpperCase() !== '#FFFFFF' ? { color: m.tint } : {});
    const fileName = id(input.name || 'My House') + '.usdz';
    const plan = { id: uuid(), name: input.name || 'My House', source: 'imported', modelFile: fileName,
      floors: floors.map(f => ({ id: fid(f.i), name: f.name, elevation: r4(f.y + dy) })), rooms, focus: [0, 0, 0], placements: [],
      modelScale: 1, modelZUp: false, floorsFound: true, schema: 5, finishes, surfaces };
    // (Home.io takes the front to be the side of the house the front door's point is nearest, measured from the
    // house's middle: a door near the end of a long front wall, on a house with a deep porch, read as a side door
    // and the house stood sideways. So the point given is on the door's wall, at the middle of the house along it.)
    if (frontDoor) plan.frontDoor = frontDoor.axis === 'x' ? [r4((xs[0] + xs[nx]) / 2 + dx), r4(frontDoor.fixed + dz)] : [r4(frontDoor.fixed + dx), r4((zs[0] + zs[nz]) / 2 + dz)];
    else problems.push('no outside door was found: mark the front door with "front": true so the house faces the right way');
    const used2 = [...meshes.values()].map(m => m.mat);
    for (const k of Object.keys(mats)) if (!used2.includes(k)) { delete mats[k]; delete surfaces[k]; }
    return { name: plan.name, fileName, meshes: [...meshes.values()], materials: mats, plan, problems, box: { lo, hi },
      floors: floors.map(f => ({ name: f.name, group: f.group, y: f.y, h: f.h })), stats: { rooms: rooms.length, meshes: meshes.size, triangles: [...meshes.values()].reduce((n, m) => n + m.idx.length / 3, 0) } };
  }

  function uuid() {
    const b = new Uint8Array(16);
    if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.random() * 256;
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // ---- USD: one text layer, the groups as Xforms (Floor_1, Roof, Site), every part and material under its own name
  function usda(model) {
    const f = v => (Math.round(v * 10000) / 10000).toString();
    const groups = new Map();
    for (const m of model.meshes) { if (!groups.has(m.group)) groups.set(m.group, new Map()); const g = groups.get(m.group); if (!g.has(m.name)) g.set(m.name, []); g.get(m.name).push(m); }
    let s = '#usda 1.0\n(\n    defaultPrim = "House"\n    metersPerUnit = 1\n    upAxis = "Y"\n)\n\ndef Xform "House"\n{\n';
    const mesh = (name, m, pad) => {
      const tri = m.idx.length / 3, vec = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push('(' + Array.from(a.slice(i, i + n), f).join(', ') + ')'); return o.join(', '); };
      return `${pad}def Mesh "${name}" (\n${pad}    prepend apiSchemas = ["MaterialBindingAPI"]\n${pad})\n${pad}{\n` +
        `${pad}    int[] faceVertexCounts = [${new Array(tri).fill(3).join(', ')}]\n${pad}    int[] faceVertexIndices = [${m.idx.join(', ')}]\n` +
        `${pad}    rel material:binding = </House/Materials/${m.mat}>\n${pad}    normal3f[] normals = [${vec(m.nor, 3)}] (\n${pad}        interpolation = "vertex"\n${pad}    )\n` +
        `${pad}    point3f[] points = [${vec(m.pos, 3)}]\n${pad}    texCoord2f[] primvars:st = [${vec(m.uv, 2)}] (\n${pad}        interpolation = "vertex"\n${pad}    )\n` +
        `${pad}    uniform token subdivisionScheme = "none"\n${pad}}\n`;
    };
    for (const [g, names] of groups) {
      s += `    def Xform "${g}"\n    {\n`;
      for (const [name, list] of names) {
        if (list.length === 1) s += mesh(name, list[0], '        ');
        else { s += `        def Xform "${name}"\n        {\n`; for (const m of list) s += mesh(m.mat, m, '            '); s += '        }\n'; }
      }
      s += '    }\n';
    }
    s += '    def Scope "Materials"\n    {\n';
    for (const [name, m] of Object.entries(model.materials)) {
      const c = hex(m.color).map(v => Math.pow(v, 2.2));      // USD colours are linear
      s += `        def Material "${name}"\n        {\n            token outputs:surface.connect = </House/Materials/${name}/Surface.outputs:surface>\n` +
        `            def Shader "Surface"\n            {\n                uniform token info:id = "UsdPreviewSurface"\n                color3f inputs:diffuseColor = (${c.map(f).join(', ')})\n` +
        `                float inputs:metallic = 0\n                float inputs:roughness = ${f(m.rough)}\n                float inputs:opacity = ${f(m.opacity)}\n                token outputs:surface\n            }\n        }\n`;
    }
    return s + '    }\n}\n';
  }

  // ---- USDZ: a zip with nothing compressed and each file's bytes starting on a 64-byte line
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function usdz(model) {
    const data = new TextEncoder().encode(usda(model)), name = new TextEncoder().encode('house.usda');
    const pad = (64 - ((30 + name.length + 4) % 64)) % 64, extra = 4 + pad;
    const local = new Uint8Array(30 + name.length + extra), lv = new DataView(local.buffer), crc = crc32(data);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 10, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true); lv.setUint16(28, extra, true); local.set(name, 30); lv.setUint16(30 + name.length, 0x1986, true); lv.setUint16(32 + name.length, pad, true);
    const central = new Uint8Array(46 + name.length), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 10, true); cv.setUint16(6, 10, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); central.set(name, 46);
    const end = new Uint8Array(22), ev = new DataView(end.buffer), off = local.length + data.length;
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true); ev.setUint32(12, central.length, true); ev.setUint32(16, off, true);
    const out = new Uint8Array(off + central.length + 22);
    out.set(local, 0); out.set(data, local.length); out.set(central, off); out.set(end, off + central.length);
    return out;
  }
  function base64(b) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; const o = [];
    for (let i = 0; i < b.length; i += 3) {
      const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
      o.push(A[n >> 18 & 63], A[n >> 12 & 63], i + 1 < b.length ? A[n >> 6 & 63] : '=', i + 2 < b.length ? A[n & 63] : '=');
    }
    return o.join('');
  }
  // ---- the .homeio file: Home.io's Share Your Setup format with one floor plan and its model, and nothing else
  function homeio(model) {
    const head = { version: 1, made: Date.now() / 1000 - 978307200, deviceName: 'Home.io', plans: [model.plan], icons: {}, hiddenAccessories: [], files: { [model.fileName]: base64(usdz(model)) } };
    return JSON.stringify(head);
  }

  globalThis.HomeioHouse = { build, usda, usdz, homeio, FLOORS: Object.keys(FLOOR_COLORS), WALLS: WALL_TEX, ROOFS: ROOF_TEX };
})();

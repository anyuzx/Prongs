(() => {
    "use strict";
    const DATA = JSON.parse(document.getElementById("n128-blog-data").textContent);
    const MONO_A = "#c45b33";
    const MONO_B = "#263e5a";
    const SIM_COL = "#263e5a";
    const MOD_COL = "#c45b33";

    const SEQ_DESCRIPTIONS = {
      250: "Balanced A/B composition (64 A, 64 B, 31 blocks); notice how closely the model tracks global size and pairwise distances.",
      341: "A-rich chain (87 A, 41 B, 27 blocks; weaker A–A attraction); notice the slight leftward shift and narrower peak in the model’s Rg distribution.",
      265: "B-rich chain (39 A, 89 B, 32 blocks; stronger B–B attraction); folds into a more compact globule with higher contact density.",
      222: "Harder held-out chain (71 A, 57 B, 28 blocks); included to show a sequence where distance-map and covariance errors are noticeably larger.",
    };

    // ----- Binary decoding helpers -----
    function decodeInt16(obj) {
      const bin = atob(obj.b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const view = new Int16Array(bytes.buffer);
      const out = new Float32Array(view.length);
      const inv = 1.0 / obj.scale;
      for (let i = 0; i < view.length; i++) out[i] = view[i] * inv;
      return out;
    }

    function decodeUint16(obj) {
      const bin = atob(obj.b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const view = new Uint16Array(bytes.buffer);
      const out = new Float32Array(view.length);
      const inv = 1.0 / obj.scale;
      for (let i = 0; i < view.length; i++) out[i] = view[i] * inv;
      return out;
    }

    function unpackSymTri(tri, n, kOffset, fillDiag = NaN) {
      const mat = new Float32Array(n * n);
      mat.fill(fillDiag);
      let p = 0;
      for (let i = 0; i < n; i++) {
        for (let j = i + kOffset; j < n; j++) {
          const v = tri[p++];
          mat[i * n + j] = v;
          mat[j * n + i] = v;
        }
      }
      return mat;
    }

    const seqCache = new Map();
    function getDecodedSeq(seqObj) {
      if (seqCache.has(seqObj.index)) return seqCache.get(seqObj.index);
      const simCoords = seqObj.sim_display.map((d) => decodeInt16(d.coords));
      const modCoords = seqObj.model_display.map((d) => decodeInt16(d.coords));

      const maxRad = (list) => {
        let m = 1.0;
        for (const arr of list) {
          for (let i = 0; i < arr.length; i += 3) {
            const r = Math.hypot(arr[i], arr[i + 1], arr[i + 2]);
            if (r > m) m = r;
          }
        }
        return m;
      };

      const st = seqObj.stats;
      const decoded = {
        seqObj,
        simCoords,
        modCoords,
        simMaxRad: maxRad(simCoords),
        modMaxRad: maxRad(modCoords),
        contactSim: unpackSymTri(decodeUint16(st.contact_map.sim_tri2), 128, 2, NaN),
        contactMod: unpackSymTri(decodeUint16(st.contact_map.mod_tri2), 128, 2, NaN),
        meanDistSim: unpackSymTri(decodeUint16(st.mean_dist_map.sim_tri1), 128, 1, 0.0),
        meanDistMod: unpackSymTri(decodeUint16(st.mean_dist_map.mod_tri1), 128, 1, 0.0),
        covSim: unpackSymTri(decodeInt16(st.contact_cov.sim_tri1), st.contact_cov.k, 1, NaN),
        covMod: unpackSymTri(decodeInt16(st.contact_cov.mod_tri1), st.contact_cov.k, 1, NaN),
      };
      seqCache.set(seqObj.index, decoded);
      return decoded;
    }

    function setupCanvas(canvas, cssW, cssH) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(cssW));
      const h = Math.max(1, Math.round(cssH));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx, w, h };
    }

    function lerpColor(stops, t) {
      const clamped = Math.max(0, Math.min(1, t));
      const scaled = clamped * (stops.length - 1);
      const idx = Math.min(stops.length - 2, Math.floor(scaled));
      const frac = scaled - idx;
      const a = stops[idx], b = stops[idx + 1];
      return [
        Math.round(a[0] + (b[0] - a[0]) * frac),
        Math.round(a[1] + (b[1] - a[1]) * frac),
        Math.round(a[2] + (b[2] - a[2]) * frac),
      ];
    }

    const CONTACT_STOPS = [
      [250, 250, 252],
      [214, 226, 240],
      [130, 166, 204],
      [58, 99, 148],
      [22, 42, 74],
    ];
    const DIST_STOPS = [
      [24, 46, 78],
      [54, 107, 138],
      [126, 168, 174],
      [216, 212, 184],
      [250, 248, 240],
    ];
    const COV_STOPS = [
      [33, 102, 172],
      [146, 197, 222],
      [247, 247, 247],
      [244, 165, 130],
      [178, 24, 43],
    ];
    const CHAIN_STOPS = [
      [38, 62, 90],
      [63, 127, 147],
      [128, 168, 130],
      [204, 154, 78],
      [184, 76, 44],
    ];

    // ----- Sequence 128-bead strip -----
    class SequenceStrip {
      constructor(canvas, readoutEl, onHover) {
        this.canvas = canvas;
        this.readoutEl = readoutEl;
        this.onHover = onHover;
        this.seqAb = "";
        this.hoverIdx = -1;
        canvas.addEventListener("pointermove", (e) => this.handleMove(e));
        canvas.addEventListener("pointerleave", () => {
          this.hoverIdx = -1;
          this.readoutEl.textContent = "Hover sequence bar to highlight bead in 3D";
          this.draw();
          if (this.onHover) this.onHover(-1);
        });
      }
      setSequence(seqAb) {
        this.seqAb = seqAb;
        this.hoverIdx = -1;
        this.draw();
      }
      handleMove(e) {
        const r = this.canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const padL = 8, padR = 8;
        const usable = Math.max(1, r.width - padL - padR);
        const idx = Math.floor(((x - padL) / usable) * this.seqAb.length);
        if (idx >= 0 && idx < this.seqAb.length) {
          this.hoverIdx = idx;
          const ch = this.seqAb[idx];
          this.readoutEl.textContent = "Bead " + (idx + 1) + " / 128 (" + ch + ")";
          this.draw();
          if (this.onHover) this.onHover(idx);
        }
      }
      draw() {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width < 10) return;
        const { ctx, w, h } = setupCanvas(this.canvas, rect.width, rect.height);
        ctx.clearRect(0, 0, w, h);
        const padL = 8, padR = 8, barY = 5, barH = 16;
        const usable = w - padL - padR;
        const n = this.seqAb.length || 128;
        const step = usable / n;
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = this.seqAb[i] === "A" ? MONO_A : MONO_B;
          const x0 = padL + i * step;
          ctx.fillRect(x0, barY, Math.max(1, step + 0.35), barH);
        }
        if (this.hoverIdx >= 0) {
          const hx = padL + (this.hoverIdx + 0.5) * step;
          ctx.strokeStyle = "#161823";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(padL + this.hoverIdx * step - 0.5, barY - 2, Math.max(2, step + 1), barH + 4);
          ctx.beginPath();
          ctx.moveTo(hx, barY + barH + 2);
          ctx.lineTo(hx, barY + barH + 5);
          ctx.stroke();
        }
        ctx.fillStyle = "#535862";
        ctx.font = "10px SFMono-Regular, Menlo, Monaco, Consolas, monospace";
        ctx.textBaseline = "top";
        const ticks = [1, 32, 64, 96, 128];
        for (const t of ticks) {
          const tx = padL + ((t - 0.5) / n) * usable;
          ctx.textAlign = t === 1 ? "left" : (t === 128 ? "right" : "center");
          ctx.fillText(String(t), tx, barY + barH + 3);
        }
      }
    }

    // ----- 3D Polymer Viewer -----
    class PolymerViewer3D {
      constructor(canvas) {
        this.canvas = canvas;
        this.coords = null;
        this.seqAb = "";
        this.scaleRad = 5.0;
        this.yaw = 0.55;
        this.pitch = 0.32;
        this.colorMode = "ab";
        this.highlightIdx = -1;
        this.dragging = false;
        this.lastX = 0;
        this.lastY = 0;

        canvas.addEventListener("pointerdown", (e) => {
          this.dragging = true;
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        });
        canvas.addEventListener("pointermove", (e) => {
          if (!this.dragging) return;
          const dx = e.clientX - this.lastX;
          const dy = e.clientY - this.lastY;
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          this.yaw += dx * 0.011;
          this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.011));
          this.draw();
        });
        const endDrag = (e) => {
          if (!this.dragging) return;
          this.dragging = false;
          try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
        };
        canvas.addEventListener("pointerup", endDrag);
        canvas.addEventListener("pointercancel", endDrag);
        canvas.addEventListener("keydown", (e) => {
          const k = e.key.toLowerCase();
          if (k === "a") { this.yaw -= 0.14; this.draw(); e.preventDefault(); }
          else if (k === "d") { this.yaw += 0.14; this.draw(); e.preventDefault(); }
          else if (k === "w") { this.pitch = Math.max(-1.45, this.pitch - 0.12); this.draw(); e.preventDefault(); }
          else if (k === "s") { this.pitch = Math.min(1.45, this.pitch + 0.12); this.draw(); e.preventDefault(); }
          else if (k === "r") { this.resetView(); e.preventDefault(); }
        });
      }
      setData(coords, seqAb, scaleRad) {
        this.coords = coords;
        this.seqAb = seqAb;
        this.scaleRad = scaleRad;
        this.draw();
      }
      setColorMode(mode) {
        this.colorMode = mode;
        this.draw();
      }
      setHighlight(idx) {
        this.highlightIdx = idx;
        this.draw();
      }
      resetView() {
        this.yaw = 0.55;
        this.pitch = 0.32;
        this.draw();
      }
      draw() {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width < 10 || !this.coords) return;
        const { ctx, w, h } = setupCanvas(this.canvas, rect.width, rect.height);
        ctx.clearRect(0, 0, w, h);

        const n = this.coords.length / 3;
        const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);

        const camDist = this.scaleRad * 3.1;
        const focal = Math.min(w, h) * 0.42 / (this.scaleRad / camDist);
        const cx = w * 0.5, cy0 = h * 0.5;

        const proj = new Array(n);
        let zMin = Infinity, zMax = -Infinity;
        for (let i = 0; i < n; i++) {
          const x = this.coords[i * 3];
          const y = this.coords[i * 3 + 1];
          const z = this.coords[i * 3 + 2];
          const x1 = x * cy + z * sy;
          const z1 = -x * sy + z * cy;
          const y2 = y * cp - z1 * sp;
          const z2 = y * sp + z1 * cp;
          const depth = camDist - z2;
          const persp = focal / Math.max(0.5, depth);
          const sx = cx + x1 * persp;
          const sy2 = cy0 - y2 * persp;
          if (z2 < zMin) zMin = z2;
          if (z2 > zMax) zMax = z2;
          proj[i] = { i, sx, sy: sy2, z: z2, r: Math.max(3.2, 0.34 * persp) };
        }
        const zSpan = Math.max(1e-3, zMax - zMin);

        const items = [];
        for (let i = 0; i < n - 1; i++) {
          items.push({ type: 0, i, z: 0.5 * (proj[i].z + proj[i + 1].z) - 0.02 });
        }
        for (let i = 0; i < n; i++) {
          items.push({ type: 1, i, z: proj[i].z });
        }
        items.sort((a, b) => a.z - b.z);

        for (const it of items) {
          if (it.type === 0) {
            const p0 = proj[it.i], p1 = proj[it.i + 1];
            const depthNorm = (it.z - zMin) / zSpan;
            const alpha = 0.30 + 0.55 * depthNorm;
            ctx.strokeStyle = "rgba(88, 94, 106, " + alpha.toFixed(3) + ")";
            ctx.lineWidth = Math.max(1.2, 0.38 * (p0.r + p1.r) * 0.5);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(p0.sx, p0.sy);
            ctx.lineTo(p1.sx, p1.sy);
            ctx.stroke();
          } else {
            const p = proj[it.i];
            const depthNorm = (p.z - zMin) / zSpan;
            let rgb;
            if (this.colorMode === "ab") {
              rgb = this.seqAb[it.i] === "A" ? [196, 91, 51] : [38, 62, 90];
            } else {
              rgb = lerpColor(CHAIN_STOPS, it.i / Math.max(1, n - 1));
            }
            const fog = 0.42 * (1 - depthNorm);
            const rCol = Math.round(rgb[0] * (1 - fog) + 248 * fog);
            const gCol = Math.round(rgb[1] * (1 - fog) + 248 * fog);
            const bCol = Math.round(rgb[2] * (1 - fog) + 250 * fog);
            const hiR = Math.min(255, rCol + 62);
            const hiG = Math.min(255, gCol + 62);
            const hiB = Math.min(255, bCol + 62);

            const rad = p.r * (it.i === this.highlightIdx ? 1.45 : 1.0);
            const grad = ctx.createRadialGradient(
              p.sx - rad * 0.3, p.sy - rad * 0.3, rad * 0.1,
              p.sx, p.sy, rad
            );
            grad.addColorStop(0, "rgb(" + hiR + "," + hiG + "," + hiB + ")");
            grad.addColorStop(1, "rgb(" + rCol + "," + gCol + "," + bCol + ")");

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
            ctx.fill();

            if (it.i === this.highlightIdx) {
              ctx.strokeStyle = "#161823";
              ctx.lineWidth = 2.2;
              ctx.stroke();
            } else {
              ctx.strokeStyle = "rgba(22, 24, 35, " + (0.14 + 0.22 * depthNorm).toFixed(2) + ")";
              ctx.lineWidth = 0.7;
              ctx.stroke();
            }
          }
        }

        if (this.colorMode === "chain") {
          const lx = w - 118, ly = h - 18, lw = 104, lh2 = 7;
          const g = ctx.createLinearGradient(lx, 0, lx + lw, 0);
          g.addColorStop(0, "rgb(38,62,90)");
          g.addColorStop(0.5, "rgb(128,168,130)");
          g.addColorStop(1, "rgb(184,76,44)");
          ctx.fillStyle = g;
          ctx.fillRect(lx, ly, lw, lh2);
          ctx.fillStyle = "#535862";
          ctx.font = "10px SFMono-Regular, Menlo, monospace";
          ctx.textAlign = "left";
          ctx.fillText("1", lx, ly - 3);
          ctx.textAlign = "right";
          ctx.fillText("128", lx + lw, ly - 3);
        }
      }
    }

    // ----- Section 2: Simulation-only viewer -----
    const simViewer = new PolymerViewer3D(document.getElementById("sim-3d-canvas"));
    const simStrip = new SequenceStrip(
      document.getElementById("sim-seq-strip"),
      document.getElementById("sim-bead-readout"),
      (idx) => simViewer.setHighlight(idx)
    );
    let simSeqIdx = 0;
    let simFrameIdx = 0;

    function buildSeqTabs(container, activeIdx, onSelect) {
      container.innerHTML = "";
      DATA.sequences.forEach((sq, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "seq-tab";
        btn.setAttribute("aria-pressed", String(idx === activeIdx));
        btn.innerHTML =
          '<span class="seq-tab-id">Seq ' + sq.index + "</span>" +
          '<span class="seq-tab-meta">' + sq.tag + "</span>";
        btn.addEventListener("click", () => onSelect(idx));
        container.appendChild(btn);
      });
    }

    function updateSimViewer() {
      const sq = DATA.sequences[simSeqIdx];
      const dec = getDecodedSeq(sq);
      const disp = sq.sim_display[simFrameIdx];

      document.querySelectorAll("#sim-seq-tabs .seq-tab").forEach((b, i) => {
        b.setAttribute("aria-pressed", String(i === simSeqIdx));
      });
      simStrip.setSequence(sq.sequence_ab);
      simViewer.setHighlight(-1);
      simViewer.setData(dec.simCoords[simFrameIdx], sq.sequence_ab, dec.simMaxRad);
      document.getElementById("sim-frame-info").textContent =
        "Seq " + sq.index + " | Frame " + disp.frame + " (step " + (disp.md_step / 1e6).toFixed(2) + "M) | Rg = " + disp.rg.toFixed(2) + " σ";

      const pills = document.getElementById("sim-pills");
      pills.innerHTML = "";
      sq.sim_display.forEach((d, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pill-btn";
        b.textContent = String(i + 1);
        b.title = "Simulation frame " + d.frame;
        b.setAttribute("aria-pressed", String(i === simFrameIdx));
        b.addEventListener("click", () => { simFrameIdx = i; updateSimViewer(); });
        pills.appendChild(b);
      });
    }

    buildSeqTabs(document.getElementById("sim-seq-tabs"), 0, (idx) => {
      simSeqIdx = idx;
      simFrameIdx = 0;
      updateSimViewer();
    });
    document.getElementById("sim-prev").addEventListener("click", () => {
      const n = DATA.sequences[simSeqIdx].sim_display.length;
      simFrameIdx = (simFrameIdx - 1 + n) % n;
      updateSimViewer();
    });
    document.getElementById("sim-next").addEventListener("click", () => {
      const n = DATA.sequences[simSeqIdx].sim_display.length;
      simFrameIdx = (simFrameIdx + 1) % n;
      updateSimViewer();
    });
    document.getElementById("sim-reset").addEventListener("click", () => simViewer.resetView());
    document.getElementById("sim-color-toggle").addEventListener("click", (e) => {
      const next = simViewer.colorMode === "ab" ? "chain" : "ab";
      simViewer.setColorMode(next);
      e.currentTarget.setAttribute("aria-pressed", String(next === "chain"));
      e.currentTarget.textContent = next === "ab" ? "Color: A/B type" : "Color: Chain 1→128";
    });

    // ----- Section 5: Loss vs Epoch Chart -----
    let lossMode = "total";
    let lossHoverEpoch = -1;
    const lossCanvas = document.getElementById("loss-canvas");
    const lossReadout = document.getElementById("loss-readout");

    function drawLossChart() {
      const rect = lossCanvas.getBoundingClientRect();
      if (rect.width < 10) return;
      const { ctx, w, h } = setupCanvas(lossCanvas, rect.width, rect.height);
      ctx.clearRect(0, 0, w, h);

      const lh = DATA.loss_history;
      const pad = { l: 54, r: 18, t: 22, b: 36 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;

      const xOf = (ep) => pad.l + ((ep - 1) / (300 - 1)) * pw;
      const yMin = lossMode === "total" ? 0.67 : 0.0;
      const yMax = lossMode === "total" ? 0.86 : 0.80;
      const yOf = (val) => pad.t + (1 - (val - yMin) / (yMax - yMin)) * ph;

      ctx.strokeStyle = "#eceef2";
      ctx.lineWidth = 1;
      const yTicks = lossMode === "total" ? [0.68, 0.72, 0.76, 0.80, 0.84] : [0.0, 0.2, 0.4, 0.6, 0.8];
      ctx.font = "11px SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#535862";
      for (const yt of yTicks) {
        const yy = yOf(yt);
        ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(w - pad.r, yy); ctx.stroke();
        ctx.textAlign = "right"; ctx.textBaseline = "middle";
        ctx.fillText(yt.toFixed(2), pad.l - 6, yy);
      }

      const xTicks = [1, 50, 100, 150, 200, 250, 300];
      for (const xt of xTicks) {
        const xx = xOf(xt);
        ctx.beginPath(); ctx.moveTo(xx, pad.t); ctx.lineTo(xx, pad.t + ph); ctx.stroke();
        ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.fillText(String(xt), xx, pad.t + ph + 6);
      }

      ctx.strokeStyle = "#b8bcc6";
      ctx.strokeRect(pad.l, pad.t, pw, ph);
      ctx.fillStyle = "#161823";
      ctx.font = "11.5px 'Source Sans 3', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("Epoch", pad.l + pw / 2, h - 6);
      ctx.save();
      ctx.translate(14, pad.t + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(lossMode === "total" ? "Weighted objective" : "Unweighted component loss", 0, 0);
      ctx.restore();

      const drawBoundary = (ep) => {
        const xx = xOf(ep);
        ctx.save();
        ctx.strokeStyle = "#9c4a26";
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(xx, pad.t); ctx.lineTo(xx, pad.t + ph); ctx.stroke();
        ctx.restore();
      };
      drawBoundary(11);
      drawBoundary(13);
      ctx.fillStyle = "#8b4513";
      ctx.font = "10px SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      const bx = xOf(13) + 6;
      const by = lossMode === "total" ? (pad.t + ph - 20) : (pad.t + 14);
      ctx.fillText("ep 11: lr lowered (1e-3 → 3e-4)", bx, by);
      ctx.fillText("ep 13: resumed through ep 300", bx, by + 13);

      const drawLine = (xs, ys, color, lw = 1.7, dash = []) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.setLineDash(dash);
        ctx.beginPath();
        for (let i = 0; i < xs.length; i++) {
          const xx = xOf(xs[i]), yy = yOf(ys[i]);
          if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
        ctx.restore();
      };

      if (lossMode === "total") {
        drawLine(lh.epochs, lh.loss, SIM_COL, 1.8);
        drawLine(lh.test_epochs, lh.test_loss, MOD_COL, 1.4, [4, 3]);
        ctx.fillStyle = MOD_COL;
        for (let i = 0; i < lh.test_epochs.length; i++) {
          ctx.beginPath();
          ctx.arc(xOf(lh.test_epochs[i]), yOf(lh.test_loss[i]), 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        const lx = w - pad.r - 178, ly = pad.t + 8;
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.fillRect(lx, ly, 172, 36);
        ctx.strokeStyle = "#e2e2e6";
        ctx.strokeRect(lx, ly, 172, 36);
        ctx.fillStyle = SIM_COL; ctx.fillRect(lx + 8, ly + 10, 14, 2.5);
        ctx.fillStyle = "#161823"; ctx.font = "10.5px 'Source Sans 3', sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText("Train loss (every epoch)", lx + 28, ly + 11);
        ctx.fillStyle = MOD_COL; ctx.fillRect(lx + 8, ly + 25, 14, 2.5);
        ctx.fillStyle = "#161823";
        ctx.fillText("Test loss (periodic)", lx + 28, ly + 26);
      } else {
        drawLine(lh.epochs, lh.coord_loss, "#263e5a", 1.8);
        drawLine(lh.epochs, lh.d2_loss, "#c45b33", 1.6);
        drawLine(lh.epochs, lh.rg_loss, "#2f7a58", 1.5);
        drawLine(lh.epochs, lh.bond_loss, "#7a7d87", 1.2, [3, 3]);
        const lx = w - pad.r - 224, ly = pad.t + 8;
        ctx.fillStyle = "rgba(255,255,255,0.94)";
        ctx.fillRect(lx, ly, 218, 66);
        ctx.strokeStyle = "#e2e2e6";
        ctx.strokeRect(lx, ly, 218, 66);
        const items = [
          ["#263e5a", "Coordinate MSE (weight 1.0)"],
          ["#c45b33", "Distance matrix (weight 0.2)"],
          ["#2f7a58", "Rg² loss (weight 0.2)"],
          ["#7a7d87", "Bond diagnostic (unweighted)"],
        ];
        items.forEach(([col, lab], idx) => {
          const yy = ly + 12 + idx * 14;
          ctx.fillStyle = col; ctx.fillRect(lx + 8, yy - 1, 14, 2.5);
          ctx.fillStyle = "#161823"; ctx.font = "10.5px 'Source Sans 3', sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
          ctx.fillText(lab, lx + 28, yy);
        });
      }

      if (lossHoverEpoch >= 1 && lossHoverEpoch <= 300) {
        const xx = xOf(lossHoverEpoch);
        ctx.strokeStyle = "rgba(22, 24, 35, 0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(xx, pad.t); ctx.lineTo(xx, pad.t + ph); ctx.stroke();
      }
    }

    lossCanvas.addEventListener("pointermove", (e) => {
      const r = lossCanvas.getBoundingClientRect();
      const padL = 54, padR = 18;
      const frac = (e.clientX - r.left - padL) / Math.max(1, r.width - padL - padR);
      const ep = Math.max(1, Math.min(300, Math.round(1 + frac * 299)));
      lossHoverEpoch = ep;
      const i = ep - 1;
      const lh = DATA.loss_history;
      const ti = lh.test_epochs.indexOf(ep);
      const testStr = ti >= 0 ? " | Test=" + lh.test_loss[ti].toFixed(3) : "";
      lossReadout.textContent =
        "Epoch " + ep + ": Total=" + lh.loss[i].toFixed(3) +
        " | Coord=" + lh.coord_loss[i].toFixed(3) +
        " | Dist=" + lh.d2_loss[i].toFixed(3) +
        " | Rg²=" + lh.rg_loss[i].toFixed(3) +
        " | Bond diag=" + lh.bond_loss[i].toFixed(3) + testStr;
      drawLossChart();
    });
    lossCanvas.addEventListener("pointerleave", () => {
      lossHoverEpoch = -1;
      lossReadout.textContent = "Hover across the chart to inspect exact logged values by epoch.";
      drawLossChart();
    });

    document.getElementById("loss-mode-total").addEventListener("click", () => {
      lossMode = "total";
      document.getElementById("loss-mode-total").setAttribute("aria-pressed", "true");
      document.getElementById("loss-mode-comp").setAttribute("aria-pressed", "false");
      drawLossChart();
    });
    document.getElementById("loss-mode-comp").addEventListener("click", () => {
      lossMode = "comp";
      document.getElementById("loss-mode-total").setAttribute("aria-pressed", "false");
      document.getElementById("loss-mode-comp").setAttribute("aria-pressed", "true");
      drawLossChart();
    });

    // ----- Section 6: 1D Distribution chart renderer -----
    function drawDensityChart(canvas, opts) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10) return;
      const { ctx, w, h } = setupCanvas(canvas, rect.width, rect.height);
      ctx.clearRect(0, 0, w, h);

      const { edges, simPdf, modPdf, xLabel, simMean, modMean, vGuide, hoverBin } = opts;
      const pad = { l: 44, r: 12, t: 18, b: 34 };
      const pw = w - pad.l - pad.r;
      const ph = h - pad.t - pad.b;

      const xMin = edges[0], xMax = edges[edges.length - 1];
      let yMax = 0.001;
      for (let i = 0; i < simPdf.length; i++) {
        if (simPdf[i] > yMax) yMax = simPdf[i];
        if (modPdf[i] > yMax) yMax = modPdf[i];
      }
      yMax *= 1.16;

      const xOf = (v) => pad.l + ((v - xMin) / (xMax - xMin)) * pw;
      const yOf = (v) => pad.t + (1 - v / yMax) * ph;

      ctx.strokeStyle = "#eff0f4";
      ctx.lineWidth = 1;
      ctx.font = "10.5px SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#535862";
      for (let g = 0; g <= 4; g++) {
        const yv = (yMax * g) / 4;
        const yy = yOf(yv);
        ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(w - pad.r, yy); ctx.stroke();
        ctx.textAlign = "right"; ctx.textBaseline = "middle";
        ctx.fillText(yv >= 10 ? yv.toFixed(0) : (yv >= 1 ? yv.toFixed(1) : yv.toFixed(2)), pad.l - 5, yy);
      }

      const nXTicks = 5;
      for (let g = 0; g <= nXTicks; g++) {
        const xv = xMin + ((xMax - xMin) * g) / nXTicks;
        const xx = xOf(xv);
        ctx.textAlign = "center"; ctx.textBaseline = "top";
        ctx.fillText(xv.toFixed(xMax - xMin < 2 ? 2 : 1), xx, pad.t + ph + 5);
      }

      ctx.fillStyle = "rgba(38, 62, 90, 0.16)";
      ctx.beginPath();
      ctx.moveTo(xOf(edges[0]), yOf(0));
      for (let i = 0; i < simPdf.length; i++) {
        ctx.lineTo(xOf(edges[i]), yOf(simPdf[i]));
        ctx.lineTo(xOf(edges[i + 1]), yOf(simPdf[i]));
      }
      ctx.lineTo(xOf(edges[edges.length - 1]), yOf(0));
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = SIM_COL;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < simPdf.length; i++) {
        const x0 = xOf(edges[i]), x1 = xOf(edges[i + 1]), yy = yOf(simPdf[i]);
        if (i === 0) ctx.moveTo(x0, yy); else ctx.lineTo(x0, yy);
        ctx.lineTo(x1, yy);
      }
      ctx.stroke();

      ctx.strokeStyle = MOD_COL;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (let i = 0; i < modPdf.length; i++) {
        const xm = xOf(0.5 * (edges[i] + edges[i + 1]));
        const yy = yOf(modPdf[i]);
        if (i === 0) ctx.moveTo(xm, yy); else ctx.lineTo(xm, yy);
      }
      ctx.stroke();

      if (simMean !== undefined) {
        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = SIM_COL;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(xOf(simMean), pad.t); ctx.lineTo(xOf(simMean), pad.t + ph); ctx.stroke();
        ctx.strokeStyle = MOD_COL;
        ctx.beginPath(); ctx.moveTo(xOf(modMean), pad.t); ctx.lineTo(xOf(modMean), pad.t + ph); ctx.stroke();
        ctx.restore();
      }
      if (vGuide !== undefined) {
        const gx = xOf(vGuide.x);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = "#7a2c2c";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(gx, pad.t); ctx.lineTo(gx, pad.t + ph); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = "#7a2c2c";
        ctx.font = "10px SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(vGuide.label, gx + 4, pad.t + 13);
      }

      if (hoverBin >= 0 && hoverBin < simPdf.length) {
        ctx.fillStyle = "rgba(22, 24, 35, 0.08)";
        ctx.fillRect(xOf(edges[hoverBin]), pad.t, xOf(edges[hoverBin + 1]) - xOf(edges[hoverBin]), ph);
      }

      ctx.strokeStyle = "#b8bcc6";
      ctx.strokeRect(pad.l, pad.t, pw, ph);
      ctx.fillStyle = "#161823";
      ctx.font = "11px 'Source Sans 3', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(xLabel, pad.l + pw / 2, h - 5);

      const lx = w - pad.r - 118, ly = pad.t + 5;
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillRect(lx, ly, 114, 32);
      ctx.strokeStyle = "#e2e2e6";
      ctx.strokeRect(lx, ly, 114, 32);
      ctx.fillStyle = SIM_COL; ctx.fillRect(lx + 6, ly + 9, 12, 2.5);
      ctx.fillStyle = "#161823"; ctx.font = "10.5px 'Source Sans 3', sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("Sim (1,000)", lx + 23, ly + 10);
      ctx.fillStyle = MOD_COL; ctx.fillRect(lx + 6, ly + 22, 12, 2.5);
      ctx.fillStyle = "#161823";
      ctx.fillText("Model (512)", lx + 23, ly + 23);
    }

    // ----- Matrix + Colorbar Renderers -----
    function drawMatrix(canvas, mat, n, vmin, vmax, stops, opts = {}) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10) return;
      const { ctx, w, h } = setupCanvas(canvas, rect.width, rect.height);
      ctx.clearRect(0, 0, w, h);

      const seqAb = opts.seqAb || null;
      const stripPx = seqAb ? 6 : 0;
      const padL = stripPx + 1;
      const padT = stripPx + 1;
      const plotW = Math.max(1, w - padL);
      const plotH = Math.max(1, h - padT);

      const off = document.createElement("canvas");
      off.width = n;
      off.height = n;
      const octx = off.getContext("2d");
      const img = octx.createImageData(n, n);
      const buf = img.data;
      const span = Math.max(1e-9, vmax - vmin);

      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const val = mat[i * n + j];
          const offIdx = (i * n + j) * 4;
          if (Number.isNaN(val)) {
            buf[offIdx] = 224;
            buf[offIdx + 1] = 226;
            buf[offIdx + 2] = 232;
            buf[offIdx + 3] = 255;
          } else {
            let t = (val - vmin) / span;
            if (opts.sqrtScale) t = Math.sqrt(Math.max(0, Math.min(1, t)));
            const rgb = lerpColor(stops, t);
            buf[offIdx] = rgb[0];
            buf[offIdx + 1] = rgb[1];
            buf[offIdx + 2] = rgb[2];
            buf[offIdx + 3] = 255;
          }
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, padL, padT, plotW, plotH);

      if (seqAb) {
        const cellW = plotW / n;
        const cellH = plotH / n;
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = seqAb[i] === "A" ? MONO_A : MONO_B;
          ctx.fillRect(padL + i * cellW, 0, Math.max(1, cellW + 0.3), stripPx - 1);
          ctx.fillRect(0, padT + i * cellH, stripPx - 1, Math.max(1, cellH + 0.3));
        }
      }

      if (opts.hover && opts.hover.r >= 0 && opts.hover.c >= 0) {
        const cx = padL + ((opts.hover.c + 0.5) / n) * plotW;
        const cy = padT + ((opts.hover.r + 0.5) / n) * plotH;
        ctx.strokeStyle = "rgba(22, 24, 35, 0.72)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + plotH);
        ctx.moveTo(padL, cy); ctx.lineTo(padL + plotW, cy);
        ctx.stroke();
      }
    }

    function drawColorbar(canvas, vmin, vmax, stops, unit, isDiverging, sqrtScale = false) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10) return;
      const { ctx, w, h } = setupCanvas(canvas, rect.width, rect.height);
      ctx.clearRect(0, 0, w, h);

      const horizontal = w > h * 1.4;
      ctx.font = "10.5px SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#535862";
      const midVal = isDiverging ? 0 : (sqrtScale ? 0.25 * vmax : 0.5 * (vmin + vmax));
      const midStr = isDiverging ? "0" : midVal.toFixed(2);

      if (horizontal) {
        const barX = 4, barY = 4, barW = w - 8, barH = 12;
        const g = ctx.createLinearGradient(barX, 0, barX + barW, 0);
        stops.forEach((c, idx) => {
          g.addColorStop(idx / (stops.length - 1), "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")");
        });
        ctx.fillStyle = g;
        ctx.fillRect(barX, barY, barW, barH);
        ctx.strokeStyle = "#c5c8d0";
        ctx.strokeRect(barX, barY, barW, barH);

        ctx.fillStyle = "#535862";
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        ctx.fillText(vmin.toFixed(isDiverging ? 3 : 2) + unit, barX, barY + barH + 4);
        ctx.textAlign = "center";
        ctx.fillText(midStr + (sqrtScale ? " (√P)" : ""), barX + barW / 2, barY + barH + 4);
        ctx.textAlign = "right";
        ctx.fillText((isDiverging ? "+" : "") + vmax.toFixed(isDiverging ? 3 : 2) + unit, barX + barW, barY + barH + 4);
      } else {
        const barX = 2, barY = 8, barW = 14, barH = Math.max(40, h - 22);
        const g = ctx.createLinearGradient(0, barY + barH, 0, barY);
        stops.forEach((c, idx) => {
          g.addColorStop(idx / (stops.length - 1), "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")");
        });
        ctx.fillStyle = g;
        ctx.fillRect(barX, barY, barW, barH);
        ctx.strokeStyle = "#c5c8d0";
        ctx.strokeRect(barX, barY, barW, barH);

        ctx.fillStyle = "#535862";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText((isDiverging ? "+" : "") + vmax.toFixed(isDiverging ? 3 : 2) + unit, barX + barW + 4, barY - 2);
        ctx.textBaseline = "middle";
        ctx.fillText(midStr, barX + barW + 4, barY + barH / 2);
        ctx.textBaseline = "bottom";
        ctx.fillText(vmin.toFixed(isDiverging ? 3 : 2) + unit, barX + barW + 4, barY + barH + 2);
        if (sqrtScale) {
          ctx.textBaseline = "top";
          ctx.font = "9.5px SFMono-Regular, Menlo, monospace";
          ctx.fillText("√P map", 2, barY + barH + 5);
        }
      }
    }

    // ----- Section 6: Held-out Demo Controller -----
    const demoViewer = new PolymerViewer3D(document.getElementById("demo-3d-canvas"));
    const demoStrip = new SequenceStrip(
      document.getElementById("demo-seq-strip"),
      document.getElementById("demo-bead-readout"),
      (idx) => demoViewer.setHighlight(idx)
    );

    let demoSeqIdx = 0;
    let demoSampleIdx = 0;
    let contactSqrtScale = true;
    let hoverRgBin = -1;
    let hoverPdBin = -1;
    let hoverContact = { r: -1, c: -1 };
    let hoverMeanDist = { r: -1, c: -1 };
    let hoverCov = { r: -1, c: -1 };

    function fmtPct(frac) {
      const pct = frac * 100;
      if (pct < 0.001) return "<0.001%";
      return pct.toFixed(pct < 0.1 ? 3 : 2) + "%";
    }

    function renderDemoStats() {
      const sq = DATA.sequences[demoSeqIdx];
      const dec = getDecodedSeq(sq);
      const st = sq.stats;

      // 1. Rg distribution
      drawDensityChart(document.getElementById("chart-rg"), {
        edges: st.rg.edges,
        simPdf: st.rg.sim_pdf,
        modPdf: st.rg.mod_pdf,
        xLabel: "Radius of gyration Rg (σ)",
        simMean: st.rg.sim_mean,
        modMean: st.rg.mod_mean,
        hoverBin: hoverRgBin,
      });
      document.getElementById("metrics-rg").innerHTML =
        "<span><strong>Sim:</strong> " + st.rg.sim_mean.toFixed(3) + " &plusmn; " + st.rg.sim_std.toFixed(3) + " &sigma;</span>" +
        "<span><strong>Model:</strong> " + st.rg.mod_mean.toFixed(3) + " &plusmn; " + st.rg.mod_std.toFixed(3) + " &sigma;</span>" +
        "<span><strong>W<sub>1</sub>:</strong> " + st.rg.w1.toFixed(3) + " &sigma;</span>";

      // 2. Pooled pairwise distances
      drawDensityChart(document.getElementById("chart-pairdist"), {
        edges: st.pair_dist.edges,
        simPdf: st.pair_dist.sim_pdf,
        modPdf: st.pair_dist.mod_pdf,
        xLabel: "Nonbonded pairwise distance r_ij (σ)",
        vGuide: { x: 0.9, label: "0.9σ core" },
        hoverBin: hoverPdBin,
      });
      document.getElementById("metrics-pairdist").innerHTML =
        "<span><strong>Mean r:</strong> Sim " + st.pair_dist.sim_mean.toFixed(2) + " / Mod " + st.pair_dist.mod_mean.toFixed(2) + " &sigma;</span>" +
        "<span><strong>W<sub>1</sub>:</strong> " + st.pair_dist.w1_hist.toFixed(3) + " &sigma;</span>" +
        "<span><strong>Med min r<sub>nb</sub>:</strong> Sim " + st.pair_dist.sim_min_nb_med.toFixed(2) + " / Mod " + st.pair_dist.mod_min_nb_med.toFixed(2) + "</span>" +
        "<span><strong>Pairs &lt;0.9&sigma;:</strong> Sim " + fmtPct(st.pair_dist.sim_core_frac) + " / Mod " + fmtPct(st.pair_dist.mod_core_frac) + "</span>";

      // 3. Contact probability map
      const cMax = st.contact_map.vmax;
      drawMatrix(document.getElementById("mat-contact-sim"), dec.contactSim, 128, 0, cMax, CONTACT_STOPS, { seqAb: sq.sequence_ab, hover: hoverContact, sqrtScale: contactSqrtScale });
      drawMatrix(document.getElementById("mat-contact-mod"), dec.contactMod, 128, 0, cMax, CONTACT_STOPS, { seqAb: sq.sequence_ab, hover: hoverContact, sqrtScale: contactSqrtScale });
      drawColorbar(document.getElementById("cb-contact"), 0, cMax, CONTACT_STOPS, "", false, contactSqrtScale);
      document.getElementById("metrics-contact").innerHTML =
        "<span><strong>Cutoff:</strong> r &lt; 1.5 &sigma;</span>" +
        "<span><strong>Mask:</strong> |i &minus; j| &ge; 2 (8,001 pairs)</span>" +
        "<span><strong>Scale:</strong> " + (contactSqrtScale ? "&radic;P on [0, " + cMax.toFixed(2) + "]" : "linear [0, " + cMax.toFixed(2) + "]") + "</span>" +
        "<span><strong>Pearson r:</strong> " + st.contact_map.pearson.toFixed(3) + "</span>" +
        "<span><strong>MAE:</strong> " + st.contact_map.mae.toFixed(3) + "</span>";

      // 4. Mean distance map
      const dMax = st.mean_dist_map.vmax;
      drawMatrix(document.getElementById("mat-meandist-sim"), dec.meanDistSim, 128, 0, dMax, DIST_STOPS, { seqAb: sq.sequence_ab, hover: hoverMeanDist });
      drawMatrix(document.getElementById("mat-meandist-mod"), dec.meanDistMod, 128, 0, dMax, DIST_STOPS, { seqAb: sq.sequence_ab, hover: hoverMeanDist });
      drawColorbar(document.getElementById("cb-meandist"), 0, dMax, DIST_STOPS, "σ", false);
      document.getElementById("metrics-meandist").innerHTML =
        "<span><strong>Mask:</strong> |i &minus; j| &ge; 1 (8,128 pairs)</span>" +
        "<span><strong>Pearson r:</strong> " + st.mean_dist_map.pearson.toFixed(3) + "</span>" +
        "<span><strong>RMSE:</strong> " + st.mean_dist_map.rmse.toFixed(2) + " &sigma;</span>";

      // 5. Contact-contact covariance
      const covMax = st.contact_cov.abs_max;
      const kCov = st.contact_cov.k;
      drawMatrix(document.getElementById("mat-cov-sim"), dec.covSim, kCov, -covMax, covMax, COV_STOPS, { hover: hoverCov });
      drawMatrix(document.getElementById("mat-cov-mod"), dec.covMod, kCov, -covMax, covMax, COV_STOPS, { hover: hoverCov });
      drawColorbar(document.getElementById("cb-cov"), -covMax, covMax, COV_STOPS, "", true);
      document.getElementById("metrics-cov").innerHTML =
        "<span><strong>Subset:</strong> top " + kCov + " pairs (|i &minus; j| &ge; " + st.contact_cov.min_lag + "), diag masked</span>" +
        "<span><strong>Off-diag Pearson r:</strong> " + st.contact_cov.pearson.toFixed(3) + "</span>" +
        "<span><strong>Rel. Frobenius err:</strong> " + st.contact_cov.rel_frob.toFixed(2) + "</span>" +
        "<span><strong>Common scale:</strong> &plusmn;" + covMax.toFixed(3) + "</span>";
    }

    function updateDemoAll() {
      const sq = DATA.sequences[demoSeqIdx];
      const dec = getDecodedSeq(sq);
      const disp = sq.model_display[demoSampleIdx];

      document.querySelectorAll("#demo-seq-tabs .seq-tab").forEach((b, i) => {
        b.setAttribute("aria-pressed", String(i === demoSeqIdx));
      });
      document.getElementById("demo-seq-note").textContent =
        "Seq " + sq.index + ": " + (SEQ_DESCRIPTIONS[sq.index] || sq.note);

      demoStrip.setSequence(sq.sequence_ab);
      demoViewer.setHighlight(-1);
      demoViewer.setData(dec.modCoords[demoSampleIdx], sq.sequence_ab, dec.modMaxRad);
      document.getElementById("demo-sample-info").textContent =
        "Seq " + sq.index + " | Model sample " + disp.sample + " / 512 (shown 1–8) | Rg = " + disp.rg.toFixed(2) + " σ";

      const pills = document.getElementById("demo-pills");
      pills.innerHTML = "";
      sq.model_display.forEach((d, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pill-btn";
        b.textContent = String(i + 1);
        b.title = "Model conformation " + d.sample;
        b.setAttribute("aria-pressed", String(i === demoSampleIdx));
        b.addEventListener("click", () => { demoSampleIdx = i; updateDemoAll(); });
        pills.appendChild(b);
      });

      hoverRgBin = -1;
      hoverPdBin = -1;
      hoverContact = { r: -1, c: -1 };
      hoverMeanDist = { r: -1, c: -1 };
      hoverCov = { r: -1, c: -1 };
      document.getElementById("readout-rg").textContent = "Hover chart to inspect bin densities.";
      document.getElementById("readout-pairdist").textContent = "Hover chart to inspect distance-bin densities.";
      document.getElementById("readout-contact").textContent = "Hover either map to inspect a monomer pair (i, j).";
      document.getElementById("readout-meandist").textContent = "Hover either map to inspect mean distance between monomers (i, j).";
      document.getElementById("readout-cov").textContent = "Hover either map to inspect covariance between contact pair α = (i, j) and pair β = (k, l).";
      renderDemoStats();
    }

    buildSeqTabs(document.getElementById("demo-seq-tabs"), 0, (idx) => {
      demoSeqIdx = idx;
      demoSampleIdx = 0;
      updateDemoAll();
    });
    document.getElementById("demo-prev").addEventListener("click", () => {
      const n = DATA.sequences[demoSeqIdx].model_display.length;
      demoSampleIdx = (demoSampleIdx - 1 + n) % n;
      updateDemoAll();
    });
    document.getElementById("demo-next").addEventListener("click", () => {
      const n = DATA.sequences[demoSeqIdx].model_display.length;
      demoSampleIdx = (demoSampleIdx + 1) % n;
      updateDemoAll();
    });
    document.getElementById("demo-reset").addEventListener("click", () => demoViewer.resetView());
    document.getElementById("demo-color-toggle").addEventListener("click", (e) => {
      const next = demoViewer.colorMode === "ab" ? "chain" : "ab";
      demoViewer.setColorMode(next);
      e.currentTarget.setAttribute("aria-pressed", String(next === "chain"));
      e.currentTarget.textContent = next === "ab" ? "Color: A/B type" : "Color: Chain 1→128";
    });
    document.getElementById("contact-scale-sqrt").addEventListener("click", () => {
      contactSqrtScale = true;
      document.getElementById("contact-scale-sqrt").setAttribute("aria-pressed", "true");
      document.getElementById("contact-scale-lin").setAttribute("aria-pressed", "false");
      renderDemoStats();
    });
    document.getElementById("contact-scale-lin").addEventListener("click", () => {
      contactSqrtScale = false;
      document.getElementById("contact-scale-sqrt").setAttribute("aria-pressed", "false");
      document.getElementById("contact-scale-lin").setAttribute("aria-pressed", "true");
      renderDemoStats();
    });

    function attach1DHover(canvasId, getSpec, setBin, readoutId) {
      const cv = document.getElementById(canvasId);
      const ro = document.getElementById(readoutId);
      cv.addEventListener("pointermove", (e) => {
        const r = cv.getBoundingClientRect();
        const padL = 44, padR = 12;
        const spec = getSpec();
        const nBins = spec.sim_pdf.length;
        const frac = (e.clientX - r.left - padL) / Math.max(1, r.width - padL - padR);
        const bi = Math.floor(frac * nBins);
        if (bi >= 0 && bi < nBins) {
          setBin(bi);
          ro.textContent =
            "Bin [" + spec.edges[bi].toFixed(2) + ", " + spec.edges[bi + 1].toFixed(2) + "] σ: " +
            "Sim density=" + spec.sim_pdf[bi].toFixed(2) + " | Model density=" + spec.mod_pdf[bi].toFixed(2);
          renderDemoStats();
        }
      });
      cv.addEventListener("pointerleave", () => {
        setBin(-1);
        ro.textContent = "Hover chart to inspect bin densities.";
        renderDemoStats();
      });
    }
    attach1DHover("chart-rg", () => DATA.sequences[demoSeqIdx].stats.rg, (b) => { hoverRgBin = b; }, "readout-rg");
    attach1DHover("chart-pairdist", () => DATA.sequences[demoSeqIdx].stats.pair_dist, (b) => { hoverPdBin = b; }, "readout-pairdist");

    function attachMatrixPairHover(simId, modId, n, hasStrip, onCell, onLeave) {
      [simId, modId].forEach((id) => {
        const cv = document.getElementById(id);
        cv.addEventListener("pointermove", (e) => {
          const rect = cv.getBoundingClientRect();
          const pad = hasStrip ? 7 : 1;
          const pw = Math.max(1, rect.width - pad);
          const ph = Math.max(1, rect.height - pad);
          const c = Math.floor(((e.clientX - rect.left - pad) / pw) * n);
          const r = Math.floor(((e.clientY - rect.top - pad) / ph) * n);
          if (r >= 0 && r < n && c >= 0 && c < n) onCell(r, c);
        });
        cv.addEventListener("pointerleave", onLeave);
      });
    }

    attachMatrixPairHover(
      "mat-contact-sim", "mat-contact-mod", 128, true,
      (r, c) => {
        hoverContact = { r, c };
        const sq = DATA.sequences[demoSeqIdx];
        const dec = getDecodedSeq(sq);
        const ro = document.getElementById("readout-contact");
        if (Math.abs(r - c) < 2) {
          ro.textContent = "Pair (" + (r + 1) + ", " + (c + 1) + "): masked (|i - j| < 2).";
        } else {
          const sv = dec.contactSim[r * 128 + c];
          const mv = dec.contactMod[r * 128 + c];
          ro.textContent =
            "Beads (" + (r + 1) + " " + sq.sequence_ab[r] + ", " + (c + 1) + " " + sq.sequence_ab[c] + "): " +
            "Sim P=" + sv.toFixed(3) + " | Model P=" + mv.toFixed(3) + " | Δ=" + (mv - sv >= 0 ? "+" : "") + (mv - sv).toFixed(3);
        }
        renderDemoStats();
      },
      () => {
        hoverContact = { r: -1, c: -1 };
        document.getElementById("readout-contact").textContent = "Hover either map to inspect a monomer pair (i, j).";
        renderDemoStats();
      }
    );

    attachMatrixPairHover(
      "mat-meandist-sim", "mat-meandist-mod", 128, true,
      (r, c) => {
        hoverMeanDist = { r, c };
        const sq = DATA.sequences[demoSeqIdx];
        const dec = getDecodedSeq(sq);
        const sv = dec.meanDistSim[r * 128 + c];
        const mv = dec.meanDistMod[r * 128 + c];
        document.getElementById("readout-meandist").textContent =
          "Beads (" + (r + 1) + " " + sq.sequence_ab[r] + ", " + (c + 1) + " " + sq.sequence_ab[c] + "): " +
          "Sim ⟨r⟩=" + sv.toFixed(2) + " σ | Model ⟨r⟩=" + mv.toFixed(2) + " σ | Δ=" + (mv - sv >= 0 ? "+" : "") + (mv - sv).toFixed(2) + " σ";
        renderDemoStats();
      },
      () => {
        hoverMeanDist = { r: -1, c: -1 };
        document.getElementById("readout-meandist").textContent = "Hover either map to inspect mean distance between monomers (i, j).";
        renderDemoStats();
      }
    );

    attachMatrixPairHover(
      "mat-cov-sim", "mat-cov-mod", DATA.sequences[0].stats.contact_cov.k, false,
      (r, c) => {
        hoverCov = { r, c };
        const sq = DATA.sequences[demoSeqIdx];
        const dec = getDecodedSeq(sq);
        const pairs = sq.stats.contact_cov.pairs;
        const k = sq.stats.contact_cov.k;
        const pa = pairs[r], pb = pairs[c];
        const fmtP = (p) => "(" + (p[0] + 1) + sq.sequence_ab[p[0]] + "," + (p[1] + 1) + sq.sequence_ab[p[1]] + ")";
        const ro = document.getElementById("readout-cov");
        if (r === c) {
          ro.textContent = "Pair α = β = " + fmtP(pa) + ": diagonal (single-pair variance) masked.";
        } else {
          const sv = dec.covSim[r * k + c];
          const mv = dec.covMod[r * k + c];
          ro.textContent =
            "α=" + fmtP(pa) + ", β=" + fmtP(pb) + ": " +
            "Sim Cov=" + (sv >= 0 ? "+" : "") + sv.toFixed(4) + " | Model Cov=" + (mv >= 0 ? "+" : "") + mv.toFixed(4);
        }
        renderDemoStats();
      },
      () => {
        hoverCov = { r: -1, c: -1 };
        document.getElementById("readout-cov").textContent = "Hover either map to inspect covariance between contact pair α = (i, j) and pair β = (k, l).";
        renderDemoStats();
      }
    );

    // ----- Section 4: Flow trajectory animation (Seq 250, 2 independent prior draws) -----
    const MOVIE = JSON.parse(document.getElementById("n128-flow-movie-data").textContent);
    const movieDrawCoords = MOVIE.draws.map((d) => decodeInt16(d.coords));
    const movieViewer = new PolymerViewer3D(document.getElementById("movie-3d-canvas"));
    const movieSlider = document.getElementById("movie-slider");
    const moviePlayBtn = document.getElementById("movie-play");
    const movieReplayBtn = document.getElementById("movie-replay");
    const movieDraw1Btn = document.getElementById("movie-draw-1");
    const movieDraw2Btn = document.getElementById("movie-draw-2");
    const movieResetBtn = document.getElementById("movie-reset");
    const movieFrameInfo = document.getElementById("movie-frame-info");
    const movieTimeReadout = document.getElementById("movie-time-readout");

    const MOVIE_DURATION_MS = 6000;
    const movieSteps = MOVIE.n_steps;
    const movieStride = MOVIE.n_beads * 3;
    let movieDrawIdx = 0;
    let movieStep = 0;
    let moviePlaying = false;
    let movieRafId = null;
    let moviePlayStartTime = 0;
    let moviePlayStartStep = 0;

    function renderMovieFrame() {
      const draw = MOVIE.draws[movieDrawIdx];
      const coordsAll = movieDrawCoords[movieDrawIdx];
      const offset = movieStep * movieStride;
      const frameCoords = coordsAll.subarray(offset, offset + movieStride);
      const tVal = movieStep / movieSteps;
      movieViewer.setData(frameCoords, MOVIE.sequence_ab, MOVIE.scale_rad);
      movieSlider.value = String(movieStep);
      movieSlider.setAttribute(
        "aria-valuetext",
        "t = " + tVal.toFixed(2) + ", step " + movieStep + " of " + movieSteps
      );
      movieTimeReadout.textContent = "t = " + tVal.toFixed(2) + " (" + movieStep + " / " + movieSteps + ")";
      movieFrameInfo.textContent =
        draw.label + " | t = " + tVal.toFixed(2) + " (" + movieStep + "/" + movieSteps + ") | Rg = " + draw.rg[movieStep].toFixed(2) + " σ";
      movieDraw1Btn.setAttribute("aria-pressed", String(movieDrawIdx === 0));
      movieDraw2Btn.setAttribute("aria-pressed", String(movieDrawIdx === 1));
    }

    function stopMoviePlayback() {
      moviePlaying = false;
      if (movieRafId !== null) {
        cancelAnimationFrame(movieRafId);
        movieRafId = null;
      }
      moviePlayBtn.textContent = "Play";
      moviePlayBtn.setAttribute("aria-pressed", "false");
    }

    function movieTick(now) {
      if (!moviePlaying) return;
      const elapsed = Math.max(0, now - moviePlayStartTime);
      const targetStep = Math.min(
        movieSteps,
        moviePlayStartStep + Math.floor((elapsed / MOVIE_DURATION_MS) * movieSteps)
      );
      if (targetStep !== movieStep) {
        movieStep = targetStep;
        renderMovieFrame();
      }
      if (movieStep >= movieSteps) {
        movieStep = movieSteps;
        renderMovieFrame();
        stopMoviePlayback();
        return;
      }
      movieRafId = requestAnimationFrame(movieTick);
    }

    function startMoviePlayback() {
      if (movieStep >= movieSteps) {
        movieStep = 0;
        renderMovieFrame();
      }
      moviePlaying = true;
      moviePlayStartTime = performance.now();
      moviePlayStartStep = movieStep;
      moviePlayBtn.textContent = "Pause";
      moviePlayBtn.setAttribute("aria-pressed", "true");
      if (movieRafId !== null) cancelAnimationFrame(movieRafId);
      movieRafId = requestAnimationFrame(movieTick);
    }

    function selectMovieDraw(idx) {
      stopMoviePlayback();
      movieDrawIdx = idx;
      movieStep = 0;
      renderMovieFrame();
    }

    moviePlayBtn.addEventListener("click", () => {
      if (moviePlaying) stopMoviePlayback();
      else startMoviePlayback();
    });
    movieReplayBtn.addEventListener("click", () => {
      stopMoviePlayback();
      movieStep = 0;
      renderMovieFrame();
      startMoviePlayback();
    });
    movieSlider.addEventListener("input", () => {
      stopMoviePlayback();
      const v = Math.max(0, Math.min(movieSteps, parseInt(movieSlider.value, 10) || 0));
      movieStep = v;
      renderMovieFrame();
    });
    movieDraw1Btn.addEventListener("click", () => selectMovieDraw(0));
    movieDraw2Btn.addEventListener("click", () => selectMovieDraw(1));
    movieResetBtn.addEventListener("click", () => movieViewer.resetView());

    function renderAll() {
      updateSimViewer();
      renderMovieFrame();
      drawLossChart();
      updateDemoAll();
    }

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        simStrip.draw();
        simViewer.draw();
        movieViewer.draw();
        drawLossChart();
        demoStrip.draw();
        demoViewer.draw();
        renderDemoStats();
      }, 90);
    });

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", renderAll, { once: true });
    } else {
      renderAll();
    }
  })();

import { el, mount, formatWhen, num, confirmAction, subNav } from "../ui.js";
import { watchAdminDatasets, uploadDataset, deleteDataset, uploadErrorMessage, adminAllClients, publishFieldStats, watchImports, deleteImport } from "../store.js";
import { detectColumns, isShotData, prepare, buildFieldSummary } from "../sg.js";
import { parseCsv, tableFromCsvRows, buildDataset } from "../data.js";

export async function render(main, { flash }) {
  const file = el("input", { type: "file", accept: ".csv,.parquet", required: true });
  const idColumn = el("input", { value: "playerID", required: true });
  const description = el("input", { maxLength: 200 });
  const submit = el("button", { class: "btn", type: "submit" }, "Upload data");
  const listBox = el("div");
  const heatBox = heatPanel(flash);
  const importsBox = el("section", { class: "py-imports", hidden: true });

  const form = el("form", {
    class: "stack narrow",
    onSubmit: async (e) => {
      e.preventDefault();
      const f = file.files[0];
      if (!f) { flash("Choose a CSV or Parquet file.", "error"); return; }
      const ext = f.name.toLowerCase().split(".").pop();
      if (!["csv", "parquet"].includes(ext)) { flash("Data files must be .csv or .parquet.", "error"); return; }

      // A browser can't hold a CSV much over ~400 MB as text, and the whole file is read in one go.
      const MB = 1024 * 1024;
      if (ext === "csv" && f.size > 400 * MB) { flash(`That CSV is ${Math.round(f.size / MB).toLocaleString()} MB. A browser can only read CSVs up to about 400 MB. Save it as Parquet (much smaller), or split it (by year, say) and upload the parts.`, "error"); return; }
      if (ext === "parquet" && f.size > 300 * MB) { flash(`That Parquet file is ${Math.round(f.size / MB).toLocaleString()} MB, more than this page can read in one go (about 300 MB). Split it (by year, say) and upload the parts.`, "error"); return; }
      submit.disabled = true; submit.textContent = "Reading file\u2026";
      try {
        let table;
        if (ext === "csv") {
          table = tableFromCsvRows(parseCsv(await f.text()));
        } else {
          const { readParquetFile } = await import("../parquet.js");
          table = await readParquetFile(f);
        }
        const dataset = buildDataset(table, idColumn.value.trim() || "playerID");
        table = null;
        submit.textContent = `Uploading (${dataset.byClient.size} people)\u2026`;
        // Named after the file; uploading a file with the same name replaces that data.
        const displayName = f.name.replace(/\.(csv|parquet)$/i, "");
        const people = dataset.byClient.size;
        const result = await uploadDataset(displayName, description.value.trim(), dataset, (done, total) => {
          submit.textContent = `Uploading (${people} people)\u2026 ${Math.min(99, Math.round((done / total) * 100))}%`;
        });

        // Strokes-gained files: the rankings and the lie / distance detail. (update 403) Built in the cloud from the rows
        // just saved (the data-import function), not in this tab: on a big file that ran the page out of memory.
        const idx = detectColumns(dataset.columns);
        let rebuildNote = "";
        if (isShotData(idx)) {
          submit.textContent = "Asking the cloud to update the rankings\u2026";
          try { const { requestRebuild } = await import("../fieldStore.js"); await requestRebuild(result.datasetId, displayName); rebuildNote = " The rankings are updating in the cloud (shown above); players see them in a few minutes."; }
          catch (err) {
            console.warn("Couldn't ask the cloud to rebuild; building here instead", err);
            // (the Storage rules from before update 403: built here as before, if this computer can)
            try {
              const { labels } = await adminAllClients();
              const players = [...dataset.byClient].map(([key, g]) => ({ key, name: labels.get(key) || g.name || g.label, rounds: prepare(g.rows, idx) } /* (no product edits in the stored file: they're applied when it's read) */));
              await publishFieldStats(result.datasetId, buildFieldSummary(players), Date.now());
              const { publishFieldDetail } = await import("../fieldStore.js");
              await publishFieldDetail(result.datasetId, players, Date.now());
            } catch (err2) { console.error("Couldn't publish rankings", err2); rebuildNote = " The rankings couldn\u2019t be updated: republish the Storage rules (update 403), then use Rebuild rankings below."; }
          }
        }

        let msg = `Added "${displayName}": ${num(dataset.rowCount)} rows for ${num(result.clients)} ${result.clients === 1 ? "person" : "people"}.${rebuildNote}`;
        if (dataset.blankIdRows) msg += ` ${num(dataset.blankIdRows)} rows have no value in "${dataset.idColumn}" and won't be shown to anyone.`;
        flash(msg, "ok");
        form.reset(); idColumn.value = "playerID";
      } catch (err) {
        flash(uploadErrorMessage(err, "that data file"), "error");
      } finally {
        submit.disabled = false; submit.textContent = "Upload data";
      }
    },
  }, [
    el("label", {}, ["File (.csv or .parquet)", file,
      el("small", {}, "Columns: player, playerID, year, date, tournament, round, category, distance, lie, stat (or stat type), stat value, attempts, tour, and optionally successes. Stat is \u201cStrokes Gained\u201d (the value per attempt) or any other stat (Hit Green %, GIR %, Proximity (ft), Birdies/Round \u2026). Every stat in the file appears in the Stats page\u2019s Stat Type list. Leave category, distance and lie empty where a stat doesn\u2019t have them, and round empty for a row that covers a whole tournament.")]),
    el("label", {}, ["Column that says who each row belongs to", idColumn,
      el("small", {}, "Usually playerID. Each player's rows are matched by this ID; a player column, if the file has one, gives their name. Matching ignores capital letters and spaces.")]),
    el("label", {}, ["Short description (optional)", description]),
    el("div", {}, submit),
  ]);

  /* (update 1345; moved here from User Access in 1346) the budget pause: once the month's budget is reached, downloads (the lie / distance detail) stop; the admin can
     switch them on for one page load at a time */
  const billBox = el("div", { class: "ua-bill" });
  async function loadBill() {
    const { billingRaw, unpauseOnce, pauseAgain } = await import("../fieldStore.js"), d = await billingRaw();
    let armed = false; try { armed = sessionStorage.getItem("ta:unpause1") === "armed"; } catch { /* */ }
    const money = (v) => (Number.isFinite(Number(v)) ? `$${Number(v).toFixed(2)}` : "");
    const spend = d.cost != null && d.budget != null ? ` (${money(d.cost)} of the ${money(d.budget)} budget)` : "";
    const btn = (label, fn) => { const b = el("button", { type: "button", class: "btn small" }, label); b.addEventListener("click", async () => { b.disabled = true; try { await fn(); } catch (err) { console.error(err); } loadBill(); }); return b; };
    if (d.paused === true) mount(billBox, [el("p", { class: "ua-bill-t" }, [el("strong", {}, "Downloads paused"), `: the month\u2019s budget was reached${spend}. Players see their round totals, without the lie and distance detail.`]),
      btn("Unpause for one reload", unpauseOnce)]);
    else if (d.oneShot) mount(billBox, [el("p", { class: "ua-bill-t" }, [el("strong", {}, armed ? "Unpaused for your next load" : "Unpaused for one load"), armed ? ": reload, or open the page you need. The reload after that pauses downloads again." : ": in use. The next reload pauses downloads again."]),
      armed ? btn("Pause again", pauseAgain) : null]);
    else mount(billBox, null);
  }
  loadBill().catch((err) => console.warn("billing", err));
  mount(main, [
    subNav([["#/admin/clients", "USERS"], ["#/admin/datasets", "UPLOAD DATA"]], "#/admin/datasets"),
    el("p", { class: "muted intro" }, "Upload one file that covers many people. Each person only sees the rows that belong to them."),
    el("section", {}, [el("h2", {}, "Upload a data file"), form]),
    importsBox,
    el("section", {}, [el("h2", {}, "Uploaded files"), listBox]),
    billBox,
    heatBox, // (update 456) Strategy Maps
  ]);

  // files sent from Python (tour_upload.py -> the data-import function): progress and result (update 146)
  let importsList = [], fileIds = null;
  const drawImports = () => {
    // only uploads still in progress, ones that failed, and ones whose data file is still here
    const list = importsList.filter((x) => x.status !== "done" || !fileIds || fileIds.has(x.datasetId));
    importsBox.hidden = !list.length;
    if (!list.length) { mount(importsBox, null); return; }
    mount(importsBox, [
      el("h2", {}, "From Python"),
      el("ul", { class: "py-list" }, list.map((x0) => {
        // (update 165) no heartbeat for 15 minutes: the cloud stopped it (time or memory), so say so
        const beat = x0.updatedAt?.toMillis?.() ?? x0.startedAt?.toMillis?.() ?? 0;
        const x = x0.status === "running" && beat && Date.now() - beat > 15 * 60 * 1000
          ? { ...x0, status: "error", stopped: true, message: x0.rows || /^rebuild_/.test(x0.id || "") ? "Stopped while updating the rankings (the rows are live). Use Rebuild rankings below to try again." : "Stopped: the cloud ran out of time or memory reading a file this big. Send it again with tour_upload.py from update 165, which splits it on your computer first." }
          : x0;
        const state = x.status === "done" ? el("span", { class: "py-ok" }, "Live")
          : x.status === "error" ? el("span", { class: "py-err" }, x.stopped ? "Stopped" : "Failed")
          : el("span", { class: "py-run" }, x.step ? `${x.step}\u2026` : "Working\u2026");
        // (update 408) a "Rebuild rankings" run has no rows of its own: say what it did
        // (update 969) and what became of the lie / distance detail (it can be skipped while the rankings still finish)
        const detTxt = x.status !== "done" ? "" : x.detail === "saved" ? " \u00b7 lie and distance detail saved" : x.detail === "paused" ? " \u00b7 lie and distance detail NOT saved: downloads are paused (budget reached). Switch them back on, then rebuild" : x.rankings ? " \u00b7 lie and distance detail NOT saved" : "";
        const detail = x.status === "done" ? (x.rows == null ? `Rankings rebuilt${x.people ? ` for ${num(x.people)} players` : ""}${detTxt}` : `${num(x.rows)} rows for ${num(x.people)} ${x.people === 1 ? "person" : "people"}${x.blankIdRows ? ` \u00b7 ${num(x.blankIdRows)} rows had no ID` : ""}${x.rankings === false ? "" : " \u00b7 rankings updated"}`)
          : x.status === "error" ? x.message || "" : x.rows ? `${num(x.rows)} rows for ${num(x.people)} people` : "";
        const x2 = el("button", { type: "button", class: "link py-x", title: "Clear from this list", "aria-label": `Clear ${x.name || x.file} from this list` }, "\u2715");
        x2.addEventListener("click", async () => { x2.disabled = true; try { await deleteImport(x.id); } catch { x2.disabled = false; flash("Couldn't clear it. Republish the Firestore rules (update 146).", "error"); } });
        return el("li", {}, [
          el("div", { class: "py-top" }, [el("strong", {}, x.name || x.file), el("span", { class: "py-right" }, [state, x2])]),
          el("p", { class: "muted small" }, [detail, detail ? " \u00b7 " : "", formatWhen(x.finishedAt || x.startedAt)]),
        ]);
      })),
    ]);
  };
  const unsubImports = watchImports((list) => { importsList = list; drawImports(); });

  const unsub = watchAdminDatasets((datasets) => {
    fileIds = new Set(datasets.map((d) => d.id)); drawImports();
    if (!datasets.length) { mount(listBox, el("p", { class: "empty" }, "Nothing uploaded yet.")); return; }
    const table = el("table", { class: "plain" }, [
      el("thead", {}, el("tr", {}, ["Name", "ID column", "Rows", "People", "Uploaded", ""].map((h, i) =>
        el("th", { class: i === 2 || i === 3 ? "num" : null }, h)))),
      el("tbody", {}, datasets.map((d) => {
        const del = el("button", { class: "link danger", type: "button" }, "Delete");
        del.addEventListener("click", async () => {
          if (!confirmAction(`Delete "${d.name}"? Clients will lose access to it.`)) return;
          del.disabled = true; del.textContent = "Deleting\u2026";
          try { await deleteDataset(d.id); import("../fieldStore.js").then((m) => m.deleteFieldDetail(d.id)).catch(() => {}); flash(`Deleted "${d.name}".`, "ok"); }
          catch { flash("Couldn't delete that dataset.", "error"); del.disabled = false; del.textContent = "Delete"; }
        });
        // (update 403) the rankings and detail, rebuilt in the cloud from the saved rows (nothing heavy in this tab)
        const reb = isShotData(detectColumns(d.columns || [])) ? el("button", { class: "link", type: "button", title: "Rebuild the rankings and the lie / distance detail in the cloud" }, "Rebuild rankings") : null;
        reb?.addEventListener("click", async () => {
          reb.disabled = true; reb.textContent = "Asking\u2026";
          try { const { requestRebuild } = await import("../fieldStore.js"); await requestRebuild(d.id, d.name); flash(`Rebuilding the rankings for "${d.name}" in the cloud. Progress shows above; it takes a few minutes.`, "ok"); }
          catch (err) { console.error(err); flash("Couldn\u2019t ask the cloud to rebuild. Republish the Storage rules (update 403) and try again.", "error"); }
          finally { reb.disabled = false; reb.textContent = "Rebuild rankings"; }
        });
        return el("tr", {}, [
          el("td", {}, el("strong", {}, d.name)), el("td", {}, d.idColumn),
          el("td", { class: "num" }, num(d.rowCount)), el("td", { class: "num" }, num((d.clientKeys || []).length)),
          el("td", {}, [formatWhen(d.uploadedAt), d.source === "python" ? el("span", { class: "py-tag" }, "Python") : null]), el("td", { class: "actions" }, [reb, reb ? " " : null, del]),
        ]);
      })),
    ]);
    mount(listBox, el("div", { class: "table-scroll" }, table));
  });
  return () => { unsub(); unsubImports(); };
}

/* (update 456) Strategy Maps for Course Prep: the scoring file (a CSV of zones) and the hole images (a zip, a folder a course) */
function heatPanel(flash) {
  const csv = el("input", { type: "file", accept: ".csv,.parquet" }), zip = el("input", { type: "file", accept: ".zip,application/zip" });
  const csvBtn = el("button", { class: "btn", type: "button" }, "Upload scoring"), zipBtn = el("button", { class: "btn", type: "button" }, "Upload images");
  const list = el("div", {}, el("p", { class: "muted small" }, "Loading…"));
  // (update 496) Rebuild maps: every course whose shots are newer than its maps, or whose maps an older version built
  const rebuildBtn = el("button", { class: "btn", type: "button", disabled: true }, "Rebuild maps"), rebuildNote = el("p", { class: "muted small" });
  /* (update 1097) the maps to rebuild as a checklist under the button, in the order they're done: ✓ done, ▶ now, ✗ failed */
  const todoBox = el("ol", { class: "heat-todo" }); let todoRows = new Map(), running = false;
  const drawTodo = (items) => { todoRows = new Map(); mount(todoBox, items.map((c) => { const li = el("li", { class: "wait" }, [el("span", { class: "ht-ic", "aria-hidden": "true" }), el("span", { class: "ht-nm" }, c.name)]); todoRows.set(c.id, li); return li; })); todoBox.hidden = !items.length; };
  const stepTodo = (id, st) => { const li = todoRows.get(id); if (!li) return; li.className = st; if (st === "on") li.scrollIntoView?.({ block: "nearest" }); };
  rebuildBtn.addEventListener("click", async () => {
    rebuildBtn.disabled = true; running = true;
    try { const R = await import("../courseRaw.js"); const names = await R.buildAll((t) => { rebuildBtn.textContent = t; }, { onPlan: drawTodo, onStep: stepTodo }); flash(`Rebuilt ${names.length} ${names.length === 1 ? "course" : "courses"}.`, "ok"); }
    catch (err) { console.error(err); flash(err?.message || "Couldn\u2019t rebuild the maps.", "error"); }
    finally { running = false; rebuildBtn.textContent = "Rebuild maps"; drawList(); }
  });
  // (update 978; 982) Delete All Course Data: every Strategy Maps course, its images, corners, shots and maps
  const delAllImgs = (cs) => { const n = cs.length; if (!n) return "";
    const b = el("button", { class: "link danger", type: "button" }, "Delete All Course Data");
    b.addEventListener("click", async () => {
      if (!confirmAction(`Delete ALL Strategy Maps course data: the images, corners, shots and maps of all ${n} ${n === 1 ? "course" : "courses"}? This can\u2019t be undone; you\u2019d upload the scoring file and images again.`)) return;
      b.disabled = true;
      try { const { deleteAllCourses } = await import("../courseHeat.js"); const k = await deleteAllCourses((t) => { b.textContent = t; }); flash(`Deleted ${k} ${k === 1 ? "course" : "courses"}.`, "ok"); }
      catch (err) { console.error(err); flash("Couldn\u2019t delete them all. Republish the Firestore rules (update 456) and try again.", "error"); }
      finally { drawList(); }
    });
    return b; };
  const drawList = async (fresh = true) => {
    const { listHeatCourses, deleteHeatCourse, cornerFit } = await import("../courseHeat.js");
    const cs = (await listHeatCourses(fresh)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const R = await import("../courseRaw.js");
    const stale = cs.filter(R.needsBuild), noRaw = cs.filter((c) => c.shotLevel && !c.rawChunks);
    mount(rebuildNote, stale.length ? `${stale.length} ${stale.length === 1 ? "course needs" : "courses need"} rebuilding, A to Z:` : cs.some((c) => c.rawChunks) ? "Every course\u2019s maps are up to date." : "");
    if (!running) drawTodo(stale); /* (update 1097: the list under the button; while a rebuild runs, its own list with the ticks stays) */
    rebuildBtn.disabled = !stale.length; rebuildBtn.textContent = stale.length ? `Rebuild maps (${stale.length})` : "Rebuild maps";
    if (noRaw.length) mount(rebuildNote, [rebuildNote.textContent, " ", el("span", { class: "muted" }, `No shots saved yet for ${noRaw.map((c) => c.name).join(", ")}: upload them once more (course_upload.py, update 496) so they can be rebuilt here.`)]);
    if (!cs.length) { mount(list, el("p", { class: "empty" }, "No courses yet.")); return; }
    mount(list, el("div", { class: "table-scroll" }, el("table", { class: "plain" }, [
      el("thead", {}, el("tr", {}, ["Course", "Images", "Zones", "Updated", ""].map((h, i) => el("th", { class: i === 1 || i === 2 ? "num" : i === 4 ? "actions" : null }, i === 4 ? delAllImgs(cs) : h)))),
      el("tbody", {}, cs.map((c) => {
        const del = el("button", { class: "link danger", type: "button" }, "Delete");
        del.addEventListener("click", async () => { if (!confirmAction(`Delete the Strategy Maps for ${c.name}? Its images and zones go.`)) return; del.disabled = true; try { await deleteHeatCourse(c.id); flash(`Deleted ${c.name}.`, "ok"); drawList(); } catch (err) { console.error(err); flash("Couldn’t delete that.", "error"); del.disabled = false; } });
        const nImg = Object.keys(c.holes || {}).length;
        // (update 977) images only: the map with that course's shots (same courseNum), and a button to move the images onto it
        const imgOnly = !c.dataChunks && !c.rawChunks, cn0 = String(c.courseNum ?? "");
        const target = imgOnly && cn0 ? cs.find((o) => o !== c && (o.dataChunks || o.rawChunks) && (String(o.courseNum ?? "") === cn0 || (o.courseNums || []).map(String).includes(cn0))) : null;
        const attach = target ? el("button", { class: "link", type: "button", title: `Move these hole images onto ${target.name} (it has the shots for #${cn0}) and remove this empty row` }, `Attach to ${target.name}`) : null;
        attach?.addEventListener("click", async () => {
          attach.disabled = true;
          try { const { attachImages } = await import("../courseHeat.js"); await attachImages(c.id, target.id, (t) => { attach.textContent = t; });
            const meta = (await listHeatCourses(true)).find((x) => x.id === target.id);
            if (meta?.rawChunks) await R.buildCourse(meta, (t) => { attach.textContent = t; });
            flash(`Images moved onto ${target.name}${meta?.rawChunks ? " and its maps rebuilt" : ""}.`, "ok"); drawList(); }
          catch (err) { console.error(err); flash(err?.message || "Couldn\u2019t move the images.", "error"); attach.disabled = false; attach.textContent = `Attach to ${target.name}`; }
        });
        // (update 984) the build's check: holes whose shots miss their image, and how the shots were placed
        const pl = c.placed, rng = (hs) => { const out = []; for (const h of hs) { const L = out.at(-1); if (L && h === L[1] + 1) L[1] = h; else out.push([h, h]); } return out.map(([a, b]) => (a === b ? `${a}` : `${a}\u2013${b}`)).join(", "); };
        const how = pl ? [pl.corners?.length ? `corners: holes ${rng(pl.corners)}` : "", pl.pixels?.length ? `x_pix/y_pix: holes ${rng(pl.pixels)}` : "", pl.asIs?.length ? `x, y as pixels: holes ${rng(pl.asIs)}` : "", pl.badCorners?.length ? `corners didn\u2019t fit: holes ${rng(pl.badCorners)}` : "", pl.swapped?.length ? `corners with x, y swapped: holes ${rng(pl.swapped)}` : ""].filter(Boolean).join(" \u00b7 ") : "";
        // (update 988) and where the shots sit against the picture, said on the row
        const oa = pl?.offAt, offWhy = oa ? `Hole ${oa.hole}: placed by ${oa.how}${oa.how === "x, y" && pl.hasPixCols === false ? ` (the shots saved${c.rawAt ? ` on ${formatWhen(c.rawAt?.toDate ? c.rawAt.toDate() : new Date(c.rawAt))}` : ""} have no x_pix / y_pix: send them again with the new course_upload.py or the Scoring box; Rebuild maps alone reuses the saved shots)` : ""}; shots at x ${oa.x[0].toLocaleString()}\u2013${oa.x[1].toLocaleString()}, y ${oa.y[0].toLocaleString()}\u2013${oa.y[1].toLocaleString()}, on an image ${Number(oa.w).toLocaleString()} \u00d7 ${Number(oa.h).toLocaleString()} px.` : "";
        // (update 1071) the corners json, said on the row: none saved for the hole, or saved but the shots miss the image with them (and where they land)
        const cornTxt = (() => { if (!oa) return ""; const nC = Object.values(c.holes || {}).filter((H) => H?.corners).length, H = c.holes?.[oa.hole], K = H?.corners, n0 = (v) => Math.round(v).toLocaleString();
          if (!K) return ` Corners json: none saved for hole ${oa.hole} (${nC} of ${nImg} holes have one). Upload the images zip again with each hole\u2019s json beside its image, named with the hole number (1.json, or hole01.json), then Rebuild maps.`;
          const xs = [K.tl, K.tr, K.br, K.bl].map((q) => q[0]), ys = [K.tl, K.tr, K.br, K.bl].map((q) => q[1]), f = cornerFit(K, H.w, H.h);
          const box = f ? [[oa.x[0], oa.y[0]], [oa.x[1], oa.y[0]], [oa.x[1], oa.y[1]], [oa.x[0], oa.y[1]]].map(([x, y]) => f(x, y)) : null;
          return ` Corners json for hole ${oa.hole} (${nC} of ${nImg} holes have one): x ${n0(Math.min(...xs))}\u2013${n0(Math.max(...xs))}, y ${n0(Math.min(...ys))}\u2013${n0(Math.max(...ys))}${box ? `; with them the shots land at x ${n0(Math.min(...box.map((q) => q[0])))}\u2013${n0(Math.max(...box.map((q) => q[0])))}, y ${n0(Math.min(...box.map((q) => q[1])))}\u2013${n0(Math.max(...box.map((q) => q[1])))} px on the ${n0(H.w)} \u00d7 ${n0(H.h)} image, so they weren\u2019t used. The corners and the shots aren\u2019t in the same x, y (different units, origin or course).` : "; the 4 corners don\u2019t make a shape the shots can be placed with."}`; })();
        // (update 1073) holes whose shots land on another hole's image (a picture or json named with the wrong number); corners used with x, y swapped
        const mt = Object.entries(pl?.match || {}).sort((x, y) => x[0] - y[0]), matchTxt = mt.length ? ` Wrong hole number? ${mt.map(([h, m]) => `hole ${h}\u2019s shots land on hole ${m.hole}\u2019s image${m.swap ? " (x, y swapped)" : ""}`).join("; ")}. Check those holes\u2019 image and json names in the zip, then upload the images again.` : "";
        const swapTxt = pl?.swapped?.length ? ` Corners json with x and y the other way round to the shots: holes ${rng(pl.swapped)} (used swapped, so they\u2019re placed).` : "";
        // (update 992) what the saved shots actually hold
        const sv = pl?.saved, savedTxt = pl?.offImage?.length && sv ? ` Saved shots: ${Number(sv.rows || 0).toLocaleString()} rows, ${sv.width ?? "?"} values each (column list: ${sv.cols}); with an x_pix value: ${Number(sv.pixVals || 0).toLocaleString()}${c.rawAt ? `; uploaded ${formatWhen(c.rawAt?.toDate ? c.rawAt.toDate() : new Date(c.rawAt))}` : ""}.` : "";
        const offTag = pl?.offImage?.length ? el("span", { class: "py-tag warn", title: `The shots don\u2019t land on the image on these holes, so no heatmap shows there. Placed by ${how || "?"}. Fix: a corners json for the hole, or x_pix / y_pix in the scoring file, then upload again.` }, `Off image: holes ${rng(pl.offImage)}`) : null;
        const noImgTag = pl?.noImage?.length && nImg ? el("span", { class: "py-tag warn", title: "These holes have shots but no image" }, `No image: holes ${rng(pl.noImage)}`) : null;
        const when = [c.dataAt, c.imgAt].map((t) => t?.toMillis?.() ?? 0).reduce((a, b) => Math.max(a, b), 0);
        return el("tr", {}, [el("td", {}, [el("strong", {}, c.name), " ", el("span", { class: "py-tag", title: c.shotLevel ? "Shot by shot: hole history and each player\u2019s past shots" : imgOnly ? (target ? `Hole images saved on their own: ${target.name} has the shots for #${cn0}. Press Attach to put them together.` : `Hole images saved, but no course with shots has #${cn0 || "?"}: the scoring file\u2019s courseNum must match the folder name`) : "Zones (no hole history or past shots)" }, c.shotLevel ? `Shots \u00b7 ${Object.keys(c.players || {}).length} players` : imgOnly ? (target ? "Images only: shots are on another row" : "Images only: no shots yet") /* (update 976; 977) */ : "Zones"), R.needsBuild(c) ? el("span", { class: "py-tag warn" }, c.dataChunks ? "Needs rebuild" : "Not built yet") : null, offTag, noImgTag, offWhy ? el("span", { class: "muted small", style: "display:block" }, offWhy + cornTxt + matchTxt + savedTxt) : null, swapTxt ? el("span", { class: "muted small", style: "display:block" }, swapTxt) : null, c.courseNum ? el("span", { class: "muted small", title: how || null }, ` #${[c.courseNum, ...(c.courseNums || []).filter((n) => String(n) !== String(c.courseNum))].join(", #")}`) : null]), el("td", { class: "num" }, nImg ? String(nImg) : "—"), el("td", { class: "num" }, c.zones ? num(c.zones) : "—"),
          el("td", {}, when ? formatWhen(new Date(when)) : "—"), el("td", { class: "actions" }, [attach, attach ? " " : null, del])]);
      })),
    ])));
  };
  csvBtn.addEventListener("click", async () => {
    const f = csv.files[0]; if (!f) { flash("Choose the scoring file (.parquet or .csv).", "error"); return; }
    csvBtn.disabled = true; csvBtn.textContent = "Reading…";
    try {
      const { uploadHeatScoring } = await import("../courseHeat.js");
      // (update 459) Parquet (as from pandas) or CSV. (update 479) A shot-level file (a row per shot: strokes, hole_out…)
      // is read a slice at a time and boiled down here (zones, hole history, each player's trails) before it's saved.
      const S = await import("../courseShots.js"), R = await import("../courseRaw.js");
      // (update 496) a shot file: its raw shots kept on the site (a map each), then each map built from them here
      const saveAndBuild = async (raw) => {
        const out = [];
        for (const c of raw.courses) {
          const id = await R.saveRaw(c, (t) => { csvBtn.textContent = t; });
          const { listHeatCourses } = await import("../courseHeat.js");
          const meta = (await listHeatCourses(true)).find((x) => x.id === id);
          out.push(await R.buildCourse(meta, (t) => { csvBtn.textContent = t; }));
        }
        return out;
      };
      let names;
      if (/\.parquet$/i.test(f.name)) {
        const { readParquetChunks } = await import("../parquet.js");
        let raw = null, flat = null;
        await readParquetChunks(f, async (t, done, total) => {
          if (!raw && !flat) { if (S.isShotFile(t.columns)) raw = R.rawCollector(); else flat = [t.columns]; }
          if (raw) raw.add(t); else flat.push(...t.rows);
          csvBtn.textContent = `Reading\u2026 ${Math.round((done / total) * 100)}%`;
        });
        if (raw) names = await saveAndBuild(raw);
        else names = await uploadHeatScoring(flat, (t) => { csvBtn.textContent = t; });
      } else {
        const rows = parseCsv(await f.text());
        if (S.isShotFile(rows[0] || [])) { const raw = R.rawCollector(); raw.add({ columns: rows[0], rows: rows.slice(1) }); names = await saveAndBuild(raw); }
        else names = await uploadHeatScoring(rows, (t) => { csvBtn.textContent = t; });
      }
      flash(`Scoring saved for ${names.length} ${names.length === 1 ? "course" : "courses"}: ${names.join(", ")}.`, "ok"); csv.value = ""; drawList();
    } catch (err) { console.error(err); flash(err?.message && !/permission/i.test(err.message) ? err.message : "Couldn’t save the scoring. Republish the Firestore rules (update 456) and try again.", "error"); }
    finally { csvBtn.disabled = false; csvBtn.textContent = "Upload scoring"; }
  });
  zipBtn.addEventListener("click", async () => {
    const f = zip.files[0]; if (!f) { flash("Choose the images zip.", "error"); return; }
    zipBtn.disabled = true;
    try {
      const { uploadHeatImages } = await import("../courseHeat.js");
      const names = await uploadHeatImages(f, (t) => { zipBtn.textContent = t; });
      // (update 971) a course whose corners changed: its maps rebuilt now, with its shots put on the images by the corners
      const notes = [];
      if (names.cornerNote?.length) notes.push(`Couldn\u2019t read the corners json for ${names.cornerNote.join(", ")} (it needs topLeft, topRight, bottomLeft, bottomRight, each with x and y).`);
      if (names.rebuild?.length) {
        const R = await import("../courseRaw.js"), { listHeatCourses } = await import("../courseHeat.js");
        const all = await listHeatCourses(true);
        for (const id of names.rebuild) {
          const meta = all.find((x) => x.id === id); if (!meta) continue;
          await R.buildCourse(meta, (t) => { zipBtn.textContent = t; });
          const info = (await R.loadRaw(meta)).corners;
          if (info?.off?.length) notes.push(`${meta.name}: the shots don\u2019t land on the image with the corners for hole${info.off.length > 1 ? "s" : ""} ${info.off.join(", ")}, so ${info.off.length > 1 ? "those holes were" : "it was"} left as before. Check that json (the corners in the same feet as the shots\u2019 x, y).`);
          else if (info?.done?.length) notes.push(`${meta.name}: shots placed by the corners on ${info.done.length} hole${info.done.length > 1 ? "s" : ""}.`);
        }
      }
      flash(`Images saved for ${names.length} ${names.length === 1 ? "course" : "courses"}: ${names.join(", ")}.${notes.length ? ` ${notes.join(" ")}` : ""}`, notes.some((t) => /Couldn|don\u2019t land/.test(t)) ? "error" : "ok"); zip.value = ""; drawList();
    } catch (err) { console.error(err); flash(err?.message && !/permission/i.test(err.message) ? err.message : "Couldn’t save the images. Republish the Firestore rules (update 456) and try again.", "error"); }
    finally { zipBtn.disabled = false; zipBtn.textContent = "Upload images"; }
  });
  drawList(false).catch(() => mount(list, el("p", { class: "muted small" }, "Couldn’t load the courses (republish the Firestore rules, update 456).")));
  return el("section", { class: "heat-admin" }, [
    el("h2", {}, "Strategy Maps (Course Prep)"),
    el("div", { class: "heat-rebuild" }, [rebuildBtn, rebuildNote, todoBox]),
    el("p", { class: "muted small" }, "Each course’s hole images with its scoring zones over them, under Course Prep › the course › Strategy Maps. Image folders are matched to the scoring file by courseNum (or by course name)."),
    el("div", { class: "stack narrow" }, [
      el("label", {}, ["Scoring (.parquet or .csv)", csv, el("small", {}, "One row per shot (every shot of every player): year, courseNum, course, player, playerID, round, hole, par, pin_id, lie, strokes, shot_for, hole_out, x, y, scoring_avg, pin_x, pin_y, distance. Its shots are kept on the site (a map for each courseNum), and the maps are built from them on this computer: the zones, each hole\u2019s scoring history, each player\u2019s own shots and Course Insights. When an update changes how the maps are worked out, press Rebuild maps (above): no need to upload again. course_upload.py (Python) sends the shots the same way. (A file of zones, one row per cluster, still works too.) x, y (and pin_x, pin_y) are in feet, put on each hole image by its corners json (update 971). Where a hole has no corners json, x_pix, y_pix, pin_x_pix, pin_y_pix are used (pixels on that image; update 979); without those either, x, y are taken as pixels. scoring_avg is the strokes to hole out from there; distance the distance from the pin (yards, feet on the green). The zones blend into each other and stop where the lie changes on the image. Uploading a course again replaces its zones.")]),
      el("div", {}, csvBtn),
      el("label", {}, ["Hole images (.zip)", zip, el("small", {}, "A CourseImages folder with a folder for each course, named with its courseNum (or its course name), and in it an image for each hole named by its number (1.png, or 1/Hole.png). Beside each image, a json of the same number (1.json) with its corners: topLeft, topRight, bottomLeft, bottomRight, each { x, y } in the same feet as the shots\u2019 x, y; the shots are then put on the image by them (and the maps rebuilt). Without a json, x, y are taken as pixels on the image, as before. The site shows the course name from the scoring file.")]),
      el("div", {}, zipBtn),
    ]),
    list,
  ]);
}

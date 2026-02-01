(function () {
  const LS = {
    users: "inv_users",
    session: "inv_session",
    tools: "inv_tools",
    employees: "inv_employees",
    logs: "inv_logs",
  };

  function nowISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function todayYMD() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function uuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function read(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  }
  function write(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  // ---- Demo seed (optional) ----
  function ensureSeed() {
    const tools = read(LS.tools, null);
    const employees = read(LS.employees, null);
    const logs = read(LS.logs, null);
    if (!tools) write(LS.tools, []);
    if (!employees) write(LS.employees, []);
    if (!logs) write(LS.logs, []);
    if (!read(LS.users, null)) write(LS.users, []);
  }

  // ---- Auth (local only) ----
  function setSession(user) {
    write(LS.session, { user, at: Date.now() });
  }
  function getSession() {
    return read(LS.session, null);
  }
  function clearSession() {
    localStorage.removeItem(LS.session);
  }
  function requireAuth() {
    const s = getSession();
    if (!s?.user) window.location.href = "./auth.html";
    return s?.user;
  }

  // ---- Data helpers ----
  function getTools() { return read(LS.tools, []); }
  function setTools(v) { write(LS.tools, v); }

  function getEmployees() { return read(LS.employees, []); }
  function setEmployees(v) { write(LS.employees, v); }

  function getLogs() { return read(LS.logs, []); }
  function setLogs(v) { write(LS.logs, v); }

  function normalize(str) {
    return String(str ?? "").toLowerCase().trim();
  }

  function toolIsCalibrationBlocked(tool) {
    if (!tool?.calibrate_due) return false;
    // Block if due today or earlier
    return tool.calibrate_due <= todayYMD();
  }

  function genToolNumber() {
    // Simple unique number
    const base = `T-${Date.now().toString().slice(-8)}`;
    return base;
  }

  // ---- Barcode rendering ----
  function renderBarcodeSVG(svgEl, value) {
    const v = String(value ?? "");
    if (!svgEl) return;

    // If JsBarcode is available (from CDN), use real Code128
    if (window.JsBarcode) {
      try {
        window.JsBarcode(svgEl, v, {
          format: "CODE128",
          displayValue: true,
          fontSize: 12,
          height: 48,
          margin: 0,
        });
        return;
      } catch {}
    }

    // Fallback: simple visual bars (not a standard)
    const bars = [];
    let seed = 0;
    for (let i = 0; i < v.length; i++) seed += v.charCodeAt(i) * (i + 1);
    for (let i = 0; i < 80; i++) {
      seed = (seed * 9301 + 49297) % 233280;
      const w = seed % 3 === 0 ? 2 : 1;
      const black = seed % 2 === 0;
      bars.push({ w, black });
    }

    const width = 180, height = 56, barH = 40, pad = 6;
    let x = pad;
    const ns = "http://www.w3.org/2000/svg";
    svgEl.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svgEl.innerHTML = "";

    const bg = document.createElementNS(ns, "rect");
    bg.setAttribute("x", "0"); bg.setAttribute("y", "0");
    bg.setAttribute("width", String(width)); bg.setAttribute("height", String(height));
    bg.setAttribute("fill", "white");
    svgEl.appendChild(bg);

    for (const b of bars) {
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", String(x));
      rect.setAttribute("y", String(pad));
      rect.setAttribute("width", String(b.w));
      rect.setAttribute("height", String(barH));
      rect.setAttribute("fill", b.black ? "black" : "white");
      svgEl.appendChild(rect);
      x += b.w;
      if (x > width - pad) break;
    }

    const text = document.createElementNS(ns, "text");
    text.setAttribute("x", String(width / 2));
    text.setAttribute("y", String(height - 6));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("font-size", "12");
    text.setAttribute("font-family", "ui-sans-serif, system-ui");
    text.textContent = v;
    svgEl.appendChild(text);
  }

  // ---- CSV parsing (simple) ----
  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return [];
    const header = lines[0].split(",").map((h) => normalize(h));
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      const obj = {};
      header.forEach((h, idx) => (obj[h] = cols[idx] ?? ""));
      rows.push(obj);
    }
    return rows;
  }

  function downloadCSV(filename, rows) {
    const esc = (s) => `"${String(s ?? "").replaceAll('"', '""')}"`;
    const headers = Object.keys(rows[0] ?? {});
    const csv = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => esc(r[h])).join(",")),
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---- UI helpers ----
  function $(id) { return document.getElementById(id); }
  function show(el) { el?.classList.remove("hidden"); }
  function hide(el) { el?.classList.add("hidden"); }

  function openModal(id) {
    const m = $(id);
    if (!m) return;
    m.classList.remove("hidden");
    m.setAttribute("aria-hidden", "false");
  }
  function closeModal(id) {
    const m = $(id);
    if (!m) return;
    m.classList.add("hidden");
    m.setAttribute("aria-hidden", "true");
  }

  function setActiveView(view) {
    const views = ["dashboard", "borrowers", "employees", "reports"];
    views.forEach((v) => {
      const el = $(`view-${v}`);
      if (v === view) show(el); else hide(el);
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === view);
    });
  }

  // ---- Rendering ----
  function renderStats() {
    const tools = getTools();
    const total = tools.length;
    const damage = tools.filter((t) => t.status === "damage").length;
    const calibDue = tools.filter((t) => t.calibrate_due && t.calibrate_due >= todayYMD()).length;

    if ($("totalToolsKpi")) $("totalToolsKpi").textContent = String(total);
    if ($("damageToolsKpi")) $("damageToolsKpi").textContent = String(damage);
    if ($("calibToolsKpi")) $("calibToolsKpi").textContent = String(calibDue);

    // Render top 5 calibration due
    const calibTbody = $("calibTop5Tbody");
    if (calibTbody) {
      const sortedTools = [...tools]
        .filter((t) => t.calibrate_due)
        .sort((a, b) => new Date(a.calibrate_due) - new Date(b.calibrate_due))
        .slice(0, 5);
      
      calibTbody.innerHTML = sortedTools.map((t) => `
        <tr>
          <td>${escapeHtml(t.tool_number)}</td>
          <td>${escapeHtml(t.name)}</td>
          <td>${escapeHtml(t.calibrate_due)}</td>
          <td>${escapeHtml(t.status)}</td>
        </tr>
      `).join("");

      if (sortedTools.length === 0) {
        calibTbody.innerHTML = `<tr><td colspan="4" class="muted">No tools with calibration due dates</td></tr>`;
      }
    }
  }

  function filterLogs(query) {
    const q = normalize(query);
    const logs = getLogs().slice().reverse(); // newest first

    if (!q) return logs;
    return logs.filter((l) => {
      const hay = [
        l.borrower_name,
        l.employee_id_number,
        l.tool_name,
        l.tool_number,
        l.borrow_time,
        l.return_time,
        l.status,
        l.remarks,
      ].map(normalize).join(" ");
      return hay.includes(q);
    });
  }

  function renderLogs(tbodyId, query) {
    const tbody = $(tbodyId);
    if (!tbody) return;

    const rows = filterLogs(query).slice(0, 50);
    tbody.innerHTML = rows.map((l) => `
      <tr data-log="${escapeAttr(l.id)}">
        <td>${escapeHtml(l.borrower_name)}</td>
        <td>${escapeHtml(l.tool_name)}</td>
        <td>${escapeHtml(l.borrow_time)}</td>
        <td>
          <span class="status-badge status-${normalize(l.status)}">${escapeHtml(l.status)}</span>
        </td>
        <td>${escapeHtml(l.return_time || "")}</td>
        <td>${escapeHtml(l.verified_by || "")}</td>
        <td>${escapeHtml(l.remarks || "")}</td>
        <td>
          ${l.status === "borrowed" ? `<button class="btn btn-sm" data-return="${escapeAttr(l.id)}">Return</button>` : ""}
        </td>
      </tr>
    `).join("");

    // Add return button handlers
    tbody.querySelectorAll("[data-return]").forEach((btn) => {
      btn.addEventListener("click", () => handleReturn(btn.dataset.return));
    });
  }

  function handleReturn(logId) {
    const logs = getLogs();
    const idx = logs.findIndex((l) => l.id === logId);
    if (idx === -1) return;

    const log = logs[idx];
    const user = getSession()?.user;
    
    log.status = "returned";
    log.return_time = nowISO();
    log.return_verified_by = user?.name || "";
    
    setLogs(logs);

    // Update tool status back to good if it was borrowed
    const tools = getTools();
    const toolIdx = tools.findIndex((t) => t.id === log.tool_id);
    if (toolIdx !== -1) {
      tools[toolIdx].status = "good";
      setTools(tools);
    }

    renderStats();
    renderLogs("logsTbody", $("globalSearch")?.value || "");
    renderBorrowers($("borrowerSearch")?.value || "");
    renderReports($("reportSearch")?.value || "");
    
    alert(`Tool "${log.tool_name}" has been returned successfully.`);
  }

  function renderBorrowers(query) {
    renderLogs("borrowersTbody", query);
  }

  function renderReports(query) {
    renderLogs("reportsTbody", query);
  }

  function renderEmployees(query) {
    const tbody = $("employeesTbody");
    if (!tbody) return;

    const q = normalize(query);
    const employees = getEmployees().filter((e) => {
      if (!q) return true;
      return normalize(e.name).includes(q) || normalize(e.id_number).includes(q);
    });

    tbody.innerHTML = employees.map((e) => `
      <tr data-emp="${escapeAttr(e.id)}">
        <td>${escapeHtml(e.name)}</td>
        <td>${escapeHtml(e.id_number)}</td>
        <td><button class="btn" data-empbar="${escapeAttr(e.id)}">Show</button></td>
        <td><button class="btn btn-danger" data-empdel="${escapeAttr(e.id)}">×</button></td>
      </tr>
    `).join("");

    tbody.querySelectorAll("[data-empbar]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.empbar;
        const emp = getEmployees().find((x) => x.id === id);
        const wrap = $("employeeBarcodePreview");
        if (!wrap || !emp) return;

        wrap.innerHTML = `
          <div class="barcode-card">
            <div class="barcode-name">${escapeHtml(emp.name)}</div>
            <div class="barcode-num">${escapeHtml(emp.id_number)}</div>
            <svg class="barcode-svg" id="empSvg"></svg>
          </div>
          <div class="row" style="margin-top:10px;">
            <button class="btn" id="printEmpBtn">Print</button>
          </div>
        `;
        renderBarcodeSVG(document.getElementById("empSvg"), emp.id_number);
        document.getElementById("printEmpBtn")?.addEventListener("click", () => window.print());
      });
    });

    tbody.querySelectorAll("[data-empdel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (confirm("Are you sure you want to delete this employee? Their data in logs will be preserved.")) {
          const id = btn.dataset.empdel;
          const employees2 = getEmployees();
          const idx = employees2.findIndex((x) => x.id === id);
          if (idx !== -1) {
            employees2.splice(idx, 1);
            setEmployees(employees2);
            renderEmployees($("employeeSearch")?.value || "");
          }
        }
      });
    });
  }

  function renderToolsList(mode, query) {
    // mode: "all" | "damage" | "calibrate"
    const tbody = $("toolsTbody");
    if (!tbody) return;

    const q = normalize(query);
    const tools = getTools().filter((t) => {
      if (mode === "damage" && t.status !== "damage") return false;
      if (mode === "calibrate") {
        // show due today onwards
        if (!t.calibrate_due) return false;
        if (t.calibrate_due < todayYMD()) return false;
      }

      if (!q) return true;
      const hay = [
        t.name, t.model, t.tool_number, t.status,
        t.calibrate_due || "NA",
      ].map(normalize).join(" ");
      return hay.includes(q);
    });

    tbody.innerHTML = tools.map((t) => `
      <tr data-tool="${escapeAttr(t.id)}">
        <td>${escapeHtml(t.tool_number)}</td>
        <td>${escapeHtml(t.name)}</td>
        <td>${escapeHtml(t.model || "")}</td>
        <td>${escapeHtml(t.calibrate_due || "NA")}</td>
        <td>
          <span class="status-badge status-${normalize(t.status)}">${escapeHtml(t.status)}</span>
        </td>
        <td>
          <div class="barcode-card" style="padding:8px;">
            <svg class="barcode-svg" data-barcode="${escapeAttr(t.tool_number)}"></svg>
          </div>
        </td>
        <td>
          <button class="btn" data-print="${escapeAttr(t.id)}">Print</button>
          <button class="btn" data-toggle="${escapeAttr(t.id)}">Toggle Damage</button>
          <button class="btn btn-primary" data-calibrate="${escapeAttr(t.id)}">Calibrate</button>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll("[data-barcode]").forEach((svg) => {
      renderBarcodeSVG(svg, svg.dataset.barcode);
    });

    tbody.querySelectorAll("[data-print]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.print;
        const tool = getTools().find((x) => x.id === id);
        if (!tool) return;
        // Print single label by putting it into barcodeSheet
        const sheet = $("barcodeSheet");
        if (!sheet) return;
        sheet.innerHTML = "";
        const card = document.createElement("div");
        card.className = "barcode-card";
        card.innerHTML = `
          <div class="barcode-name">${escapeHtml(tool.name)}</div>
          <div class="barcode-num">${escapeHtml(tool.tool_number)}</div>
          <svg class="barcode-svg" id="printSvg"></svg>
        `;
        sheet.appendChild(card);
        renderBarcodeSVG(document.getElementById("printSvg"), tool.tool_number);
        window.print();
      });
    });

    tbody.querySelectorAll("[data-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggle;
        const tools2 = getTools();
        const idx = tools2.findIndex((x) => x.id === id);
        if (idx === -1) return;
        tools2[idx].status = tools2[idx].status === "damage" ? "good" : "damage";
        setTools(tools2);
        renderStats();
        renderToolsList(mode, $("toolListSearch")?.value || "");
      });
    });

    tbody.querySelectorAll("[data-calibrate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.calibrate;
        const tool = getTools().find((x) => x.id === id);
        if (!tool) return;
        
        openModal("calibrateModal");
        $("calibToolId").value = tool.id;
        $("calibToolName").textContent = tool.name;
        $("calibCurrentDue").textContent = tool.calibrate_due || "Not set";
        $("calibNewDue").value = "";
        $("calibRemarks").value = "";
      });
    });
  }

  function renderBarcodeSheetForTools(tools) {
    const sheet = $("barcodeSheet");
    if (!sheet) return;
    sheet.innerHTML = tools.map((t) => `
      <div class="barcode-card">
        <div class="barcode-name">${escapeHtml(t.name)}</div>
        <div class="barcode-num">${escapeHtml(t.tool_number)}</div>
        <svg class="barcode-svg" data-sheetbarcode="${escapeAttr(t.tool_number)}"></svg>
      </div>
    `).join("");

    sheet.querySelectorAll("[data-sheetbarcode]").forEach((svg) => {
      renderBarcodeSVG(svg, svg.dataset.sheetbarcode);
    });
  }

  // ---- Actions ----
  function addTool({ name, model, calibrate_due, tool_number }) {
    const tools = getTools();
    const t = {
      id: uuid(),
      name: String(name).trim(),
      model: String(model || "").trim() || null,
      calibrate_due: calibrate_due || null,
      tool_number: (tool_number || genToolNumber()).trim(),
      status: "good",
      created_at: nowISO(),
      updated_at: nowISO(),
    };
    tools.push(t);
    setTools(tools);
    return t;
  }

  function addEmployee({ name, id_number, password }) {
    const employees = getEmployees();
    if (employees.some((e) => e.id_number === id_number)) {
      throw new Error("Employee ID already exists.");
    }
    const e = {
      id: uuid(),
      name: String(name).trim(),
      id_number: String(id_number).trim(),
      password: String(password),
      created_at: nowISO(),
      updated_at: nowISO(),
    };
    employees.push(e);
    setEmployees(employees);
    return e;
  }

  function createLog({ employee, tool, verified_by, remarks }) {
    const logs = getLogs();
    const entry = {
      id: uuid(),
      employee_id: employee.id,
      employee_name: employee.name, // Store name for persistence
      employee_id_number: employee.id_number,
      borrower_name: employee.name,
      tool_id: tool.id,
      tool_name: tool.name,
      tool_number: tool.tool_number,
      borrow_time: nowISO(),
      return_time: null,
      status: "borrowed", // Default status
      verified_by: verified_by || "",
      remarks: remarks || "",
      created_at: nowISO(),
      updated_at: nowISO(),
    };
    logs.push(entry);
    setLogs(logs);
    return entry;
  }

  // ---- Escaping ----
  function escapeHtml(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }
  function escapeAttr(s) {
    return escapeHtml(s).replaceAll(" ", "_");
  }

  // ---- Page init: Auth ----
  function initAuthPage() {
    ensureSeed();

    const tabs = document.querySelectorAll(".tab");
    const loginForm = $("loginForm");
    const signupForm = $("signupForm");

    tabs.forEach((t) => {
      t.addEventListener("click", () => {
        tabs.forEach((x) => x.classList.remove("is-active"));
        t.classList.add("is-active");
        const which = t.dataset.tab;
        if (which === "login") {
          show(loginForm); hide(signupForm);
        } else {
          show(signupForm); hide(loginForm);
        }
      });
    });

    signupForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("signupName").value.trim();
      const id = $("signupId").value.trim();
      const pass = $("signupPass").value;

      // Create user record
      const users = read(LS.users, []);
      if (users.some((u) => u.id_number === id)) {
        alert("ID number already registered.");
        return;
      }
      const u = { id: uuid(), name, id_number: id, password: pass };
      users.push(u);
      write(LS.users, users);

      // Also create employee record
      try {
        addEmployee({ name, id_number: id, password: pass });
      } catch {}

      setSession({ name, id_number: id });
      window.location.href = "./index.html";
    });

    loginForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("loginName").value.trim();
      const id = $("loginId").value.trim();
      const pass = $("loginPass").value;

      const users = read(LS.users, []);
      const ok = users.find((u) => u.id_number === id && u.password === pass);
      if (!ok) {
        alert("Invalid credentials.");
        return;
      }
      setSession({ name: ok.name || name, id_number: ok.id_number });
      window.location.href = "./index.html";
    });
  }

  // ---- Page init: App ----
  function initAppPage() {
    ensureSeed();
    const user = requireAuth();

    // Sidebar user
    if ($("userName")) $("userName").textContent = user.name || "User";
    if ($("userAvatar")) $("userAvatar").textContent = (user.name || "U").slice(0, 1).toUpperCase();

    $("logoutBtn")?.addEventListener("click", () => {
      clearSession();
      window.location.href = "./auth.html";
    });

    // Nav
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => setActiveView(btn.dataset.view));
    });

    // Modal close handlers
    document.querySelectorAll("[data-close]").forEach((el) => {
      el.addEventListener("click", () => closeModal(el.dataset.close));
    });

    // Buttons
    $("addToolBtn")?.addEventListener("click", () => openModal("addToolModal"));
    $("csvUploadBtn")?.addEventListener("click", () => openModal("csvModal"));
    $("addEmployeeBtn")?.addEventListener("click", () => openModal("employeeModal"));

    // Stat cards open list
    $("totalToolsBtn")?.addEventListener("click", () => {
      $("toolListTitle").textContent = "All Tools";
      openModal("toolListModal");
      renderToolsList("all", "");
      renderBarcodeSheetForTools(getTools());
    });
    $("damageToolsBtn")?.addEventListener("click", () => {
      $("toolListTitle").textContent = "Damaged Tools";
      openModal("toolListModal");
      renderToolsList("damage", "");
      renderBarcodeSheetForTools(getTools().filter((t) => t.status === "damage"));
    });
    $("calibToolsBtn")?.addEventListener("click", () => {
      $("toolListTitle").textContent = "Calibration Due (Today Onwards)";
      openModal("toolListModal");
      const dueTools = getTools().filter((t) => t.calibrate_due && t.calibrate_due >= todayYMD());
      renderToolsList("calibrate", "");
      renderBarcodeSheetForTools(dueTools);
    });

    $("toolListSearch")?.addEventListener("input", (e) => {
      const title = $("toolListTitle")?.textContent || "All Tools";
      const mode =
        title.includes("Damaged") ? "damage" :
        title.includes("Calibration") ? "calibrate" : "all";
      renderToolsList(mode, e.target.value);
    });

    $("printAllBarcodesBtn")?.addEventListener("click", () => window.print());

    // Add tool form
    $("addToolForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const t = addTool({
        name: $("toolName").value,
        model: $("toolModel").value,
        calibrate_due: $("toolCalibrateDue").value || null,
        tool_number: $("toolNumber").value || null,
      });
      closeModal("addToolModal");
      renderStats();
      // refresh tool list if open
      if (!$("toolListModal")?.classList.contains("hidden")) {
        renderToolsList("all", $("toolListSearch")?.value || "");
        renderBarcodeSheetForTools(getTools());
      }
      alert(`Tool saved: ${t.name} (${t.tool_number})`);
      e.target.reset();
    });

    // Add employee form
    $("addEmployeeForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      try {
        addEmployee({
          name: $("empName").value,
          id_number: $("empId").value,
          password: $("empPass").value,
        });
        closeModal("employeeModal");
        renderEmployees($("employeeSearch")?.value || "");
        alert("Employee saved.");
        e.target.reset();
      } catch (err) {
        alert(err.message || "Failed to save employee.");
      }
    });

    // Calibrate tool form
    $("calibrateForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const toolId = $("calibToolId").value;
      const newDue = $("calibNewDue").value;
      const remarks = $("calibRemarks").value;

      const tools = getTools();
      const idx = tools.findIndex((t) => t.id === toolId);
      if (idx === -1) {
        alert("Tool not found.");
        return;
      }

      // Update tool calibration date and status
      tools[idx].calibrate_due = newDue || null;
      tools[idx].calibrate_remarks = remarks;
      tools[idx].calibrated_at = nowISO();
      tools[idx].status = "good"; // Reset status to good after calibration
      setTools(tools);

      closeModal("calibrateModal");
      renderStats();

      // Refresh tool list if open
      if (!$("toolListModal")?.classList.contains("hidden")) {
        const title = $("toolListTitle")?.textContent || "All Tools";
        const mode =
          title.includes("Damaged") ? "damage" :
          title.includes("Calibration") ? "calibrate" : "all";
        renderToolsList(mode, $("toolListSearch")?.value || "");
        renderBarcodeSheetForTools(getTools());
      }

      alert(`Tool "${tools[idx].name}" calibrated successfully. Calibration date updated to: ${newDue || "Not set"}`);
      e.target.reset();
    });

    // CSV import
    $("importCsvBtn")?.addEventListener("click", async () => {
      const file = $("csvFile")?.files?.[0];
      if (!file) return alert("Choose a CSV file first.");
      const text = await file.text();
      const rows = parseCSV(text);

      const imported = [];
      for (const r of rows) {
        const name = r.name || r["tool name"] || r.tool || "";
        if (!String(name).trim()) continue;

        const model = r.model || "";
        const due = (r.calibrate_due || r["calibrate due"] || "").trim();
        const tool_number = (r.tool_number || r["tool number"] || "").trim();
        const status = normalize(r.status || "good");
        const t = addTool({
          name,
          model,
          calibrate_due: due || null,
          tool_number: tool_number || null,
        });

        // optional status from CSV
        const tools = getTools();
        const idx = tools.findIndex((x) => x.id === t.id);
        if (idx !== -1 && ["good","calibrate","damage","borrowed","returned"].includes(status)) {
          tools[idx].status = status;
          setTools(tools);
        }
        imported.push(getTools().find((x) => x.id === t.id));
      }

      renderStats();

      const sheet = $("csvBarcodeSheet");
      sheet.innerHTML = imported.map((t) => `
        <div class="barcode-card">
          <div class="barcode-name">${escapeHtml(t.name)}</div>
          <div class="barcode-num">${escapeHtml(t.tool_number)}</div>
          <svg class="barcode-svg" data-csvbarcode="${escapeAttr(t.tool_number)}"></svg>
        </div>
      `).join("");

      sheet.querySelectorAll("[data-csvbarcode]").forEach((svg) => {
        renderBarcodeSVG(svg, svg.dataset.csvbarcode);
      });

      alert(`Imported ${imported.length} tools. Barcodes shown below.`);
    });

    // Scan submit (Borrow)
    function showScanMessage(msg) {
      const el = $("scanMessage");
      if (!el) return;
      el.textContent = msg;
      el.classList.remove("hidden");
      setTimeout(() => el.classList.add("hidden"), 3500);
    }

    $("scanSubmitBtn")?.addEventListener("click", () => {
      const toolNum = $("scanTool").value.trim();
      const empIdNum = $("scanEmployee").value.trim();
      const remarks = $("scanRemarks").value.trim();

      if (!toolNum || !empIdNum) {
        showScanMessage("Scan both Tool and Employee barcodes.");
        return;
      }

      const tool = getTools().find((t) => t.tool_number === toolNum);
      if (!tool) {
        showScanMessage("Tool not found.");
        return;
      }
      const employee = getEmployees().find((e) => e.id_number === empIdNum);
      if (!employee) {
        showScanMessage("Employee not found.");
        return;
      }

      // Rule: if calibrate due today or earlier, no borrowing
      if (toolIsCalibrationBlocked(tool)) {
        showScanMessage(`Blocked: ${tool.name} is due for calibration (${tool.calibrate_due}).`);
        return;
      }

      // Check if tool is already borrowed
      const logs = getLogs();
      const activeBorrow = logs.find((l) => l.tool_id === tool.id && l.status === "borrowed");
      if (activeBorrow) {
        showScanMessage(`Tool is already borrowed by ${activeBorrow.borrower_name}.`);
        return;
      }

      // Create log with status "borrowed"
      createLog({
        employee,
        tool,
        verified_by: user.name,
        remarks,
      });

      // Update tool status to borrowed
      const tools = getTools();
      const idx = tools.findIndex((t) => t.id === tool.id);
      if (idx !== -1) {
        tools[idx].status = "borrowed";
        setTools(tools);
      }

      // Clear scan inputs
      $("scanTool").value = "";
      $("scanEmployee").value = "";
      $("scanRemarks").value = "";

      renderStats();
      renderLogs("logsTbody", $("globalSearch")?.value || "");
      renderBorrowers($("borrowerSearch")?.value || "");
      renderReports($("reportSearch")?.value || "");
      showScanMessage("Logged borrowing successfully.");
    });

    // Search / filters
    $("globalSearch")?.addEventListener("input", (e) => renderLogs("logsTbody", e.target.value));
    $("clearSearchBtn")?.addEventListener("click", () => {
      $("globalSearch").value = "";
      renderLogs("logsTbody", "");
    });

    $("borrowerSearch")?.addEventListener("input", (e) => renderBorrowers(e.target.value));
    $("employeeSearch")?.addEventListener("input", (e) => renderEmployees(e.target.value));
    $("reportSearch")?.addEventListener("input", (e) => renderReports(e.target.value));

    // Downloads
    $("downloadLogsBtn")?.addEventListener("click", () => {
      const rows = filterLogs($("globalSearch")?.value || "").map((l) => ({
        borrower: l.borrower_name,
        tool: l.tool_name,
        borrow_time: l.borrow_time,
        return_time: l.return_time || "",
        status: l.status,
        verified_by: l.verified_by || "",
        remarks: l.remarks || "",
      }));
      if (!rows.length) return alert("No logs to download.");
      downloadCSV("logs.csv", rows);
    });

    $("downloadFilteredBtn")?.addEventListener("click", () => {
      const rows = filterLogs($("reportSearch")?.value || "").map((l) => ({
        borrower: l.borrower_name,
        tool: l.tool_name,
        borrow_time: l.borrow_time,
        return_time: l.return_time || "",
        status: l.status,
        verified_by: l.verified_by || "",
        remarks: l.remarks || "",
      }));
      if (!rows.length) return alert("No logs to download.");
      downloadCSV("report.csv", rows);
    });

    $("refreshLogsBtn")?.addEventListener("click", () => {
      renderLogs("logsTbody", $("globalSearch")?.value || "");
    });

    // Initial render
    setActiveView("dashboard");
    renderStats();
    renderLogs("logsTbody", "");
    renderBorrowers("");
    renderEmployees("");
    renderReports("");
  }

  window.InventoryApp = {
    initAuthPage,
    initAppPage,
  };
})();
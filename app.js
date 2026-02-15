// app.js
const API = "http://127.0.0.1:5000/api";

function $(id){ return document.getElementById(id); }
function show(el){ el.classList.remove("hidden"); }
function hide(el){ el.classList.add("hidden"); }

let TOKEN = localStorage.getItem("dc_token") || "";
let ROLE  = localStorage.getItem("dc_role") || "";
let USER  = localStorage.getItem("dc_user") || "";

function setMsg(elId, text, ok=true){
  const el = $(elId);
  if(!el) return;
  el.className = "mt-2 text-sm " + (ok ? "text-emerald-300" : "text-rose-300");
  el.innerText = text;
}

async function postJSON(url, body, auth=false){
  const headers = { "Content-Type":"application/json" };
  if(auth && TOKEN) headers["Authorization"] = "Bearer " + TOKEN;

  const res = await fetch(url, { method:"POST", headers, body: JSON.stringify(body) });
  const data = await res.json();
  return { ok: res.ok, data };
}

async function getJSON(url, auth=false){
  const headers = {};
  if(auth && TOKEN) headers["Authorization"] = "Bearer " + TOKEN;

  const res = await fetch(url, { headers });
  const data = await res.json();
  return { ok: res.ok, data };
}

/* ---------- Navigation ---------- */
function setView(view){
  ["zones","ops","myops","control","approvals","resources"].forEach(v => {
    const el = $(`view_${v}`);
    if(el) hide(el);
  });
  show($(`view_${view}`));
}

/* ---------- Role-based UI ---------- */
function applyRoleUI(){
  // badge
  $("roleBadge").innerText = ROLE === "admin" ? "City Controller (Admin)" : "Citizen Portal";

  // show/hide nav buttons
  document.querySelectorAll("[data-role='admin']").forEach(el => {
    if(ROLE === "admin") show(el); else hide(el);
  });
  document.querySelectorAll("[data-role='citizen']").forEach(el => {
    if(ROLE === "citizen") show(el); else hide(el);
  });
  document.querySelectorAll("[data-role='both']").forEach(el => {
    show(el);
  });

  // admin-only card inside zones view
  const createCard = $("adminCreateZoneCard");
  if(createCard){
    if(ROLE === "admin") show(createCard); else hide(createCard);
  }

  // headings tweaks
  if($("dashboardSubtitle")){
    $("dashboardSubtitle").innerText =
      ROLE === "admin"
        ? "Manage zones, submit operations, run control modes, and monitor power/load."
        : "Submit requests, track your requests, and view zone status.";
  }

  // resource title rename
  if($("resourcesTitle")){
    $("resourcesTitle").innerText = ROLE === "admin" ? "Power & Load" : "Zone Status";
  }
}

/* ---------- Auth ---------- */
async function login(){
  const username = $("loginUser").value.trim();
  const password = $("loginPass").value.trim();

  const { ok, data } = await postJSON(`${API}/login`, { username, password });

  if(!(ok && data.ok)){
    setMsg("loginMsg", "❌ Invalid login", false);
    return;
  }

  TOKEN = data.user.token;
  ROLE  = data.user.role;
  USER  = data.user.username;

  localStorage.setItem("dc_token", TOKEN);
  localStorage.setItem("dc_role", ROLE);
  localStorage.setItem("dc_user", USER);

  $("whoami").innerText = USER;

  hide($("loginScreen"));
  show($("appScreen"));

  applyRoleUI();

  // default landing view
  if(ROLE === "admin") setView("zones");
  else setView("ops");

  await refreshZones();
  if(ROLE === "citizen") await loadMyOperations();
}

function logout(){
  TOKEN = ""; ROLE = ""; USER = "";
  localStorage.removeItem("dc_token");
  localStorage.removeItem("dc_role");
  localStorage.removeItem("dc_user");
  show($("loginScreen"));
  hide($("appScreen"));
}

/* ---------- Zones (read-only for citizen; create for admin) ---------- */
async function refreshZones(){
  const { ok, data } = await getJSON(`${API}/zones`);
  const list = $("zonesList");
  list.innerHTML = "";

  if(!(ok && data.ok)){
    list.innerHTML = `<div class="text-white/60 text-sm">Failed to load zones</div>`;
    return;
  }

  const zones = data.zones || [];
  if(zones.length === 0){
    list.innerHTML = `<div class="text-white/60 text-sm">No zones yet. Admin can create one.</div>`;
    return;
  }

  zones.forEach(z => {
    const div = document.createElement("div");
    div.className = "rounded-xl border border-white/10 bg-white/5 p-3 hover:bg-white/10 cursor-pointer";
    div.innerHTML = `
      <div class="font-black">${z.zone_id}</div>
      <div class="text-xs text-white/60 mt-1">CPU: ${z.cpu_limit}% • Power: ${z.power_total}</div>
      <div class="text-xs text-white/60 mt-1">Operations: ${(z.operations||[]).length}</div>
    `;
    div.onclick = () => {
      if($("op_zone")) $("op_zone").value = z.zone_id;
      if($("ctl_zone")) $("ctl_zone").value = z.zone_id;
      if($("res_zone")) $("res_zone").value = z.zone_id;
      setMsg("zoneMsg", `✅ Selected zone: ${z.zone_id}`, true);
      setMsg("opMsg", `✅ Selected zone: ${z.zone_id}`, true);
      setMsg("myOpsMsg", `✅ Selected zone: ${z.zone_id}`, true);
    };
    list.appendChild(div);
  });
}

async function createZone(){
  if(ROLE !== "admin"){
    setMsg("zoneMsg", "❌ Only admin can create zones", false);
    return;
  }

  const zone_id = $("zone_id").value.trim();
  const cpu_limit = Number($("cpu_limit").value) || 60;
  const power_total = Number($("power_total").value) || 2000;

  const { ok, data } = await postJSON(`${API}/zones`, { zone_id, cpu_limit, power_total }, true);

  if(ok && data.ok){
    setMsg("zoneMsg", `✅ ${data.message}`, true);
    await refreshZones();
  }else{
    setMsg("zoneMsg", `❌ ${data.error || data.message || "Error"}`, false);
  }
}

/* ---------- Operations (submit request) ---------- */
async function submitOperation(){
  const zone_id = $("op_zone").value.trim();
  const type = $("op_type").value;
  const arrival = Number($("op_arrival").value) || 0;
  const duration = Number($("op_duration").value) || 1;
  const power = Number($("op_power").value) || 100;

  if(!zone_id){
    setMsg("opMsg", "❌ Please select a Zone first", false);
    return;
  }

  const { ok, data } = await postJSON(`${API}/operations`, { zone_id, type, arrival, duration, power }, true);

  if(ok && data.ok){
    setMsg("opMsg", `✅ Submitted (OP-${data.operation.op_id})`, true);
    await refreshZones();
    if(ROLE === "citizen") await loadMyOperations();
  }else{
    setMsg("opMsg", `❌ ${data.error || "Error"}`, false);
  }
}

/* ---------- Citizen: My Requests ---------- */
function renderMyOps(ops){
  const box = $("myOpsList");
  box.innerHTML = "";

  if(!ops || ops.length === 0){
    box.innerHTML = `<div class="text-white/60 text-sm">No requests yet. Submit one from “Submit Request”.</div>`;
    return;
  }

  // simple table
  const table = document.createElement("table");
  table.className = "w-full text-sm";

  table.innerHTML = `
    <thead class="text-white/60">
      <tr>
        <th class="py-2 text-left">OP</th>
        <th class="py-2 text-left">Zone</th>
        <th class="py-2 text-left">Type</th>
        <th class="py-2 text-left">Arrival</th>
        <th class="py-2 text-left">Duration</th>
        <th class="py-2 text-left">Power</th>
        <th class="py-2 text-left">Approval</th>
        <th class="py-2 text-left">Execution</th>
      </tr>
    </thead>
    <tbody id="myOpsTbody"></tbody>
  `;

  box.appendChild(table);
  const tbody = $("myOpsTbody");

  ops.forEach(o => {
    const tr = document.createElement("tr");
    tr.className = "border-t border-white/10";
    
    // Color code approval status
    let approvalBadge = "";
    let approvalColor = "bg-white/5 border-white/10 text-white/70";
    if(o.approval_status === "PENDING"){
      approvalColor = "bg-yellow-900/30 border-yellow-600/50 text-yellow-300";
      approvalBadge = "⏳ PENDING";
    } else if(o.approval_status === "APPROVED"){
      approvalColor = "bg-emerald-900/30 border-emerald-600/50 text-emerald-300";
      approvalBadge = "✓ APPROVED";
    } else if(o.approval_status === "REJECTED"){
      approvalColor = "bg-rose-900/30 border-rose-600/50 text-rose-300";
      approvalBadge = "✗ REJECTED";
    }

    tr.innerHTML = `
      <td class="py-2">OP-${o.op_id}</td>
      <td class="py-2">${o.zone_id}</td>
      <td class="py-2">${o.type}</td>
      <td class="py-2">${o.arrival}</td>
      <td class="py-2">${o.duration}</td>
      <td class="py-2">${o.power}</td>
      <td class="py-2">
        <span class="rounded-full border ${approvalColor} px-2 py-1 text-xs">
          ${approvalBadge}
        </span>
      </td>
      <td class="py-2">
        <span class="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs">
          ${o.status}
        </span>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function loadMyOperations(){
  const { ok, data } = await getJSON(`${API}/my-operations`, true);
  if(!(ok && data.ok)){
    setMsg("myOpsMsg", `❌ ${data.error || "Error"}`, false);
    renderMyOps([]);
    return;
  }
  setMsg("myOpsMsg", "✅ Loaded your requests", true);
  renderMyOps(data.operations || []);
}

/* ---------- Admin: Approval Center ---------- */
function renderApprovals(ops){
  const box = $("approvalsList");
  box.innerHTML = "";

  // Filter only PENDING operations
  const pending = ops.filter(o => o.approval_status === "PENDING");
  const approved = ops.filter(o => o.approval_status === "APPROVED");
  const rejected = ops.filter(o => o.approval_status === "REJECTED");

  if(pending.length === 0 && approved.length === 0 && rejected.length === 0){
    box.innerHTML = `<div class="text-white/60 text-sm">No requests yet.</div>`;
    return;
  }

  // Show pending first
  if(pending.length > 0){
    const div = document.createElement("div");
    div.className = "mb-4";
    div.innerHTML = `<div class="font-bold text-yellow-400 mb-2">⏳ PENDING (${pending.length})</div>`;
    
    const table = document.createElement("table");
    table.className = "w-full text-sm border-collapse";
    table.innerHTML = `
      <thead class="text-white/60 border-b border-white/10">
        <tr>
          <th class="py-2 text-left px-2">OP</th>
          <th class="py-2 text-left px-2">Zone</th>
          <th class="py-2 text-left px-2">Type</th>
          <th class="py-2 text-left px-2">By</th>
          <th class="py-2 text-left px-2">Arrival</th>
          <th class="py-2 text-left px-2">Duration</th>
          <th class="py-2 text-left px-2">Power</th>
          <th class="py-2 text-left px-2">Actions</th>
        </tr>
      </thead>
      <tbody id="pendingOpsTbody"></tbody>
    `;
    div.appendChild(table);
    box.appendChild(div);

    const tbody = $("pendingOpsTbody");
    pending.forEach(o => {
      const tr = document.createElement("tr");
      tr.className = "border-t border-white/10 hover:bg-white/5";
      tr.innerHTML = `
        <td class="py-2 px-2">OP-${o.op_id}</td>
        <td class="py-2 px-2">${o.zone_id}</td>
        <td class="py-2 px-2 text-xs">${o.type}</td>
        <td class="py-2 px-2 text-xs">${o.created_by}</td>
        <td class="py-2 px-2 text-xs">${o.arrival}</td>
        <td class="py-2 px-2 text-xs">${o.duration}</td>
        <td class="py-2 px-2 text-xs">${o.power}</td>
        <td class="py-2 px-2 flex gap-1">
          <button class="btnApproveOp rounded px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold" data-op-id="${o.op_id}" data-zone-id="${o.zone_id}">✓ Approve</button>
          <button class="btnRejectOp rounded px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold" data-op-id="${o.op_id}" data-zone-id="${o.zone_id}">✗ Reject</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  // Show approved (summary)
  if(approved.length > 0){
    const div = document.createElement("div");
    div.className = "mt-4";
    div.innerHTML = `<div class="font-bold text-emerald-400">✓ APPROVED (${approved.length})</div>`;
    box.appendChild(div);
  }

  // Show rejected (summary)
  if(rejected.length > 0){
    const div = document.createElement("div");
    div.className = "mt-2";
    div.innerHTML = `<div class="font-bold text-rose-400">✗ REJECTED (${rejected.length})</div>`;
    box.appendChild(div);
  }
}

async function loadApprovals(){
  const { ok, data } = await getJSON(`${API}/operations`, true);
  if(!(ok && data.ok)){
    setMsg("approvalsMsg", `❌ ${data.error || "Error"}`, false);
    renderApprovals([]);
    return;
  }
  setMsg("approvalsMsg", "✅ Loaded pending requests", true);
  renderApprovals(data.operations || []);
  
  // Attach event listeners
  document.querySelectorAll(".btnApproveOp").forEach(btn => {
    btn.onclick = async (e) => {
      const opId = parseInt(btn.dataset.opId);
      const zoneId = btn.dataset.zoneId;
      await approveOperation(zoneId, opId);
    };
  });

  document.querySelectorAll(".btnRejectOp").forEach(btn => {
    btn.onclick = async (e) => {
      const opId = parseInt(btn.dataset.opId);
      const zoneId = btn.dataset.zoneId;
      await rejectOperation(zoneId, opId);
    };
  });
}

async function approveOperation(zoneId, opId){
  const { ok, data } = await postJSON(`${API}/operations/${opId}/approve`, { zone_id: zoneId }, true);
  if(ok && data.ok){
    setMsg("approvalsMsg", `✅ ${data.message}`, true);
    await loadApprovals();
  }else{
    setMsg("approvalsMsg", `❌ ${data.error || "Error"}`, false);
  }
}

async function rejectOperation(zoneId, opId){
  const reason = prompt("Reject reason (optional):", "");
  const { ok, data } = await postJSON(`${API}/operations/${opId}/reject`, { zone_id: zoneId, reason }, true);
  if(ok && data.ok){
    setMsg("approvalsMsg", `✅ ${data.message}`, true);
    await loadApprovals();
  }else{
    setMsg("approvalsMsg", `❌ ${data.error || "Error"}`, false);
  }
}

/* ---------- Control Center (Admin only) ---------- */
function renderTimeline(result){
  const lines = [];
  lines.push(`Finished: ${result.finished.length} | Congested: ${result.congested.length}`);
  lines.push(`Avg Delay: ${result.avg_delay} | Avg Completion: ${result.avg_completion}`);
  lines.push("");
  lines.push("CITY TIMELINE:");
  if(result.timeline.length === 0) lines.push("(no timeline)");
  result.timeline.forEach(b => {
    lines.push(`OP-${b.op_id} ${b.type}  [${b.start} → ${b.finish}]  power=${b.power}`);
  });

  if(result.congested.length){
    lines.push("");
    lines.push("CONGESTED OPERATIONS:");
    result.congested.forEach(o => {
      lines.push(`OP-${o.op_id} ${o.type}  power=${o.power}  (${o.reason})`);
    });
  }

  $("timelineOut").innerText = lines.join("\n");
}

async function runSequential(){
  if(ROLE !== "admin"){
    setMsg("ctlMsg", "❌ Only admin can run control modes", false);
    return;
  }
  const zone_id = $("ctl_zone").value.trim();

  const { ok, data } = await postJSON(`${API}/control/sequential`, { zone_id }, true);

  if(!(ok && data.ok)){
    setMsg("ctlMsg", `❌ ${data.error || "Error"}`, false);
    return;
  }
  setMsg("ctlMsg", "✅ Sequential Dispatch completed", true);
  renderTimeline(data.result);
}

async function runFair(){
  if(ROLE !== "admin"){
    setMsg("ctlMsg", "❌ Only admin can run control modes", false);
    return;
  }
  const zone_id = $("ctl_zone").value.trim();
  const quantum = Number($("ctl_quantum").value) || 2;

  const { ok, data } = await postJSON(`${API}/control/fair`, { zone_id, quantum }, true);

  if(!(ok && data.ok)){
    setMsg("ctlMsg", `❌ ${data.error || "Error"}`, false);
    return;
  }
  setMsg("ctlMsg", `✅ Fair Rotation completed (slice=${data.quantum})`, true);
  renderTimeline(data.result);
}

/* ---------- Zone Status / Resources (both roles can view) ---------- */
async function loadResources(){
  const zone_id = $("res_zone").value.trim();
  const { ok, data } = await getJSON(`${API}/resources/${zone_id}`);

  if(!(ok && data.ok)){
    $("resourceOut").innerText = data.error || "Error";
    return;
  }

  const z = data.zone;
  const last = data.last_run;

  if(!last){
    $("resourceOut").innerText = "No last run. Admin must run a control mode first.";
    $("powerBar").style.width = "0%";
    $("cpuBar").style.width = "0%";
    $("powerText").innerText = `Power Total: ${z.power_total}`;
    $("cpuText").innerText = `CPU Capacity: ${z.cpu_limit}%`;
    return;
  }

  const r = last.result;
  const peak = r.peak_power_used || 0;
  const pct = z.power_total > 0 ? (peak / z.power_total) * 100 : 0;

  $("powerBar").style.width = `${Math.min(100, pct).toFixed(1)}%`;
  $("powerText").innerText = `Peak Power Used: ${peak} / ${z.power_total}`;

  $("cpuBar").style.width = `${z.cpu_limit}%`;
  $("cpuText").innerText = `Processing Load (simulated): ${z.cpu_limit}% when running`;

  const lines = [];
  lines.push(`Zone: ${z.zone_id}`);
  lines.push(`Mode: ${last.mode}${last.quantum ? ` (slice=${last.quantum})` : ""}`);
  lines.push(`Peak Power Used: ${peak} / ${z.power_total}`);
  lines.push("");
  lines.push("Resource Timeline (time, power_used, cpu_used):");
  (r.resource_timeline || []).slice(0, 40).forEach(p => {
    lines.push(`t=${p.time}  power=${p.power_used}  cpu=${p.cpu_used}%`);
  });
  if((r.resource_timeline || []).length > 40) lines.push("... (more)");
  $("resourceOut").innerText = lines.join("\n");
}

/* ---------- Boot ---------- */
window.addEventListener("DOMContentLoaded", () => {
  $("btnLogin").onclick = login;
  $("btnLogout").onclick = logout;

  document.querySelectorAll(".navBtn").forEach(btn => {
    btn.onclick = async () => {
      const view = btn.dataset.view;
      setView(view);
      if(view === "myops" && ROLE === "citizen"){
        await loadMyOperations();
      }
      if(view === "approvals" && ROLE === "admin"){
        await loadApprovals();
      }
    };
  });

  $("btnCreateZone").onclick = createZone;
  $("btnRefreshZones").onclick = refreshZones;
  $("btnSubmitOp").onclick = submitOperation;

  if($("btnRunSequential")) $("btnRunSequential").onclick = runSequential;
  if($("btnRunFair")) $("btnRunFair").onclick = runFair;

  if($("btnRefreshApprovals")) $("btnRefreshApprovals").onclick = loadApprovals;

  $("btnLoadResources").onclick = loadResources;

  // auto-login if token exists (demo)
  if(TOKEN){
    hide($("loginScreen"));
    show($("appScreen"));
    $("whoami").innerText = USER || "user";
    applyRoleUI();
    if(ROLE === "admin") setView("zones");
    else setView("ops");
    refreshZones();
    if(ROLE === "citizen") loadMyOperations();
  }
});

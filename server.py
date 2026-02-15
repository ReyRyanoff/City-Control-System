# server.py
from flask import Flask, request, jsonify
from flask_cors import CORS

from auth import login as auth_login, get_user
from storage import (
    create_zone, list_zones, get_zone,
    add_operation, reset_zone_runtime,
    list_operations, approve_operation, reject_operation
)
from engine import sequential_dispatch, fair_rotation_mode

app = Flask(__name__)
CORS(app)

def require_token(req):
    token = req.headers.get("Authorization", "").replace("Bearer ", "").strip()
    user = get_user(token)
    return user

def require_role(req, roles):
    user = require_token(req)
    if not user or user.get("role") not in roles:
        return None
    return user

@app.post("/api/login")
def api_login():
    data = request.get_json(force=True)
    username = (data.get("username") or "").strip()
    password = (data.get("password") or "").strip()

    info = auth_login(username, password)
    if not info:
        return jsonify({"ok": False, "error": "Invalid credentials"}), 401
    return jsonify({"ok": True, "user": info})

@app.get("/api/zones")
def api_list_zones():
    # both admin & citizen can view zones
    return jsonify({"ok": True, "zones": list_zones()})

@app.post("/api/zones")
def api_create_zone():
    user = require_role(request, ("admin",))
    if not user:
        return jsonify({"ok": False, "error": "Admin access required"}), 403

    data = request.get_json(force=True)
    zone_id = (data.get("zone_id") or "").strip()
    cpu_limit = int(data.get("cpu_limit", 60))
    power_total = int(data.get("power_total", 2000))

    if not zone_id:
        return jsonify({"ok": False, "error": "zone_id required"}), 400

    ok, msg = create_zone(zone_id, cpu_limit, power_total)
    return jsonify({"ok": ok, "message": msg})

@app.post("/api/operations")
def api_submit_operation():
    user = require_role(request, ("admin", "citizen"))
    if not user:
        return jsonify({"ok": False, "error": "Login required"}), 403

    data = request.get_json(force=True)
    zone_id = (data.get("zone_id") or "").strip()
    op_type = (data.get("type") or "Operation").strip()
    arrival = int(data.get("arrival", 0))
    duration = int(data.get("duration", 1))
    power = int(data.get("power", 100))

    ok, msg, op = add_operation(zone_id, user["username"], op_type, arrival, duration, power)
    if not ok:
        return jsonify({"ok": False, "error": msg}), 400
    return jsonify({"ok": True, "message": msg, "operation": op})

# -------- NEW: Citizen "My Requests" --------
@app.get("/api/my-operations")
def api_my_operations():
    user = require_role(request, ("citizen", "admin"))
    if not user:
        return jsonify({"ok": False, "error": "Login required"}), 403

    ops = list_operations(created_by=user["username"])
    return jsonify({"ok": True, "operations": ops})

# -------- NEW: Admin can view all ops / per zone --------
@app.get("/api/operations")
def api_list_operations():
    user = require_role(request, ("admin",))
    if not user:
        return jsonify({"ok": False, "error": "Admin access required"}), 403

    zone_id = (request.args.get("zone_id") or "").strip() or None
    ops = list_operations(zone_id=zone_id)
    return jsonify({"ok": True, "operations": ops})

# -------- NEW: Approve/Reject Operations --------
@app.post("/api/operations/<int:op_id>/approve")
def api_approve_operation(op_id):
    user = require_role(request, ("admin",))
    if not user:
        return jsonify({"ok": False, "error": "Admin access required"}), 403

    data = request.get_json(force=True)
    zone_id = (data.get("zone_id") or "").strip()

    ok, msg = approve_operation(zone_id, op_id)
    if not ok:
        return jsonify({"ok": False, "error": msg}), 400
    return jsonify({"ok": True, "message": msg})

@app.post("/api/operations/<int:op_id>/reject")
def api_reject_operation(op_id):
    user = require_role(request, ("admin",))
    if not user:
        return jsonify({"ok": False, "error": "Admin access required"}), 403

    data = request.get_json(force=True)
    zone_id = (data.get("zone_id") or "").strip()
    reason = (data.get("reason") or "").strip()

    ok, msg = reject_operation(zone_id, op_id, reason)
    if not ok:
        return jsonify({"ok": False, "error": msg}), 400
    return jsonify({"ok": True, "message": msg})

@app.post("/api/control/sequential")
def api_run_sequential():
    user = require_role(request, ("admin",))
    if not user:
        return jsonify({"ok": False, "error": "Admin access required"}), 403

    data = request.get_json(force=True)
    zone_id = (data.get("zone_id") or "").strip()

    z = get_zone(zone_id)
    if not z:
        return jsonify({"ok": False, "error": "Zone not found"}), 404

    reset_zone_runtime(zone_id)

    result = sequential_dispatch(z["operations"], z["power_total"], z["cpu_limit"])
    z["last_run"] = {"mode": "SEQUENTIAL", "result": result}

    return jsonify({"ok": True, "zone_id": zone_id, "result": result})

@app.post("/api/control/fair")
def api_run_fair():
    user = require_role(request, ("admin",))
    if not user:
        return jsonify({"ok": False, "error": "Admin access required"}), 403

    data = request.get_json(force=True)
    zone_id = (data.get("zone_id") or "").strip()
    quantum = int(data.get("quantum", 2))

    z = get_zone(zone_id)
    if not z:
        return jsonify({"ok": False, "error": "Zone not found"}), 404

    reset_zone_runtime(zone_id)

    result = fair_rotation_mode(z["operations"], quantum, z["power_total"], z["cpu_limit"])
    z["last_run"] = {"mode": "FAIR", "quantum": quantum, "result": result}

    return jsonify({"ok": True, "zone_id": zone_id, "quantum": quantum, "result": result})

@app.get("/api/resources/<zone_id>")
def api_resources(zone_id):
    # both roles can see zone status (read-only)
    z = get_zone(zone_id)
    if not z:
        return jsonify({"ok": False, "error": "Zone not found"}), 404

    return jsonify({
        "ok": True,
        "zone": {
            "zone_id": z["zone_id"],
            "cpu_limit": z["cpu_limit"],
            "power_total": z["power_total"],
        },
        "last_run": z.get("last_run")
    })

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)

# storage.py
zones = {}  # zone_id -> zone dict
next_op_id = 1

def create_zone(zone_id, cpu_limit, power_total):
    if zone_id in zones:
        return False, "Zone already exists"

    zones[zone_id] = {
        "zone_id": zone_id,
        "cpu_limit": int(cpu_limit),         # %
        "power_total": int(power_total),     # units
        "power_used": 0,
        "operations": [],                    # list of operations
        "last_run": None                     # {mode, result}
    }
    return True, "Zone created"

def list_zones():
    return list(zones.values())

def get_zone(zone_id):
    return zones.get(zone_id)

def add_operation(zone_id, created_by, op_type, arrival, duration, power):
    global next_op_id
    z = zones.get(zone_id)
    if not z:
        return False, "Zone not found", None

    op = {
        "op_id": next_op_id,
        "created_by": created_by,
        "type": op_type,
        "arrival": int(arrival),
        "duration": int(duration),
        "power": int(power),
        "status": "QUEUED",  # QUEUED / CONGESTED / FINISHED
        "approval_status": "PENDING"  # PENDING / APPROVED / REJECTED
    }
    z["operations"].append(op)
    next_op_id += 1
    return True, "Operation submitted", op

def reset_zone_runtime(zone_id):
    z = zones.get(zone_id)
    if not z:
        return
    z["power_used"] = 0
    for op in z["operations"]:
        op["status"] = "QUEUED"
    z["last_run"] = None

def list_operations(zone_id=None, created_by=None):
    """
    Return operations with optional filtering.
    - zone_id=None -> across all zones
    - created_by filters per user (citizen)
    """
    result = []
    for zid, z in zones.items():
        if zone_id and zid != zone_id:
            continue
        for op in z.get("operations", []):
            if created_by and op.get("created_by") != created_by:
                continue
            # add zone_id into each record for UI convenience
            result.append({**op, "zone_id": zid})
    # stable ordering
    result.sort(key=lambda o: (o.get("arrival", 0), o.get("op_id", 0)))
    return result

def approve_operation(zone_id, op_id):
    """Approve a pending operation"""
    z = zones.get(zone_id)
    if not z:
        return False, "Zone not found"
    
    for op in z["operations"]:
        if op["op_id"] == op_id:
            if op["approval_status"] != "PENDING":
                return False, f"Operation already {op['approval_status']}"
            op["approval_status"] = "APPROVED"
            return True, f"Operation OP-{op_id} approved"
    
    return False, "Operation not found"

def reject_operation(zone_id, op_id, reason=""):
    """Reject a pending operation"""
    z = zones.get(zone_id)
    if not z:
        return False, "Zone not found"
    
    for op in z["operations"]:
        if op["op_id"] == op_id:
            if op["approval_status"] != "PENDING":
                return False, f"Operation already {op['approval_status']}"
            op["approval_status"] = "REJECTED"
            if reason:
                op["rejection_reason"] = reason
            return True, f"Operation OP-{op_id} rejected"
    
    return False, "Operation not found"

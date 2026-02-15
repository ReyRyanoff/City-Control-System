from collections import deque

def _build_resource_timeline(timeline_blocks, cpu_limit):
    # for single operation running at a time
    resource = []
    peak_power = 0
    for b in timeline_blocks:
        resource.append({"time": b["start"], "power_used": b["power"], "cpu_used": cpu_limit})
        resource.append({"time": b["finish"], "power_used": 0, "cpu_used": 0})
        if b["power"] > peak_power:
            peak_power = b["power"]
    resource.sort(key=lambda x: x["time"])
    return resource, peak_power

def sequential_dispatch(ops, power_total, cpu_limit):
    """
    Sequential Dispatch (FCFS with arrival). Congested if power > power_total.
    Only processes APPROVED operations.
    """
    # Filter only approved operations
    approved_ops = [o for o in ops if o.get("approval_status") == "APPROVED"]
    
    ops_sorted = sorted(approved_ops, key=lambda o: (o["arrival"], o["op_id"]))

    time = 0
    finished = []
    congested = []
    timeline = []

    for op in ops_sorted:
        if op["power"] > power_total:
            congested.append({**op, "status": "CONGESTED", "reason": "Not enough Power Units"})
            continue

        if time < op["arrival"]:
            time = op["arrival"]

        start = time
        finish = time + op["duration"]
        wait = start - op["arrival"]
        total_time = finish - op["arrival"]

        finished.append({
            **op,
            "start": start,
            "finish": finish,
            "delay": wait,
            "completion_time": total_time,
            "status": "FINISHED"
        })

        timeline.append({"op_id": op["op_id"], "type": op["type"], "start": start, "finish": finish, "power": op["power"]})
        time = finish

    avg_delay = round(sum(x["delay"] for x in finished)/len(finished), 2) if finished else 0
    avg_completion = round(sum(x["completion_time"] for x in finished)/len(finished), 2) if finished else 0

    resource, peak = _build_resource_timeline(timeline, cpu_limit)

    return {
        "finished": finished,
        "congested": congested,
        "avg_delay": avg_delay,
        "avg_completion": avg_completion,
        "timeline": timeline,
        "resource_timeline": resource,
        "peak_power_used": peak
    }

def fair_rotation_mode(ops, quantum, power_total, cpu_limit):
    """
    Fair Rotation Mode (Round Robin). Congested if power > power_total.
    Only processes APPROVED operations.
    """
    if quantum <= 0:
        quantum = 1

    # Filter only approved operations
    approved_ops = [o for o in ops if o.get("approval_status") == "APPROVED"]
    
    runnable = []
    congested = []
    for op in approved_ops:
        if op["power"] > power_total:
            congested.append({**op, "status": "CONGESTED", "reason": "Not enough Power Units"})
        else:
            runnable.append(op)

    ops_sorted = sorted(runnable, key=lambda o: (o["arrival"], o["op_id"]))
    if not ops_sorted:
        return {
            "finished": [],
            "congested": congested,
            "avg_delay": 0,
            "avg_completion": 0,
            "timeline": [],
            "resource_timeline": [],
            "peak_power_used": 0
        }

    remaining = {o["op_id"]: o["duration"] for o in ops_sorted}
    arrival = {o["op_id"]: o["arrival"] for o in ops_sorted}
    power = {o["op_id"]: o["power"] for o in ops_sorted}
    typ = {o["op_id"]: o["type"] for o in ops_sorted}

    time = ops_sorted[0]["arrival"]
    i = 0
    q = deque()
    finish_time = {}
    first_start = {}  # for delay calculation (first time it runs)
    timeline = []

    while i < len(ops_sorted) and ops_sorted[i]["arrival"] <= time:
        q.append(ops_sorted[i]["op_id"])
        i += 1

    while q or i < len(ops_sorted):
        if not q:
            time = ops_sorted[i]["arrival"]
            while i < len(ops_sorted) and ops_sorted[i]["arrival"] <= time:
                q.append(ops_sorted[i]["op_id"])
                i += 1

        op_id = q.popleft()
        run = min(quantum, remaining[op_id])

        start = time
        if op_id not in first_start:
            first_start[op_id] = start

        end = time + run
        timeline.append({"op_id": op_id, "type": typ[op_id], "start": start, "finish": end, "power": power[op_id]})

        time = end
        remaining[op_id] -= run

        while i < len(ops_sorted) and ops_sorted[i]["arrival"] <= time:
            q.append(ops_sorted[i]["op_id"])
            i += 1

        if remaining[op_id] > 0:
            q.append(op_id)
        else:
            finish_time[op_id] = time

    finished = []
    for op in ops_sorted:
        oid = op["op_id"]
        delay = first_start[oid] - arrival[oid]
        completion_time = finish_time[oid] - arrival[oid]
        finished.append({
            **op,
            "start": -1,
            "finish": finish_time[oid],
            "delay": delay,
            "completion_time": completion_time,
            "status": "FINISHED"
        })

    avg_delay = round(sum(x["delay"] for x in finished)/len(finished), 2) if finished else 0
    avg_completion = round(sum(x["completion_time"] for x in finished)/len(finished), 2) if finished else 0

    resource, peak = _build_resource_timeline(timeline, cpu_limit)

    return {
        "finished": finished,
        "congested": congested,
        "avg_delay": avg_delay,
        "avg_completion": avg_completion,
        "timeline": timeline,
        "resource_timeline": resource,
        "peak_power_used": peak
    }

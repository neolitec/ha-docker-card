// ---------------------------------------------------------------------------
// Maintenant
// ---------------------------------------------------------------------------
// Maintenant (https://github.com/kolapsis/maintenant) has no Home Assistant integration: its REST API is read
// through RESTful sensors that keep the API's JSON in their attributes, e.g.
//
//   rest:
//     - resource: http://<host>:8080/api/v1/containers
//       sensor:
//         - name: Docker containers
//           value_template: "{{ value_json.total }}"
//           json_attributes: [total, groups]
//     - resource: http://<host>:8080/api/v1/updates      # optional: image updates
//       sensor:
//         - name: Docker image updates
//           value_template: "{{ value_json.updates | count }}"
//           json_attributes: [updates]
//     - resource: http://<host>:8080/api/v1/resources/summary      # optional: host CPU and memory
//       sensor:
//         - name: Docker CPU
//           unit_of_measurement: "%"
//           state_class: measurement
//           value_template: "{{ value_json.total_cpu_percent | round(2) }}"
//           json_attributes: [cpu_count, total_mem_percent, total_mem_used, total_mem_limit]
//     - resource: "http://<host>:8080/api/v1/resources/top?metric=cpu&period=1h&limit=20"   # optional, and metric=memory
//       sensor:
//         - name: Docker top CPU
//           value_template: "{{ value_json.consumers | count }}"
//           json_attributes: [metric, consumers]
//
// A sensor whose `groups` attribute holds Maintenant's containers is one environment: each group a stack, each
// container a container. Those have no entity of their own: the cards read them through virtual entity ids
// ("maintenant:<sensor>|<kind>|<key>"), turned into state objects by maintenantState. Maintenant only observes
// (read-only): no start, stop, restart nor update install.
export const MT_PREFIX = "maintenant:";

// Maintenant's containers list (GET /api/v1/containers), recognised by fields only Maintenant gives.
export const isMtContainers = (s) =>
  Array.isArray(s?.attributes?.groups) &&
  s.attributes.groups.some((g) => Array.isArray(g?.containers) && g.containers.some((c) => c && "runtime_type" in c && "orchestration_group" in c));

// Maintenant's image updates (GET /api/v1/updates).
export const isMtUpdates = (s) =>
  Array.isArray(s?.attributes?.updates) && s.attributes.updates.every((u) => u && "container_id" in u && "latest_tag" in u);

// Maintenant's host resources (GET /api/v1/resources/summary): its state is the CPU usage in %.
export const isMtResources = (s) => {
  const a = s?.attributes;
  return !!a && "cpu_count" in a && "total_mem_limit" in a && "total_mem_percent" in a;
};

// Host memory alone (same API, its state the memory usage in %): its own entity, so that its 24 h curve is drawn.
export const isMtMemory = (s) => {
  const a = s?.attributes;
  return !!a && "total_mem_used" in a && "total_mem_limit" in a && !("cpu_count" in a);
};

// Maintenant's top consumers of a metric (GET /api/v1/resources/top): a 1-hour average per container, the 20 highest.
export const isMtTop = (s) =>
  (s?.attributes?.metric === "cpu" || s?.attributes?.metric === "memory") &&
  Array.isArray(s.attributes.consumers) &&
  s.attributes.consumers.every((c) => c && "container_id" in c && "percent" in c);

export const _mtTops = new WeakMap();
export const mtTop = (s) => {
  let m = _mtTops.get(s);
  if (!m) {
    m = new Map(s.attributes.consumers.map((c) => [String(c.container_id), c]));
    _mtTops.set(s, m);
  }
  return m;
};

// Index of a containers sensor's state, built once per state object: containers by id and by Docker id, groups by name.
export const _mtIndexes = new WeakMap();
export const mtIndex = (s) => {
  let idx = _mtIndexes.get(s);
  if (idx) return idx;
  idx = { byId: new Map(), byExt: new Map(), groups: new Map() };
  for (const g of s.attributes.groups || []) {
    const list = (g?.containers || []).filter((c) => c && !c.archived && !c.is_ignored);
    if (!list.length) continue;
    idx.groups.set(String(g.name), list);
    for (const c of list) {
      idx.byId.set(String(c.id), c);
      if (c.external_id) idx.byExt.set(String(c.external_id), c);
    }
  }
  _mtIndexes.set(s, idx);
  return idx;
};

// Updates sensor's pending updates by container Docker id (once per state object).
export const _mtUpdates = new WeakMap();
export const mtUpdates = (s) => {
  let m = _mtUpdates.get(s);
  if (!m) {
    m = new Map((s.attributes.updates || []).filter((u) => u.status !== "dismissed").map((u) => [String(u.container_id), u]));
    _mtUpdates.set(s, m);
  }
  return m;
};

export const mtId = (sensor, kind, key = "") => `${MT_PREFIX}${sensor}|${kind}|${key}`;
export const mtParse = (id) => {
  const [sensor, kind, ...rest] = id.slice(MT_PREFIX.length).split("|");
  return { sensor, kind, key: rest.join("|") };
};

// The real entity behind a virtual id (its more-info dialog), else the id itself.
export const mtSource = (id) => (typeof id === "string" && id.startsWith(MT_PREFIX) ? mtParse(id).sensor : id);

const mtStackState = (list) => {
  const running = list.filter((c) => c.state === "running").length;
  return running === list.length ? "running" : running ? "partial" : "stopped";
};

// State object of a virtual id, from its sensor's current state (undefined when the sensor or the item is gone).
export const maintenantState = (states, id) => {
  const { sensor, kind, key } = mtParse(id);
  const s = states[sensor];
  if (!s) return undefined;
  const make = (state, attributes = {}) => ({ entity_id: id, state: String(state), attributes, last_changed: s.last_changed, last_updated: s.last_updated });
  if (s.state === "unavailable" || s.state === "unknown") return kind === "online" ? make(s.state) : undefined;
  if (kind === "mem") {
    const a = s.attributes;
    const pct = Number(a.total_mem_percent);
    return Number.isFinite(pct)
      ? make(Math.round(pct * 10) / 10, { unit_of_measurement: "%", memory_used_bytes: a.total_mem_used, memory_total_bytes: a.total_mem_limit })
      : undefined;
  }
  if (kind === "top") {
    // CPU in %, memory in bytes (the unit the cards convert from).
    const c = mtTop(s).get(key);
    if (!c) return undefined;
    return s.attributes.metric === "cpu" ? make(c.percent, { unit_of_measurement: "%" }) : make(c.value, { unit_of_measurement: "B" });
  }
  if (kind === "bytes") {
    const v = Number(s.attributes[key === "total" ? "total_mem_limit" : "total_mem_used"]);
    return Number.isFinite(v) ? make(v, { unit_of_measurement: "B" }) : undefined;
  }
  if (kind === "update") {
    const u = mtUpdates(s).get(key);
    return make(u ? "on" : "off", u ? { installed_version: u.current_tag, latest_version: u.latest_tag, update_type: u.update_type } : {});
  }
  const idx = mtIndex(s);
  const all = [...idx.byId.values()];
  switch (kind) {
    case "online":
      return make("on");
    case "total":
      return make(all.length);
    case "running":
      return make(all.filter((c) => c.state === "running").length);
    case "stack": {
      const list = idx.groups.get(key);
      return list ? make(mtStackState(list), { container_count: list.length }) : undefined;
    }
    case "stacks":
      return make(idx.groups.size);
    case "stack_update": {
      // A stack has an update when one of its containers has: key "<updates sensor>|<group>".
      const [upd, ...g] = key.split("|");
      const list = idx.groups.get(g.join("|"));
      const u = states[upd];
      if (!list || !u || !isMtUpdates(u)) return undefined;
      const pending = mtUpdates(u);
      return make(list.some((c) => pending.has(String(c.external_id))) ? "on" : "off");
    }
    case "stack_count": {
      const list = idx.groups.get(key);
      return list ? make(list.length) : undefined;
    }
    case "ct": {
      const c = idx.byId.get(key);
      // since: when the container entered its state, shown "for" how long by the cards.
      return c ? make(c.state, { name: c.name, image: c.image, since: c.last_state_change_at }) : undefined;
    }
    case "health": {
      const c = idx.byId.get(key);
      return c?.health_status ? make(c.health_status) : undefined;
    }
    default:
      return undefined;
  }
};

// Every Maintenant environment of the states: one per containers sensor, with the updates sensor whose containers
// it shares (when there is one).
export const resolveMaintenant = (states) => {
  const ids = Object.keys(states).filter((id) => id.startsWith("sensor."));
  const sensors = ids.filter((id) => isMtContainers(states[id]));
  if (!sensors.length) return [];
  const updSensors = ids.filter((id) => isMtUpdates(states[id]));
  const resSensors = ids.filter((id) => isMtResources(states[id]));
  const topSensors = ids.filter((id) => isMtTop(states[id]));
  const memSensors = ids.filter((id) => isMtMemory(states[id]));
  // Resources carry no container: the only one, else the one whose entity id shares most with the containers sensor's.
  const common = (a, b) => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return i;
  };
  const closest = (list, id) => (list.length < 2 ? list[0] : [...list].sort((a, b) => common(b, id) - common(a, id))[0]);
  const byName = (a, b) => a.name.localeCompare(b.name);
  return sensors
    .map((id) => {
      const s = states[id];
      const idx = mtIndex(s);
      const upd = updSensors.find((u) => [...mtUpdates(states[u]).keys()].some((k) => idx.byExt.has(k))) ?? (updSensors.length === 1 ? updSensors[0] : null);
      const res = closest(resSensors, id);
      const mem = closest(memSensors, id);
      const top = (metric) => topSensors.find((t) => states[t].attributes.metric === metric && [...mtTop(states[t]).keys()].some((k) => idx.byId.has(k)));
      const [cpuTop, memTop] = [top("cpu"), top("memory")];
      const containers = [...idx.byId.values()]
        .map((c) => ({
          id: `${id}#${c.id}`,
          name: c.name,
          entities: {
            state: mtId(id, "ct", c.id),
            health: mtId(id, "health", c.id),
            ...(upd && c.external_id ? { _update: mtId(upd, "update", c.external_id) } : {}),
            ...(cpuTop ? { _cpu: mtId(cpuTop, "top", c.id) } : {}),
            ...(memTop ? { _memory: mtId(memTop, "top", c.id) } : {}),
          },
        }))
        .sort(byName);
      const stacks = [...idx.groups.keys()]
        .map((g) => ({
          id: `${id}#stack:${g}`,
          name: g,
          type: "Stack",
          entities: {
            status: mtId(id, "stack", g),
            containers_in_stack: mtId(id, "stack_count", g),
            ...(upd ? { stack_updates_available: mtId(id, "stack_update", `${upd}|${g}`) } : {}),
          },
        }))
        .sort(byName);
      return {
        id: `maintenant.${id.slice("sensor.".length)}`,
        name: s.attributes.friendly_name || id,
        source: "maintenant",
        entities: {
          online: mtId(id, "online"),
          containers: mtId(id, "total"),
          _running: mtId(id, "running"),
          stacks: mtId(id, "stacks"),
          // The resources sensor itself for the CPU (its history is drawn, its cpu_count gives the cores).
          ...(res ? { cpu_usage: res, memory_usage: mtId(res, "mem") } : {}),
          // A memory sensor of its own, when there is one: the memory gauge's entity, with its 24 h curve.
          ...(mem ? { memory_usage: mem, memory_used: mtId(mem, "bytes", "used"), memory_total: mtId(mem, "bytes", "total") } : {}),
        },
        stacks,
        containers,
        // Changes whenever the sensors do: the card renders again (their virtual states are not in hass.states).
        key: [id, upd, res, mem, cpuTop, memTop].map((x) => (x ? `${x}@${states[x].last_updated ?? states[x].state}` : "")).join("|"),
      };
    })
    .sort(byName);
};

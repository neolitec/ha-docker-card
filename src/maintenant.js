// ---------------------------------------------------------------------------
// Maintenant
// ---------------------------------------------------------------------------
// Maintenant (https://github.com/kolapsis/maintenant) has no Home Assistant integration: its REST API is read
// through RESTful sensors that keep the API's JSON in their attributes (setup and examples: README, "Maintenant").
// Each sensor is recognised by the attributes it carries:
//   containers  GET /api/v1/containers          groups (+ total, stale)             one environment per sensor
//   updates     GET /api/v1/updates             updates (+ last_scan)               optional
//   resources   GET /api/v1/resources/summary   cpu_count, total_mem_percent,       optional, state: CPU %
//                                               total_mem_limit (+ available)
//   memory      same endpoint                   total_mem_used, total_mem_limit     optional, state: memory %
//                                               (no cpu_count)
//   top         GET /api/v1/resources/top       metric (cpu / memory), consumers    optional
// Stacks and containers have no entity of their own: the cards read them through virtual entity ids
// ("maintenant:<sensor>|<kind>|<key>"), turned into state objects by maintenantState. Maintenant only observes
// (read-only): no start, stop, restart nor update install.
export const MT_PREFIX = "maintenant:";

// Maintenant's containers list. A fresh server with no container yet is an empty list with a total of 0.
export const isMtContainers = (s) => {
  const a = s?.attributes;
  if (!a || !Array.isArray(a.groups) || !a.groups.every((g) => g && typeof g === "object" && Array.isArray(g.containers))) return false;
  if (!a.groups.length) return "total" in a && Number(a.total) === 0;
  // runtime_type and external_id are always sent (orchestration_group is left out for a container in no group).
  return a.groups.some((g) => g.containers.some((c) => c && "runtime_type" in c && "external_id" in c));
};

// Maintenant's image updates. An empty list counts only with last_scan beside it: any sensor may carry "updates".
export const isMtUpdates = (s) => {
  const a = s?.attributes;
  if (!a || !Array.isArray(a.updates) || !a.updates.every((u) => u && "container_id" in u && "latest_tag" in u)) return false;
  return a.updates.length > 0 || "last_scan" in a;
};

// Maintenant's host resources: its state is the CPU usage in %.
export const isMtResources = (s) => {
  const a = s?.attributes;
  return !!a && "cpu_count" in a && "total_mem_limit" in a && "total_mem_percent" in a;
};

// Host memory as a sensor of its own (state: memory usage in %), so that its 24 h curve can be drawn.
export const isMtMemory = (s) => {
  const a = s?.attributes;
  return !!a && "total_mem_used" in a && "total_mem_limit" in a && !("cpu_count" in a);
};

// Maintenant's top consumers of a metric: one value per listed container, averaged over the request's period,
// at most the request's limit of containers.
export const isMtTop = (s) =>
  (s?.attributes?.metric === "cpu" || s?.attributes?.metric === "memory") &&
  Array.isArray(s.attributes.consumers) &&
  s.attributes.consumers.every((c) => c && "container_id" in c && "percent" in c);

export const MT_KINDS = { containers: isMtContainers, updates: isMtUpdates, resources: isMtResources, memory: isMtMemory, top: isMtTop };

// Sensors recognised once are remembered: an unavailable RESTful sensor loses its attributes (Home Assistant only
// publishes them while it is available), and its environment must stay, shown unavailable, not vanish.
export const _mtKnown = new Map();
export const mtKindOf = (id, s) => {
  for (const [kind, test] of Object.entries(MT_KINDS)) {
    if (test(s)) {
      _mtKnown.set(id, kind);
      return kind;
    }
  }
  return _mtKnown.get(id) ?? null;
};

// The Maintenant sensors among the states. All the states are checked again only when an entity id appears or
// disappears, or every MT_RESCAN_MS (a sensor whose first fetch failed gets its attributes later, under the same
// id); otherwise only the sensors already found are read again.
export const MT_RESCAN_MS = 30000;
export let _mtScan = null;
export const mtSensors = (states) => {
  const ids = Object.keys(states);
  const now = Date.now();
  const prev = _mtScan;
  const same = prev && now - prev.at < MT_RESCAN_MS && prev.keys.length === ids.length && prev.keys.every((id, i) => id === ids[i]);
  if (!same) {
    const found = ids.filter((id) => id.startsWith("sensor.") && (_mtKnown.has(id) || Object.values(MT_KINDS).some((test) => test(states[id]))));
    _mtScan = { keys: ids, at: now, ids: found };
  }
  const out = { containers: [], updates: [], resources: [], memory: [], top: [] };
  for (const id of _mtScan.ids) {
    const kind = states[id] && mtKindOf(id, states[id]);
    if (kind) out[kind].push(id);
  }
  return out;
};

// Forgets what was recognised (tests).
export const mtReset = () => {
  _mtKnown.clear();
  _mtScan = null;
};

// A group is a stack when it is one (compose, swarm…): Maintenant's "Ungrouped" bucket (source "default") is not.
export const mtIsStack = (g) => !!g.name && g.source !== "default" && g.source !== "none";

// Index of a containers sensor's state, built once per state object (Home Assistant replaces a state, never edits
// it): containers by id and by Docker id, stacks by name. Archived and ignored containers are left out, and the
// stacks they leave empty. `counted`: the containers expected to run (a "completed" one, a clean one-shot exit,
// is not).
export const _mtIndexes = new WeakMap();
export const mtIndex = (s) => {
  let idx = _mtIndexes.get(s);
  if (idx) return idx;
  const a = s.attributes || {};
  idx = { byId: new Map(), byExt: new Map(), stacks: new Map(), counted: [], stale: a.stale === true };
  for (const g of Array.isArray(a.groups) ? a.groups : []) {
    const list = (g?.containers || []).filter((c) => c && !c.archived && !c.is_ignored);
    if (!list.length) continue;
    if (mtIsStack(g)) idx.stacks.set(String(g.name), list);
    for (const c of list) {
      const key = String(c.id ?? c.external_id ?? c.name);
      if (idx.byId.has(key)) continue;
      idx.byId.set(key, c);
      if (c.external_id) idx.byExt.set(String(c.external_id), c);
      if (c.state !== "completed") idx.counted.push(c);
    }
  }
  _mtIndexes.set(s, idx);
  return idx;
};

// Container key of an update: Maintenant's agent and Docker ids (two hosts may share a Docker id). An update the API
// gives without its agent is keyed with an empty one, and found by the container's Docker id alone.
export const mtCtKey = (agent, ext) => `${agent ?? ""}/${ext}`;

// Updates sensor: the pending updates (status "available"; a "pinned" one is kept back on purpose), by container key.
export const _mtUpdates = new WeakMap();
export const mtUpdates = (s) => {
  let m = _mtUpdates.get(s);
  if (!m) {
    m = new Map();
    for (const u of isMtUpdates(s) ? s.attributes.updates : []) {
      if ((u.status ?? "available") !== "available") continue;
      // Without its agent (older API), an update is matched by its Docker id alone.
      m.set(mtCtKey(u.agent_id ?? "", u.container_id), u);
    }
    _mtUpdates.set(s, m);
  }
  return m;
};
export const mtUpdateOf = (m, c) => m.get(mtCtKey(c.agent_id, c.external_id)) ?? m.get(mtCtKey("", c.external_id));
// Before Maintenant's first scan, last_scan is Go's zero date: whether there are updates is unknown.
export const mtScanned = (s) => !/^0001-/.test(String(s.attributes?.last_scan ?? ""));

// Top sensor's values by container id.
export const _mtTops = new WeakMap();
export const mtTop = (s) => {
  let m = _mtTops.get(s);
  if (!m) {
    m = new Map((isMtTop(s) ? s.attributes.consumers : []).map((c) => [String(c.container_id), c]));
    _mtTops.set(s, m);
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

// Stack state from its containers expected to run: all running, some (partial) or none (stopped); a stack whose
// containers all completed is "completed".
export const mtStackState = (list) => {
  const live = list.filter((c) => c.state !== "completed");
  if (!live.length) return "completed";
  const running = live.filter((c) => c.state === "running").length;
  return running === live.length ? "running" : running ? "partial" : "stopped";
};

// Host memory in bytes, used or total; nothing while Maintenant has no sample (available false, a total of 0).
export const mtBytes = (a, key) => {
  if (a.available === false || !(Number(a.total_mem_limit) > 0)) return null;
  const v = Number(a[{ used: "total_mem_used", total: "total_mem_limit" }[key]]);
  return Number.isFinite(v) ? v : null;
};

// State object of a virtual id, from its sensor's current state. Undefined when the sensor or the item is gone, or
// the value unknown; while the sensor is unavailable or unknown, only "online" answers (with that state).
export const maintenantState = (states, id) => {
  const { sensor, kind, key } = mtParse(id);
  const s = states[sensor];
  if (!s) return undefined;
  const make = (state, attributes = {}) => ({ entity_id: id, state: String(state), attributes, last_changed: s.last_changed, last_updated: s.last_updated });
  if (s.state === "unavailable" || s.state === "unknown") return kind === "online" ? make(s.state) : undefined;
  const a = s.attributes || {};
  switch (kind) {
    case "mem": {
      // From the resources sensor.
      const pct = Number(a.total_mem_percent);
      const used = mtBytes(a, "used");
      return used !== null && Number.isFinite(pct)
        ? make(Math.round(pct * 10) / 10, { unit_of_measurement: "%", memory_used_bytes: used, memory_total_bytes: mtBytes(a, "total") })
        : undefined;
    }
    case "bytes": {
      // From the memory sensor: "used" or "total".
      const v = mtBytes(a, key);
      return v === null ? undefined : make(v, { unit_of_measurement: "B" });
    }
    case "top": {
      // CPU in %, memory in bytes (the unit the cards convert from).
      const c = mtTop(s).get(key);
      if (!c) return undefined;
      return a.metric === "cpu" ? make(c.percent, { unit_of_measurement: "%" }) : make(c.value, { unit_of_measurement: "B" });
    }
    case "update": {
      // key: the container key (mtCtKey).
      if (!isMtUpdates(s)) return undefined;
      if (!mtScanned(s)) return make("unknown");
      const [agent, ...ext] = key.split("/");
      const u = mtUpdateOf(mtUpdates(s), { agent_id: agent, external_id: ext.join("/") });
      return make(u ? "on" : "off", u ? { installed_version: u.current_tag, latest_version: u.latest_tag, update_type: u.update_type } : {});
    }
    default:
      break;
  }
  if (!isMtContainers(s)) return kind === "online" ? make("unknown") : undefined;
  const idx = mtIndex(s);
  switch (kind) {
    case "online":
      // stale: Maintenant lost its container runtime and serves the last states it knew.
      return make(idx.stale ? "unknown" : "on");
    case "total":
      return make(idx.counted.length);
    case "running":
      return idx.stale ? undefined : make(idx.counted.filter((c) => c.state === "running").length);
    case "stacks":
      return make(idx.stacks.size);
    case "stack": {
      const list = idx.stacks.get(key);
      if (!list) return undefined;
      return make(idx.stale || list.some((c) => c.stale) ? "unknown" : mtStackState(list), { container_count: list.length });
    }
    case "stack_count": {
      const list = idx.stacks.get(key);
      return list ? make(list.length) : undefined;
    }
    case "stack_update": {
      // A stack has an update when one of its containers has: key "<updates sensor>|<stack>".
      const [upd, ...name] = key.split("|");
      const list = idx.stacks.get(name.join("|"));
      const u = states[upd];
      if (!list || !u || !isMtUpdates(u)) return undefined;
      if (!mtScanned(u)) return make("unknown");
      const pending = mtUpdates(u);
      return make(list.some((c) => mtUpdateOf(pending, c)) ? "on" : "off");
    }
    case "ct": {
      const c = idx.byId.get(key);
      if (!c) return undefined;
      // A stale container's state is only the last one known: unknown, without its date.
      if (idx.stale || c.stale) return make("unknown", { name: c.name, image: c.image });
      // since: when the container entered its state, shown as a relative date ("Running · 3 days ago").
      return make(c.state, { name: c.name, image: c.image, since: c.last_state_change_at });
    }
    case "health": {
      const c = idx.byId.get(key);
      return c?.health_status && !idx.stale && !c.stale ? make(c.health_status) : undefined;
    }
    default:
      return undefined;
  }
};

// Length of the common prefix of two entity ids.
export const mtCommon = (a, b) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
};

// Sensor of a kind for an environment, only when there is no ambiguity:
// - the one sharing containers with it (updates, top), the most when several do, nothing on a tie;
// - otherwise, with a single environment, the only sensor of that kind (resources, memory, or an updates / top sensor
//   that is empty or unavailable for now);
// - otherwise the one whose entity id has, alone, the longest common prefix with the containers sensor's beyond
//   "sensor." (resources, memory).
export const mtPick = (list, envId, single, overlap) => {
  if (overlap) {
    const scored = list.map((id) => [id, overlap(id)]).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
    if (scored.length) return scored.length === 1 || scored[0][1] > scored[1][1] ? scored[0][0] : null;
  }
  if (single && list.length === 1) return list[0];
  if (overlap) return null;
  const scored = list.map((id) => [id, mtCommon(id, envId)]).sort((x, y) => y[1] - x[1]);
  const best = scored[0];
  return best && best[1] > "sensor.".length && (scored.length === 1 || best[1] > scored[1][1]) ? best[0] : null;
};

// Every Maintenant environment of the states: one per containers sensor, with its optional sensors (mtPick).
export const resolveMaintenant = (states) => {
  const k = mtSensors(states);
  if (!k.containers.length) return [];
  const single = k.containers.length === 1;
  const byName = (x, y) => x.name.localeCompare(y.name);
  return k.containers
    .map((id) => {
      const s = states[id];
      const idx = mtIndex(s);
      const shares = (map, has) => (u) => [...map(states[u]).values()].filter(has).length;
      const upd = mtPick(k.updates, id, single, shares(mtUpdates, (u) => idx.byExt.has(String(u.container_id))));
      const top = (metric) =>
        mtPick(
          k.top.filter((t) => !states[t].attributes?.metric || states[t].attributes.metric === metric),
          id,
          single,
          shares(mtTop, (c) => idx.byId.has(String(c.container_id))),
        );
      const [cpuTop, memTop] = [top("cpu"), top("memory")];
      const res = mtPick(k.resources, id, single);
      const mem = mtPick(k.memory, id, single);
      const containers = [...idx.byId.entries()]
        .map(([key, c]) => ({
          id: `${id}#${key}`,
          name: c.name ?? key,
          entities: {
            state: mtId(id, "ct", key),
            health: mtId(id, "health", key),
            ...(upd && c.external_id ? { _update: mtId(upd, "update", mtCtKey(c.agent_id, c.external_id)) } : {}),
            ...(cpuTop ? { _cpu: mtId(cpuTop, "top", key) } : {}),
            ...(memTop ? { _memory: mtId(memTop, "top", key) } : {}),
          },
        }))
        .sort(byName);
      const stacks = [...idx.stacks.keys()]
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
      const resNoSample = res && states[res].attributes?.available === false;
      const memState = mem && states[mem];
      const memNoSample = memState && memState.state !== "unavailable" && memState.state !== "unknown" && !(Number(memState.attributes?.total_mem_limit) > 0);
      return {
        id: `maintenant.${id.slice("sensor.".length)}`,
        name: s.attributes?.friendly_name || id,
        source: "maintenant",
        entities: {
          online: mtId(id, "online"),
          containers: mtId(id, "total"),
          _running: mtId(id, "running"),
          stacks: mtId(id, "stacks"),
          // The resources sensor itself for the CPU (its history is drawn, its cpu_count gives the cores); a virtual
          // id, never answered, while Maintenant has no sample (its 0 % would read as an idle host).
          ...(res ? { cpu_usage: resNoSample ? mtId(res, "nosample") : res, memory_usage: mtId(res, "mem") } : {}),
          // A memory sensor of its own: the memory gauge's entity, with its 24 h curve.
          ...(mem
            ? { memory_usage: memNoSample ? mtId(mem, "nosample") : mem, memory_used: mtId(mem, "bytes", "used"), memory_total: mtId(mem, "bytes", "total") }
            : {}),
        },
        stacks,
        containers,
        // Changes whenever the sensors do: the card renders again (their virtual states are not in hass.states).
        key: [id, upd, res, mem, cpuTop, memTop].map((x) => (x ? `${x}@${states[x].last_updated ?? states[x].state}` : "")).join("|"),
      };
    })
    .sort(byName);
};

// A Maintenant environment asked for by its id whose sensor exists but was never recognised (unavailable since the
// page loaded): shown unavailable rather than "unknown environment".
export const maintenantStub = (states, envId) => {
  const id = `sensor.${String(envId).slice("maintenant.".length)}`;
  const s = states[id];
  if (!s) return null;
  return {
    id: envId,
    name: s.attributes?.friendly_name || id,
    source: "maintenant",
    entities: { online: mtId(id, "online") },
    stacks: [],
    containers: [],
    key: `${id}@${s.last_updated ?? s.state}`,
  };
};

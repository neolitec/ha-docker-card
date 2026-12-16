import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { load } from "./load.mjs";

// Values built in the card's context: compared as JSON (another realm's arrays are not deepEqual).
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

const { DockerCard, DockerMiniCard, resolve, findEnv, listEnvs, sameSig, MT_PREFIX, mtSource, mtReset, relTime } = load("docker-card.js", [
  "DockerCard",
  "DockerMiniCard",
  "resolve",
  "findEnv",
  "listEnvs",
  "sameSig",
  "MT_PREFIX",
  "mtSource",
  "mtReset",
  "relTime",
]);

// Recognised sensors are remembered by the card module: every test starts from scratch.
beforeEach(() => mtReset());

// A container as Maintenant's GET /api/v1/containers lists it: a UUID id, the Docker id in external_id, and
// orchestration_group only when the container is in a group (fields the card does not read left out).
let seq = 0;
const ct = (name, state, group, extra = {}) => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  external_id: `docker-${name}`,
  agent_id: "00000000-0000-0000-0000-000000000000",
  name,
  image: `${name}:latest`,
  state,
  health_status: null,
  ...(group ? { orchestration_group: group } : {}),
  runtime_type: "docker",
  archived: false,
  is_ignored: false,
  last_state_change_at: "2026-01-01T00:00:00Z",
  ...extra,
});
const NGINX = ct("nginx", "running", "web", { health_status: "healthy" });
const PHP = ct("php", "exited", "web");
const POSTGRES = ct("postgres", "running", "db", { health_status: "unhealthy" });
const OLD = ct("old", "exited", "db", { archived: true });
const IGNORED = ct("ignored", "exited", "db", { is_ignored: true });
const SOLO = ct("solo", "running", null);
const groups = () => [
  { name: "web", source: "compose", containers: [NGINX, PHP] },
  { name: "db", source: "compose", containers: [POSTGRES, OLD, IGNORED] },
  { name: "Ungrouped", source: "default", containers: [SOLO] },
];
const sensor = (entity_id, state, attributes, last_updated = "t1") => ({ entity_id, state: String(state), attributes, last_updated });
const containersSensor = (extra = {}, id = "sensor.docker_containers") =>
  sensor(id, 4, { friendly_name: "Docker containers", total: 6, groups: groups(), ...extra });
const updatesSensor = (updates = [{ container_id: "docker-postgres", container_name: "postgres", current_tag: "17", latest_tag: "19", status: "available" }]) =>
  sensor("sensor.docker_updates", updates.length, { updates, last_scan: "2026-01-02T00:00:00Z" }, "u1");
const states = (extra = {}) => ({
  "sensor.docker_containers": containersSensor(),
  "sensor.docker_updates": updatesSensor(),
  ...extra,
});
const hass = (s = states(), more = {}) => ({ states: s, entities: {}, devices: {}, language: "en", callService() {}, ...more });
const card = (h, config = {}, Cls = DockerCard) => {
  const el = new Cls();
  el._config = config;
  el._hass = h;
  return el;
};
const envOf = (h) => resolve(h).envs.find((e) => e.source === "maintenant");
const named = (list) => Object.fromEntries(list.map((x) => [x.name, x.entities]));
// Home Assistant's unavailable RESTful sensor: its JSON attributes are gone.
const unavailable = (id, name) => sensor(id, "unavailable", { friendly_name: name }, "t9");

test("a RESTful sensor holding Maintenant's containers is an environment", () => {
  const env = envOf(hass());
  assert.equal(env.id, "maintenant.docker_containers");
  assert.equal(env.source, "maintenant");
  assert.equal(env.name, "Docker containers");
  // Compose groups are stacks, "Ungrouped" (source default) is not; archived and ignored containers are left out.
  same(env.stacks.map((s) => s.name), ["db", "web"]);
  same(env.containers.map((c) => c.name), ["nginx", "php", "postgres", "solo"]);
  assert.ok(env.entities.containers.startsWith(MT_PREFIX));
});

test("a container in no group (no orchestration_group) and an empty server are still recognised", () => {
  const solo = sensor("sensor.solo", 1, { total: 1, groups: [{ name: "Ungrouped", source: "default", containers: [ct("a", "running", null)] }] });
  const empty = sensor("sensor.empty", 0, { total: 0, groups: [] });
  const envs = resolve(hass({ "sensor.solo": solo, "sensor.empty": empty })).envs;
  same(envs.map((e) => e.id).sort(), ["maintenant.empty", "maintenant.solo"]);
});

test("virtual entities read the sensor: counts, states, health, stacks and updates", () => {
  const h = hass();
  const el = card(h);
  const env = envOf(h);
  assert.equal(el._s(env.entities.online).state, "on");
  assert.equal(el._s(env.entities.containers).state, "4");
  assert.equal(el._s(env.entities._running).state, "3");
  assert.equal(el._s(env.entities.stacks).state, "2");
  const c = named(env.containers);
  assert.equal(el._s(c.php.state).state, "exited");
  assert.equal(el._s(c.nginx.state).attributes.image, "nginx:latest");
  assert.equal(el._health(c.postgres), "unhealthy");
  assert.equal(el._health(c.php), undefined);
  assert.equal(el._s(c.postgres._update).state, "on");
  assert.equal(el._s(c.postgres._update).attributes.latest_version, "19");
  assert.equal(el._s(c.nginx._update).state, "off");
  const st = named(env.stacks);
  assert.equal(el._s(st.web.status).state, "partial");
  assert.equal(el._s(st.db.status).state, "running");
  assert.equal(el._s(st.web.containers_in_stack).state, "2");
  assert.equal(el._s(st.db.stack_updates_available).state, "on");
  assert.equal(el._s(st.web.stack_updates_available).state, "off");
});

test("full card: stats, read-only rows, stack update badge", () => {
  const h = hass();
  const el = card(h, { show_containers: true, expand_stacks: true, expand_containers: true });
  const env = envOf(h);
  const cs = el._containerStats(env);
  same([cs.total, cs.running, cs.unhealthy, cs.updates], [4, 3, 1, 1]);
  assert.equal(el._hostState(env).state, "unhealthy");
  assert.equal(el._stackProblem(env.stacks.find((s) => s.name === "db")), true);
  const html = el._render();
  assert.match(html, /postgres/);
  assert.match(html, /Maintenant/);
  assert.match(html, /badge-update/);
  assert.doesNotMatch(html, /data-action="(restart|toggle|install)"/);
});

test("mini card renders a Maintenant environment", () => {
  const html = card(hass(), {}, DockerMiniCard)._render();
  assert.match(html, /3\/4/);
  assert.doesNotMatch(html, /data-action="(restart|toggle|install)"/);
});

test("an unavailable containers sensor keeps its environment, shown unavailable", () => {
  resolve(hass()); // seen once, available
  const h = hass(states({ "sensor.docker_containers": unavailable("sensor.docker_containers", "Docker containers") }));
  const el = card(h, { environment: "maintenant.docker_containers", show_containers: true });
  const { env, error } = findEnv(h, el._config);
  assert.equal(error, undefined);
  assert.equal(el._s(env.entities.online).state, "unavailable");
  assert.equal(el._s(env.entities.containers), undefined);
  assert.equal(el._hostState(env).state, "unknown");
  assert.doesNotMatch(el._render(), /No Docker environment/);
});

test("a sensor unavailable since the page loaded: the configured environment is shown unavailable", () => {
  const h = hass({ "sensor.docker_containers": unavailable("sensor.docker_containers", "Docker containers") });
  const { env, error } = findEnv(h, { environment: "maintenant.docker_containers" });
  assert.equal(error, undefined);
  assert.equal(env.name, "Docker containers");
  assert.equal(card(h)._s(env.entities.online).state, "unavailable");
  // Not configured and nothing else: the usual message.
  assert.equal(findEnv(h, {}).error, "no_env");
});

test("stale data (runtime lost): unknown, not shown as live", () => {
  const h = hass(states({ "sensor.docker_containers": containersSensor({ stale: true }) }));
  const el = card(h);
  const env = envOf(h);
  assert.equal(el._s(env.entities.online).state, "unknown");
  assert.equal(el._s(env.entities._running), undefined);
  const nginx = el._s(named(env.containers).nginx.state);
  assert.equal(nginx.state, "unknown");
  assert.equal(nginx.attributes.since, undefined);
});

test("a completed container (clean exit) is no problem and is not counted as stopped", () => {
  const g = groups();
  g[0].containers.push(ct("migrate", "completed", "web"));
  const h = hass(states({ "sensor.docker_containers": containersSensor({ groups: g }) }));
  const el = card(h);
  const env = envOf(h);
  assert.equal(el._s(env.entities.containers).state, "4");
  assert.equal(el._containerProblem(env.containers.find((c) => c.name === "migrate")), false);
  const allDone = sensor("sensor.jobs", 0, { total: 1, groups: [{ name: "jobs", source: "compose", containers: [ct("once", "completed", "jobs")] }] });
  const h2 = hass({ "sensor.jobs": allDone });
  assert.equal(card(h2)._s(envOf(h2).stacks[0].entities.status).state, "completed");
});

test("updates: pinned ones are not pending; before the first scan, unknown", () => {
  const pinned = [{ container_id: "docker-postgres", current_tag: "17", latest_tag: "19", status: "pinned" }];
  const h = hass(states({ "sensor.docker_updates": updatesSensor(pinned) }));
  assert.equal(card(h)._s(named(envOf(h).containers).postgres._update).state, "off");
  const notYet = sensor("sensor.docker_updates", 0, { updates: [], last_scan: "0001-01-01T00:00:00Z" });
  const h2 = hass(states({ "sensor.docker_updates": notYet }));
  assert.equal(card(h2)._s(named(envOf(h2).containers).postgres._update).state, "unknown");
});

test("updates are matched by agent and Docker id", () => {
  const other = [{ agent_id: "remote", container_id: "docker-postgres", current_tag: "1", latest_tag: "2", status: "available" }];
  const h = hass(states({ "sensor.docker_updates": updatesSensor(other) }));
  // Same Docker id on another agent: not this container's update.
  assert.equal(card(h)._s(named(envOf(h).containers).postgres._update).state, "off");
});

test("an unrelated sensor with an empty updates attribute is not taken for Maintenant's", () => {
  const h = hass(states({ "sensor.something": sensor("sensor.something", 0, { updates: [] }) }));
  assert.match(named(envOf(h).containers).postgres._update, /sensor\.docker_updates/);
});

// GET /api/v1/resources/summary and GET /api/v1/resources/top, as RESTful sensors.
const resources = (extra = {}, prefix = "docker") => ({
  [`sensor.${prefix}_cpu`]: sensor(
    `sensor.${prefix}_cpu`,
    12.5,
    {
      unit_of_measurement: "%",
      cpu_count: 8,
      total_cpu_percent: 12.5,
      total_mem_percent: 25,
      total_mem_used: 4 * 1073741824,
      total_mem_limit: 16 * 1073741824,
      available: true,
      ...extra,
    },
    "r1",
  ),
  [`sensor.${prefix}_top_cpu`]: sensor(
    `sensor.${prefix}_top_cpu`,
    2,
    {
      metric: "cpu",
      consumers: [
        { container_id: NGINX.id, value: 3.5, percent: 3.5 },
        { container_id: POSTGRES.id, value: 1, percent: 1 },
      ],
    },
    "c1",
  ),
  [`sensor.${prefix}_top_memory`]: sensor(`sensor.${prefix}_top_memory`, 1, { metric: "memory", consumers: [{ container_id: POSTGRES.id, value: 536870912, percent: 3.1 }] }, "m1"),
});

test("resources and top sensors give the host CPU, cores and memory, and each container's usage", () => {
  const h = hass(states(resources()));
  const el = card(h);
  const env = envOf(h);
  assert.equal(env.entities.cpu_usage, "sensor.docker_cpu");
  const host = el._host(env);
  same([host.cpu, host.cores, host.mem, host.used, host.total], [12.5, 8, 25, 4 * 1073741824, 16 * 1073741824]);
  const c = named(env.containers);
  same(el._ctUsage(c.postgres), { cpu: 1, mem: 536870912 });
  // Outside the top list: unknown, not 0.
  same(el._ctUsage(c.php), { cpu: null, mem: null });
});

test("no sample yet (available false): CPU and memory unknown, not 0", () => {
  const h = hass(states(resources({ available: false, total_cpu_percent: 0, total_mem_percent: 0, total_mem_used: 0, total_mem_limit: 0 })));
  const host = card(h)._host(envOf(h));
  same([host.cpu, host.mem], [null, null]);
});

test("a memory sensor of its own is the memory gauge, with its history; only real ids are queried", () => {
  const mem = { "sensor.docker_memory": sensor("sensor.docker_memory", 30, { unit_of_measurement: "%", total_mem_used: 3 * 1073741824, total_mem_limit: 10 * 1073741824 }) };
  const calls = [];
  const callWS = (msg) => {
    calls.push(msg);
    return Promise.resolve({});
  };
  const h = hass(states({ ...resources(), ...mem }), { callWS });
  const el = card(h, { show_containers: true, expand_containers: true });
  const env = envOf(h);
  assert.equal(env.entities.memory_usage, "sensor.docker_memory");
  const host = el._host(env);
  same([host.mem, host.used, host.total], [30, 3 * 1073741824, 10 * 1073741824]);
  el._usageHist(env);
  same(calls[0].statistic_ids, ["sensor.docker_cpu", "sensor.docker_memory"]);
});

test("several instances: each gets its own sensors, nothing when it is ambiguous", () => {
  const nas = containersSensor({ friendly_name: "NAS" }, "sensor.nas_containers");
  const piGroups = [{ name: "app", source: "compose", containers: [ct("pi-app", "running", "app")] }];
  const pi = sensor("sensor.pi_containers", 1, { friendly_name: "Pi", total: 1, groups: piGroups });
  const piTop = sensor("sensor.pi_top_cpu", 1, { metric: "cpu", consumers: [{ container_id: piGroups[0].containers[0].id, percent: 50, value: 50 }] });
  const h = hass({ "sensor.nas_containers": nas, "sensor.pi_containers": pi, ...resources({}, "nas"), "sensor.pi_top_cpu": piTop, "sensor.docker_updates": updatesSensor() });
  const byId = Object.fromEntries(resolve(h).envs.map((e) => [e.id, e]));
  const [envNas, envPi] = [byId["maintenant.nas_containers"], byId["maintenant.pi_containers"]];
  // Resources by entity id prefix: the NAS's; none for the Pi (no unique match).
  assert.equal(envNas.entities.cpu_usage, "sensor.nas_cpu");
  assert.equal(envPi.entities.cpu_usage, undefined);
  // Top and updates by the containers they list.
  assert.match(named(envNas.containers).postgres._cpu, /sensor\.nas_top_cpu/);
  assert.match(named(envPi.containers)["pi-app"]._cpu, /sensor\.pi_top_cpu/);
  assert.match(named(envNas.containers).postgres._update, /sensor\.docker_updates/);
  assert.equal(named(envPi.containers)["pi-app"]._update, undefined);
  // One resources sensor for two instances, its id close to neither: shared by neither.
  const h2 = hass({ "sensor.nas_containers": nas, "sensor.pi_containers": pi, "sensor.host_cpu": resources()["sensor.docker_cpu"] });
  assert.ok(resolve(h2).envs.every((e) => e.entities.cpu_usage === undefined));
});

test("coexists with another source: the existing one stays the default", () => {
  const md = {
    "sensor.docker_version": sensor("sensor.docker_version", "27.5.1", { Online_CPUs: 8, Memory_limit: 1 }),
    "sensor.docker_containers_total": sensor("sensor.docker_containers_total", 1, { icon: "mdi:docker" }),
    "sensor.docker_containers_running": sensor("sensor.docker_containers_running", 1, { icon: "mdi:docker" }),
    "sensor.docker_web_state": sensor("sensor.docker_web_state", "running", { friendly_name: "web State" }),
  };
  const h = hass({ ...md, "sensor.maint_containers": containersSensor({}, "sensor.maint_containers") });
  assert.equal(findEnv(h, {}).env.source, "monitor_docker");
  assert.ok(listEnvs(h).map((e) => e.label).includes("Docker containers (Maintenant)"));
});

test("the render signature follows every sensor the virtual entities read", () => {
  const h1 = hass(states(resources()));
  const sig1 = card(h1)._signature();
  // Same registries, new but unchanged states object: same signature.
  assert.ok(sameSig(sig1, card({ ...h1, states: { ...h1.states } })._signature()));
  for (const id of ["sensor.docker_containers", "sensor.docker_updates", "sensor.docker_top_cpu"]) {
    const changed = { ...h1.states, [id]: { ...h1.states[id], last_updated: "later" } };
    assert.ok(!sameSig(sig1, card({ ...h1, states: changed })._signature()), id);
  }
});

test("a click on a Maintenant item opens its sensor", () => {
  const h = hass();
  const el = card(h);
  const events = [];
  el.dispatchEvent = (ev) => events.push(ev);
  const entity = named(envOf(h).containers).nginx.state;
  el._onClick({ composedPath: () => [{ dataset: { entity } }], stopPropagation() {} });
  assert.equal(events.length, 1);
  assert.equal(mtSource(entity), "sensor.docker_containers");
});

test("a relative date renders the row again a minute later", () => {
  const el = card(hass(), { show_containers: true, expand_containers: true });
  // The render as already drawn: _update skips the DOM patch (no document here) and arms the minute timer.
  el._html = el._render();
  assert.match(el._html, /Stopped · [^<·]+ · php:latest/);
  el._update();
  assert.ok(el._tick);
  el.disconnectedCallback();
  assert.equal(el._tick, null);
  // Nothing relative on screen (containers folded): no timer.
  const folded = card(hass());
  folded._html = folded._render();
  folded._update();
  assert.equal(folded._tick ?? null, null);
});

test("relTime: largest rounded unit, no future, zero or invalid dates", () => {
  const now = Date.parse("2026-06-01T00:00:00Z");
  const ago = (s) => new Date(now - s * 1000).toISOString();
  const cases = [
    [ago(3 * 86400), "en", "3 days ago"],
    [ago(3 * 86400), "fr", "il y a 3 jours"],
    [ago(3599), "en", "1 hour ago"],
    [ago(86399), "en", "yesterday"],
    [ago(45), "en", "1 minute ago"],
    [ago(5), "en", "5 seconds ago"],
    [new Date(now + 30000).toISOString(), "en", "now"],
    [new Date(now + 300000).toISOString(), "en", null],
    ["0001-01-01T00:00:00Z", "en", null],
    ["not a date", "en", null],
    [12345, "en", null],
    [null, "en", null],
  ];
  for (const [iso, locale, want] of cases) assert.equal(relTime(iso, locale, now), want, String(iso));
  // An unknown locale falls back to English rather than breaking the render.
  assert.equal(relTime(ago(120), "xx-invalid-!!", now), "2 minutes ago");
});

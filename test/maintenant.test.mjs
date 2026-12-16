import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

// Values built in the card's context: compared as JSON (another realm's arrays are not deepEqual).
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

const { DockerCard, resolve, MT_PREFIX, mtSource, relTime } = load("docker-card.js", ["DockerCard", "resolve", "MT_PREFIX", "mtSource", "relTime"]);

// A container as Maintenant's GET /api/v1/containers lists it (fields the card does not read left out).
const ct = (id, name, state, group, extra = {}) => ({
  id,
  external_id: `ext-${id}`,
  name,
  image: `${name}:latest`,
  state,
  health_status: null,
  orchestration_group: group,
  runtime_type: "docker",
  archived: false,
  is_ignored: false,
  last_state_change_at: "2026-01-01T00:00:00Z",
  ...extra,
});
const containersSensor = (state = "4", last_updated = "t1") => ({
  entity_id: "sensor.docker_containers",
  state,
  last_updated,
  attributes: {
    friendly_name: "Docker containers",
    total: 4,
    groups: [
      { name: "web", source: "compose", containers: [ct("a", "nginx", "running", "web", { health_status: "healthy" }), ct("b", "php", "exited", "web")] },
      { name: "db", source: "compose", containers: [ct("c", "postgres", "running", "db", { health_status: "unhealthy" })] },
      { name: "Ungrouped", source: "none", containers: [ct("d", "old", "exited", "", { archived: true })] },
    ],
  },
});
const updatesSensor = () => ({
  entity_id: "sensor.docker_updates",
  state: "1",
  last_updated: "u1",
  attributes: { updates: [{ container_id: "ext-c", container_name: "postgres", current_tag: "17", latest_tag: "19", status: "active", update_type: "major" }] },
});
const states = (extra = {}) => ({
  "sensor.docker_containers": containersSensor(),
  "sensor.docker_updates": updatesSensor(),
  "sensor.unrelated": { entity_id: "sensor.unrelated", state: "1", attributes: { groups: ["a"] } },
  ...extra,
});
const hass = (s = states()) => ({ states: s, entities: {}, devices: {}, language: "en", callService() {} });
const card = (h, config = {}) => {
  const el = new DockerCard();
  el._config = config;
  el._hass = h;
  return el;
};

test("a RESTful sensor holding Maintenant's containers is an environment", () => {
  const { envs } = resolve(hass());
  assert.equal(envs.length, 1);
  const env = envs[0];
  assert.equal(env.id, "maintenant.docker_containers");
  assert.equal(env.source, "maintenant");
  assert.equal(env.name, "Docker containers");
  // Groups are stacks; archived containers and the groups they leave empty are not listed.
  same(env.stacks.map((s) => s.name), ["db", "web"]);
  same(env.containers.map((c) => c.name), ["nginx", "php", "postgres"]);
  assert.ok(env.entities.containers.startsWith(MT_PREFIX));
});

test("virtual entities read the sensor: counts, states, health, stacks and updates", () => {
  const h = hass();
  const el = card(h);
  const env = resolve(h).envs[0];
  assert.equal(el._s(env.entities.online).state, "on");
  assert.equal(el._s(env.entities.containers).state, "3");
  assert.equal(el._s(env.entities._running).state, "2");
  const byName = Object.fromEntries(env.containers.map((c) => [c.name, c.entities]));
  assert.equal(el._s(byName.php.state).state, "exited");
  assert.equal(el._s(byName.nginx.state).attributes.image, "nginx:latest");
  assert.equal(el._health(byName.postgres), "unhealthy");
  assert.equal(el._health(byName.php), undefined);
  assert.equal(el._s(byName.postgres._update).state, "on");
  assert.equal(el._s(byName.postgres._update).attributes.latest_version, "19");
  assert.equal(el._s(byName.nginx._update).state, "off");
  const stacks = Object.fromEntries(env.stacks.map((s) => [s.name, s.entities]));
  assert.equal(el._s(stacks.web.status).state, "partial");
  assert.equal(el._s(stacks.db.status).state, "running");
  assert.equal(el._s(stacks.web.containers_in_stack).state, "2");
});

test("stats, header and lists render without controls (Maintenant is read-only)", () => {
  const h = hass();
  const el = card(h, { show_containers: true, expand_stacks: true, expand_containers: true });
  const env = resolve(h).envs[0];
  const cs = el._containerStats(env);
  assert.equal(cs.total, 3);
  assert.equal(cs.running, 2);
  assert.equal(cs.unhealthy, 1);
  assert.equal(cs.updates, 1);
  assert.equal(el._hostState(env).state, "unhealthy");
  const html = el._render();
  assert.match(html, /postgres/);
  assert.match(html, /Maintenant/);
  assert.doesNotMatch(html, /data-action="(restart|toggle|install)"/);
});

test("an unavailable sensor leaves the environment offline-unknown, not crashing", () => {
  const h = hass(states({ "sensor.docker_containers": { ...containersSensor("unavailable"), attributes: containersSensor().attributes } }));
  const el = card(h);
  const env = resolve(h).envs[0];
  assert.equal(el._s(env.entities.online).state, "unavailable");
  assert.equal(el._s(env.entities.containers), undefined);
  assert.equal(el._hostState(env).state, "unknown");
  assert.doesNotThrow(() => el._render());
});

test("the render signature follows the sensors", () => {
  const h1 = hass();
  const sig1 = card(h1)._signature();
  const h2 = hass(states({ "sensor.docker_containers": containersSensor("4", "t2") }));
  const sig2 = card(h2)._signature();
  assert.notEqual(JSON.stringify(sig1.slice(5)), JSON.stringify(sig2.slice(5)));
});

test("a click on a Maintenant item opens its sensor", () => {
  assert.equal(mtSource(`${MT_PREFIX}sensor.docker_containers|ct|a`), "sensor.docker_containers");
  assert.equal(mtSource("sensor.other"), "sensor.other");
});

// GET /api/v1/resources/summary and GET /api/v1/resources/top, as RESTful sensors.
const resources = () => ({
  "sensor.docker_cpu": {
    entity_id: "sensor.docker_cpu",
    state: "12.5",
    last_updated: "r1",
    attributes: { unit_of_measurement: "%", cpu_count: 8, total_cpu_percent: 12.5, total_mem_percent: 25, total_mem_used: 4 * 1073741824, total_mem_limit: 16 * 1073741824 },
  },
  "sensor.docker_top_cpu": {
    entity_id: "sensor.docker_top_cpu",
    state: "2",
    last_updated: "c1",
    attributes: { metric: "cpu", period: "1h", consumers: [{ container_id: "a", container_name: "nginx", value: 3.5, percent: 3.5, rank: 1 }, { container_id: "c", container_name: "postgres", value: 1, percent: 1, rank: 2 }] },
  },
  "sensor.docker_top_memory": {
    entity_id: "sensor.docker_top_memory",
    state: "1",
    last_updated: "m1",
    attributes: { metric: "memory", period: "1h", consumers: [{ container_id: "c", container_name: "postgres", value: 536870912, percent: 3.1, rank: 1 }] },
  },
});

test("resources and top sensors give the host CPU, cores and memory, and each container's usage", () => {
  const h = hass(states(resources()));
  const el = card(h);
  const env = resolve(h).envs[0];
  assert.equal(env.entities.cpu_usage, "sensor.docker_cpu");
  const host = el._host(env);
  assert.equal(host.cpu, 12.5);
  assert.equal(host.cores, 8);
  assert.equal(host.mem, 25);
  assert.equal(host.used, 4 * 1073741824);
  assert.equal(host.total, 16 * 1073741824);
  const byName = Object.fromEntries(env.containers.map((c) => [c.name, c.entities]));
  same(el._ctUsage(byName.postgres), { cpu: 1, mem: 536870912 });
  // Outside the top 20: unknown, not 0.
  same(el._ctUsage(byName.php), { cpu: null, mem: null });
});

test("the 24 h history asks only for real entities", () => {
  const calls = [];
  const callWS = (msg) => {
    calls.push(msg);
    return Promise.resolve({});
  };
  const h = { ...hass(states(resources())), callWS };
  const el = card(h, { show_containers: true, expand_containers: true });
  el._usageHist(resolve(h).envs[0]);
  assert.equal(calls.length, 1);
  same(calls[0].statistic_ids, ["sensor.docker_cpu"]);
});

test("without resources sensors the gauges stay empty, as before", () => {
  const h = hass();
  const env = resolve(h).envs[0];
  assert.equal(env.entities.cpu_usage, undefined);
  assert.equal(card(h)._host(env).cpu, null);
});

test("stacks count tile and a stack's update badge", () => {
  const h = hass();
  const el = card(h, { expand_stacks: true });
  const env = resolve(h).envs[0];
  assert.equal(el._s(env.entities.stacks).state, "2");
  const stacks = Object.fromEntries(env.stacks.map((s) => [s.name, s.entities]));
  // postgres (db) has an update, nothing in web.
  assert.equal(el._s(stacks.db.stack_updates_available).state, "on");
  assert.equal(el._s(stacks.web.stack_updates_available).state, "off");
  assert.equal(el._stackProblem(env.stacks.find((s) => s.name === "db")), true);
  assert.match(el._render(), /badge-update/);
});

test("a memory sensor of its own is the memory gauge, with its history", () => {
  const mem = {
    "sensor.docker_memory": {
      entity_id: "sensor.docker_memory",
      state: "30",
      last_updated: "m1",
      attributes: { unit_of_measurement: "%", total_mem_used: 3 * 1073741824, total_mem_limit: 10 * 1073741824 },
    },
  };
  const calls = [];
  const callWS = (msg) => {
    calls.push(msg);
    return Promise.resolve({});
  };
  const h = { ...hass(states({ ...resources(), ...mem })), callWS };
  const el = card(h);
  const env = resolve(h).envs[0];
  assert.equal(env.entities.memory_usage, "sensor.docker_memory");
  const host = el._host(env);
  assert.equal(host.mem, 30);
  assert.equal(host.used, 3 * 1073741824);
  assert.equal(host.total, 10 * 1073741824);
  el._usageHist(env);
  same(calls[0].statistic_ids, ["sensor.docker_cpu", "sensor.docker_memory"]);
});

test("a container's state shows since when, in the card's language", () => {
  const now = Date.parse("2026-01-04T00:00:00Z");
  assert.equal(relTime("2026-01-01T00:00:00Z", "en", now), "3 days ago");
  assert.equal(relTime("2026-01-01T00:00:00Z", "fr", now), "il y a 3 jours");
  assert.equal(relTime("2026-01-03T22:00:00Z", "en", now), "2 hours ago");
  assert.equal(relTime("not a date", "en", now), null);
  const h = hass();
  const html = card(h, { show_containers: true, expand_containers: true })._render();
  assert.match(html, /Stopped · [^<]*ago/);
});

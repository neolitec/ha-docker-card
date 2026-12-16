import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

// Values built in the card's context: compared as JSON (another realm's arrays are not deepEqual).
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

const { DockerCard, resolve, MT_PREFIX, mtSource } = load("docker-card.js", ["DockerCard", "resolve", "MT_PREFIX", "mtSource"]);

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

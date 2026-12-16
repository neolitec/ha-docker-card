// Test loader: evaluates the card source (a plain script, as shipped in dist/) in an isolated context
// with minimal browser stubs, and returns the requested top-level bindings. The bundle is unchanged.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { sources } from "./source.mjs";

export const load = (file, names) => {
  const src = (sources[file] ?? readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"));
  class HTMLElement {
    attachShadow() {
      this.shadowRoot = { addEventListener() {}, innerHTML: "" };
      return this.shadowRoot;
    }
    dispatchEvent() {}
    setAttribute(name, value) {
      (this.attributes ??= {})[name] = String(value);
    }
  }
  const registry = new Map();
  const context = {
    HTMLElement,
    customElements: { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) },
    window: { addEventListener() {}, removeEventListener() {} },
    document: { addEventListener() {}, removeEventListener() {} },
    console: { info() {}, error() {}, log() {} },
    CustomEvent: class {},
    Intl,
    Date,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(context);
  return vm.runInContext(`${src}\n;({ ${names.join(", ")} })`, context);
};

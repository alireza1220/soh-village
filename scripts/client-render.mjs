// Run a client component's own hooks and effects with mock data, without mounting its children.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import * as React from "react";
import ts from "typescript";
import "./register-tsx.mjs";

let current;
const hooks = {
  ...React,
  useState: value => current.state(value),
  useId: () => "test",
  useRef: value => current.state(() => ({ current: value }))[0],
  useMemo: fn => fn(),
  useCallback: fn => fn,
  useDeferredValue: value => value,
  useSyncExternalStore: (_, get) => get(),
  useEffect: (run, deps) => current.effect(run, deps),
};

export function loadClient(fileName, mocks = {}) {
  const file = new URL("../src/" + fileName, import.meta.url);
  const require = createRequire(file);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const modules = { ...mocks, react: { ...hooks, ...mocks.react } };
  const exports = {};
  compileFunction(outputText, ["exports", "require"])(exports, name =>
    modules[name] ?? (name.endsWith(".css") ? {} : require(name)));
  return exports;
}

export function renderClient(render) {
  const state = [], effects = [];
  let index, pending;
  const instance = {
    state(initial) {
      const i = index++;
      if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
      return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
    },
    effect(run, deps) {
      const i = index++;
      const old = effects[i];
      if (old?.deps && deps?.every((v, j) => Object.is(v, old.deps[j]))) return;
      pending.push(() => {
        old?.cleanup?.();
        effects[i] = { deps, cleanup: run() };
      });
    },
  };
  const draw = () => {
    index = 0;
    pending = [];
    current = instance;
    const tree = render();
    current = undefined;
    pending.forEach(run => run());
    return tree;
  };
  draw.unmount = () => effects.forEach(effect => effect.cleanup?.());
  return draw;
}

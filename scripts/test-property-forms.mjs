// node scripts/test-property-forms.mjs · Exercise the actual form handlers without a browser or server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import * as jsx from "react/jsx-runtime";
import ts from "typescript";

// Transpile just the components under test. Inject a local API and a minimal render loop.
const modules = { "react/jsx-runtime": jsx };
function load(name) {
  const fileName = `../src/${name}`;
  const source = readFileSync(new URL(fileName, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  compileFunction(outputText, ["exports", "require", "FormData"])(exports, name => modules[name] ?? {}, Map);
  return exports;
}
modules["@/lib/api-errors"] = load("lib/api-errors.ts");
const model = modules["@/lib/my-property"] = load("lib/my-property.ts");
modules["./property-username"] = load("components/property/property-username.tsx");
const calls = [];
modules["./property-api"] = { propertyCall: async (_, body) => {
  calls.push(body);
  if (body.action === "unshare") return { ok: false, status: 404, data: { error: "not_found" } };
  return { ok: false, data: { error: "conflict" } };
} };
modules["./property-map"] = { PropertyMap: "map" };
function renderForm(name, component, props) {
  let cursor;
  const state = [];
  const effects = [];
  modules.react = {
    useId: () => "test",
    useRef: initial => state[cursor++] ??= { current: initial },
    useCallback(fn, deps) {
      const index = cursor++;
      const old = state[index];
      if (!old || deps.some((dep, i) => !Object.is(dep, old.deps[i]))) state[index] = { fn, deps };
      return state[index].fn;
    },
    useEffect(run, deps) {
      const index = cursor++;
      const old = effects[index];
      if (old && deps.every((dep, i) => Object.is(dep, old.deps[i]))) return;
      old?.cleanup?.();
      effects[index] = { deps, cleanup: run() };
    },
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
      return [state[index], next => { state[index] = typeof next === "function" ? next(state[index]) : next; }];
    },
  };
  modules.react.useLayoutEffect = modules.react.useEffect;
  const render = load(`components/property/${name}.tsx`)[component];
  const draw = () => { cursor = 0; return render(props); };
  draw.unmount = () => effects.forEach(effect => effect.cleanup?.());
  return draw;
}
function find(node, type, name) {
  if (Array.isArray(node)) return node.map(child => find(child, type, name)).find(Boolean);
  if (!node?.props) return;
  const match = typeof type === "function" ? type(node) : node.type === type || node.type?.name === type;
  if (match && (!name || node.props.name === name)) return node.props;
  return find(node.props.children, type, name);
}
const submit = (tree, fields = {}) => find(tree, "form").onSubmit({ preventDefault() {}, currentTarget: Object.entries(fields) });

for (const lang of ["fa", "en"]) {
  const fields = { title: "باغ", specification: "۳۰۰ متر", details: "متن\nText" };
  const item = { ...fields, id: "garden", revision: 2, sharedWith: [], lat: 33.44, lon: 51.45 };
  const props = { userId: "me", lang, item, username: "mine" };
  const edit = renderForm("property-forms", "PropertyEditor", props);
  for (const name of Object.keys(fields)) {
    const control = find(edit(), name === "title" ? "input" : "textarea", name);
    assert.equal(control.maxLength, undefined);
    assert.equal(control.dir, "auto");
    let error;
    const input = value => control.onInput({ currentTarget: { value, setCustomValidity: msg => { error = msg; } } });
    const max = model.PROPERTY_LIMITS[name];
    input("آ".repeat(max + 1));
    assert.ok(error, "long paste blocks saving");
    input("آ".repeat(max));
    assert.equal(error, "", "editing down to the limit unblocks saving");
  }
  find(edit(), "map").onChange(33.42, 51.44);
  props.item = { ...item, revision: 3 };
  const saving = submit(edit(), fields);
  assert.equal(find(edit(), "input").readOnly, true);
  assert.equal(find(edit(), "map").disabled, true);
  await saving;
  assert.deepEqual(calls.pop(), { action: "update", id: item.id, revision: 2, fields: { ...fields, lat: 33.42, lon: 51.44 } });
  assert.equal(find(edit(), "input").readOnly, false);
  assert.equal(find(edit(), "map").lat, 33.42, "conflict preserves the draft pin");

  const share = renderForm("property-forms", "Sharing", props);
  const claim = renderForm("property-username", "ChooseUsername", props);
  for (const form of [share, claim]) {
    const control = find(form(), "input");
    assert.equal(control.maxLength, undefined, "never silently trim a username to a different account");
    assert.equal(control.dir, "ltr");
    assert.equal(control.autoCorrect, "off");
    for (const [handler, field] of [["onPaste", "clipboardData"], ["onDrop", "dataTransfer"]]) {
      let blocked = false, message;
      const currentTarget = { setCustomValidity: value => { message = value; }, reportValidity() {} };
      const insert = text => control[handler]({ [field]: { getData: () => text }, currentTarget, preventDefault() { blocked = true; } });
      insert("@reza_soh\n");
      assert.equal(blocked, false);
      insert("reza\r\nsoh");
      assert.ok(blocked && message, "never combine names from separate lines");
      control.onInput({ currentTarget });
      assert.equal(message, "");
    }
  }
  for (const username of ["@" + "A".repeat(25), "@" + "A".repeat(24)]) {
    find(share(), "input").onChange({ target: { value: username } });
    await submit(share());
    await submit(claim(), { username });
    if (username.length === 26) assert.equal(calls.length, 0);
    else assert.deepEqual(calls.splice(0).map(call => call.username), ["a".repeat(24), "a".repeat(24)]);
  }

  let refreshed = false;
  props.item = { ...item, sharedWith: Array.from({ length: model.PROPERTY_LIMITS.shares }, (_, i) => "reader" + i) };
  props.refresh = async () => { refreshed = true; };
  await find(share(), "button").onClick();
  assert.equal(calls.pop().action, "unshare");
  assert.ok(refreshed, "refresh a full recipient list when the selected recipient already left");
  props.item = item;
  const hasNotice = () => !!find(share(), el => el.props.role === "status");
  assert.ok(hasNotice());
  find(share(), "input").onChange({ target: { value: "nextname" } });
  assert.equal(hasNotice(), false, "a new recipient must not inherit an old confirmation");

  let requests = 0;
  const api = modules["./property-api"];
  modules["./property-api"] = { propertyCall: async () => ({ ok: false, status: 0, data: { error: "network" } }) };
  const uncertain = renderForm("property-forms", "Sharing", props);
  refreshed = false;
  find(uncertain(), "input").onChange({ target: { value: "reader" } });
  await submit(uncertain());
  assert.ok(refreshed, "check actual access after an interrupted grant response");
  assert.ok(find(uncertain(), el => el.props.role === "alert"));
  modules["./property-api"] = { propertyCall: async () => requests++ === 0
    ? { ok: false, data: { error: "network" } }
    : { ok: true, data: { username: "reader" } } };
  const profile = renderForm("property-username", "ProfileUsername", props);
  profile();
  await Promise.resolve();
  find(profile(), "button").onClick();
  const afterRetry = profile();
  await Promise.resolve();
  assert.equal(find(afterRetry, "button"), undefined);
  assert.equal(find(profile(), "Username").username, "reader", "retry the independent username lookup");
  profile.unmount();
  modules["./property-api"] = api;

  // The ad profile can fail independently of the username and private records.
  modules["next/navigation"] = { useRouter() {} };
  modules["@/lib/supabase"] = { publicSupabase: () => ({}) };
  modules["@/components/use-session"] = { useSession: () => ({ session: { user: { id: "me" } }, ready: true }) };
  modules["@/lib/use-profile"] = { useProfile: () => ({ status: "error" }), useNextParam: () => null };
  modules["@/components/property/property-username"] = modules["./property-username"];
  const profilePage = renderForm("../profile-client", "ProfileClient", { lang })();
  assert.equal(find(profilePage.type(profilePage.props), "ProfileUsername").userId, "me");

  const uploads = [], busy = [];
  const { PhotoError } = modules["@/lib/image-resize"] = load("lib/image-resize.ts");
  const paused = Promise.withResolvers();
  let signal;
  modules["./private-photo"] = {
    async uploadPhoto(_, id, file, stop) {
      assert.equal(id, item.id);
      uploads.push(file);
      signal = stop;
      if (file === "corrupt") throw new PhotoError("unreadable");
      if (file === "denied") throw new Error("unauthorized");
      if (file === "pending") await paused.promise;
    },
    photoError: err => err.message,
  };
  const refreshing = Promise.withResolvers();
  let refreshCount = 0;
  const photos = renderForm("property-photos", "PropertyPhotos", {
    ...props, property: { ...item, images: [] }, editable: true,
    onBusyChange: state => busy.push(state),
    onChange: () => { refreshCount++; return refreshing.promise; },
  });
  const upload = (...files) => find(photos(), "input").onChange({ target: { files } });
  const batch = upload("corrupt", "good", "denied", "skip");
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(uploads, ["corrupt", "good", "denied"]);
  assert.deepEqual(busy, [true]);
  assert.equal(refreshCount, 1);
  assert.equal(find(photos(), "input").disabled, true, "do not start another batch with a stale photo count");
  refreshing.resolve();
  await batch;
  assert.deepEqual(busy, [true, false]);
  assert.match(find(photos(), "p").children, /unreadable.*unauthorized/);
  assert.equal(find(photos(), "input").disabled, false);
  const abandoned = upload("pending", "skip");
  photos.unmount();
  paused.resolve();
  await abandoned;
  assert.ok(signal.aborted);
  assert.equal(uploads.at(-1), "pending");
  assert.equal(refreshCount, 1);
  assert.deepEqual(busy, [true, false, true, false]);

  modules["@/components/admin/confirm-dialog"] = { ConfirmDialog: "dialog" };
  const removal = renderForm("property-photos", "PropertyPhotos", {
    ...props, property: { ...item, images: ["gone.jpg"] }, editable: true,
    onBusyChange: state => busy.push(state),
    onChange: () => { refreshCount++; },
  });
  find(removal(), node => node.type === "button" && node.props["aria-label"]).onClick();
  await find(removal(), "dialog").onConfirm();
  assert.deepEqual(calls.pop(), { action: "remove_image", id: item.id, name: "gone.jpg" });
  assert.equal(refreshCount, 2, "refresh a stale revision after removal conflicts");
  assert.equal(find(removal(), "dialog").open, false);
  assert.equal(find(removal(), "p").role, "alert");
  assert.deepEqual(busy.slice(-2), [true, false]);
  removal.unmount();

  class TileLayer {
    on(events) { this.events = events; }
    off(events) { if (this.events === events) this.events = undefined; }
  }
  const tiles = new TileLayer();
  const ctx = { lf: { TileLayer }, map: { eachLayer: fn => fn(tiles), off() {} } };
  modules["@/lib/map-places"] = { placeById: () => item };
  modules["@/components/soh-map/text"] = { T: { label: {}, streets: {}, satellite: {} } };
  modules["@/components/soh-map/use-leaflet"] = { useLeaflet: () => ({ ctx }) };
  modules["@/components/soh-map/use-layers"] = { useBaseLayer() {}, pin: () => ({ addTo: () => null }) };
  const map = renderForm("property-map", "PropertyMap", { ...item, lang });
  const pin = () => {
    const child = map().props.children.find(node => node?.type?.name === "PinMap");
    return child.type(child.props);
  };
  pin();
  tiles.events.tileerror();
  tiles.events.load();
  assert.ok(find(pin(), node => node.props.role === "alert"), "failed tile requests must not leave a blank, unexplained map");
  tiles.events.loading();
  tiles.events.load();
  assert.equal(find(pin(), node => node.props.role === "alert"), undefined);
  map.unmount();
  assert.equal(tiles.events, undefined);
}
console.log("Property drafts, exact usernames, profile retries, photo batches and map errors passed.");

// Hold each response so we can inspect the UI before a fresh grant check completes.
for (const lang of ["fa", "en"]) {
  const requests = [];
  modules["./property-api"] = { propertyCall(_, body) {
    const request = Promise.withResolvers();
    requests.push({ body, ...request });
    return request.promise;
  } };
  async function respond(body, result) {
    const request = requests.shift();
    assert.deepEqual(request?.body, body);
    request.resolve(result);
    await request.promise;
  }
  let start;
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout(fn) { start = fn; }, clearTimeout() {}, setInterval() {}, clearInterval() {},
  });
  globalThis.requestAnimationFrame = () => {};
  globalThis.document = Object.assign(new EventTarget(), { hidden: true });
  Object.defineProperty(document, "visibilityState", { get: () => document.hidden ? "hidden" : "visible" });
  function setHidden(hidden) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  }
  modules["@/components/use-session"] = { useSession: () => ({ session: { user: { id: "me" } } }) };
  modules["./property-photos"] = { PropertyPhotos: "photos" };
  const page = renderForm("my-property-client", "MyPropertyClient", { lang });
  function draw() {
    const properties = page().props.children;
    return properties.type(properties.props);
  }
  const status = tree => find(tree, el => el.props.role === "status")?.children;
  function checkLoading() {
    const tree = draw();
    assert.equal(status(tree), lang === "fa" ? "در حال بارگذاری…" : "Loading…");
    assert.equal(find(tree, "Rows"), undefined);
    assert.equal(find(tree, "photos"), undefined);
  }
  const list = { action: "list" }, detail = { action: "shared", id: "garden" };
  const inbox = shared => ({ ok: true, data: { mine: [], shared, username: "reza_soh" } });
  const item = { id: "garden", title: "باغ", owner: "owner", images: ["one.jpg"] };
  const record = { ok: true, data: { property: item } };
  draw();
  start();
  await respond(list, inbox([{ id: "old" }]));
  document.hidden = false; // Already visible by the time the effect subscribes. No event or focus.
  checkLoading();
  await respond(list, inbox([item]));
  assert.deepEqual(find(draw(), "Rows").items, [item]);
  setHidden(true);
  checkLoading();
  setHidden(false);
  checkLoading();
  await respond(list, inbox([item]));

  find(draw(), "Rows").select(item.id);
  document.hidden = true; // A detail response can also arrive before the visibility handler runs.
  await respond(detail, record);
  document.hidden = false;
  checkLoading();
  await respond(detail, record);
  assert.equal(find(draw(), "photos").property, item);
  setHidden(true);
  checkLoading();
  setHidden(false);
  checkLoading();
  await respond(detail, { ok: false, status: 404, data: { error: "not_found" } });
  assert.equal(status(draw()), model.propertyError("not_found", lang));
  find(draw(), "button").onClick();
  await respond(list, inbox([]));
  assert.ok(find(draw(), el => el.props.children === (lang === "fa"
    ? "هنوز کسی ملکی با شما به اشتراک نگذاشته است." : "No properties have been shared with you yet.")));
  assert.equal(requests.length, 0);
  page.unmount();
}
console.log("Shared property loading, visibility recovery and revocation passed.");

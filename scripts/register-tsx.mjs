// Let the Node HTML tests load the same TSX modules and path aliases as the app.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(name, ctx, next) {
    if (name.endsWith(".css")) return next("data:text/javascript,", ctx);
    // Node exposes next/image's CommonJS namespace instead of its default component.
    if (name === "next/image") return next(`data:text/javascript,import image from "${import.meta.resolve("next/image.js")}";export default image.default`, ctx);
    if (ctx.parentURL?.startsWith(src.href) && name.startsWith("next/")) return next(name + ".js", ctx);
    if (name.startsWith("@/") || (ctx.parentURL?.startsWith(src.href) && name.startsWith("."))) {
      const path = name.startsWith("@/") ? new URL(name.slice(2), src) : new URL(name, ctx.parentURL);
      return next(fileURLToPath(path) + (existsSync(new URL(path.href + ".ts")) ? ".ts" : ".tsx"), ctx);
    }
    return next(name, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith(".tsx")) return next(url, ctx);
    const compilerOptions = { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 };
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

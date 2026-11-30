import { readFileSync, writeFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));

for (const field of ["dependencies", "devDependencies"]) {
  for (const name of Object.keys(pkg[field] ?? {})) {
    const installed = lock.packages?.[`node_modules/${name}`]?.version;
    if (installed) pkg[field][name] = installed;
  }
}
writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
console.log("Đã khóa phiên bản trong package.json");
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { isAbsolute, relative, resolve } from "node:path"
const root = resolve(import.meta.dirname, "..")
const json = async <T>(path: string) => JSON.parse(await readFile(resolve(root, path), "utf8")) as T
type Dependencies = Record<string, unknown>
type PackageManifest = {
  overrides?: unknown
  dependencies?: Dependencies
  devDependencies?: Dependencies
  optionalDependencies?: Dependencies
}
type RegistrySource = { items: Array<{ name: string; files: Array<{ path: string; target: string }> }> }
type RegistryManifest = { items: Array<{ name: string; sha256: string }> }
type RegistryBlock = { files: Array<{ target: string; content: string }> }
for (const path of ["package.json", "template/package.json"]) {
  const pkg = await json<PackageManifest>(path)
  assert(!pkg.overrides, `${path}: overrides are local-only`)
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"] as const) {
    for (const [name, range] of Object.entries(pkg[section] ?? {})) {
      assert(name !== "@nyssance/codex-acp-v2", `${path}: consume the adapter through @alwith/module-chat`)
      assert(!/^(file:|link:|workspace:|github:|git\+|\/)/.test(String(range)), `${name}: registry dependency required`)
    }
  }
}
const source = await json<RegistrySource>("registry.json")
const manifest = await json<RegistryManifest>("registry/built/manifest.json")
assert.deepEqual(manifest.items.map((i) => i.name).sort(), source.items.map((i) => i.name).sort())
const targets = new Set<string>()
for (const item of manifest.items) {
  assert(/^[a-z-]+$/.test(item.name))
  const raw = await readFile(resolve(root, `registry/built/${item.name}.json`))
  assert.equal(createHash("sha256").update(raw).digest("hex"), item.sha256)
  const block = JSON.parse(raw.toString()) as RegistryBlock
  const definition = source.items.find((i) => i.name === item.name)
  assert.equal(block.files.length, definition!.files.length)
  for (const file of block.files) {
    const target = relative(resolve(root, "template"), resolve(root, "template", file.target))
    assert(target && !target.startsWith("..") && !isAbsolute(target), `unsafe target ${file.target}`)
    assert(!targets.has(target), `duplicate target ${target}`)
    targets.add(target)
    const original = definition!.files.find((f) => f.target === file.target)
    assert(original, `unexpected target ${target}`)
    assert.equal(file.content, await readFile(resolve(root, original.path), "utf8"), `stale block ${item.name}`)
  }
}
async function scan(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", ".ruff_cache", ".pytest_cache"].includes(entry.name)) continue
    const path = resolve(dir, entry.name)
    assert(!entry.isSymbolicLink(), `unexpected symlink ${path}`)
    if (entry.isDirectory()) await scan(path)
    else {
      const text = await readFile(path, "utf8")
      assert(!/\/(?:Users|private\/tmp)\//.test(text), `local path in ${relative(root, path)}`)
      assert(!/-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/.test(text), `private key in ${relative(root, path)}`)
    }
  }
}
await scan(root)
console.log(`Source checks passed: ${manifest.items.length} registry blocks, ${targets.size} page files.`)

import { createHash } from "node:crypto"
import { readFile, writeFile } from "node:fs/promises"
const child = Bun.spawn(["bunx", "--bun", "shadcn@^4.23", "build", "--output", "registry/built"], {
  stdout: "inherit",
  stderr: "inherit"
})
if ((await child.exited) !== 0) throw new Error("Registry build failed")
// Hash the snapshot in the repo's canonical format so a later `bun fmt` leaves it byte-identical.
const fmt = Bun.spawn(["bun", "fmt", "registry/built"], { stdout: "inherit", stderr: "inherit" })
if ((await fmt.exited) !== 0) throw new Error("Registry format failed")
const source = JSON.parse(await readFile("registry.json", "utf8")) as { items: Array<{ name: string }> }
const items = await Promise.all(
  source.items.map(async (item) => ({
    name: item.name,
    sha256: createHash("sha256")
      .update(await readFile(`registry/built/${item.name}.json`))
      .digest("hex")
  }))
)
await writeFile("registry/built/manifest.json", JSON.stringify({ items }, null, 2) + "\n")

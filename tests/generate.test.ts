import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { configureProject, safePath } from "../src/config"
import { generateProject, generateProjectWithResult } from "../src/generate"
const roots: string[] = []
const options = {
  name: "my-buddy",
  productName: "My Buddy",
  identifier: "com.example.buddy"
}
async function destination() {
  const root = await mkdtemp(join(tmpdir(), "create-alwith-test-"))
  roots.push(root)
  return join(root, "app")
}
type Dependencies = Record<string, string>
type PackageManifest = {
  name: string
  overrides: unknown
  dependencies: Dependencies
  devDependencies: Dependencies
  optionalDependencies: Dependencies
}
type TauriConfig = {
  productName: string
  identifier: string
  mainBinaryName: string
  app: { windows: Array<{ transparent: boolean }> }
  plugins: { updater: unknown }
  bundle: { resources: Record<string, string>; createUpdaterArtifacts: unknown }
}
type Capabilities = { permissions: unknown[] }
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
test("expands a complete chat preset offline and derives all brand configuration", async () => {
  const directory = await destination()
  await generateProject({ ...options, directory })
  const manifest = JSON.parse(await readFile(join(directory, "package.json"), "utf8")) as PackageManifest
  expect(manifest.name).toBe("my-buddy")
  expect(await readFile(join(directory, "bunfig.toml"), "utf8")).toContain('linker = "hoisted"')
  expect(await readFile(join(directory, ".gitignore"), "utf8")).toContain("src-tauri/binaries")
  expect(await Bun.file(join(directory, "bunfig.toml.in")).exists()).toBe(false)
  expect(await Bun.file(join(directory, ".gitignore.in")).exists()).toBe(false)
  const generator = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string
  }
  const components = JSON.parse(await readFile(join(directory, "components.json"), "utf8")) as {
    registries: Record<string, string>
  }
  const provenance = JSON.parse(await readFile(join(directory, ".alwith/template.json"), "utf8")) as { shadcn: string }
  expect(components.registries["@alwith"]).toBe(
    `https://cdn.jsdelivr.net/npm/create-alwith@${generator.version}/registry/built/{name}.json`
  )
  expect(provenance.shadcn).toBe(manifest.devDependencies.shadcn)
  expect(manifest.dependencies["@agentclientprotocol/sdk"]).toBeUndefined()
  expect(manifest.overrides).toBeUndefined()
  expect(manifest.dependencies["@alwith/module-desktop-shell"]).toStartWith("^")
  const conf = JSON.parse(await readFile(join(directory, "src-tauri/tauri.conf.json"), "utf8")) as TauriConfig
  expect(conf.productName).toBe("My Buddy")
  expect(conf.identifier).toBe("com.example.buddy")
  expect(conf.app.windows[0].transparent).toBe(true)
  expect(await readFile(join(directory, "src/App.tsx"), "utf8")).toContain('client.prepareDraft("main",')
  expect(await readFile(join(directory, "src/auth/auth-gate.tsx"), "utf8")).toContain("PlatformLogin")
  expect(await readFile(join(directory, "src/auth/vibemon.ts"), "utf8")).toContain("configureVibemonApplication")
  expect(await readFile(join(directory, "src/vibemon.tsx"), "utf8")).toContain("VibemonWindow")
  expect(await readFile(join(directory, "src/vibemon-bubble.tsx"), "utf8")).toContain("VibemonQuickReply")
  expect(await readFile(join(directory, "src-tauri/src/lib.rs"), "utf8")).toContain("VibemonOwner::new(vibemon_owner)")
  const capabilities = JSON.parse(
    await readFile(join(directory, "src-tauri/capabilities/default.json"), "utf8")
  ) as Capabilities
  expect(capabilities.permissions).toContain("alwith-auth:vibemon")
  const cargo = await readFile(join(directory, "src-tauri/Cargo.toml"), "utf8")
  for (const plugin of ["alwith-auth", "alwith-chat", "alwith-store", "alwith-extension", "alwith-fs"])
    expect(cargo).toMatch(new RegExp(`^${plugin} = "\\d+\\.\\d+"$`, "m"))
  // Created without auto update: the shell is built without its updater.
  expect(cargo).toMatch(/^alwith-desktop-shell = \{ version = "\d+\.\d+", default-features = false \}$/m)
  expect(cargo).not.toContain("node_modules")
  expect(cargo).toContain('tauri-runtime-wry = "3.0.0-alpha.7"')
  expect(cargo).not.toContain("tauri-runtime-cef")
  expect(await readFile(join(directory, "scripts/stage.ts"), "utf8")).toContain(
    'for (const module of ["extension", "fs", "auth"])'
  )
  expect(await readFile(join(directory, "src-tauri/src/main.rs"), "utf8")).toContain("alwith_app::run")
  // A generated application signs in against the production account service in development too.
  expect(await readFile(join(directory, "src/auth/store.ts"), "utf8")).toContain(
    'API_BASE_URL = "https://api.alwith.ai/service"'
  )
  for (const file of ["src/auth/store.ts", "src/auth/vibemon.ts", "src-tauri/capabilities/default.json"]) {
    expect(await readFile(join(directory, file), "utf8")).not.toContain("-dev.alwith.ai")
  }
  expect(await readFile(join(directory, "AGENTS.md"), "utf8")).toContain("startTestRuntime")
})
test("configuration changes update generated names without rewriting an edited page", async () => {
  const directory = await destination()
  await generateProject({ ...options, directory })
  const file = join(directory, "alwith.app.json")
  const config = JSON.parse(await readFile(file, "utf8")) as { productName: string }
  config.productName = "Changed & Co"
  await writeFile(file, JSON.stringify(config))
  await writeFile(join(directory, "src/App.tsx"), "// user-owned page\n")
  await configureProject(directory, { icons: false })
  expect(await readFile(join(directory, "src/App.tsx"), "utf8")).toBe("// user-owned page\n")
  expect(await readFile(join(directory, "index.html"), "utf8")).toContain("Changed &amp; Co")
  expect(await readFile(join(directory, "src-tauri/Cargo.toml"), "utf8")).toContain('[[bin]]\nname = "my-buddy"')
  const tauri = JSON.parse(await readFile(join(directory, "src-tauri/tauri.conf.json"), "utf8")) as TauriConfig
  expect(tauri.productName).toBe("Changed & Co")
  expect(tauri.mainBinaryName).toBe("my-buddy")
})
test("refuses an existing output directory without touching its files", async () => {
  const directory = await destination()
  await mkdir(directory)
  await writeFile(join(directory, "mine"), "keep")
  await expect(generateProject({ ...options, directory })).rejects.toThrow()
  expect(await readFile(join(directory, "mine"), "utf8")).toBe("keep")
})
test("requires an explicit valid identifier and confines snapshot paths", async () => {
  await expect(
    generateProject({
      ...options,
      directory: await destination(),
      identifier: ""
    })
  ).rejects.toThrow("identifier")
  expect(() => safePath("/project", "../outside")).toThrow("escapes")
  expect(() => safePath("/project", "/absolute")).toThrow("relative")
})

test("cancellation removes only the newly created output and permits retry", async () => {
  const directory = await destination()
  const controller = new AbortController()
  await expect(
    generateProject({
      ...options,
      directory,
      signal: controller.signal,
      onProgress(phase) {
        if (phase === "registry") controller.abort()
      }
    })
  ).rejects.toMatchObject({ code: "CANCELLED" })
  await generateProject({ ...options, directory })
  expect((JSON.parse(await readFile(join(directory, "alwith.app.json"), "utf8")) as { name: string }).name).toBe(
    options.name
  )
})

test("CLI returns structured progress and result, then safely refuses the same directory", async () => {
  const directory = await destination()
  const args = [
    process.execPath,
    "src/cli.ts",
    directory,
    "--name",
    options.name,
    "--product-name",
    options.productName,
    "--identifier",
    options.identifier,
    "--preset",
    "chat",
    "--auth",
    "alwith",
    "--yes",
    "--json"
  ]
  async function run() {
    const child = Bun.spawn(args, {
      cwd: new URL("..", import.meta.url).pathname,
      stdout: "pipe",
      stderr: "pipe"
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited
    ])
    return {
      events: stdout
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { type: string; phase: string }),
      stderr,
      exitCode
    }
  }
  const first = await run()
  expect(first.exitCode).toBe(0)
  expect(first.stderr).toBe("")
  expect(first.events.filter((e) => e.type === "progress").map((e) => e.phase)).toEqual([
    "validate",
    "template",
    "registry",
    "configure",
    "complete"
  ])
  expect(first.events.at(-1)).toMatchObject({
    type: "result",
    ok: true,
    directory
  })
  const second = await run()
  expect(second.exitCode).toBe(1)
  expect(second.events.at(-1)).toMatchObject({
    type: "result",
    ok: false,
    error: { code: "DIRECTORY_EXISTS" }
  })
})

test("the same input produces the same ownership and recovery baseline", async () => {
  const a = await destination(),
    b = await destination()
  await generateProject({ ...options, directory: a })
  await generateProject({ ...options, directory: b })
  const first = await readFile(join(a, ".alwith/template.json"), "utf8")
  expect(first).toBe(await readFile(join(b, ".alwith/template.json"), "utf8"))
  const baseline = JSON.parse(first) as { files: Array<{ path: string; sha256: string }> }
  expect(baseline.files.find((f) => f.path === "src/App.tsx")).toMatchObject({
    owner: "user",
    source: "registry/chat"
  })
  expect(baseline.files.find((f) => f.path === "src-tauri/tauri.conf.json")).toMatchObject({
    owner: "generator",
    source: "alwith.app.json"
  })
  expect(baseline.files.every((f) => /^[a-f0-9]{64}$/.test(f.sha256))).toBe(true)
})

test("bare chat removes account code, native plugins, permissions and direct dependencies", async () => {
  const directory = await destination()
  await generateProject({ ...options, directory, auth: "none" })
  const pkg = JSON.parse(await readFile(join(directory, "package.json"), "utf8")) as PackageManifest
  for (const name of ["@alwith/module-auth", "@alwith/native-auth", "@tauri-apps/plugin-os"])
    expect(pkg.dependencies[name]).toBeUndefined()
  for (const path of [
    "src/auth/store.ts",
    "src/auth/vibemon.ts",
    "src/vibemon.tsx",
    "src/vibemon-bubble.tsx",
    "vibemon.html",
    "vibemon-bubble.html"
  ]) {
    expect(await Bun.file(join(directory, path)).exists()).toBe(false)
  }
  for (const path of ["src/App.tsx", "src/i18n.ts", "src/index.css", "vite.config.ts"]) {
    expect(await readFile(join(directory, path), "utf8")).not.toMatch(
      /module-auth|VibemonCenter|VibemonLounge|vibemon|auth\/vibemon/
    )
  }
  for (const path of [
    "src/main.tsx",
    "src/settings/page.tsx",
    "src/layout/navigation.tsx",
    "src-tauri/src/lib.rs",
    "scripts/stage.ts"
  ]) {
    expect(await readFile(join(directory, path), "utf8")).not.toMatch(
      /AuthGate|logoutPlatform|usePlatformAuth|alwith_auth|VibemonOwner|"auth"\]/
    )
  }
  const config = JSON.parse(await readFile(join(directory, "alwith.app.json"), "utf8")) as { modules: string[] }
  expect(config.modules).toEqual(["chat", "store"])
  expect(await readFile(join(directory, "bun.lock"), "utf8")).not.toMatch(/module-auth|native-auth/)
  expect(await readFile(join(directory, "src-tauri/Cargo.lock"), "utf8")).not.toMatch(/alwith-auth|alwith-auth-client/)
  expect(await readFile(join(directory, "src-tauri/Cargo.toml"), "utf8")).not.toContain("alwith-auth")
  expect(await readFile(join(directory, "src-tauri/src/lib.rs"), "utf8")).toContain(".plugin(alwith_store::init());")
  expect(await readFile(join(directory, "scripts/stage.ts"), "utf8")).toContain(
    'for (const module of ["extension", "fs"])'
  )
  const capabilities = JSON.parse(
    await readFile(join(directory, "src-tauri/capabilities/default.json"), "utf8")
  ) as Capabilities
  expect(
    capabilities.permissions.filter(
      (permission: unknown) => typeof permission === "string" && permission.startsWith("alwith-auth:")
    )
  ).toEqual([])
  // The HTTP plugin stays for the plugin catalog, whose permission the stage script writes; the ALwith API scope leaves with the account.
  expect(pkg.dependencies["@tauri-apps/plugin-http"]).toBeDefined()
  expect(capabilities.permissions.filter((value: unknown) => typeof value !== "string")).toEqual([])
  expect(await readFile(join(directory, "scripts/stage.ts"), "utf8")).toContain("stagePluginCatalogCapability(")
  const tauri = JSON.parse(await readFile(join(directory, "src-tauri/tauri.conf.json"), "utf8")) as TauriConfig
  // The extension host ships in resources/native for every app.
  expect(tauri.bundle.resources["resources/native"]).toBe("native")
})

test("account-free generation retains the build entry for the native guide window", async () => {
  const directory = await destination()
  await generateProject({ ...options, directory, auth: "none" })
  const vite = await readFile(join(directory, "vite.config.ts"), "utf8")
  expect(vite).toContain('guide: "guide.html"')
  expect(vite).not.toContain('vibemon: "vibemon.html"')
})
test("rejects invalid account modes before creating output", async () => {
  const directory = await destination()
  await expect(generateProject({ ...options, directory, auth: "unknown" as never })).rejects.toMatchObject({
    code: "INVALID_INPUT"
  })
  expect(await Bun.file(join(directory, "package.json")).exists()).toBe(false)
})

test("updates write a key pair outside the project and configure the GitHub release endpoint", async () => {
  const directory = await destination()
  const keyDirectory = join(await destination(), "keys")
  const result = await generateProjectWithResult({
    ...options,
    directory,
    updates: { github: "example/my-buddy", keyPassword: "pw", keyDirectory }
  })
  expect(result.updates).toEqual({ github: "example/my-buddy", privateKey: join(keyDirectory, "my-buddy.key") })
  const config = JSON.parse(await readFile(join(directory, "alwith.app.json"), "utf8")) as {
    updates: { github: string; pubkey: string }
  }
  expect(config.updates.github).toBe("example/my-buddy")
  expect(config.updates.pubkey).toBe(await readFile(join(keyDirectory, "my-buddy.key.pub"), "utf8"))
  expect(Buffer.from(config.updates.pubkey, "base64").toString()).toStartWith(
    "untrusted comment: minisign public key: "
  )
  const privateKey = await readFile(join(keyDirectory, "my-buddy.key"), "utf8")
  expect(privateKey).toMatch(/^[A-Za-z0-9+/]+=*$/)
  const tree = await Bun.$`grep -rl ${privateKey} ${directory}`.nothrow().text()
  expect(tree).toBe("")
  const tauri = JSON.parse(await readFile(join(directory, "src-tauri/tauri.conf.json"), "utf8")) as TauriConfig
  expect(tauri.plugins.updater).toEqual({
    pubkey: config.updates.pubkey,
    endpoints: ["https://github.com/example/my-buddy/releases/latest/download/latest.json"],
    requireSignedVersion: true,
    // desktop-shell installs Windows updates without the installer wizard.
    windows: { installMode: "passive" }
  })
  expect(tauri.bundle.createUpdaterArtifacts).toBeUndefined()
  expect(await readFile(join(directory, ".github/workflows/release.yml"), "utf8")).toContain(
    '--config \'{"bundle":{"createUpdaterArtifacts":true}}\''
  )
  expect(await readFile(join(directory, "src-tauri/src/lib.rs"), "utf8")).toContain(
    "tauri_plugin_updater::Builder::new().build()"
  )
  expect(await readFile(join(directory, ".github/workflows/release.yml"), "utf8")).toContain(
    "release-manifest.ts collect"
  )
  expect(await readFile(join(directory, "src/settings/updates.tsx"), "utf8")).toContain("useDesktopUpdater")
  expect(await readFile(join(directory, "src-tauri/Cargo.toml"), "utf8")).toContain("tauri-plugin-updater")
  expect(await readFile(join(directory, "src/settings/page.tsx"), "utf8")).toContain("<UpdatesRow />")
  expect(await readFile(join(directory, "README.md"), "utf8")).toContain("## Releases and auto update")
  for (const path of ["src-tauri/src/lib.rs", "src-tauri/Cargo.toml", "src/settings/page.tsx", "README.md"])
    expect(await readFile(join(directory, path), "utf8")).not.toContain("alwith:updates")
  expect(
    (JSON.parse(await readFile(join(directory, ".alwith/template.json"), "utf8")) as { updates: unknown }).updates
  ).toEqual({
    github: "example/my-buddy"
  })
  // An existing key is never overwritten, and nothing is generated when the input is refused.
  const again = join(await destination(), "again")
  await expect(
    generateProjectWithResult({ ...options, directory: again, updates: { github: "example/my-buddy", keyDirectory } })
  ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  expect(await Bun.file(join(again, "package.json")).exists()).toBe(false)
  expect(await readFile(join(keyDirectory, "my-buddy.key"), "utf8")).toBe(privateKey)
  await expect(
    generateProjectWithResult({ ...options, directory: again, updates: { github: "not a repo", keyDirectory } })
  ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  // Reusing a public key writes no key file.
  const reuse = await generateProjectWithResult({
    ...options,
    name: "reuse-buddy",
    directory: again,
    updates: { github: "example/my-buddy", pubkey: config.updates.pubkey, keyDirectory }
  })
  expect(reuse.updates).toEqual({ github: "example/my-buddy" })
  expect(await Bun.file(join(keyDirectory, "reuse-buddy.key")).exists()).toBe(false)
  expect(
    (JSON.parse(await readFile(join(again, "alwith.app.json"), "utf8")) as { updates: { pubkey: string } }).updates
      .pubkey
  ).toBe(config.updates.pubkey)
})

test("without updates the generated app has no updater configuration", async () => {
  const directory = await destination()
  await generateProject({ ...options, directory })
  const tauri = JSON.parse(await readFile(join(directory, "src-tauri/tauri.conf.json"), "utf8")) as TauriConfig
  expect(tauri.plugins).toBeUndefined()
  expect(tauri.bundle.createUpdaterArtifacts).toBeUndefined()
  expect(
    (JSON.parse(await readFile(join(directory, "alwith.app.json"), "utf8")) as { updates: unknown }).updates
  ).toBeUndefined()
  // Auto update is a generation choice: no updater plugin, dependency, settings row or release workflow remains.
  expect(await readFile(join(directory, "src-tauri/src/lib.rs"), "utf8")).not.toContain("updater")
  expect(await readFile(join(directory, "src-tauri/Cargo.toml"), "utf8")).not.toContain("tauri-plugin-updater")
  expect(await readFile(join(directory, "src-tauri/Cargo.lock"), "utf8")).not.toContain("tauri-plugin-updater")
  expect(await readFile(join(directory, "src-tauri/Cargo.toml"), "utf8")).toContain(
    'alwith-desktop-shell = { version = "0.6", default-features = false }'
  )
  expect(await readFile(join(directory, "src/settings/page.tsx"), "utf8")).not.toContain("UpdatesRow")
  expect(await readFile(join(directory, "README.md"), "utf8")).not.toContain("auto update")
  expect(await readFile(join(directory, "src/i18n.ts"), "utf8")).not.toContain("updates")
  for (const path of ["src-tauri/src/lib.rs", "src-tauri/Cargo.toml", "src/settings/page.tsx", "README.md"])
    expect(await readFile(join(directory, path), "utf8")).not.toContain("alwith:updates")
  for (const path of ["src/settings/updates.tsx", ".github/workflows/release.yml", "scripts/release-manifest.ts"])
    expect(await Bun.file(join(directory, path)).exists()).toBe(false)
})

for (const auth of ["alwith", "none"] as const) {
  test(`${auth} template declares Windows binaries and a Hasgard minor range`, async () => {
    const directory = await destination()
    await generateProject({ ...options, directory, auth })
    const pkg = (await Bun.file(join(directory, "package.json")).json()) as PackageManifest
    // Codex comes with the chat engine of @alwith/module-chat; the application never declares it.
    for (const group of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies])
      expect(Object.keys(group).filter((name) => name.startsWith("@openai/codex"))).toEqual([])
    for (const group of [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies]) {
      // Ranges, never exact pins: npm declarations use three-part caret ranges such as ^0.6.0.
      for (const version of Object.values(group)) expect(version).not.toMatch(/^\d+\.\d+\.\d+$/)
    }
    expect(pkg.optionalDependencies["@oven/bun-windows-x64-baseline"]).toBe(
      pkg.optionalDependencies["@oven/bun-darwin-aarch64"]
    )
    expect(await Bun.file(join(directory, "src-tauri/Cargo.toml")).text()).toContain(
      'tauri-plugin-hasgard = { version = "0.8.5", optional = true, features = ["wry"] }'
    )
    const windows = (await Bun.file(join(directory, "src-tauri/tauri.windows.conf.json")).json()) as {
      bundle: { targets: string[]; externalBin: string[] }
    }
    expect(windows.bundle.targets).toEqual(["nsis"])
    // The chat engine stages the Windows sandbox helpers; the bundle still has to declare them.
    expect(await Bun.file(join(directory, "scripts/stage.ts")).text()).toContain("stageChatEngine({ triple")
    expect(await Bun.file(join(directory, "scripts/check-codex-signatures.ts")).text()).toContain(
      "codexArtifact(triple)"
    )
    for (const helper of ["codex-windows-sandbox-setup", "codex-command-runner"]) {
      expect(windows.bundle.externalBin).toContain(`binaries/${helper}`)
    }
  })
}

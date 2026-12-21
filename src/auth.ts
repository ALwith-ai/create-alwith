import { readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

export type AuthMode = "alwith" | "none"
export function authMode(value: unknown): AuthMode {
  if (value !== "alwith" && value !== "none") throw new Error("auth must be alwith or none")
  return value
}

/** A removal that no longer matches the template would leave dead code behind; fail generation instead. */
function strip(source: string, pattern: string | RegExp, replacement = ""): string {
  const result = source.replace(pattern, replacement)
  if (result === source) throw new Error(`Account removal no longer matches the template: ${pattern}`)
  return result
}

/** Remove account wiring at generation time, not at runtime behind a hidden login. */
export async function configureAuth(root: string, mode: AuthMode): Promise<void> {
  if (mode === "alwith") return
  const edit = async (path: string, change: (source: string) => string) => {
    const file = join(root, path)
    await writeFile(file, change(await readFile(file, "utf8")))
  }
  await rm(join(root, "src/auth"), { recursive: true, force: true })
  for (const file of ["vibemon.html", "vibemon-bubble.html", "src/vibemon.tsx", "src/vibemon-bubble.tsx"])
    await rm(join(root, file), { force: true })
  const appRemovals: [RegExp, string][] = [
    [
      /onScreenChange=\{\(next, campaign\?: "vibemon"\) => \{\n +if \(campaign\) setLeadingPage\(campaign\)\n +setScreen\(next\)\n +\}\}/,
      "onScreenChange={setScreen}"
    ],
    [/^ +vibemonReady=\{vibemonReady\}\n/gm, ""],
    [/^ +onVibemon=\{\(\) => \{\n +setLeadingPage\("vibemon"\)\n +setScreen\("leading"\)\n +\}\}\n/m, ""],
    [/^ +onShowVibemon=\{\(\) => \{\n +void requestVibemon\("open-vibemon"\)[\s\S]*?\.catch\(report\)\n +\}\}\n/m, ""],
    [/^ +trailing=\{\n +vibemonReady && \(\n +<VibemonLounge[\s\S]*?\n +\)\n +\}\n/m, ""]
  ]
  await edit("src/App.tsx", (source) =>
    appRemovals.reduce((text, [pattern, replacement]) => strip(text, pattern, replacement), source)
  )
  await edit("src/App.tsx", (source) =>
    source
      .replace(/^import .* from "(?:@alwith\/module-auth[^"]*|\.\/auth\/vibemon)"\n/gm, "")
      .replace(/^  const \[vibemonReady, setVibemonReady\] = .*\n/m, "")
      .replace(/  useEffect\(\(\) => \{\n    let active = true\n    const onOpen[\s\S]*?\n  \}, \[show\]\)\n/, "")
      .replace(
        /  useEffect\(\(\) => \{\n    if \(vibemonReady\)[\s\S]*?\n  \}, \[vibemonReady, selected, chatVisible\]\)\n/,
        ""
      )
      .replace('useState<LeadingPage>("vibemon")', 'useState<LeadingPage>("plugins")')
  )
  // What only the removed account code used: the region state, the account menu and its language list.
  await edit("src/App.tsx", (source) =>
    strip(source, 'const [region, setRegion] = useState("chat")', 'const [, setRegion] = useState("chat")')
  )
  await edit("src/layout/navigation.tsx", (source) =>
    [
      /^import appIcon from "@\/generated\/app-icon"\n/m,
      /^  AccountLanguageMenu,\n/m,
      /^  AccountMenu,\n/m,
      /^  AccountMenuGroup,\n/m,
      /^import \{ changeLanguage, LANGUAGES \} from "\.\.\/i18n"\n/m
    ].reduce(
      (text: string, pattern) => strip(text, pattern),
      strip(source, "const { t, i18n } = useTranslation()", "const { t } = useTranslation()")
    )
  )
  await edit("src/layout/leading.tsx", (source) =>
    strip(source, /^  onPageChange,\n  vibemonReady,\n/m, "  onPageChange,\n")
      .replace(/^import \{ VibemonCenter \}.*\n/m, "")
      .replace("ArchiveIcon, LayoutGridIcon, PawPrintIcon", "ArchiveIcon, LayoutGridIcon")
      .replace('export type LeadingPage = "vibemon" | ', "export type LeadingPage = ")
      .replace(/^  vibemonReady: boolean\n/m, "")
      .replace(/^    \{ id: "vibemon",.*\n/m, "")
      .replace(/^        \{page === "vibemon" && vibemonReady && <VibemonCenter \/>\}\n/m, "")
  )
  await edit("src/settings-window.tsx", (source) =>
    source.replace(/^import .*initPlatformAuth.*\n/m, "").replace(/^void initPlatformAuth\(\)\n/m, "")
  )
  await edit("src/i18n.ts", (source) =>
    source.replace(/^import .*vibemonLocales.*\n/m, "").replace(/^for \(const language.*vibemonLocales.*\n/m, "")
  )
  await edit("src/i18n.ts", (source) => strip(source, /^ +showDesktopVibemon: "[^"]*",\n +vibemon: "Vibemon",\n/gm))
  await edit("src/index.css", (source) => {
    const styles = source
      .split("\n")
      .filter((line) => !line.includes("module-auth"))
      .join("\n")
    // Shell 0.6.20 renders the account-only campaign in either footer placement.
    return `${styles}\n[data-slot="navigation-campaigns"] { display: none; }\n`
  })
  await edit("package.json", (source) => {
    const manifest = JSON.parse(source)
    for (const name of ["@alwith/module-auth", "@tauri-apps/plugin-os", "@tauri-apps/plugin-log"])
      delete manifest.dependencies[name]
    return JSON.stringify(manifest, null, 2) + "\n"
  })
  await edit("src/main.tsx", (source) =>
    source
      .replace(/^import .* from "\.\/auth\/.*"\n/gm, "")
      .replace(/^void initPlatformAuth\(\)\n/m, "")
      .replace(/    <AuthGate>\n      <App \/>\n    <\/AuthGate>/, "    <App />")
  )
  await edit("src/settings/page.tsx", (source) =>
    source
      .replace(/^import \{ logoutPlatform, usePlatformAuth \}.*\n/m, "")
      .replace(/^  const user = usePlatformAuth.*\n/m, "")
      .replace(/^  const \[busy, setBusy\].*\n/m, "")
      .replace(/  async function signOut\(\) \{[\s\S]*?\n  \}\n/, "")
      .replace(
        "ContrastIcon, CpuIcon, InfoIcon, LogOutIcon, SlidersHorizontalIcon, UserIcon",
        "ContrastIcon, CpuIcon, InfoIcon, SlidersHorizontalIcon"
      )
      .replace(/^    \{ id: "account",.*\n/m, "")
      .replace(/      case "account":\n        return user \?[\s\S]*?\) : null\n/, "")
  )
  // Only the sign-out row used the button.
  await edit("src/settings/page.tsx", (source) =>
    strip(source, /^import \{ Button \} from "@\/components\/ui\/button"\n/m)
  )
  await edit("src/layout/navigation.tsx", (source) =>
    source
      .replace(/^import \{ logoutPlatform, usePlatformAuth \}.*\n/m, "")
      .replace(/^  const user = usePlatformAuth.*\n/m, "")
      .replace(/^  PawPrintIcon,\n/m, "")
      .replace(/^  onSettings,\n  onVibemon,\n  onShowVibemon,\n  vibemonReady\n\}/m, "  onSettings\n}")
      .replace(/^  (onVibemon|onShowVibemon|vibemonReady):.*\n/gm, "")
      .replace(/^          \{vibemonReady && \([\s\S]*?\n          \)\}\n/m, "")
      .replace(
        /            \{user && \(\n              <AccountMenu[\s\S]*?<\/AccountMenu>\n            \)\}\n/,
        '            <NavigationItemButton onClick={onSettings}>\n              <NavigationLeading><SettingsIcon /></NavigationLeading>\n              <span>{t("settings")}</span>\n            </NavigationItemButton>\n'
      )
  )
  await edit("src-tauri/Cargo.toml", (source) => source.replace(/^(alwith-auth|tauri-plugin-os) = .*\n/gm, ""))
  await edit("src-tauri/src/lib.rs", (source) =>
    source
      .replace(/\nfn vibemon_owner[\s\S]*$/, "\n")
      .replace(/^        \.plugin\(tauri_plugin_os::init\(\)\)\n/gm, "")
      .replace(
        /\.plugin\(alwith_store::init\(\)\)\n        \/\/ ALwith account[^\n]*\n        \.plugin\(alwith_auth::init\([\s\S]*?\n        \}\)\);/,
        ".plugin(alwith_store::init());"
      )
  )
  await edit("src-tauri/capabilities/default.json", (source) => {
    const value = JSON.parse(source)
    value.windows = ["main", "settings"]
    value.description = "Chat window: Runtime relay, logs, opening links and local preferences"
    // The only scoped permission is HTTP to the ALwith API; the plugin catalog's own is staged from the chat module.
    value.permissions = value.permissions.filter(
      (permission: unknown) =>
        typeof permission === "string" && permission !== "os:default" && !permission.startsWith("alwith-auth:")
    )
    return JSON.stringify(value, null, 2) + "\n"
  })
  await edit("scripts/stage.ts", (source) =>
    source
      .replace(": extension and fs for every app, auth with ALwith accounts.", ": extension.")
      .replace('for (const module of ["extension", "fs", "auth"])', 'for (const module of ["extension", "fs"])')
  )
  await edit("vite.config.ts", (source) =>
    strip(
      source.replace(', "@alwith/module-auth"', ""),
      /(guide: "guide\.html"),\n +vibemon: "vibemon\.html",\n +bubble: "vibemon-bubble\.html"/,
      "$1"
    )
  )
}

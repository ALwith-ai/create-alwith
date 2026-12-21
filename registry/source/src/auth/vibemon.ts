import {
  configureVibemonApplication,
  initializeVibemonMain,
  requestVibemon,
  updateMainVibemonSurface
} from "@alwith/module-auth/vibemon/tauri"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import { openUrl } from "@tauri-apps/plugin-opener"

import { client } from "../client"
import i18n from "../i18n"
import { CODEX_AGENT_ID, runtimePort } from "../runtime"
import { openStore } from "../store"
import { API_BASE_URL, authClient, platformApiRequest, usePlatformAuth } from "./store"

configureVibemonApplication({
  auth: usePlatformAuth,
  apiBaseUrl: API_BASE_URL,
  storage: openStore("vibemon"),
  request: platformApiRequest,
  client,
  runtime: runtimePort,
  agentId: CODEX_AGENT_ID,
  markRead: (id) => runtimePort().markRead(id, client.state.runStates[id]?.version ?? null),
  async openChat(id) {
    window.dispatchEvent(new CustomEvent("vibemon:open-chat", { detail: id }))
    const main = getCurrentWebviewWindow()
    await main.show()
    await main.setFocus()
  },
  async openAccount() {
    const { otp } = await authClient.getSsoOtp()
    const url = new URL("/sso", "https://www.alwith.ai")
    url.searchParams.set("otp", otp)
    url.searchParams.set("redirect", "/account")
    await openUrl(url.href)
  },
  translate: (key, options) => String(i18n.t(key, options as never)),
  onError: (error) =>
    window.dispatchEvent(
      new CustomEvent("vibemon:error", { detail: error instanceof Error ? error.message : String(error) })
    )
})
export { initializeVibemonMain, updateMainVibemonSurface, requestVibemon }

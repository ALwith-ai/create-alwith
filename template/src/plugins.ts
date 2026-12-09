// The toolbox's catalog store: Codex owns local plugins and installation, the application reads the
// remote directory over HTTP with the account's plugin-service credentials.
import { createPluginMarketplace, createPluginsStore } from "@alwith/module-chat/plugins"
import { fetch } from "@tauri-apps/plugin-http"

import { client } from "./client"

const marketplace = createPluginMarketplace({
  readAuth: (refreshToken) => client.readPluginServiceAuth(refreshToken),
  fetch: (input, init) => fetch(input, { ...init, maxRedirections: 0, connectTimeout: 15_000 })
})

export const pluginsStore = createPluginsStore(client, marketplace, (appId) => client.readPluginAppTools(appId))

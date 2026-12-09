import { SidebarOverlayContext } from "@alwith/module-chat/session-list"
import { DesktopNavigationOverlayContext, DesktopWorkspace } from "@alwith/module-desktop-shell/react"
import { type ComponentProps, type ReactNode, useContext } from "react"

function NavigationOverlayBridge({ children }: { children: ReactNode }) {
  const retain = useContext(DesktopNavigationOverlayContext)
  return <SidebarOverlayContext.Provider value={retain}>{children}</SidebarOverlayContext.Provider>
}

export function Shell({ navigation, ...props }: ComponentProps<typeof DesktopWorkspace>) {
  return <DesktopWorkspace {...props} navigation={<NavigationOverlayBridge>{navigation}</NavigationOverlayBridge>} />
}

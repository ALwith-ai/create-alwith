import { useDesktopCanvas } from "@alwith/module-desktop-shell/react"
import { useEffect, useRef } from "react"

/** Keep selection and visibility tied to the canvas, including when a custom page is showing. */
export function ChatPresence({
  request,
  main,
  onVisible
}: {
  request: number
  main: boolean
  onVisible: (visible: boolean) => void
}) {
  const canvas = useDesktopCanvas()
  const handled = useRef(0)
  useEffect(() => {
    if (canvas && request > handled.current) {
      handled.current = request
      canvas.navigate("chat")
    }
  }, [canvas, request])
  const visible = main && (canvas?.visibleRegions.includes("chat") ?? false)
  useEffect(() => {
    onVisible(visible)
  }, [visible, onVisible])
  return null
}

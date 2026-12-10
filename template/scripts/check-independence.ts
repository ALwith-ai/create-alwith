#!/usr/bin/env bun
// Independence gate: nothing may depend on a maintainer's workspace or on private sources.
import { runIndependenceCheck } from "@alwith/module-desktop-shell/independence"
import { resolve } from "node:path"

runIndependenceCheck(resolve(import.meta.dirname, ".."))

#!/usr/bin/env bun
import { resolve } from "node:path"

// Independence gate: nothing may depend on a maintainer's workspace or on private sources.
import { runIndependenceCheck } from "@alwith/module-desktop-shell/independence"

runIndependenceCheck(resolve(import.meta.dirname, ".."))

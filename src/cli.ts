#!/usr/bin/env node
// The command-line entry point. Everything else lives in cronplain.ts.
import { main } from "./cronplain.js";

process.exitCode = main(process.argv.slice(2));

/* eslint-disable @typescript-eslint/no-require-imports */
// Test-only preload: lets node:test import server modules by turning the `server-only` guard into an empty module.
const Module = require("module");
const orig = Module._resolveFilename;
const empty = require.resolve("./empty.cjs");
Module._resolveFilename = function (request, ...rest) { return request === "server-only" ? empty : orig.call(this, request, ...rest); };

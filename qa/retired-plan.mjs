// Standalone tools that replay the original production protocol must never
// read similarly named content from a new production batch or a fixture root.
import assert from 'node:assert/strict'
import {requireProduction} from '../scripts/paths.mjs'

const {scope}=requireProduction()
assert.equal(scope.dataRef,'content-v1-c0a4bf9cf74eaf8f107e92ace1d9817393e39c1f0ddb186039cd87592c8c29e3',
  'E_RETIRED_PLAN 此脚本只适用于已归档的验收计划，请登记本批次的独立计划。')

import { describe, expect, it } from 'vitest'
import { getNiceTicks } from './charts.js'

describe('getNiceTicks', () => {
  it('rounds the axis to clean numbers', () => {
    expect(getNiceTicks(8)).toEqual([0, 2, 4, 6, 8])
    expect(getNiceTicks(37)).toEqual([0, 10, 20, 30, 40])
    expect(getNiceTicks(0)).toEqual([0, 1])
  })
})

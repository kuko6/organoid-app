import { describe, expect, it } from 'vitest'
import type { Point } from '../annotations/types'
import { BUILT_IN_TEMPLATES } from '../settings/templates'
import { converter, domainValue, measurementDomain } from './conversion'
import { measureImage, type ImageMeasurement } from './measure'
import { metricValue } from './metrics'
import { formatCell, pythonFloat, toCsv } from './tableFiles'
import { measurementTables, type MeasuredObjects } from './tables'
import { setThreshold, thresholdKey, thresholdKeyLabel, thresholdKeys, thresholdScopeName } from './thresholds'

import { hideColumn } from '../settings/columns'

const lab = BUILT_IN_TEMPLATES[0]

describe('conversion', () => {
  it('stretches like if-analysis to_uint8: (v - lo) * 256 / (hi - lo + 1) + 0.5, clipped, truncated', () => {
    const plane = new Uint16Array([100, 600, 1100])
    const convert = converter('imagej-8bit', plane, [100, 1100])
    // 0.5 -> 0; 500 * 0.25574 + 0.5 = 128.37 -> 128; 256.24 -> 255.
    expect([...plane].map(convert)).toEqual([0, 128, 255])
    // One value only: everything is 0.
    expect(converter('imagej-8bit', plane, [600, 600])(600)).toBe(0)
    // 8-bit planes stay as they are; fixed-8bit divides by 256.
    expect(converter('imagej-8bit', new Uint8Array([7]), [7, 7])(7)).toBe(7)
    expect(converter('fixed-8bit', plane, [100, 1100])(1100)).toBe(4)
    expect(converter('raw', plane, [100, 1100])(1100)).toBe(1100)
  })
})

describe('measuring', () => {
  it('collects each object pixels by centre, with raw sums and the background outside all objects', () => {
    // 6 x 6, value = 10 * row + column; one object covering columns 1-3 of rows 1-3.
    const data = Uint16Array.from({ length: 36 }, (_, index) => 10 * Math.floor(index / 6) + (index % 6))
    const square: Point[] = [[1, 1], [4, 1], [4, 4], [1, 4]]
    const measured = measureImage(
      { width: 6, height: 6, channels: [{ label: 'GFP', data, range: [0, 55] }] },
      [{ id: 'a', points: square }],
      { conversion: 'raw', channels: ['GFP'] },
    )
    const values = measured.objects[0].channels.GFP
    expect(values.pixels).toBe(9)
    expect(values.rawSum).toBe(11 + 12 + 13 + 21 + 22 + 23 + 31 + 32 + 33)
    expect(values.histogram[0]).toEqual([11, 1])
    // 27 outside pixels: the 14th smallest of 0-5, 10, 14, 15, 20, 24, 25, 30, 34, 35, 40-45, 50-55.
    expect(measured.background.GFP).toBe(34)
    // The area needs no channel.
    const area = measureImage({ width: 6, height: 6, channels: [] }, [{ id: 'a', points: square }], { conversion: 'raw', channels: [] })
    expect(area.objects).toEqual([{ id: 'a', pixels: 9, channels: {} }])
    expect(() =>
      measureImage({ width: 6, height: 6, channels: [] }, [], { conversion: 'raw', channels: ['GFP'] }),
    ).toThrow(/isn't in this image/)
  })
})

describe('metrics', () => {
  const values = { pixels: 4, rawSum: 4000, histogram: [[10, 1], [40, 2], [90, 1]] as [number, number][] }

  it('scores like if-analysis: values at or above the cutoff, over all object pixels', () => {
    expect(metricValue('thresholded_mean', values, 40, null)).toBe((40 * 2 + 90) / 4)
    expect(metricValue('thresholded_mean', values, 0, null)).toBe(45)
    expect(metricValue('fraction_above', values, 40, null)).toBe(0.75)
    expect(metricValue('mean_above', values, 91, null)).toBeNull()
  })

  it('computes the plain statistics and raw metrics', () => {
    expect(metricValue('area', values, 0, null)).toBe(4)
    expect(metricValue('median', values, 0, null)).toBe(40)
    expect(metricValue('min', values, 0, null)).toBe(10)
    expect(metricValue('max', values, 0, null)).toBe(90)
    expect(metricValue('std', values, 0, null)).toBeCloseTo(Math.sqrt((35 ** 2 + 5 ** 2 * 2 + 45 ** 2) / 4))
    expect(metricValue('background_subtracted_mean', values, 0, 250)).toBe(750)
    expect(metricValue('mean', { pixels: 0, rawSum: 0, histogram: [] }, 0, null)).toBeNull()
  })
})

describe('tables', () => {
  // One channel value per object: `score` is its whole histogram (one pixel).
  const image = (sample: string, roi: string, scores: Record<string, number[]>): MeasuredObjects => {
    const count = Object.values(scores)[0].length
    const measurement: ImageMeasurement = {
      background: { GFP: 0, TRITC: 0 },
      objects: Array.from({ length: count }, (_, at) => ({
        id: `${sample}${roi}-${at}`,
        // The object's own area, apart from its one-pixel channel values.
        pixels: 100 * (at + 1),
        channels: Object.fromEntries(
          Object.entries(scores).map(([channel, list]) => [channel, { pixels: 1, rawSum: 0, histogram: [[list[at], 1]] }]),
        ),
      })),
    }
    const [, treatment, patient] = /^([A-Z]+)(\d+)$/.exec(sample)!
    return { name: `${sample}${roi}`, fields: { well: sample, treatment, patient, roi }, measurement }
  }
  const images = [
    image('B1', 'ROI1', { GFP: [100], TRITC: [10] }),
    image('A1', 'ROI2', { GFP: [30], TRITC: [5] }),
    image('A1', 'ROI10', { GFP: [10, 20, 60], TRITC: [1, 2, 3] }),
  ]
  const thresholds = { '1': { GFP: 20, TRITC: 0 } }

  it('lays out the measurements table like if-analysis measurements.csv', () => {
    const { tables, warnings } = measurementTables(images, lab, thresholds)
    const [measurements] = tables
    expect(measurements.columns.map((column) => column.name)).toEqual([
      'sample', 'roi', 'object_id', 'channel', 'score', 'patient', 'treatment', 'threshold',
    ])
    // Python sorts "ROI10" before "ROI2"; per image all GFP rows, then TRITC.
    expect(measurements.rows.slice(0, 4)).toEqual([
      ['A1', 'ROI10', 1, 'GFP', 0, '1', 'A', 20],
      ['A1', 'ROI10', 2, 'GFP', 20, '1', 'A', 20],
      ['A1', 'ROI10', 3, 'GFP', 60, '1', 'A', 20],
      ['A1', 'ROI10', 1, 'TRITC', 1, '1', 'A', 0],
    ])
    expect(measurements.rows).toHaveLength(10)
    expect(warnings).toEqual([])
    expect(measurementTables(images, lab, {}).warnings).toEqual([
      'No GFP threshold for patient 1 (scored with 0)',
      'No TRITC threshold for patient 1 (scored with 0)',
    ])
  })

  it('leaves removed columns out of the measurements table, not out of the summaries', () => {
    const settings = hideColumn(hideColumn(lab, 'treatment'), 'threshold')
    const [measurements, roi] = measurementTables(images, settings, thresholds).tables
    expect(measurements.columns.map((column) => column.name)).toEqual(['sample', 'roi', 'object_id', 'channel', 'score', 'patient'])
    expect(measurements.rows[0]).toEqual(['A1', 'ROI10', 1, 'GFP', 0, '1'])
    expect(roi.columns.map((column) => column.name)).toContain('treatment')
  })

  it('writes one row per object when only the area is measured, with no channel or threshold', () => {
    const area = { ...lab, export: { ...lab.export, columnOrder: [] }, measurement: { ...lab.measurement, metrics: ['area' as const] } }
    const [measurements, roi] = measurementTables(images, area, {}).tables
    expect(measurements.columns.map((column) => column.name)).toEqual(['sample', 'roi', 'object_id', 'area', 'treatment', 'patient'])
    expect(measurements.rows).toEqual([
      ['A1', 'ROI10', 1, 100, 'A', '1'],
      ['A1', 'ROI10', 2, 200, 'A', '1'],
      ['A1', 'ROI10', 3, 300, 'A', '1'],
      ['A1', 'ROI2', 1, 100, 'A', '1'],
      ['B1', 'ROI1', 1, 100, 'B', '1'],
    ])
    expect(roi.columns.map((column) => column.name)).toEqual(['sample', 'roi', 'treatment', 'patient', 'mean_area', 'n_objects'])
    expect(roi.rows[0]).toEqual(['A1', 'ROI10', 'A', '1', 200, 3])
    // No missing thresholds: nothing reads a channel.
    expect(measurementTables(images, area, {}).warnings).toEqual([])
  })

  it('writes the area once per object in summaries, beside per-channel metrics', () => {
    const both = { ...lab, measurement: { ...lab.measurement, metrics: ['area' as const, 'thresholded_mean' as const] } }
    const [measurements, roi] = measurementTables(images, both, thresholds).tables
    expect(measurements.rows).toHaveLength(10)
    expect(roi.columns.map((column) => column.name)).toContain('mean_area')
    expect(roi.columns.map((column) => column.name)).not.toContain('mean_area_GFP')
  })

  it('summarises like the notebook: per ROI, per sample, and per sample with each ROI counted once', () => {
    const [, roi, sample, roiWeighted] = measurementTables(images, lab, thresholds).tables
    expect(roi.columns.map((column) => column.name)).toEqual([
      'sample', 'roi', 'patient', 'treatment', 'mean_score_GFP', 'mean_score_TRITC', 'n_objects',
    ])
    expect(roi.rows).toEqual([
      ['A1', 'ROI10', '1', 'A', 80 / 3, 2, 3],
      ['A1', 'ROI2', '1', 'A', 30, 5, 1],
      ['B1', 'ROI1', '1', 'B', 100, 10, 1],
    ])
    expect(sample.columns.map((column) => column.name)).toEqual([
      'sample', 'patient', 'treatment', 'mean_score_GFP', 'mean_score_TRITC', 'n_roi', 'n_objects',
    ])
    // Object-weighted: (0 + 20 + 60 + 30) / 4; ROI-weighted: (80/3 + 30) / 2.
    expect(sample.rows[0]).toEqual(['A1', '1', 'A', 110 / 4, 11 / 4, 2, 4])
    expect(roiWeighted.name).toBe('Sample summary ROI-weighted')
    expect(roiWeighted.rows[0]).toEqual(['A1', '1', 'A', (80 / 3 + 30) / 2, (2 + 5) / 2, 2, 4])
  })

  it('keeps measured left-out images out of summary sheets unless they count', () => {
    const leaveOut = { at: ['A1'], measure: true, inSummaries: false }
    const marked = images.map((each) => ({ ...each, fields: { ...each.fields, left_out: each.fields.well === 'A1' ? 'yes' : 'no' } }))
    const settings = { ...lab, samples: { ...lab.samples, leaveOut } }
    const [measurements, roi] = measurementTables(marked, settings, thresholds).tables
    expect(measurements.columns.map((column) => column.name)).toContain('left_out')
    expect(measurements.rows).toHaveLength(10)
    expect(roi.rows.map((row) => row[0])).toEqual(['B1'])
    const counted = { ...lab, samples: { ...lab.samples, leaveOut: { ...leaveOut, inSummaries: true } } }
    expect(measurementTables(marked, counted, thresholds).tables[1].rows).toHaveLength(3)
  })
})

describe('thresholds', () => {
  const image = (name: string, patient: string) => ({ name, fields: { patient } })

  it('keys images by the threshold scope and lists the project values', () => {
    expect(thresholdKey(lab, image('A3ROI1', '3'))).toBe('3')
    expect(thresholdKeys(lab, [image('A3ROI1', '3'), image('B10ROI1', '10'), image('B3ROI2', '3')])).toEqual(['10', '3'])
  })

  it('names scope values for the list of every threshold', () => {
    expect(thresholdScopeName(lab)).toBe('patient')
    expect(thresholdKeyLabel(lab, '3')).toBe('3')
    expect(thresholdKeyLabel(lab, '')).toBe('no patient')
    const global = { ...lab, measurement: { ...lab.measurement, thresholds: { ...lab.measurement.thresholds, scope: 'global' as const } } }
    expect(thresholdScopeName(global)).toBeNull()
    expect(thresholdKeyLabel(global, '*')).toBe('every image')
  })

  it('sets and removes cutoffs, dropping emptied scope values', () => {
    const one = setThreshold({}, '3', 'GFP', 35)
    const two = setThreshold(one, '3', 'TRITC', 30)
    expect(two).toEqual({ '3': { GFP: 35, TRITC: 30 } })
    expect(setThreshold(two, '3', 'GFP', null)).toEqual({ '3': { TRITC: 30 } })
    expect(setThreshold(one, '3', 'GFP', null)).toEqual({})
  })

  it('keeps 8-bit cutoffs whole and within 0-255', () => {
    const domain = measurementDomain('imagej-8bit', new Uint16Array(1), [100, 4000])
    expect(domain).toEqual({ min: 0, max: 255, integer: true, bounded: true })
    expect(domainValue(35.6, domain)).toBe(36)
    expect(domainValue(300, domain)).toBe(255)
    // Raw values: this plane's range for the slider, but no hard limit.
    const raw = measurementDomain('raw', new Uint16Array(1), [100, 4000])
    expect(domainValue(5000, raw)).toBe(5000)
  })
})

describe('table files', () => {
  it('writes numbers the way Python does', () => {
    expect(pythonFloat(6.124534)).toBe('6.124534')
    expect(pythonFloat(6)).toBe('6.0')
    expect(pythonFloat(0.00001)).toBe('1e-05')
    expect(pythonFloat(1.5e16)).toBe('1.5e+16')
    expect(formatCell(75, { name: 'threshold', kind: 'integer' })).toBe('75')
    expect(formatCell(null, { name: 'score', kind: 'real' })).toBe('')
  })

  it('writes CSV like csv.writer', () => {
    const csv = toCsv({
      name: 'Measurements',
      columns: [
        { name: 'sample', kind: 'text' },
        { name: 'score', kind: 'real' },
      ],
      rows: [['A, 1', 2]],
    })
    expect(csv).toBe('sample,score\r\n"A, 1",2.0\r\n')
  })
})

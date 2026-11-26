import { describe, expect, it } from 'vitest'
import { BUILT_IN_TEMPLATES } from '../settings/templates'
import { fileNameClashes, groupFiles, groupingProblems, type GroupingSettings } from './groupFiles'

const [lab, omeMultichannel, oneFilePerChannel] = BUILT_IN_TEMPLATES

// Gen5 ZProj naming, as in if-analysis/data/#26A0153843_ZProj.
const zproj = (roi: string, channel: string, index: number) =>
  `${roi}_-2_${index}_1_ZProj[${channel}]_001.tif`
const fullRoi = (roi: string) => [
  zproj(roi, 'Bright Field-High Contrast', 1),
  zproj(roi, 'Confocal DAPI 405,442', 2),
  zproj(roi, 'Confocal GFP 472,520', 3),
  zproj(roi, 'Confocal TRITC 556,600', 4),
]

// Gen5 z-slice naming without brackets, as in roi-analysis/data.
const slice = (roi: string, z: string, channel: string, index: number) =>
  `${roi}_02_${index}_1${z}_Confocal ${channel}_001.tif`
const slicedRoi = (roi: string) =>
  ['Z4', 'Z6'].flatMap((z) => [
    slice(roi, z, 'DAPI', 2),
    slice(roi, z, 'GFP', 3),
    slice(roi, z, 'TRITC', 4),
  ])

describe('Lab Gen5 template', () => {
  it('groups ZProj files into images with metadata, in natural order', () => {
    const result = groupFiles(
      [...fullRoi('A2ROI10'), ...fullRoi('A2ROI9'), ...fullRoi('B3ROI4'), 'notes.txt'],
      lab,
    )
    expect(result.issues).toEqual([])
    expect(result.ignored).toHaveLength(1)
    expect(result.images.map((image) => image.name)).toEqual(['A2ROI9', 'A2ROI10', 'B3ROI4'])

    const b3 = result.images[2]
    // Treatment and patient come from the samples: the well's row and column.
    expect(b3.fields).toEqual({ well: 'B3', roi: 'ROI4', treatment: 'B', patient: '3' })
    expect(b3.files.map((file) => file.channel)).toEqual(['BF', 'DAPI', 'GFP', 'TRITC'])
    expect(b3.missing).toEqual([])
  })

  it('reads wells without an ROI, and leaves out wells the samples leave out', () => {
    const spheroid = (well: string, channel: string, index: number) => `${well}_02_${index}_1_ZProj[${channel}]_001.tif`
    const files = ['A1', 'A2', 'B2'].flatMap((well) => [
      spheroid(well, 'Bright Field-High Contrast', 1),
      spheroid(well, 'Confocal DAPI', 2),
      spheroid(well, 'Confocal GFP', 3),
      spheroid(well, 'Confocal TRITC', 4),
    ])
    const leaveOut = { at: ['A1:H1'], measure: false, inSummaries: false }
    const skipped = groupFiles(files, { ...lab, samples: { ...lab.samples, leaveOut } })
    expect(skipped.images.map((image) => image.name)).toEqual(['A2', 'B2'])
    expect(skipped.ignored.filter((file) => file.reason === 'left-out')).toHaveLength(4)
    expect(skipped.images[0].fields).toEqual({ well: 'A2', treatment: 'A', patient: '2' })

    const measured = groupFiles(files, { ...lab, samples: { ...lab.samples, leaveOut: { ...leaveOut, measure: true } } })
    expect(measured.images.map((image) => [image.name, image.fields.left_out])).toEqual([
      ['A1', 'yes'],
      ['A2', 'no'],
      ['B2', 'no'],
    ])
  })

  it('treats brightfield as optional but reports missing required channels', () => {
    const [bf, dapi, , tritc] = fullRoi('A1ROI1')
    const result = groupFiles([dapi, tritc, ...fullRoi('A1ROI2').slice(1)], lab)
    expect(result.issues).toEqual([{ kind: 'incomplete', image: 'A1ROI1', missing: ['GFP'] }])
    expect(result.images[1].files).toHaveLength(3)
    expect(bf).toContain('Bright Field')
  })

  it('reports unmatched files and channels no rule recognises', () => {
    const odd = zproj('A1ROI1', 'Confocal Cy5 640,700', 5)
    const result = groupFiles([...fullRoi('A1ROI1'), odd, 'thumbnail.tif'], lab)
    expect(result.issues).toEqual([
      { kind: 'unknown-channel', path: odd, rawChannel: '_-2_5_1_ZProj[Confocal Cy5 640,700]_001' },
      { kind: 'unmatched', path: 'thumbnail.tif' },
    ])
    expect(result.images[0].files).toHaveLength(4)
  })

  it('flags z-slices that collide when the key has no z', () => {
    const result = groupFiles(slicedRoi('A1ROI1'), lab)
    expect(result.images).toHaveLength(1)
    expect(result.issues.filter((issue) => issue.kind === 'duplicate-channel')).toHaveLength(3)
  })

  it('handles z-slices with an include filter or a z field in the key', () => {
    const files = slicedRoi('A1ROI1')
    const filtered = groupFiles(files, { ...lab, inputs: { ...lab.inputs, include: ['Z6'] } })
    expect(filtered.issues).toEqual([])
    expect(filtered.ignored).toHaveLength(3)

    const withZ: GroupingSettings = {
      ...lab,
      inputs: {
        ...lab.inputs,
        pattern:
          '^(?<sample>[A-Za-z]+\\d+)ROI(?<roi>\\d+)_\\d+_\\d+_\\d+(?<z>Z\\d+)_(?<channel>.+?)_\\d+\\.tiff?$',
        imageKey: ['sample', 'roi', 'z'],
        imageName: '{sample}ROI{roi} {z}',
      },
    }
    const sliced = groupFiles(files, withZ)
    expect(sliced.issues).toEqual([])
    expect(sliced.images.map((image) => image.name)).toEqual(['A1ROI1 Z4', 'A1ROI1 Z6'])
  })
})

describe('other layouts', () => {
  it('reads folder-per-well layouts from relative paths, including Windows separators', () => {
    const settings: GroupingSettings = {
      ...oneFilePerChannel,
      inputs: {
        ...oneFilePerChannel.inputs,
        matchOn: 'relativePath',
        pattern: '^(?<plate>[^/]+)/(?<well>[^/]+)/(?<field>[^/]+)/(?<channel>[^/]+)\\.tiff?$',
        imageKey: ['plate', 'well', 'field'],
        imageName: '{plate} {well} f{field}',
      },
    }
    const result = groupFiles(
      ['plate1\\B03\\1\\DAPI.tif', 'plate1/B03/1/GFP.tif', 'plate1/B03/2/DAPI.tif'],
      settings,
    )
    expect(result.issues).toEqual([])
    expect(result.images.map((image) => [image.name, image.files.length])).toEqual([
      ['plate1 B03 f1', 2],
      ['plate1 B03 f2', 1],
    ])
    expect(result.images[0].files[0].path).toBe('plate1/B03/1/DAPI.tif')
  })

  it('groups single-channel OME files into one image when the key is empty', () => {
    const settings: GroupingSettings = {
      ...oneFilePerChannel,
      inputs: {
        ...oneFilePerChannel.inputs,
        extensions: ['.ome.tif'],
        pattern: '^ch(?<index>\\d+)_(?<channel>[^.]+)\\.ome\\.tif$',
        imageKey: [],
        imageName: undefined,
      },
    }
    const result = groupFiles(['ch0000_dapi.ome.tif', 'ch0001_gfp.ome.tif'], settings)
    // "index" is outside the key and differs between the channel files.
    expect(result.issues).toEqual([
      { kind: 'conflicting-field', image: 'image', field: 'index', values: ['0000', '0001'] },
    ])
    expect(result.images[0].files.map((file) => file.channel)).toEqual(['Nuclei', 'Green'])
  })

  it('treats multichannel OME-TIFFs as one image per file', () => {
    const result = groupFiles(['A-2.ome.tiff', 'B-1.ome.tif', 'plain.tif'], omeMultichannel)
    expect(result.issues).toEqual([])
    expect(result.ignored).toHaveLength(1)
    expect(result.images.map((image) => [image.name, image.files[0].channel, image.missing])).toEqual([
      ['A-2', null, []],
      ['B-1', null, []],
    ])
  })

  it('reports image names that collide, and refuses them', () => {
    const settings: GroupingSettings = { ...lab, inputs: { ...lab.inputs, imageName: '{well}' } }
    const result = groupFiles([...fullRoi('A1ROI1'), ...fullRoi('A1ROI2')], settings)
    expect(result.issues).toEqual([{ kind: 'duplicate-name', names: ['A1', 'A1'] }])
    expect(groupingProblems(result)).toEqual([expect.stringMatching(/^One image name is shared by several images/)])
    expect(groupingProblems(groupFiles(fullRoi('A1ROI1'), settings))).toEqual([])
  })

  it('reports names that differ only where file names cannot tell them apart', () => {
    // macOS ignores case in file names: these two are one file.
    const settings: GroupingSettings = {
      ...lab,
      inputs: {
        ...lab.inputs,
        matchOn: 'relativePath',
        pattern: '^(?<plate>[^/]+)/(?<well>[^_]+)_(?<channel>[^_.]+)\\.tif$',
        imageKey: ['plate', 'well'],
        imageName: '{plate}{well}',
      },
      channels: lab.channels.map((channel) => ({ ...channel, required: false })),
    }
    const result = groupFiles(['p1/A1_GFP.tif', 'P1/a1_GFP.tif', 'p2/A1_GFP.tif'], settings)
    expect(result.issues).toEqual([{ kind: 'duplicate-name', names: ['p1A1', 'P1a1'] }])
    // Characters no file name may hold become "_".
    const named = (id: string, name: string) => ({ id, name, fields: {}, files: [], missing: [] })
    expect(fileNameClashes([named('1', 'a/b'), named('2', 'a:b'), named('3', 'a_c')])).toEqual([
      [named('1', 'a/b'), named('2', 'a:b')],
    ])
  })
})

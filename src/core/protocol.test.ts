import { describe, expect, it } from 'vitest'
import { CoreParams } from './protocol'

const object = {
  id: 'a',
  index: 1,
  class: 'Object',
  source: 'polygon',
  points: [
    [0, 0],
    [4, 0],
    [4, 4],
  ],
  createdAt: 't',
  updatedAt: 't',
}

describe('core request params', () => {
  it('accept what the page sends', () => {
    expect(CoreParams.listProjects.parse({})).toEqual({})
    expect(CoreParams.saveAnnotations.parse({ projectDir: '/p', imageId: 'i', objects: [object] }).objects).toHaveLength(1)
    expect(CoreParams.exportProject.parse({ projectDir: '/p', parent: '/e', imageIds: null }).imageIds).toBeNull()
  })

  it('refuse values of the wrong shape', () => {
    const save = { projectDir: '/p', imageId: 'i' }
    expect(() => CoreParams.saveAnnotations.parse({ ...save, objects: [{ ...object, points: [[0, 0]] }] })).toThrow()
    expect(() => CoreParams.saveAnnotations.parse({ ...save, objects: [{ ...object, points: [[0, NaN], [1, 1], [2, 2]] }] })).toThrow()
    expect(() => CoreParams.openProject.parse({ projectDir: 3 })).toThrow()
    expect(() => CoreParams.prepareSegmentation.parse({ ...save, inputs: { image: 4 } })).toThrow()
    expect(() => CoreParams.segment.parse({ ...save, inputs: {}, prompts: { points: [] }, objects: [] })).toThrow()
  })

  it("don't let updateProject move the data folder", () => {
    const patch = { dataFolder: { relative: '.', absolute: '/' } }
    expect(() => CoreParams.updateProject.parse({ projectDir: '/p', patch })).toThrow(/dataFolder/)
  })
})

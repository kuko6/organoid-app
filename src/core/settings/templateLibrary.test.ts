import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TemplateLibrary, writeTemplateFile } from './templateLibrary'
import { templateFileName, uniqueTemplateName } from './templateNames'
import { BUILT_IN_TEMPLATES } from './templates'

let root: string
let library: TemplateLibrary
const kami = BUILT_IN_TEMPLATES[0]

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'organoid-templates-'))
  library = new TemplateLibrary(path.join(root, 'templates'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('template library', () => {
  it('is empty before anything is saved', async () => {
    expect(await library.list()).toEqual({ templates: [], broken: [] })
  })

  it('saves, replaces by name and removes', async () => {
    await library.save({ ...kami, name: 'Our protocol' })
    await library.save({ ...kami, name: 'Our protocol', description: 'Second version' })
    await library.save({ ...kami, name: 'Another' })
    const { templates } = await library.list()
    expect(templates.map((template) => template.name)).toEqual(['Another', 'Our protocol'])
    expect(templates[1].description).toBe('Second version')
    expect(await readdir(path.join(root, 'templates'))).toEqual(['another.json', 'our-protocol.json'])

    await library.remove('Our protocol')
    expect((await library.list()).templates.map((template) => template.name)).toEqual(['Another'])
  })

  it('refuses built-in names and invalid settings', async () => {
    await expect(library.save(kami)).rejects.toThrow(/built-in/)
    await expect(library.save({ ...kami, name: 'Broken', channels: [] })).rejects.toThrow()
  })

  it('imports a shared file under a free name', async () => {
    const shared = path.join(root, 'shared.json')
    await writeTemplateFile(shared, kami)
    expect((await library.import(shared)).name).toBe('Kami organoids (Gen5) (2)')
    expect((await library.import(shared)).name).toBe('Kami organoids (Gen5) (3)')
  })

  it('lists files it cannot read as broken and leaves them alone', async () => {
    await library.save({ ...kami, name: 'Template' })
    await writeFile(path.join(root, 'templates', 'template-2.json'), '{ not json')
    await library.save({ ...kami, name: 'Template!' })
    const { templates, broken } = await library.list()
    expect(templates.map((template) => template.name)).toEqual(['Template', 'Template!'])
    expect(broken.map((entry) => entry.file)).toEqual(['template-2.json'])
    expect(await readFile(path.join(root, 'templates', 'template-2.json'), 'utf8')).toBe('{ not json')
  })
})

describe('template names', () => {
  it('makes file names from names, case-insensitively unique', () => {
    expect(templateFileName('Kami organoids (Gen5)', [])).toBe('kami-organoids-gen5.json')
    expect(templateFileName('A b', ['A-B.json'])).toBe('a-b-2.json')
    expect(templateFileName('***', [])).toBe('template.json')
  })

  it('numbers taken names', () => {
    expect(uniqueTemplateName('A', [])).toBe('A')
    expect(uniqueTemplateName('A', ['A', 'A (2)'])).toBe('A (3)')
  })
})

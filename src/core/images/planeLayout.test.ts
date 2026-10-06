import { describe, expect, it } from 'vitest'
import { planeLayout, type PageSummary } from './planeLayout'

const page = (width = 100, height = 100, reduced = false): PageSummary => ({ width, height, reduced })

const ome = (pixels: string, body: string) =>
  `<?xml version="1.0"?><OME xmlns="http://www.openmicroscopy.org/Schemas/OME/2016-06">` +
  `<Image ID="Image:0"><Pixels ${pixels}>${body}</Pixels></Image>` +
  `<Image ID="Image:1"><Pixels SizeC="9"><Channel Name="other series"/></Pixels></Image></OME>`

describe('planeLayout', () => {
  it('reads channel names and follows DimensionOrder to the first z and t', () => {
    const xml = ome(
      'DimensionOrder="XYZCT" SizeC="2" SizeZ="3" SizeT="1"',
      '<Channel ID="Channel:0:0" Name="DAPI"/><Channel ID="Channel:0:1" Name="GFP &amp; co"/><TiffData/>',
    )
    expect(planeLayout(xml, [])).toEqual({ pages: [0, 3], names: ['DAPI', 'GFP & co'] })

    const channelFirst = ome('DimensionOrder="XYCZT" SizeC="3" SizeZ="5"', '<Channel Name="a"/><Channel Name="b"/><Channel/>')
    expect(planeLayout(channelFirst, [])).toEqual({ pages: [0, 1, 2], names: ['a', 'b', null] })
  })

  it('handles namespace prefixes and explicit TiffData planes', () => {
    const xml =
      '<ome:OME><ome:Image ID="Image:0"><ome:Pixels DimensionOrder="XYZCT" SizeC="2" SizeZ="2">' +
      '<ome:Channel Name="Red"/><ome:Channel Name="Green"/>' +
      '<ome:TiffData IFD="4" FirstC="0" FirstZ="0" PlaneCount="1"/>' +
      '<ome:TiffData IFD="9" FirstC="1" FirstZ="0" PlaneCount="1"/>' +
      '<ome:TiffData IFD="5" FirstC="0" FirstZ="1" PlaneCount="1"/>' +
      '</ome:Pixels></ome:Image></ome:OME>'
    expect(planeLayout(xml, [])).toEqual({ pages: [4, 9], names: ['Red', 'Green'] })
  })

  it('takes the channels of an ImageJ hyperstack', () => {
    const description = 'ImageJ=1.54f\nimages=6\nchannels=3\nslices=2\nhyperstack=true\n'
    expect(planeLayout(description, [])).toEqual({ pages: [0, 1, 2], names: [null, null, null] })
    expect(planeLayout('ImageJ=1.54f\nimages=5\nslices=5\n', []).pages).toEqual([0])
  })

  it('falls back to full-resolution pages the size of the first', () => {
    expect(planeLayout(undefined, [page()]).pages).toEqual([0])
    expect(planeLayout('<BTIImageMetaData/>', [page(), page(), page(50, 50, true), page(100, 100)]).pages).toEqual([0, 1, 3])
    expect(planeLayout(undefined, [page(), page(50, 50)]).pages).toEqual([0])
  })
})

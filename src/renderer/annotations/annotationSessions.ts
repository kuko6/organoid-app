import type { AnnotationObject } from '../../core/annotations/types'
import { createAnnotationDocument, type AnnotationDocument } from './annotationDocument'

export type AnnotationIo = {
  load(imageId: string): Promise<AnnotationObject[]>
  save(imageId: string, objects: AnnotationObject[]): Promise<void>
}

export type SaveResult = { imageId: string; count: number; error: string | null }

/**
 * The annotation documents of one open project. Each image's document is
 * loaded once and kept for the session, so its undo history survives
 * switching away and back. Every committed change is saved at once, also
 * after the user has moved on to another image. Saves of one image reach the
 * core in order, and the core writes them in order.
 */
export class AnnotationSessions {
  private readonly documents = new Map<string, Promise<AnnotationDocument>>()

  constructor(
    private readonly io: AnnotationIo,
    private readonly onSaved: (result: SaveResult) => void,
  ) {}

  open(imageId: string): Promise<AnnotationDocument> {
    let document = this.documents.get(imageId)
    if (!document) {
      document = this.io.load(imageId).then((objects) => this.persisted(imageId, createAnnotationDocument(objects)))
      // A failed load is not cached, so reopening the image retries it.
      document.catch(() => {
        if (this.documents.get(imageId) === document) this.documents.delete(imageId)
      })
      this.documents.set(imageId, document)
    }
    return document
  }

  private persisted(imageId: string, document: AnnotationDocument): AnnotationDocument {
    let saved = document.getSnapshot().revision
    document.subscribe(() => {
      const { revision, objects } = document.getSnapshot()
      if (revision === saved) return
      saved = revision
      this.io.save(imageId, objects).then(
        () => this.onSaved({ imageId, count: objects.length, error: null }),
        (cause: unknown) =>
          this.onSaved({ imageId, count: objects.length, error: cause instanceof Error ? cause.message : String(cause) }),
      )
    })
    return document
  }
}

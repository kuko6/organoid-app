import type { AnnotationObject } from '../../core/annotations/types'
import { SAVE_RETRY_MS, SaveQueue } from '../lib/saveQueue'
import { createAnnotationDocument, type AnnotationDocument } from './annotationDocument'

export type AnnotationIo = {
  load(imageId: string): Promise<AnnotationObject[]>
  save(imageId: string, objects: AnnotationObject[]): Promise<void>
}

export type SaveEvents = {
  /** An image's objects reached its file: these are its objects now. */
  onSaved(imageId: string, objects: readonly AnnotationObject[]): void
  /** The images whose latest objects aren't saved, by id, with the reason; called whenever that changes. */
  onUnsaved(images: ReadonlyMap<string, string>): void
}

/**
 * The annotation documents of one open project. Each image's document is
 * loaded once and kept for the session, so its undo history survives
 * switching away and back. Every committed change is saved at once, also
 * after the user has moved on to another image; a save that fails is tried
 * again until it works (SaveQueue). Saves of one image reach the core in
 * order, and the core writes them in order.
 */
export class AnnotationSessions {
  private readonly documents = new Map<string, Promise<AnnotationDocument>>()
  /** The loaded documents, which saves read their objects from. */
  private readonly loaded = new Map<string, AnnotationDocument>()
  private readonly saves: SaveQueue<string>

  constructor(
    private readonly io: AnnotationIo,
    private readonly events: SaveEvents,
    retryDelay = SAVE_RETRY_MS,
  ) {
    this.saves = new SaveQueue((imageId) => this.save(imageId), events.onUnsaved, { delay: 0, retryDelay })
  }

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

  /** Tries the unsaved images once more and stops retrying: the project is being left. */
  close(): void {
    this.saves.close()
  }

  private persisted(imageId: string, document: AnnotationDocument): AnnotationDocument {
    this.loaded.set(imageId, document)
    // Draft-only changes notify too; only a new revision is a change to save.
    let seen = document.getSnapshot().revision
    document.subscribe(() => {
      const { revision } = document.getSnapshot()
      if (revision === seen) return
      seen = revision
      this.saves.changed(imageId)
    })
    return document
  }

  private async save(imageId: string): Promise<void> {
    const document = this.loaded.get(imageId)
    if (!document) return
    const { objects } = document.getSnapshot()
    await this.io.save(imageId, objects)
    this.events.onSaved(imageId, objects)
  }
}

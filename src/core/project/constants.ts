// Shared with the renderer and the main process, so this module must not import Node APIs.

/** The file that makes a folder a project. */
export const PROJECT_FILE = 'project.json'

/** The app's project library: `<userData>/<this>/<project>/`, where new projects go by default. */
export const PROJECT_LIBRARY_FOLDER = 'projects'

/**
 * Where projects used to be saved by default, inside their data folder. Such
 * projects still open; scans never enter the folder, and starting a project
 * from its data folder finds it.
 */
export const LEGACY_PROJECT_FOLDER = 'organoid-project'

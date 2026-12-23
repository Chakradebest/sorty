/** Which system Sorty runs on, and what people there call things. */
const agent = navigator.userAgent;
const isMac = agent.includes('Mac');

export const isWindows = agent.includes('Windows');

export const system = {
  name: isWindows ? 'Windows' : isMac ? 'macOS' : 'Linux',
  trash: isWindows ? 'Recycle Bin' : isMac ? 'Trash' : 'trash',
  fileManager: isWindows ? 'File Explorer' : isMac ? 'Finder' : 'file manager',
} as const;

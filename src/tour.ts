const storageKey = 'project-v-guided-tour-v1'

export function hasSeenTour() {
  try {
    return localStorage.getItem(storageKey) === 'seen'
  } catch {
    return false
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(storageKey, 'seen')
  } catch {
    // The tour remains dismissible when browser preferences cannot be saved.
  }
}

export const tourSteps = [
  {
    title: 'Welcome to your workspace',
    description:
      'Project V brings your prompts, notes, images and videos together. Everything you save stays on this device.',
    targets: ['[data-tour="editor"]', '[data-tour="workspace"]'],
    navigation: false,
  },
  {
    title: 'Give your ideas a project',
    description: 'Use the plus next to Projects to start a project. Each item you save belongs to one.',
    targets: ['[data-tour="projects"]'],
    navigation: true,
  },
  {
    title: 'Capture and edit your ideas',
    description:
      'Choose Prompt, Note, Image or Video. Add a title and save with Ctrl+S or Cmd+S. Each prompt edit keeps a version you can restore.',
    targets: ['[data-tour="editor"]', '[data-tour="create"]', '[data-tour="first-project"]'],
    navigation: false,
  },
  {
    title: 'Find your work again',
    description:
      'Search titles, content, tags and project names with Ctrl+K or Cmd+K. Filter by type or tag, sort by update time or title, and switch between list and gallery views.',
    targets: ['[data-tour="search"]'],
    navigation: false,
  },
  {
    title: 'Build reusable collections',
    description:
      'Collections group items from different projects in a chosen order. Add items from the Details panel, or use Select to organize several items at once.',
    targets: ['[data-tour="collections"]'],
    navigation: true,
  },
  {
    title: 'Keep and share your work',
    description:
      'Use the download arrow to back up your library. Import replaces local work after confirmation. Use Context pack to export selected work as Markdown.',
    targets: ['[data-tour="backup"]'],
    navigation: false,
  },
] as const

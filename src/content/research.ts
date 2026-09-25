import type { ResearchMode, SectionCopy } from './types'

export const researchBand = {
  id: 'research',
  eyebrow: '05 / Research & development',
  title: 'Make room for',
  titleAccent: 'the unknown.',
  body: 'Research areas include AI, AGI, computer vision, NLP, biomedical AI, robotics, cybersecurity, scientific computing and emerging technology.',
  moduleLabel: 'Module',
  moduleText: 'Simulation, Prediction, Planning & Evolution',
  cta: 'Explore research',
  href: '/research',
} as const

export const researchSection: SectionCopy = {
  id: 'research-structure',
  eyebrow: 'Research structure',
  title: 'Two modes of',
  titleAccent: 'technical inquiry.',
}

export const researchModes: ResearchMode[] = [
  {
    id: 'journal-research',
    slug: 'journal-research',
    title: 'Journal research',
    summary: 'Questions, hypotheses, methods and results shared when the underlying work supports them.',
  },
  {
    id: 'project-engineering-research',
    slug: 'project-engineering-research',
    title: 'Project / engineering research',
    summary: 'Focused experiments and prototypes that help a team make a better technology decision.',
  },
]

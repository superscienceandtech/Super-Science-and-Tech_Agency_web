import type { ProcessStep, SectionCopy } from './types'

export const processSection: SectionCopy = {
  id: 'company',
  eyebrow: '04 / Engineering process',
  title: 'From unknown',
  titleAccent: 'to understood.',
  lede: 'The agency sits inside a larger company with a long-term orientation toward engineering, research and responsible development.',
}

export const processSteps: ProcessStep[] = [
  {
    id: 'frame',
    slug: 'frame',
    number: '01',
    title: 'Frame',
    summary: 'Clarify the problem, users, constraints and evidence needed for a good decision.',
  },
  {
    id: 'architect',
    slug: 'architect',
    number: '02',
    title: 'Architect',
    summary: 'Turn unknowns into a system shape, delivery plan and measurable technical path.',
  },
  {
    id: 'engineer',
    slug: 'engineer',
    number: '03',
    title: 'Engineer',
    summary: 'Build in tight loops with the right mix of software, data, AI and infrastructure.',
  },
  {
    id: 'evolve',
    slug: 'evolve',
    number: '04',
    title: 'Evolve',
    summary: 'Operate, learn and improve the system as the context changes around it.',
  },
]

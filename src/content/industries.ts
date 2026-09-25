import type { Industry, SectionCopy } from './types'

export const industrySection: SectionCopy = {
  id: 'industries',
  eyebrow: '06 / Industries',
  title: 'Capability-led,',
  titleAccent: 'context-aware.',
  lede: 'We do not claim expertise without evidence. We bring technical capability and a careful discovery process to technology-intensive environments.',
}

export const industries: Industry[] = [
  {
    id: 'healthcare',
    slug: 'healthcare',
    title: 'Healthcare',
    summary: '',
    relatedCapabilities: ['scientific-biomedical'],
  },
  {
    id: 'fintech',
    slug: 'fintech',
    title: 'FinTech',
    summary: '',
    relatedCapabilities: [],
  },
  {
    id: 'education',
    slug: 'education',
    title: 'Education',
    summary: '',
    relatedCapabilities: [],
  },
  {
    id: 'research',
    slug: 'research',
    title: 'Research',
    summary: '',
    relatedCapabilities: ['research-development'],
  },
  {
    id: 'science-technology',
    slug: 'science-technology',
    title: 'Science & Technology',
    summary: '',
    relatedCapabilities: [],
  },
  {
    id: 'manufacturing',
    slug: 'manufacturing',
    title: 'Manufacturing',
    summary: '',
    relatedCapabilities: [],
  },
  {
    id: 'climate-environment',
    slug: 'climate-environment',
    title: 'Climate & Environment',
    summary: '',
    relatedCapabilities: [],
  },
  {
    id: 'technology-intensive',
    slug: 'technology-intensive',
    title: 'Technology-intensive businesses',
    summary: '',
    relatedCapabilities: [],
  },
]

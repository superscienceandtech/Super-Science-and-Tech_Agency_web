import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import './App.css'
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_HINT,
  PROJECT_TYPES,
  briefFromForm,
  submitBrief,
  validateAttachment,
  validateBrief,
} from './lib/intake.ts'
import type { BriefErrors, BriefField, SubmitResult } from './lib/intake.ts'

type CapabilityGroup = {
  number: string
  title: string
  text: string
  status: 'Commercial' | 'Engineering' | 'Research' | 'Experimental'
  items: string[]
}

const capabilityGroups: CapabilityGroup[] = [
  { number: '01', title: 'AI & Data', text: 'Intelligent systems, data products and decision support.', status: 'Commercial', items: ['AI / ML', 'Generative AI', 'LLM applications', 'RAG', 'AI agents', 'Computer vision', 'NLP', 'Predictive systems', 'Data science', 'Data engineering'] },
  { number: '02', title: 'Software Engineering', text: 'Product-grade software from architecture through improvement.', status: 'Engineering', items: ['Web', 'Backend', 'Mobile', 'SaaS', 'APIs', 'Database', 'Enterprise systems', 'Product engineering'] },
  { number: '03', title: 'Cloud & Infrastructure', text: 'Reliable foundations for systems that need to keep working.', status: 'Engineering', items: ['Cloud', 'DevOps', 'Docker', 'CI / CD', 'Deployment', 'Monitoring', 'Reliability'] },
  { number: '04', title: 'Cybersecurity', text: 'Security built into applications, infrastructure and AI systems.', status: 'Engineering', items: ['Application security', 'Cloud security', 'Secure development', 'Security assessment', 'AI security'] },
  { number: '05', title: 'Robotics & Embedded', text: 'Connected, sensor-aware systems at the edge of computation.', status: 'Research', items: ['Robotics', 'IoT', 'Embedded', 'Edge AI', 'Autonomous systems'] },
  { number: '06', title: 'Scientific & Biomedical', text: 'Technology for scientific, clinical and biological questions.', status: 'Research', items: ['Biomedical AI', 'Bioinformatics', 'Computational biology', 'Scientific computing', 'Medical imaging', 'Molecular simulation'] },
  { number: '07', title: 'Emerging Technology', text: 'Early work around possibilities beyond today’s roadmap.', status: 'Experimental', items: ['Quantum computing', 'Quantum AI', 'Digital twins', 'Neuromorphic computing', 'Space technology', 'Future computing'] },
  { number: '08', title: 'Research & Development', text: 'Experiments that turn unknowns into clearer technical choices.', status: 'Research', items: ['AI research', 'AGI research', 'Experimental systems', 'Research prototypes', 'Scientific software'] },
  { number: '09', title: 'Digital Products', text: 'Reusable product foundations for ideas worth developing.', status: 'Engineering', items: ['Internal tools', 'SaaS foundations', 'AI platforms', 'Product strategy'] },
]

const solutions = [
  ['AI Product Development', 'Turn an AI opportunity into a useful, testable product.', 'AI architecture, model integration, product engineering'],
  ['Custom Software', 'Build the system your operating context actually needs.', 'Discovery, architecture, backend, web and mobile'],
  ['SaaS Product Development', 'Create a durable product foundation for a changing market.', 'Product engineering, cloud, security and iteration'],
  ['AI Agent Systems', 'Explore where agents can responsibly support real workflows.', 'Agent design, tools, evaluation, orchestration'],
  ['RAG Systems', 'Make relevant knowledge easier to find and use.', 'Retrieval, indexing, evaluation and application design'],
  ['Business Automation', 'Reduce repetitive work without hiding the important decisions.', 'Workflow mapping, integrations, automation and monitoring'],
  ['Enterprise AI Integration', 'Connect emerging AI capabilities to existing systems.', 'Governance, APIs, security and adoption planning'],
  ['Data & Analytics', 'Give teams a more dependable view of what is happening.', 'Data engineering, modeling, dashboards and decision support'],
  ['Cybersecurity', 'Identify and improve the security of software and infrastructure.', 'Assessment, secure development, cloud and AI security'],
  ['Research Prototyping', 'Make a difficult technical question concrete enough to test.', 'Hypotheses, experiments, prototypes and technical reports'],
]

const industries = ['Healthcare', 'FinTech', 'Education', 'Research', 'Science & Technology', 'Manufacturing', 'Climate & Environment', 'Technology-intensive businesses']
const processSteps = [['01', 'Frame', 'Clarify the problem, users, constraints and evidence needed for a good decision.'], ['02', 'Architect', 'Turn unknowns into a system shape, delivery plan and measurable technical path.'], ['03', 'Engineer', 'Build in tight loops with the right mix of software, data, AI and infrastructure.'], ['04', 'Evolve', 'Operate, learn and improve the system as the context changes around it.']]

/** Must match the collapsed-navigation media query in App.css. */
const MOBILE_NAV_QUERY = '(max-width: 1100px)'

type MenuPanel = 'solutions' | 'capabilities'

const Arrow = () => <span aria-hidden="true">{'->'}</span>

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPanel, setMenuPanel] = useState<MenuPanel | null>(null)
  const [expandedCapability, setExpandedCapability] = useState('01')
  const [projectOpen, setProjectOpen] = useState(false)

  const headerRef = useRef<HTMLElement>(null)
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const solutionsTriggerRef = useRef<HTMLButtonElement>(null)
  const capabilitiesTriggerRef = useRef<HTMLButtonElement>(null)
  const projectOpenerRef = useRef<HTMLElement | null>(null)

  const closeMenus = () => { setMenuOpen(false); setMenuPanel(null) }

  const openProject = (event: ReactMouseEvent<HTMLButtonElement>) => {
    projectOpenerRef.current = event.currentTarget
    closeMenus()
    setProjectOpen(true)
  }

  const handleProjectClose = () => {
    setProjectOpen(false)
    projectOpenerRef.current?.focus()
    projectOpenerRef.current = null
  }

  const togglePanel = (panel: MenuPanel) => setMenuPanel(menuPanel === panel ? null : panel)

  // Close menus with Escape and return focus to the control that opened them.
  const handleHeaderKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape') return
    if (menuPanel) {
      event.preventDefault()
      const trigger = menuPanel === 'solutions' ? solutionsTriggerRef.current : capabilitiesTriggerRef.current
      setMenuPanel(null)
      trigger?.focus()
      return
    }
    if (menuOpen) {
      event.preventDefault()
      setMenuOpen(false)
      menuToggleRef.current?.focus()
    }
  }

  // Click / tap outside the header closes the mega-menu and the mobile navigation.
  useEffect(() => {
    if (!menuPanel && !menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) closeMenus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [menuPanel, menuOpen])

  // Lock page scroll behind the mobile navigation, and drop the mobile state if the viewport grows.
  useEffect(() => {
    const media = window.matchMedia(MOBILE_NAV_QUERY)
    const sync = () => {
      const lock = menuOpen && media.matches
      document.body.classList.toggle('nav-open', lock)
      if (menuOpen && !media.matches) setMenuOpen(false)
    }
    sync()
    media.addEventListener('change', sync)
    return () => {
      media.removeEventListener('change', sync)
      document.body.classList.remove('nav-open')
    }
  }, [menuOpen])

  const panelCopy = menuPanel === 'solutions'
    ? { kicker: 'Problem-oriented paths', title: 'Start with the problem.', text: 'A useful first route into the agency, shaped around outcomes rather than a list of technologies.', href: '#solutions' }
    : { kicker: 'Engineering domains', title: 'Build with the right disciplines.', text: 'Explore the capability system by domain, maturity and technical context.', href: '#capabilities' }
  const panelLinks: { key: string; label: string }[] = menuPanel === 'solutions'
    ? solutions.slice(0, 5).map(([title]) => ({ key: title, label: title }))
    : capabilityGroups.slice(0, 5).map((group) => ({ key: group.number, label: group.title }))

  return (
    <div className="site-shell" id="top">
      <a className="skip-link" href="#main">Skip to main content</a>

      <header className="site-header" ref={headerRef} onKeyDown={handleHeaderKeyDown}>
        <a className="wordmark" href="#top" aria-label="Super Science and Tech home" onClick={closeMenus}>
          <span className="mark" aria-hidden="true">S</span>
          <span>SUPER SCIENCE<br /><b>+ TECH</b></span>
        </a>

        <button
          className="menu-toggle"
          type="button"
          ref={menuToggleRef}
          aria-expanded={menuOpen}
          aria-controls="primary-nav"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span>{menuOpen ? 'Close' : 'Menu'}</span>
          <i aria-hidden="true">{menuOpen ? 'x' : '::'}</i>
        </button>

        <nav id="primary-nav" className={menuOpen ? 'primary-nav is-open' : 'primary-nav'} aria-label="Primary navigation">
          <button
            className="nav-menu-trigger"
            type="button"
            ref={solutionsTriggerRef}
            aria-expanded={menuPanel === 'solutions'}
            aria-controls="mega-menu"
            onClick={() => togglePanel('solutions')}
          >
            Solutions <span aria-hidden="true">v</span>
          </button>
          <button
            className="nav-menu-trigger"
            type="button"
            ref={capabilitiesTriggerRef}
            aria-expanded={menuPanel === 'capabilities'}
            aria-controls="mega-menu"
            onClick={() => togglePanel('capabilities')}
          >
            Capabilities <span aria-hidden="true">v</span>
          </button>

          <div id="mega-menu" className="mega-menu" hidden={!menuPanel} role="region" aria-label={menuPanel ? `${menuPanel === 'solutions' ? 'Solutions' : 'Capabilities'} menu` : undefined}>
            <div>
              <p className="mega-kicker">{panelCopy.kicker}</p>
              <p className="mega-title">{panelCopy.title}</p>
              <p>{panelCopy.text}</p>
            </div>
            <div className="mega-links">
              {panelLinks.map((link) => (
                <a key={link.key} href={panelCopy.href} onClick={closeMenus}>
                  <span>{link.label}</span>
                  <b aria-hidden="true">{'->'}</b>
                </a>
              ))}
            </div>
          </div>

          <a href="#industries" onClick={closeMenus}>Industries</a>
          <a href="#work" onClick={closeMenus}>Work</a>
          <a href="#research" onClick={closeMenus}>Research</a>
          <a href="#products" onClick={closeMenus}>Products</a>
          <a href="#technology" onClick={closeMenus}>Technology</a>
          <a href="#company" onClick={closeMenus}>Company</a>
          <button className="nav-login" type="button" onClick={() => window.alert('Client portal access will be available here.')}>Client login</button>
          <button className="button button-small" type="button" onClick={openProject}>Start a project <Arrow /></button>
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero-section section-pad">
          <div className="hero-copy">
            <p className="eyebrow"><span className="pulse" aria-hidden="true" /> Super Science and Tech <span className="slash" aria-hidden="true">/</span> Technology & Engineering Agency</p>
            <h1>Technology, AI &<br /><em>engineering</em> for complex problems.</h1>
            <p className="hero-intro">We design, build and evolve software, intelligent systems, digital products and emerging technology for teams working on what comes next.</p>
            <div className="hero-actions">
              <button className="button" type="button" onClick={openProject}>Start a project <Arrow /></button>
              <a className="text-link" href="#capabilities">Explore capabilities <Arrow /></a>
            </div>
          </div>
          <div
            className="hero-diagram"
            role="img"
            aria-label="Diagram: systems thinking at the centre, connected to four domains around it: AI and data, engineering, research and security."
          >
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="diagram-core"><span>01</span><strong>Systems<br />thinking</strong></div>
            <div className="diagram-label label-top">AI / DATA</div>
            <div className="diagram-label label-right">ENGINEERING</div>
            <div className="diagram-label label-bottom">RESEARCH</div>
            <div className="diagram-label label-left">SECURITY</div>
          </div>
          <div className="hero-foot">
            <span>Parent company / SST</span>
            <strong>technology / science / ambition</strong>
            <span>Scroll to explore <b aria-hidden="true">v</b></span>
          </div>
        </section>

        <section className="statement-band">
          <p><strong>Super Science and Tech</strong> is the parent company. Its Technology & Engineering Agency brings multidisciplinary capability to difficult, high-context work.</p>
          <a href="#company">Understand the structure <Arrow /></a>
        </section>

        <section className="section-pad solve-section" id="solutions">
          <div className="section-heading">
            <div>
              <p className="eyebrow">01 / What we solve</p>
              <h2>Start with the<br /><span>problem, not the stack.</span></h2>
            </div>
            <p className="section-lede">Different contexts need different routes. These are starting points for a discovery conversation, not fixed packages.</p>
          </div>
          <div className="solution-grid">
            {solutions.map(([title, text, detail], index) => (
              <article className="solution-card" key={title}>
                <span className="card-number">{String(index + 1).padStart(2, '0')}</span>
                <h3>{title}</h3>
                <p>{text}</p>
                <small>{detail}</small>
                <a href="#contact" aria-label={`Discuss ${title}`}>Discuss this path <Arrow /></a>
              </article>
            ))}
          </div>
        </section>

        <section className="dark-band" id="capabilities">
          <div className="section-pad capability-explorer">
            <div className="section-heading">
              <div>
                <p className="eyebrow">02 / Capability system</p>
                <h2>One problem.<br /><span>Many disciplines.</span></h2>
              </div>
              <p className="section-lede">A structured view of what the agency can bring together. Labels clarify the maturity of each area.</p>
            </div>
            <ul className="legend" aria-label="Capability maturity legend">
              <li><i className="status-commercial" aria-hidden="true" /> Commercial</li>
              <li><i className="status-engineering" aria-hidden="true" /> Engineering</li>
              <li><i className="status-research" aria-hidden="true" /> Research</li>
              <li><i className="status-experimental" aria-hidden="true" /> Experimental</li>
            </ul>
            <div className="capability-list">
              {capabilityGroups.map((capability) => {
                const expanded = expandedCapability === capability.number
                const detailId = `capability-detail-${capability.number}`
                return (
                  <article className={expanded ? 'capability-row is-expanded' : 'capability-row'} key={capability.number}>
                    <h3 className="capability-heading">
                      <button
                        className="capability-toggle"
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={detailId}
                        onClick={() => setExpandedCapability(expanded ? '' : capability.number)}
                      >
                        <span className="card-number">{capability.number}</span>
                        <span className="capability-title">{capability.title}</span>
                        <span className={`status-label status-${capability.status.toLowerCase()}`}>{capability.status}</span>
                        <span className="capability-summary">{capability.text}</span>
                        <b aria-hidden="true">{expanded ? '-' : '+'}</b>
                      </button>
                    </h3>
                    {expanded && (
                      <div className="capability-detail" id={detailId}>
                        <div className="capability-items">
                          {capability.items.map((item) => <span key={item}>{item}</span>)}
                        </div>
                        <a className="text-link light" href="#contact">Discuss this capability <Arrow /></a>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        <section className="section-pad work-section" id="work">
          <div className="section-heading">
            <div>
              <p className="eyebrow">03 / Evidence-first work</p>
              <h2>Proof over<br /><span>empty claims.</span></h2>
            </div>
            <p className="section-lede">No invented clients or outcomes. When verified work is ready to share, this is where the problem, architecture, implementation and lessons will live.</p>
          </div>
          <div className="work-feature">
            <div className="work-index">SST / 001</div>
            <div>
              <p className="work-kicker">In development / Internal research</p>
              <h3>Technology that earns<br />its place in the world.</h3>
              <p className="work-note">A neutral placeholder for the first verified project record. The case-study model is ready for context, challenge, solution, technology, outcome and lessons.</p>
              <a className="text-link" href="#research">See our research approach <Arrow /></a>
            </div>
            <div className="work-graphic" aria-hidden="true"><span>01</span><span>10</span><span>11</span><span>01</span><b>+</b></div>
          </div>
        </section>

        <section className="section-pad process-section" id="company">
          <div className="section-heading">
            <div>
              <p className="eyebrow">04 / Engineering process</p>
              <h2>From unknown<br /><span>to understood.</span></h2>
            </div>
            <p className="section-lede">The agency sits inside a larger company with a long-term orientation toward engineering, research and responsible development.</p>
          </div>
          <div className="process-grid">
            {processSteps.map(([number, title, text]) => (
              <article key={number}>
                <span className="step-number">{number}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="research-band" id="research">
          <div className="section-pad research-content">
            <div>
              <p className="eyebrow">05 / Research & development</p>
              <h2>Make room for<br /><em>the unknown.</em></h2>
            </div>
            <div>
              <p>Research areas include AI, AGI, computer vision, NLP, biomedical AI, robotics, cybersecurity, scientific computing and emerging technology.</p>
              <div className="research-framework"><strong>Module</strong><span>Simulation, Prediction, Planning & Evolution</span></div>
              <a className="button button-light" href="#contact">Explore research <Arrow /></a>
            </div>
          </div>
        </section>

        <section className="section-pad research-detail">
          <div className="research-columns">
            <div>
              <p className="eyebrow">Research structure</p>
              <h2>Two modes of<br /><span>technical inquiry.</span></h2>
            </div>
            <div className="research-modes">
              <article>
                <h3>Journal research</h3>
                <p>Questions, hypotheses, methods and results shared when the underlying work supports them.</p>
              </article>
              <article>
                <h3>Project / engineering research</h3>
                <p>Focused experiments and prototypes that help a team make a better technology decision.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="industries-band" id="industries">
          <div className="section-pad">
            <div className="section-heading">
              <div>
                <p className="eyebrow">06 / Industries</p>
                <h2>Capability-led,<br /><span>context-aware.</span></h2>
              </div>
              <p className="section-lede">We do not claim expertise without evidence. We bring technical capability and a careful discovery process to technology-intensive environments.</p>
            </div>
            <div className="industry-list">
              {industries.map((industry, index) => (
                <a href="#contact" key={industry}>
                  <span>{String(index + 1).padStart(2, '0')}</span>{industry}<b aria-hidden="true">{'->'}</b>
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="section-pad products-section" id="products">
          <div className="section-heading">
            <div>
              <p className="eyebrow">07 / Products</p>
              <h2>Ready for what<br /><span>comes next.</span></h2>
            </div>
            <p className="section-lede">The public product portfolio is intentionally empty until there are verified products to show. The information architecture is ready for current, experimental and future SaaS work.</p>
          </div>
          <div className="product-states">
            <article>
              <p className="state-kicker">Current products</p>
              <h3>None published</h3>
              <p>No public product claims are being made here yet.</p>
            </article>
            <article>
              <p className="state-kicker">Experimental products</p>
              <h3>In preparation</h3>
              <p>Research prototypes will appear with their context and limitations.</p>
            </article>
            <article>
              <p className="state-kicker">Future SaaS</p>
              <h3>Open system</h3>
              <p>A product foundation can connect to the agency and research practice over time.</p>
            </article>
          </div>
        </section>

        <section className="technology-strip" id="technology">
          <div className="section-pad">
            <p className="eyebrow">08 / Technology ecosystem</p>
            <div className="technology-line">
              <span>Languages</span><span>Frameworks</span><span>AI / ML</span><span>Cloud</span><span>Databases</span><span>DevOps</span><span>Security</span><span>Scientific computing</span>
            </div>
          </div>
        </section>

        <section className="section-pad contact-section" id="insights">
          <div className="contact-line">
            <div>
              <p className="eyebrow">09 / Start a conversation</p>
              <h2>Have a difficult<br /><span>problem to solve?</span></h2>
            </div>
            <button className="button" type="button" onClick={openProject}>Tell us about it <Arrow /></button>
          </div>
        </section>
      </main>

      <footer className="site-footer" id="contact">
        <div className="footer-brand">
          <span className="mark" aria-hidden="true">S</span>
          <p>Super Science<br />and Tech</p>
        </div>
        <div className="footer-links">
          <div>
            <span>Explore</span>
            <a href="#solutions">Solutions</a>
            <a href="#capabilities">Capabilities</a>
            <a href="#work">Work</a>
            <a href="#research">Research</a>
          </div>
          <div>
            <span>Connect</span>
            <a href="mailto:hello@superscience.tech">hello@superscience.tech</a>
            <a href="#company">Company</a>
            <a href="#top">Back to top <span aria-hidden="true">^</span></a>
          </div>
        </div>
        <p className="copyright">© 2026 Super Science and Tech<br />Technology, engineering, AI and research.</p>
      </footer>

      <ProjectIntakeDialog open={projectOpen} onClose={handleProjectClose} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Project intake dialog                                               */
/* ------------------------------------------------------------------ */

type SubmitState = { kind: 'idle' } | { kind: 'submitting' } | { kind: 'done'; result: SubmitResult }

const FIELD_ORDER: BriefField[] = ['name', 'company', 'email', 'type', 'industry', 'timeline', 'problem', 'outcome', 'currentSystem', 'capabilities', 'budget', 'attachment', 'additional', 'consent']

function ProjectIntakeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const baseId = useId()
  const [attempted, setAttempted] = useState(false)
  const [errors, setErrors] = useState<BriefErrors>({})
  const [submitState, setSubmitState] = useState<SubmitState>({ kind: 'idle' })

  const fieldId = (field: BriefField) => `${baseId}-${field}`

  // Open / close the native dialog in step with React state. showModal() gives us the top layer,
  // an inert background, Escape handling and focus containment without custom trap code.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setAttempted(false)
      setErrors({})
      setSubmitState({ kind: 'idle' })
      formRef.current?.reset()
      dialog.showModal()
      panelRef.current?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  // When the form is replaced by a result panel the focused submit button disappears; keep focus inside the dialog.
  useEffect(() => {
    if (submitState.kind === 'done' && submitState.result.status !== 'error') panelRef.current?.focus()
  }, [submitState])

  const requestClose = () => dialogRef.current?.close()

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current
    if (!dialog || event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom
    if (outside) dialog.close()
  }

  const revalidate = () => {
    const form = formRef.current
    if (!form) return
    setErrors(validateBrief(briefFromForm(form)))
  }

  const handleFormChange = (event: FormEvent<HTMLFormElement>) => {
    const target = event.target as HTMLInputElement
    if (target.name === 'attachment') {
      // File problems are surfaced as soon as a file is chosen; the visitor can fix it before submitting.
      const attachmentError = validateAttachment(target.files?.[0] ?? null)
      setErrors((current) => ({ ...current, attachment: attachmentError }))
      return
    }
    if (attempted) revalidate()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const brief = briefFromForm(form)
    const nextErrors = validateBrief(brief)
    setAttempted(true)
    setErrors(nextErrors)
    const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field])
    if (firstInvalid) {
      document.getElementById(fieldId(firstInvalid))?.focus()
      return
    }
    setSubmitState({ kind: 'submitting' })
    const result = await submitBrief(brief)
    setSubmitState({ kind: 'done', result })
  }

  const errorCount = Object.values(errors).filter(Boolean).length
  const submitting = submitState.kind === 'submitting'
  const result = submitState.kind === 'done' ? submitState.result : null
  const showForm = !result || result.status === 'error'

  const describe = (field: BriefField, hintId?: string) => {
    const ids = [hintId, errors[field] ? `${fieldId(field)}-error` : undefined].filter(Boolean)
    return ids.length ? ids.join(' ') : undefined
  }

  return (
    <dialog
      className="project-dialog"
      ref={dialogRef}
      aria-labelledby={`${baseId}-title`}
      aria-describedby={`${baseId}-intro`}
      onClose={onClose}
      onClick={handleBackdropClick}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); requestClose() } }}
    >
      <div className="project-modal" ref={panelRef} tabIndex={-1}>
        <button className="modal-close" type="button" aria-label="Close project form" onClick={requestClose}>
          <span aria-hidden="true">x</span>
        </button>

        {result?.status === 'sent' && (
          <div className="success-state">
            <span className="success-mark" aria-hidden="true">+</span>
            <p className="eyebrow">Brief sent</p>
            <h2 id={`${baseId}-title`}>Good problems <br /><em>start with context.</em></h2>
            <p id={`${baseId}-intro`}>Your brief reached the submission service. The next step is qualification, then discovery and a proposal when there is a fit.</p>
            <button className="text-link" type="button" onClick={requestClose}>Close <Arrow /></button>
          </div>
        )}

        {result?.status === 'mailto' && (
          <div className="success-state">
            <span className="success-mark" aria-hidden="true">+</span>
            <p className="eyebrow">Brief prepared / not yet sent</p>
            <h2 id={`${baseId}-title`}>One more step <br /><em>to send it.</em></h2>
            <p id={`${baseId}-intro`}>
              This site is not connected to a submission service yet, so nothing has been sent to a server.
              Your brief has been placed into an email draft addressed to us. Open it and press send in your email app.
              {result.attachmentOmitted && ' Email drafts cannot include the file you selected; please attach it manually.'}
            </p>
            <div className="fallback-actions">
              <a className="button" href={result.href}>Open email draft <Arrow /></a>
              <button className="text-link" type="button" onClick={requestClose}>Close without sending <Arrow /></button>
            </div>
          </div>
        )}

        {showForm && (
          <>
            <p className="eyebrow">Start a project / Qualification</p>
            <h2 id={`${baseId}-title`}>Give us the <br /><em>full picture.</em></h2>
            <p className="modal-intro" id={`${baseId}-intro`}>Your brief helps us understand the shape of the work before a discovery conversation. Required fields are marked.</p>

            <form ref={formRef} noValidate onSubmit={handleSubmit} onChange={handleFormChange}>
              {attempted && errorCount > 0 && (
                <div className="form-alert" role="alert" tabIndex={-1}>
                  <strong>{errorCount === 1 ? 'One field needs attention.' : `${errorCount} fields need attention.`}</strong>
                  <ul>
                    {FIELD_ORDER.filter((field) => errors[field]).map((field) => (
                      <li key={field}><a href={`#${fieldId(field)}`} onClick={(e) => { e.preventDefault(); document.getElementById(fieldId(field))?.focus() }}>{errors[field]}</a></li>
                    ))}
                  </ul>
                </div>
              )}

              {result?.status === 'error' && (
                <div className="form-alert" role="alert">
                  <strong>Not sent.</strong> {result.message} You can try again, or email <a href="mailto:hello@superscience.tech">hello@superscience.tech</a> directly.
                </div>
              )}

              <div className="form-grid">
                <Field id={fieldId('name')} label="Name" required error={errors.name}>
                  <input id={fieldId('name')} name="name" autoComplete="name" required aria-required="true" aria-invalid={errors.name ? true : undefined} aria-describedby={describe('name')} placeholder="Your name" />
                </Field>
                <Field id={fieldId('company')} label="Company">
                  <input id={fieldId('company')} name="company" autoComplete="organization" placeholder="Company or organization" />
                </Field>
                <Field id={fieldId('email')} label="Email" required error={errors.email}>
                  <input id={fieldId('email')} name="email" type="email" inputMode="email" autoComplete="email" required aria-required="true" aria-invalid={errors.email ? true : undefined} aria-describedby={describe('email')} placeholder="you@company.com" />
                </Field>
                <Field id={fieldId('type')} label="Project type" required error={errors.type}>
                  <select id={fieldId('type')} name="type" defaultValue="" required aria-required="true" aria-invalid={errors.type ? true : undefined} aria-describedby={describe('type')}>
                    <option value="" disabled>Select a type</option>
                    {PROJECT_TYPES.map((type) => <option key={type}>{type}</option>)}
                  </select>
                </Field>
                <Field id={fieldId('industry')} label="Industry">
                  <input id={fieldId('industry')} name="industry" placeholder="Your industry or context" />
                </Field>
                <Field id={fieldId('timeline')} label="Timeline">
                  <input id={fieldId('timeline')} name="timeline" placeholder="For example, exploratory" />
                </Field>
              </div>

              <Field id={fieldId('problem')} label="Problem" required error={errors.problem}>
                <textarea id={fieldId('problem')} name="problem" rows={3} required aria-required="true" aria-invalid={errors.problem ? true : undefined} aria-describedby={describe('problem')} placeholder="What are you trying to solve?" />
              </Field>
              <Field id={fieldId('outcome')} label="Expected outcome">
                <textarea id={fieldId('outcome')} name="outcome" rows={2} placeholder="What would a useful result make possible?" />
              </Field>
              <Field id={fieldId('currentSystem')} label="Current system">
                <textarea id={fieldId('currentSystem')} name="currentSystem" rows={2} placeholder="What exists today?" />
              </Field>
              <Field id={fieldId('capabilities')} label="Required capabilities">
                <input id={fieldId('capabilities')} name="capabilities" placeholder="AI, software, cloud, research..." />
              </Field>
              <Field id={fieldId('budget')} label="Budget range">
                <input id={fieldId('budget')} name="budget" placeholder="Optional at this stage" />
              </Field>
              <Field id={fieldId('attachment')} label="Attachment" hint={ATTACHMENT_HINT} error={errors.attachment}>
                <input id={fieldId('attachment')} name="attachment" type="file" accept={ATTACHMENT_ACCEPT} aria-invalid={errors.attachment ? true : undefined} aria-describedby={describe('attachment', `${fieldId('attachment')}-hint`)} />
              </Field>
              <Field id={fieldId('additional')} label="Additional information">
                <textarea id={fieldId('additional')} name="additional" rows={2} placeholder="Anything else we should know?" />
              </Field>

              <div className={errors.consent ? 'consent-field is-invalid' : 'consent-field'}>
                <input id={fieldId('consent')} name="consent" type="checkbox" required aria-required="true" aria-invalid={errors.consent ? true : undefined} aria-describedby={describe('consent')} />
                <label htmlFor={fieldId('consent')}>
                  I agree that Super Science and Tech may use the information in this brief to respond to my project inquiry. <span className="required-mark" aria-hidden="true">*</span>
                  {/* Privacy policy link goes here once a policy exists. */}
                </label>
                {errors.consent && <p className="field-error" id={`${fieldId('consent')}-error`}>{errors.consent}</p>}
              </div>

              <p className="form-next-step"><strong>After submission:</strong> Lead <span aria-hidden="true">{'->'}</span> Qualification <span aria-hidden="true">{'->'}</span> CRM <span aria-hidden="true">{'->'}</span> Discovery <span aria-hidden="true">{'->'}</span> Proposal</p>
              <button className="button" type="submit" disabled={submitting} aria-busy={submitting || undefined}>
                {submitting ? 'Sending brief…' : <>Send project brief <Arrow /></>}
              </button>
            </form>
          </>
        )}
      </div>
    </dialog>
  )
}

function Field({ id, label, required, hint, error, children }: { id: string; label: string; required?: boolean; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className={error ? 'field is-invalid' : 'field'}>
      <label htmlFor={id}>{label}{required && <span className="required-mark" aria-hidden="true"> *</span>}</label>
      {children}
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}

export default App

'use client'

import { useState } from 'react'
import { emptySection, type Resume } from '../lib/resumes'

export default function ResumeEditor({ resume }: { resume: Resume }) {
  const [sections, setSections] = useState(resume.sections)

  async function remove() {
    await fetch(`/api/resumes/${resume.id}`, { method: 'DELETE' })
    window.location.href = '/'
  }

  return (
    <section>
      <h1>{resume.full_name}</h1>
      {sections.map((s, i) => (
        <article key={i}><h2>{s.heading}</h2><p>{s.body}</p></article>
      ))}
      <button onClick={() => setSections([...sections, emptySection()])}>Add section</button>
      <button onClick={remove}>Delete resume</button>
    </section>
  )
}
